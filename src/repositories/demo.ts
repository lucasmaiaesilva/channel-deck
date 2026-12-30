import { demoData } from './demo-data.ts'
import type { DemoScenario } from './demo-data.ts'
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

  constructor(now: Date, scenario?: DemoScenario) {
    const data = demoData(now, scenario)
    this.channels = data.channels
    this.goals = data.goals
    for (const row of data.daily) this.daily.set(`${row.channel_id}:${row.day}`, row)
    for (const video of data.videos) this.videos.set(`${video.channel_id}:${video.external_id}`, video)
    for (const row of data.videoDaily) this.videoDaily.set(`${row.video_id}:${row.day}`, row)
    this.runs.push(...data.runs)
  }

  async snapshot(channelId?: number): Promise<Snapshot> {
    const belongs = (row: { channel_id: number }) => channelId === undefined || row.channel_id === channelId
    const last = this.runs.reduce<CollectRun | null>((latest, run) =>
      run.success_count > 0 && (latest === null || run.finished_at >= latest.finished_at) ? run : latest, null)
    const videos = [...this.videos.values()].filter(belongs)
    const identifiers = new Map(videos.map((video) => [video.id, video.external_id]))
    return {
      channels: this.channels.filter((channel) => channel.active && (channelId === undefined || channel.id === channelId)),
      goals: this.goals,
      daily: [...this.daily.values()].filter(belongs),
      official: [...this.official.values()].filter(belongs),
      videos,
      videoActivity: channelId === undefined ? undefined : [...this.videoDaily.values()].flatMap((row) => {
        const external_id = identifiers.get(row.video_id)
        return external_id === undefined ? [] : [{ external_id, day: row.day, views: row.views }]
      }),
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
      const id = this.videos.get(key)?.id ?? Math.max(0, ...[...this.videos.values()].map((video) => video.id)) + 1
      this.videos.set(key, { ...video, id, channel_id: channel.id })
      this.videoDaily.set(`${id}:${batch.day}`, { video_id: id, day: batch.day, views, likes, source: batch.source })
    }
    return channel.id
  }

  async recentRuns(): Promise<CollectRun[]> {
    return [...this.runs].reverse().sort((a, b) => b.finished_at.getTime() - a.finished_at.getTime()).slice(0, 10)
  }

  async recordRun(run: CollectRun): Promise<void> {
    this.runs.push(run)
  }
}
