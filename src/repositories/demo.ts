import { utcDay } from '../domain/dates.ts'
import type { Channel, Daily, Goal, OfficialProgress, Snapshot, Video, VideoDaily } from '../domain/model.ts'
import type { BatchMetadata, IngestChannel } from '../ingest-schema.ts'
import { dailyRecord, resolveChannel, resolveOfficial } from './repository.ts'
import type { CollectRun, Repository } from './repository.ts'

export class DemoRepository implements Repository {
  private readonly channels: Channel[]
  private readonly goals: Goal[]
  private readonly daily = new Map<string, Daily>()
  private readonly official = new Map<string, OfficialProgress>()
  private readonly videos = new Map<string, Video & { id: number }>()
  private readonly videoDaily = new Map<string, VideoDaily>()
  private readonly runs: CollectRun[] = []

  constructor(now: Date) {
    const day = utcDay(now)
    this.channels = [
      { id: 1, platform: 'youtube', external_id: 'demo-channel', handle: '@demochannel',
        name: 'Demo Channel', active: true, robot_look: 0 },
    ]
    this.goals = [
      { id: 1, platform: 'youtube', key: 'subscribers', metric: 'followers', target: 1000, window_days: null,
        alternative_group: null, level: 'principal', valid_from: '1970-01-01', valid_until: null, note: null },
      { id: 2, platform: 'youtube', key: 'watch_hours', metric: 'long_video_hours', target: 4000, window_days: 365,
        alternative_group: null, level: 'principal', valid_from: '1970-01-01', valid_until: null, note: null },
      { id: 3, platform: 'youtube', key: 'subscribers', metric: 'followers', target: 500, window_days: null,
        alternative_group: null, level: 'intermediaria', valid_from: '1970-01-01', valid_until: null, note: null },
    ]
    this.daily.set(`1:${day}`, { channel_id: 1, day, followers_total: 420, views_total: 12400,
      views: 230, long_video_minutes: 620, shorts_views: 180, likes: 35,
      login_expired: false, warning: null, source: 'demo', data_through: day, collected_at: now })
    this.videos.set('1:demo-video', { id: 1, channel_id: 1, external_id: 'demo-video', published_day: day,
      title: 'Demo Video', duration_seconds: 240, public: true })
    this.runs.push({ started_at: now, finished_at: now, data_through: day, source: 'demo', success_count: 1, errors: [] })
  }

  async snapshot(channelId?: number): Promise<Snapshot> {
    const belongs = (row: { channel_id: number }) => channelId === undefined || row.channel_id === channelId
    const last = this.runs.reduce<CollectRun | null>((latest, run) =>
      run.success_count > 0 && (latest === null || run.finished_at >= latest.finished_at) ? run : latest, null)
    return {
      channels: this.channels.filter((channel) => channel.active && (channelId === undefined || channel.id === channelId)),
      goals: this.goals,
      daily: [...this.daily.values()].filter(belongs),
      official: [...this.official.values()].filter(belongs),
      videos: [...this.videos.values()].filter(belongs),
      lastSuccess: last ?? null,
    }
  }

  async ingestChannel(batch: BatchMetadata, input: IngestChannel, collectedAt: Date): Promise<number> {
    const channel = resolveChannel(this.channels.filter((entry) => entry.platform === input.platform &&
      (entry.handle.toLowerCase() === input.handle || entry.external_id === input.external_id)), input)
    const official = resolveOfficial(this.goals, channel, input, batch.day)
    if (input.external_id !== undefined && channel.external_id === null) channel.external_id = input.external_id
    this.daily.set(`${channel.id}:${batch.day}`, dailyRecord(batch, channel.id, input, collectedAt))
    for (const entry of official) {
      this.official.set(`${channel.id}:${entry.goal_id}:${batch.day}`, entry)
    }
    for (const { views, likes, ...video } of input.videos) {
      const key = `${channel.id}:${video.external_id}`
      const id = this.videos.get(key)?.id ?? this.videos.size + 1
      this.videos.set(key, { ...video, id, channel_id: channel.id })
      this.videoDaily.set(`${id}:${batch.day}`, { video_id: id, day: batch.day, views, likes, source: batch.source })
    }
    return channel.id
  }

  async recordRun(run: CollectRun): Promise<void> {
    this.runs.push(run)
  }
}
