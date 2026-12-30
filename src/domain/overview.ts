import { NO_POSTS_DAYS, PACE_DAYS, STALE_HOURS } from '../config.ts'
import { daysBetween, shiftDay, utcDay } from './dates.ts'
import { activeGoals, evaluateGoal } from './goals.ts'
import type { Channel, ChannelState, Daily, Snapshot, Video } from './model.ts'

export function isStale(lastSuccess: Date | undefined, now: Date) {
  return lastSuccess === undefined || now.getTime() - lastSuccess.getTime() > STALE_HOURS * 3_600_000
}

export function channelState(flags: {
  late: boolean
  needsYou: boolean
  goalMet: boolean
  noPosts: boolean
  growing: boolean
}): ChannelState {
  if (flags.late) return 'late'
  if (flags.needsYou) return 'needs_you'
  if (flags.goalMet) return 'goal_met'
  if (flags.noPosts) return 'no_posts'
  if (flags.growing) return 'growing'
  return 'flat'
}

function viewsPace(daily: Daily[], through: string) {
  const cutoff = shiftDay(through, -PACE_DAYS)
  const earliest = shiftDay(cutoff, -PACE_DAYS)
  let recent = 0
  let previous = 0
  for (const row of daily) {
    if (row.day > cutoff && row.day <= through) recent += row.views
    else if (row.day > earliest && row.day <= cutoff) previous += row.views
  }
  return {
    metric: 'views',
    window_days: PACE_DAYS,
    recent,
    previous,
    change_percent: previous === 0 ? (recent === 0 ? 0 : null) : (recent - previous) / previous * 100,
  }
}

function recentVideos(videos: Video[], activity: Snapshot['videoActivity'], through: string) {
  if (activity === undefined) return []
  const cutoff = shiftDay(through, -PACE_DAYS)
  const counts = new Map<string, number>()
  for (const entry of activity) {
    if (entry.day > cutoff && entry.day <= through) {
      counts.set(entry.external_id, (counts.get(entry.external_id) ?? 0) + entry.views)
    }
  }
  return videos.filter((video) => video.public && (counts.has(video.external_id) || video.published_day > cutoff))
    .map((video) => ({ ...video, views: counts.get(video.external_id) ?? null }))
    .sort((a, b) => (b.views ?? -1) - (a.views ?? -1) || b.published_day.localeCompare(a.published_day))
}

function channelSummary(snapshot: Snapshot, channel: Channel, now: Date, stale: boolean) {
  const today = utcDay(now)
  const daily = snapshot.daily.filter((entry) => entry.channel_id === channel.id && entry.day <= today)
    .sort((a, b) => a.day.localeCompare(b.day))
  const latest = daily.at(-1)
  const videos = snapshot.videos.filter((video) => video.channel_id === channel.id && video.published_day <= today)
  const lastPost = videos.reduce<string | null>((latest, video) =>
    video.public && (latest === null || video.published_day > latest) ? video.published_day : latest, null)
  const latestCollection = daily.reduce<Date | undefined>((latest, row) =>
    !latest || row.collected_at > latest ? row.collected_at : latest, undefined)
  const goals = activeGoals(snapshot.goals, channel.platform, today)
  const nextChange = snapshot.goals.filter((goal) => goal.platform === channel.platform &&
    goal.level === 'principal' && goal.valid_from > today)
    .sort((a, b) => a.valid_from.localeCompare(b.valid_from))[0]?.valid_from
  const history = {
    day: latest?.day ?? today,
    daily,
    videos,
    official: snapshot.official.filter((entry) => entry.channel_id === channel.id),
  }
  const principal = evaluateGoal(goals.filter((goal) => goal.level === 'principal'), history)
  const intermediate = evaluateGoal(goals.filter((goal) => goal.level === 'intermediaria'), history)
  const pace = viewsPace(daily, history.day)
  const goalMet = principal?.met ?? false
  const loginExpired = latest?.login_expired ?? false
  const warning = latest?.warning ?? null
  return {
    ...channel,
    state: channelState({
      late: stale || isStale(latestCollection, now),
      needsYou: loginExpired || warning !== null || goalMet,
      goalMet,
      noPosts: lastPost === null || daysBetween(lastPost, today) >= NO_POSTS_DAYS,
      growing: pace.recent > pace.previous,
    }),
    login_expired: loginExpired, warning,
    principal, intermediate, pace,
    next_goal: nextChange === undefined ? null : {
      day: nextChange,
      requirements: activeGoals(snapshot.goals, channel.platform, nextChange)
        .filter((goal) => goal.level === 'principal'),
    },
    latest_collection_at: latestCollection ?? null,
    daily_views: daily.filter((entry) => entry.day > shiftDay(history.day, -30))
      .map(({ day, views }) => ({ day, views })),
    recent_videos: recentVideos(videos, snapshot.videoActivity, history.day),
    latest_metrics: latest ?? null,
    last_post_day: lastPost,
    data_through: latest?.data_through ?? null,
    source: latest?.source ?? null,
  }
}

export function overview(snapshot: Snapshot, now: Date) {
  const last = snapshot.lastSuccess
  const stale = isStale(last?.finished_at, now)
  const channels = snapshot.channels.map((channel) => channelSummary(snapshot, channel, now, stale))
  return {
    stale,
    generated_at: now,
    data_through: last?.data_through ?? null,
    source: last?.source ?? null,
    last_success_at: last?.finished_at ?? null,
    summary: {
      channels: channels.length,
      late: channels.filter((channel) => channel.state === 'late').length,
      needs_you: channels.filter((channel) => channel.state === 'needs_you').length,
      goals_met: channels.filter((channel) => channel.principal?.met).length,
    },
    channels,
  }
}
