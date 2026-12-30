import { describe, expect, it } from 'vitest'
import { evaluateGoal } from '../src/domain/goals.ts'
import type { Daily, Goal } from '../src/domain/model.ts'
import { channelState, overview } from '../src/domain/overview.ts'

const day = '2027-01-31'
const now = new Date(day + 'T12:00:00Z')
const base: Daily = { channel_id: 1, day, followers_total: 600, views_total: 3000, views: 20,
  long_video_minutes: 600, shorts_views: 300, likes: 20, login_expired: false, warning: null,
  source: 'daily', data_through: day, collected_at: now }

function goal(id: number, metric: Goal['metric'], target: number, windowDays: number | null,
  group: string | null = null): Goal {
  return { id, key: metric, metric, target, window_days: windowDays, platform: 'youtube', alternative_group: group,
    level: 'principal', valid_from: '2020-01-01', valid_until: null, note: null }
}

describe('state priority', () => {
  const flags = { late: true, needsYou: true, goalMet: true, noPosts: true, growing: true }
  it.each([
    ['late', flags],
    ['needs_you', { ...flags, late: false }],
    ['goal_met', { ...flags, late: false, needsYou: false }],
    ['no_posts', { ...flags, late: false, needsYou: false, goalMet: false }],
    ['growing', { ...flags, late: false, needsYou: false, goalMet: false, noPosts: false }],
    ['flat', { late: false, needsYou: false, goalMet: false, noPosts: false, growing: false }],
  ] as const)('returns %s', (state, input) => {
    expect(channelState(input)).toBe(state)
  })
})

it('uses the smaller AND requirement and the bigger OR alternative', () => {
  const result = evaluateGoal([
    goal(1, 'followers', 1000, null),
    goal(2, 'long_video_hours', 100, 365, 'watch'),
    goal(3, 'shorts_views', 500, 90, 'watch'),
  ], { day, daily: [base], videos: [], official: [] })
  expect(result).toMatchObject({ percent: 60, met: false, bottleneck: { key: 'followers' },
    requirements: [{ value: 600 }, { value: 10 }, { value: 300 }] })
})

it('respects official zero on the observation day and ignores older official values', () => {
  const result = evaluateGoal([goal(1, 'followers', 1000, null)], {
    day, daily: [base], videos: [],
    official: [
      { channel_id: 1, goal_id: 1, day: '2027-01-30', value: 500, source: 'previous' },
      { channel_id: 1, goal_id: 1, day, value: 0, source: 'official' },
    ],
  })
  expect(result?.requirements[0]).toMatchObject({ value: 0, source: 'official', official: true })
})

it('accounts for rolling activity expiring in the required pace and forecast', () => {
  const result = evaluateGoal([goal(1, 'views', 30, 2)], { day,
    daily: [{ ...base, day: '2027-01-30', views: 25 }, { ...base, views: 0 }], videos: [], official: [] })
  expect(result?.requirements[0]).toMatchObject({ value: 25, required_per_day: 15,
    required_by: '2027-02-02', projected_day: null })
})

it('computes follower forecast from the observed daily net change', () => {
  const result = evaluateGoal([goal(1, 'followers', 1000, null)], { day,
    daily: [{ ...base, day: '2027-01-03', followers_total: 320 }, base], videos: [], official: [] })
  expect(result?.requirements[0]).toMatchObject({ observed_per_day: 10,
    projected_day: '2027-03-12', required_by: '2027-02-28', required_per_day: 400 / 28 })
})

it('compares two inclusive 28-day buckets and applies the seven-day posting threshold', () => {
  const result = overview({
    channels: [{ id: 1, handle: '@demo', name: 'Demo', platform: 'youtube', active: true,
      external_id: null, robot_look: 0 }],
    daily: [base, { ...base, day: '2027-01-04', views: 10 }, { ...base, day: '2027-01-03', views: 20 },
      { ...base, day: '2027-01-02', views: 10 }, { ...base, day: '2026-12-06', views: 1000 }],
    videos: [{ channel_id: 1, external_id: 'video', title: null, duration_seconds: null,
      published_day: '2027-01-24', public: true }],
    lastSuccess: { finished_at: now, source: 'daily', data_through: day },
    official: [], goals: [],
  }, now)
  expect(result.channels[0]).toMatchObject({ state: 'no_posts',
    pace: { recent: 30, previous: 30, change_percent: 0 } })
})
