import { PACE_DAYS } from '../config.ts'
import { daysBetween, shiftDay } from './dates.ts'
import type { Daily, Goal, OfficialProgress, Platform, Video } from './model.ts'

export function activeGoals(goals: Goal[], platform: Platform, day: string) {
  return goals.filter((goal) => goal.platform === platform && goal.valid_from <= day &&
    (goal.valid_until === null || goal.valid_until >= day))
}

interface History {
  daily: Daily[]
  videos: Video[]
  official: OfficialProgress[]
  day: string
}

function activityOnDays(goal: Goal, history: History): Map<string, number> {
  const activity = new Map<string, number>()
  if (goal.metric === 'public_uploads') {
    for (const video of history.videos) {
      if (video.public) {
        activity.set(video.published_day, (activity.get(video.published_day) ?? 0) + 1)
      }
    }
  } else {
    for (const entry of history.daily) {
      const value = goal.metric === 'long_video_hours' ? entry.long_video_minutes / 60
        : goal.metric === 'shorts_views' ? entry.shorts_views : entry.views
      activity.set(entry.day, value)
    }
  }
  return activity
}

function totalBetween(activity: Map<string, number>, after: string, through: string) {
  let total = 0
  for (const [day, value] of activity) {
    if (day > after && day <= through) total += value
  }
  return total
}

function rollingProjection(
  goal: Goal, day: string, activity: Map<string, number>, adjustment: number,
  value: number, pace: number, windowDays: number,
) {
  const validityDays = goal.valid_until === null ? Infinity : Math.max(0, daysBetween(day, goal.valid_until))
  const deadlineDays = Math.min(PACE_DAYS, windowDays, validityDays)
  const retained = (days: number) => totalBetween(activity, shiftDay(day, days - windowDays), day) +
    adjustment * (1 - days / windowDays)
  let projectedDay = null
  if (value >= goal.target) {
    projectedDay = day
  } else {
    for (let days = 1; days <= Math.min(windowDays, validityDays); days++) {
      if (retained(days) + pace * days >= goal.target) {
        projectedDay = shiftDay(day, days)
        break
      }
    }
  }
  return {
    projected_day: projectedDay,
    required_per_day: value >= goal.target ? 0
      : deadlineDays === 0 ? null : Math.max(0, goal.target - retained(deadlineDays)) / deadlineDays,
    required_by: deadlineDays === 0 ? null : shiftDay(day, deadlineDays),
  }
}

function followerProjection(goal: Goal, history: History, value: number) {
  const cutoff = shiftDay(history.day, -PACE_DAYS)
  const latest = history.daily.at(-1)
  const starting = history.daily.findLast((entry) => entry.day <= cutoff) ?? history.daily[0]
  const observedDays = latest && starting ? daysBetween(starting.day, latest.day) : 0
  const pace = latest && starting && observedDays > 0
    ? (latest.followers_total - starting.followers_total) / observedDays : 0
  const validDays = goal.valid_until === null ? Infinity : Math.max(0, daysBetween(history.day, goal.valid_until))
  const deadlineDays = Math.min(PACE_DAYS, validDays)
  const remaining = Math.max(0, goal.target - value)
  const days = remaining === 0 ? 0 : pace > 0 ? Math.ceil(remaining / pace) : Infinity
  return {
    observed_per_day: pace,
    projected_day: Number.isSafeInteger(days) && days <= validDays &&
      days <= daysBetween(history.day, '9999-12-31') ? shiftDay(history.day, days) : null,
    required_per_day: remaining === 0 ? 0 : deadlineDays === 0 ? null : remaining / deadlineDays,
    required_by: deadlineDays === 0 ? null : shiftDay(history.day, deadlineDays),
  }
}

function evaluateRequirement(goal: Goal, history: History) {
  const official = history.official.find((entry) => entry.goal_id === goal.id && entry.day === history.day)
  const activity = goal.window_days === null ? new Map<string, number>() : activityOnDays(goal, history)
  const calculated = goal.window_days === null ? history.daily.at(-1)?.followers_total ?? 0
    : totalBetween(activity, shiftDay(history.day, -goal.window_days), history.day)
  const value = official?.value ?? calculated
  const pace = totalBetween(activity, shiftDay(history.day, -PACE_DAYS), history.day) / PACE_DAYS
  const projection = goal.window_days === null ? followerProjection(goal, history, value) : {
    observed_per_day: pace,
    ...rollingProjection(goal, history.day, activity, value - calculated, value, pace, goal.window_days),
  }
  return {
    ...goal, value, source: official?.source ?? history.daily.at(-1)?.source ?? null,
    official: official !== undefined, percent: value / goal.target * 100, ...projection,
  }
}

export function evaluateGoal(goals: Goal[], history: History) {
  if (goals.length === 0) return null

  const requirements = goals.map((goal) => evaluateRequirement(goal, history))
  const groups = new Map<string, (typeof requirements)[number]>()
  const mandatory = requirements.filter((requirement) => {
    if (requirement.alternative_group === null) return true
    const current = groups.get(requirement.alternative_group)
    if (current === undefined || requirement.percent > current.percent) {
      groups.set(requirement.alternative_group, requirement)
    }
    return false
  })
  const bottleneck = [...mandatory, ...groups.values()].reduce((lowest, entry) =>
    entry.percent < lowest.percent ? entry : lowest)
  return {
    percent: Math.min(100, bottleneck.percent),
    met: bottleneck.percent >= 100,
    bottleneck: { key: bottleneck.key, alternative_group: bottleneck.alternative_group },
    requirements,
  }
}
