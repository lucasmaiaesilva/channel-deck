import { z } from 'zod'

const daySchema = z.iso.date().refine((day) => !day.startsWith('0000-'), 'Year must be at least 0001')
const count = z.int().nonnegative()
const text = z.string().trim().min(1)
export const platformSchema = z.enum(['youtube', 'tiktok'])

export const batchSchema = z.object({
  day: daySchema,
  data_through: daySchema,
  source: text.max(120),
  channels: z.array(z.unknown()).min(1),
})

export const channelSchema = z.object({
  platform: platformSchema,
  handle: text.max(128).transform((value) => '@' + value.replace(/^@/, '').toLowerCase())
    .pipe(z.string().regex(/^@[\p{L}\p{N}_.-]+$/u)),
  external_id: text.max(256),
  followers_total: count,
  views_total: count,
  views: count,
  long_video_minutes: z.number().nonnegative().max(Number.MAX_SAFE_INTEGER),
  shorts_views: count,
  likes: count,
  login_expired: z.boolean().default(false),
  warning: text.max(500).nullable().default(null),
  goal_progress: z.array(z.object({
    goal_key: text,
    level: z.enum(['principal', 'intermediaria']).default('principal'),
    value: z.number().nonnegative().max(Number.MAX_SAFE_INTEGER),
    source: text.max(120),
  })).default([]),
  videos: z.array(z.object({
    external_id: text.max(256),
    published_day: daySchema,
    title: text.max(500).nullable().default(null),
    duration_seconds: count.max(2_147_483_647).nullable().default(null),
    public: z.boolean().default(true),
    views: count,
    likes: count,
  })).default([]),
}).partial({ handle: true, external_id: true })
  .refine((channel) => channel.handle !== undefined || channel.external_id !== undefined, {
    message: 'Provide a handle or external_id',
  })
  .refine((channel) => new Set(channel.goal_progress.map((goal) =>
    JSON.stringify([goal.level, goal.goal_key]))).size === channel.goal_progress.length, {
    path: ['goal_progress'], message: 'Duplicate goal requirement',
  })
  .refine((channel) => new Set(channel.videos.map((video) => video.external_id)).size === channel.videos.length, {
    path: ['videos'], message: 'Duplicate video external_id',
  })

export type IngestChannel = z.output<typeof channelSchema>
export type BatchMetadata = Omit<z.output<typeof batchSchema>, 'channels'>
