import { shiftDay, utcDay } from '../domain/dates.ts'
import type { Channel, Daily, Goal, Platform, Video, VideoDaily } from '../domain/model.ts'
import type { CollectRun } from './repository.ts'

export type DemoScenario = 'empty' | 'late'

const channels: (Channel & { followers: number; dailyViews: number; pattern: string; postAge: number })[] = [
  { id: 1, name: 'Manual Moderno', handle: '@omanualmoderno', platform: 'youtube', external_id: null, active: true,
    robot_look: 6113, followers: 640, dailyViews: 17500, pattern: 'growing', postAge: 1 },
  { id: 2, name: 'Memes em Dados', handle: '@memesemdados', platform: 'youtube', external_id: null, active: true,
    robot_look: 6184, followers: 820, dailyViews: 7600, pattern: 'flat', postAge: 3 },
  { id: 3, name: 'Jogos em Dados', handle: '@jogosemdados', platform: 'youtube', external_id: null, active: true,
    robot_look: 2099, followers: 415, dailyViews: 2550, pattern: 'no_posts', postAge: 12 },
  { id: 4, name: 'Estúdio Quadro', handle: '@estudioquadro', platform: 'youtube', external_id: null, active: true,
    robot_look: 4305, followers: 470, dailyViews: 1100, pattern: 'growing', postAge: 2 },
  { id: 5, name: 'Manual em Shorts', handle: '@manualcurto', platform: 'tiktok', external_id: null, active: true,
    robot_look: 3962, followers: 1840, dailyViews: 12400, pattern: 'needs_you', postAge: 2 },
  { id: 6, name: 'Dados em Cena', handle: '@dadosemcena', platform: 'tiktok', external_id: null, active: true,
    robot_look: 6618, followers: 1329, dailyViews: 4700, pattern: 'flat', postAge: 4 },
]

function demoGoals(): Goal[] {
  const goals: Goal[] = []
  const add = (platform: Platform, key: string, metric: Goal['metric'], target: number,
    window_days: number | null, options: Partial<Goal> = {}) => {
    goals.push({ id: goals.length + 1, platform, key, metric, target, window_days, alternative_group: null,
      level: 'principal', valid_from: '1970-01-01', valid_until: null, note: null, ...options })
  }
  add('youtube', 'subscribers', 'followers', 1000, null)
  for (const [from, until, hours, shorts] of [
    ['1970-01-01', '2027-01-31', 4000, 10_000_000], ['2027-02-01', null, 8000, 20_000_000],
  ] as const) {
    const validity = { valid_from: from, valid_until: until, alternative_group: 'watch' }
    add('youtube', 'watch_hours', 'long_video_hours', hours, 365, validity)
    add('youtube', 'shorts_views', 'shorts_views', shorts, 90, validity)
  }
  const intermediate = { level: 'intermediaria' } as const
  add('youtube', 'subscribers', 'followers', 500, null, intermediate)
  add('youtube', 'public_uploads', 'public_uploads', 3, 90, intermediate)
  add('youtube', 'watch_hours', 'long_video_hours', 3000, 365, { ...intermediate, alternative_group: 'watch' })
  add('youtube', 'shorts_views', 'shorts_views', 3_000_000, 90, { ...intermediate, alternative_group: 'watch' })
  add('tiktok', 'creator_rewards_followers', 'followers', 10000, null, { note: 'vídeo com menos de 1 min não paga' })
  add('tiktok', 'creator_rewards_views', 'views', 100000, 30)
  return goals
}

export function demoData(now: Date, scenario?: DemoScenario) {
  const daily: Daily[] = []
  const videos: (Video & { id: number })[] = []
  const videoDaily: VideoDaily[] = []
  const runs: CollectRun[] = []
  const source = 'agente demo'
  const last = scenario === 'late' ? new Date(now.getTime() - 42 * 3_600_000) : now
  const today = utcDay(last)
  if (scenario !== 'empty') {
    for (const { id, followers, dailyViews, pattern, postAge } of channels) {
      for (let age = 55; age >= 0; age--) {
        const day = shiftDay(today, -age)
        const factor = age < 28 && pattern === 'growing' ? 1.4 : age < 28 && pattern === 'flat' ? .96 : 1
        const views = Math.round(dailyViews * factor * (0.7 + ((age * 7 + id * 11) % 13) / 20))
        daily.push({ channel_id: id, day, followers_total: followers - age * 2, views_total: dailyViews * (85 - age),
          views, long_video_minutes: views / 9, shorts_views: Math.round(views * .62), likes: Math.round(views / 31),
          login_expired: id === 5, warning: null, source, data_through: day,
          collected_at: new Date(last.getTime() - age * 86_400_000) })
      }
      for (const [index, title] of ['o que os números contam', 'três ideias em um minuto', 'por trás dos gráficos'].entries()) {
        const idVideo = id * 10 + index
        const offset = postAge + index * 6
        videos.push({ id: idVideo, channel_id: id, title, external_id: 'demo-' + idVideo,
          published_day: shiftDay(today, -offset), duration_seconds: 84 + index * 33, public: true })
        for (let age = offset; age >= 0; age--) {
          const views = Math.round(dailyViews / (12 + age + index * 3))
          videoDaily.push({ video_id: idVideo, day: shiftDay(today, -age), views, likes: Math.round(views / 20), source })
        }
      }
    }
    for (let index = 0; index < 5; index++) {
      const finished_at = new Date(last.getTime() - index * 8 * 3_600_000)
      runs.push({ source, finished_at, started_at: new Date(finished_at.getTime() - 6000),
        data_through: utcDay(finished_at), success_count: channels.length, errors: [] })
    }
    if (scenario === 'late') {
      runs.push({ source, data_through: today, started_at: new Date(now.getTime() - 3_600_000 - 8000),
        finished_at: new Date(now.getTime() - 3_600_000), success_count: 0,
        errors: [{ ok: false, index: 0, error: 'coleta indisponível' }] })
    }
  }
  return {
    channels: channels.map(({ id, platform, handle, name, active, robot_look, external_id }) =>
      ({ id, platform, handle, name, active, robot_look, external_id })),
    goals: demoGoals(), daily, videos, videoDaily, runs,
  }
}
