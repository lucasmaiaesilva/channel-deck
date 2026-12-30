import { activeGoals } from '../domain/goals.ts'
import type { Channel, Daily, Goal, IngestResult, OfficialProgress, Snapshot, SuccessfulRun } from '../domain/model.ts'

import type { BatchMetadata, IngestChannel } from '../ingest-schema.ts'

export interface CollectRun extends SuccessfulRun {
  started_at: Date
  success_count: number
  errors: Extract<IngestResult, { ok: false }>[]
}

export interface Repository {
  snapshot(channelId?: number): Promise<Snapshot>
  recentRuns(): Promise<CollectRun[]>
  ingestChannel(batch: BatchMetadata, channel: IngestChannel, collectedAt: Date): Promise<number>
  recordRun(run: CollectRun): Promise<void>
}

export class ChannelInputError extends Error {}

export function resolveChannel(candidates: Channel[], input: IngestChannel): Channel {
  const [channel] = candidates
  if (!channel || candidates.length !== 1 || !channel.active ||
      (input.handle !== undefined && channel.handle.toLowerCase() !== input.handle) ||
      (input.external_id !== undefined && channel.external_id !== null && channel.external_id !== input.external_id)) {
    throw new ChannelInputError('Unknown, inactive or conflicting channel identifiers')
  }
  return channel
}

export function resolveOfficial(
  goals: Goal[], channel: Channel, input: IngestChannel, day: string,
): OfficialProgress[] {
  const active = activeGoals(goals, channel.platform, day)
  return input.goal_progress.map((entry) => {
    const goal = active.find((goal) => goal.key === entry.goal_key && goal.level === entry.level)
    if (goal === undefined) throw new ChannelInputError('Unknown goal requirement for the channel and day')
    return { channel_id: channel.id, goal_id: goal.id, day, value: entry.value, source: entry.source }
  })
}

export function dailyRecord(batch: BatchMetadata, channelId: number, input: IngestChannel, collectedAt: Date): Daily {
  return {
    channel_id: channelId,
    day: batch.day,
    followers_total: input.followers_total,
    views_total: input.views_total,
    views: input.views,
    long_video_minutes: input.long_video_minutes,
    shorts_views: input.shorts_views,
    likes: input.likes,
    login_expired: input.login_expired,
    warning: input.warning,
    source: batch.source,
    data_through: batch.data_through,
    collected_at: collectedAt,
  }
}
