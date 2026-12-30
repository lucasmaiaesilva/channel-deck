import type { Pool, PoolClient } from 'pg'
import type { Channel, Daily, Goal, OfficialProgress, Snapshot, SuccessfulRun, Video, VideoActivity } from '../domain/model.ts'
import type { BatchMetadata, IngestChannel } from '../ingest-schema.ts'
import { dailyRecord, resolveChannel, resolveOfficial } from './repository.ts'
import type { CollectRun, Repository } from './repository.ts'

type DateColumn = Date | string
type NumberColumn = string | number
type DailyRow = Omit<Daily, 'day' | 'data_through' | 'followers_total' | 'views_total' | 'views' | 'shorts_views' | 'likes'> & {
  day: DateColumn; data_through: DateColumn; followers_total: NumberColumn; views_total: NumberColumn;
  views: NumberColumn; shorts_views: NumberColumn; likes: NumberColumn
}
type GoalRow = Omit<Goal, 'target' | 'valid_from' | 'valid_until'> & {
  target: NumberColumn; valid_from: DateColumn; valid_until: DateColumn | null
}

function dateColumn(value: DateColumn) {
  return value instanceof Date ? value.toISOString().slice(0, 10) : value
}

function goalRow(row: GoalRow): Goal {
  return { ...row, target: Number(row.target), valid_from: dateColumn(row.valid_from),
    valid_until: row.valid_until === null ? null : dateColumn(row.valid_until) }
}

export class PostgresRepository implements Repository {
  private readonly pool: Pool

  constructor(pool: Pool) {
    this.pool = pool
  }

  private async transaction<T>(begin: string, task: (client: PoolClient) => Promise<T>): Promise<T> {
    const client = await this.pool.connect()
    let releaseError: Error | undefined
    try {
      await client.query(begin)
      const result = await task(client)
      await client.query('COMMIT')
      return result
    } catch (error) {
      try {
        await client.query('ROLLBACK')
      } catch {
        releaseError = new Error('Rollback failed')
      }
      throw error
    } finally {
      client.release(releaseError)
    }
  }

  async snapshot(channelId?: number): Promise<Snapshot> {
    return this.transaction('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY', async (client) => {
      const channelFilter = channelId === undefined ? '' : ' AND id = $1'
      const dataFilter = channelId === undefined ? '' : ' WHERE channel_id = $1'
      const params = channelId === undefined ? [] : [channelId]
      const channels = await client.query<Channel>(
        'SELECT * FROM channel_deck.channel WHERE active' + channelFilter + ' ORDER BY id', params)
      const daily = await client.query<DailyRow>(`
        SELECT channel_id, day, followers_total, views_total, views, long_video_minutes,
          shorts_views, likes, login_expired, warning, source, data_through, collected_at
        FROM channel_deck.channel_daily` + dataFilter + ' ORDER BY day', params)
      const goals = await client.query<GoalRow>('SELECT * FROM channel_deck.goal ORDER BY id')
      const official = await client.query<Omit<OfficialProgress, 'day'> & { day: DateColumn }>(
        'SELECT channel_id, goal_id, day, value, source FROM channel_deck.goal_progress' + dataFilter, params)
      const videos = await client.query<Omit<Video, 'published_day'> & { published_day: DateColumn }>(`
        SELECT channel_id, external_id, published_day, title, duration_seconds, public
        FROM channel_deck.video` + dataFilter, params)
      const videoActivity = channelId === undefined ? undefined : await client.query<
        { external_id: string; day: DateColumn; views: NumberColumn }
      >(`
        SELECT v.external_id, d.day, d.views
        FROM channel_deck.video_daily d JOIN channel_deck.video v ON v.id = d.video_id
        WHERE v.channel_id = $1`, [channelId])
      const runs = await client.query<Omit<SuccessfulRun, 'data_through'> & { data_through: DateColumn }>(`
        SELECT finished_at, data_through, source FROM channel_deck.collect_run
        WHERE success_count > 0 ORDER BY finished_at DESC, id DESC LIMIT 1`)
      const last = runs.rows[0]
      return {
        channels: channels.rows,
        daily: daily.rows.map((row) => ({ ...row, day: dateColumn(row.day),
          data_through: dateColumn(row.data_through), followers_total: Number(row.followers_total),
          views_total: Number(row.views_total), views: Number(row.views), shorts_views: Number(row.shorts_views),
          likes: Number(row.likes) })),
        goals: goals.rows.map(goalRow),
        official: official.rows.map((row) => ({ ...row, day: dateColumn(row.day) })),
        videos: videos.rows.map((row) => ({ ...row, published_day: dateColumn(row.published_day) })),
        videoActivity: videoActivity?.rows.map((row): VideoActivity =>
          ({ ...row, day: dateColumn(row.day), views: Number(row.views) })),
        lastSuccess: last ? { ...last, data_through: dateColumn(last.data_through) } : null,
      }
    })
  }

