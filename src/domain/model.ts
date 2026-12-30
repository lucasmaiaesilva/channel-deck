export type Platform = 'youtube' | 'tiktok'
export type ChannelState = 'late' | 'needs_you' | 'goal_met' | 'no_posts' | 'growing' | 'flat'
export type GoalLevel = 'principal' | 'intermediaria'
export type Metric = 'followers' | 'long_video_hours' | 'shorts_views' | 'public_uploads' | 'views'

export interface Channel {
  id: number
  platform: Platform
  external_id: string | null
  handle: string
  name: string
  active: boolean
  robot_look: number
}

export interface Daily {
  channel_id: number
  day: string
  followers_total: number
  views_total: number
  views: number
  long_video_minutes: number
  shorts_views: number
  likes: number
  login_expired: boolean
  warning: string | null
  source: string
  data_through: string
  collected_at: Date
}

export interface Goal {
  id: number
  platform: Platform
  key: string
  metric: Metric
  target: number
  window_days: number | null
  alternative_group: string | null
  level: GoalLevel
  valid_from: string
  valid_until: string | null
  note: string | null
}

export interface OfficialProgress {
  channel_id: number
  goal_id: number
  day: string
  value: number
  source: string
}

export interface Video {
  channel_id: number
  external_id: string
  published_day: string
  title: string | null
  duration_seconds: number | null
  public: boolean
}

export interface VideoDaily {
  video_id: number
  day: string
  views: number
  likes: number
  source: string
}

export interface VideoActivity {
  external_id: string
  day: string
  views: number
}

export interface SuccessfulRun {
  finished_at: Date
  data_through: string
  source: string
}

export interface Snapshot {
  channels: Channel[]
  daily: Daily[]
  goals: Goal[]
  official: OfficialProgress[]
  videos: Video[]
  videoActivity?: VideoActivity[]
  lastSuccess: SuccessfulRun | null
}

export type IngestResult =
  | { index: number; ok: true; channel_id: number }
  | { index: number; ok: false; error: string; platform?: Platform; handle?: string; external_id?: string }