  async ingestChannel(batch: BatchMetadata, input: IngestChannel, collectedAt: Date): Promise<number> {
    return this.transaction('BEGIN', async (client) => {
      const candidates = await client.query<Channel>(`
        SELECT * FROM channel_deck.channel
        WHERE platform = $1 AND (lower(handle) = $2 OR external_id = $3)
        ORDER BY id FOR UPDATE`, [input.platform, input.handle ?? null, input.external_id ?? null])
      const channel = resolveChannel(candidates.rows, input)
      const goals = input.goal_progress.length > 0 ? await client.query<GoalRow>(
        'SELECT * FROM channel_deck.goal WHERE platform = $1 ORDER BY id', [channel.platform]) : null
      const official = resolveOfficial(goals?.rows.map(goalRow) ?? [], channel, input, batch.day)
      if (input.external_id !== undefined && channel.external_id === null) {
        await client.query('UPDATE channel_deck.channel SET external_id = $1 WHERE id = $2',
          [input.external_id, channel.id])
      }

      const day = dailyRecord(batch, channel.id, input, collectedAt)
      await client.query(`
        INSERT INTO channel_deck.channel_daily (channel_id, day, followers_total, views_total, views,
          long_video_minutes, shorts_views, likes, login_expired, warning, source, data_through, collected_at)
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)
        ON CONFLICT (channel_id, day) DO UPDATE SET
          followers_total = EXCLUDED.followers_total, views_total = EXCLUDED.views_total,
          views = EXCLUDED.views, long_video_minutes = EXCLUDED.long_video_minutes,
          shorts_views = EXCLUDED.shorts_views, likes = EXCLUDED.likes, login_expired = EXCLUDED.login_expired,
          warning = EXCLUDED.warning, source = EXCLUDED.source, data_through = EXCLUDED.data_through,
          collected_at = EXCLUDED.collected_at`,
      [day.channel_id, day.day, day.followers_total, day.views_total, day.views, day.long_video_minutes,
        day.shorts_views, day.likes, day.login_expired, day.warning, day.source, day.data_through, day.collected_at])

      for (const entry of official) {
        await client.query(`
          INSERT INTO channel_deck.goal_progress (channel_id, goal_id, day, value, source)
          VALUES ($1, $2, $3, $4, $5) ON CONFLICT (channel_id, goal_id, day)
          DO UPDATE SET value = EXCLUDED.value, source = EXCLUDED.source`,
        [entry.channel_id, entry.goal_id, entry.day, entry.value, entry.source])
      }
      for (const video of input.videos) {
        const result = await client.query<{ id: number }>(`
          INSERT INTO channel_deck.video (channel_id, external_id, published_day, title, duration_seconds, public)
          VALUES ($1, $2, $3, $4, $5, $6) ON CONFLICT (channel_id, external_id) DO UPDATE SET
            published_day = EXCLUDED.published_day, title = EXCLUDED.title,
            duration_seconds = EXCLUDED.duration_seconds, public = EXCLUDED.public
          RETURNING id`,
        [channel.id, video.external_id, video.published_day, video.title, video.duration_seconds, video.public])
        await client.query(`
          INSERT INTO channel_deck.video_daily (video_id, day, views, likes, source)
          VALUES ($1, $2, $3, $4, $5) ON CONFLICT (video_id, day) DO UPDATE
          SET views = EXCLUDED.views, likes = EXCLUDED.likes, source = EXCLUDED.source`,
        [result.rows[0].id, batch.day, video.views, video.likes, batch.source])
      }
      return channel.id
    })
  }

  async recentRuns(): Promise<CollectRun[]> {
    const result = await this.pool.query<Omit<CollectRun, 'data_through'> & { data_through: DateColumn }>(`
      SELECT started_at, finished_at, data_through, source, success_count, errors
      FROM channel_deck.collect_run ORDER BY finished_at DESC, id DESC LIMIT 10`)
    return result.rows.map((row) => ({ ...row, data_through: dateColumn(row.data_through) }))
  }

  async recordRun(run: CollectRun): Promise<void> {
    await this.pool.query(`
      INSERT INTO channel_deck.collect_run (started_at, finished_at, data_through, source, success_count, errors)
      VALUES ($1, $2, $3, $4, $5, $6)`,
    [run.started_at, run.finished_at, run.data_through, run.source, run.success_count, JSON.stringify(run.errors)])
  }
}
