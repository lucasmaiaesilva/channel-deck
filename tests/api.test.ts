import { createHash, randomBytes } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import type { Pool } from 'pg'
import { newDb } from 'pg-mem'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createApp } from '../src/app.ts'
import { DemoRepository } from '../src/repositories/demo.ts'
import { PostgresRepository } from '../src/repositories/postgres.ts'

const token = randomBytes(32).toString('hex')
const hash = createHash('sha256').update(token).digest('hex')
const date = '2027-01-31'
const init = await readFile('db/migrations/0001_init.sql', 'utf8')
const seed = await readFile('db/migrations/0002_seed.sql', 'utf8')
// pg-mem lacks RLS, roles and PL/pgSQL. Run the tables, indexes and seed directly.
const tables = init.slice(0, init.indexOf('ALTER TABLE'))
const valid = {
  platform: 'youtube', handle: '@omanualmoderno', followers_total: 720,
  views_total: 4000, views: 300, long_video_minutes: 600, shorts_views: 200, likes: 100,
}
const sampleVideo = { external_id: 'video-one', published_day: date, views: 90, likes: 5 }

describe('SQL repository through the API', () => {
  let pool: Pool
  let app: ReturnType<typeof createApp>
  let now: Date

  beforeEach(() => {
    const db = newDb()
    db.public.none(tables)
    db.public.none(seed)
    pool = new (db.adapters.createPg().Pool)()
    now = new Date(date + 'T12:00:00Z')
    app = createApp(new PostgresRepository(pool), hash, () => now)
  })

  afterEach(async () => {
    await pool?.end()
  })

  function ingest(channels: unknown[] = [valid], day = date, dataThrough = day, authorization = `Bearer ${token}`) {
    return app.request('/api/v1/ingest', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: authorization },
      body: JSON.stringify({ day, data_through: dataThrough, source: 'collector', channels }),
    })
  }

  async function detail(id = 1) {
    const response = await app.request(`/api/v1/channels/${id}`)
    expect(response.status).toBe(200)
    return response.json()
  }

  it('upserts the channel, official progress, video and video day on replay', async () => {
    const first = {
      ...valid, external_id: 'external-one', videos: [sampleVideo],
      goal_progress: [{ goal_key: 'subscribers', value: 730, source: 'official studio' }],
    }
    expect((await ingest([first])).status).toBe(200)
    const { handle: _handle, ...byExternalId } = first
    expect(_handle).toBe(valid.handle)
    const response = await ingest([{ ...byExternalId, followers_total: 750,
      goal_progress: [{ ...first.goal_progress[0], value: 760 }],
      videos: [{ ...sampleVideo, views: 110 }] }])
    expect(response.status).toBe(200)
    expect((await pool.query('SELECT followers_total FROM channel_deck.channel_daily')).rows)
      .toEqual([{ followers_total: 750 }])
    expect((await pool.query('SELECT value FROM channel_deck.goal_progress')).rows).toEqual([{ value: 760 }])
    expect((await pool.query('SELECT views FROM channel_deck.video_daily')).rows).toEqual([{ views: 110 }])
    expect((await pool.query('SELECT id FROM channel_deck.video')).rowCount).toBe(1)
    expect((await pool.query('SELECT id FROM channel_deck.collect_run')).rowCount).toBe(2)
  })

  it.each([['2027-02-01', date], [date, '2027-02-01']])(
    'rejects a future batch date (%s / %s)', async (day, through) => {
      expect((await ingest([valid], day, through)).status).toBe(400)
      expect((await pool.query('SELECT id FROM channel_deck.collect_run')).rowCount).toBe(0)
    },
  )

  it('rejects invalid channels independently and records indexed errors', async () => {
    const response = await ingest([
      { ...valid, handle: '@unknown' },
      { ...valid, handle: '@DataRankedMemes', goal_progress: [{ goal_key: 'unknown', value: 1, source: 'official' }] },
      { ...valid, views: -1 },
      { ...valid, platform: 'tiktok' },
    ])
    expect(response.status).toBe(207)
    expect(await response.json()).toMatchObject({ results: [
      { index: 0, ok: false, handle: '@unknown' }, { index: 1, ok: false },
      { index: 2, ok: false }, { index: 3, ok: true },
    ] })
    expect((await pool.query('SELECT channel_id FROM channel_deck.channel_daily')).rows).toEqual([{ channel_id: 5 }])
    const run = (await pool.query('SELECT success_count, errors FROM channel_deck.collect_run')).rows[0]
    expect(run.success_count).toBe(1)
    expect(run.errors.map((error: { index: number }) => error.index)).toEqual([0, 1, 2])
  })

  it('answers 401 for missing or wrong bearer credentials before parsing', async () => {
    const missing = await app.request('/api/v1/ingest', { method: 'POST' })
    expect(missing.status).toBe(401)
    expect(missing.headers.get('WWW-Authenticate')).toBe('Bearer')
    expect((await ingest([valid], date, date, 'Bearer invalid')).status).toBe(401)
    expect((await pool.query('SELECT id FROM channel_deck.collect_run')).rowCount).toBe(0)
  })

  it('excludes Shorts from hours, uses official values and shows their source', async () => {
    const response = await ingest([{ ...valid, shorts_views: 200_000, videos: [sampleVideo],
      goal_progress: [{ goal_key: 'subscribers', value: 900, source: 'official studio' }] }])
    expect(response.status).toBe(200)
    const channel = await detail()
    expect(channel).toMatchObject({ state: 'growing', data_through: date, source: 'collector',
      pace: { recent: 300, previous: 0, change_percent: null },
      last_post_day: date, intermediate: { met: false } })
    expect(channel.principal).toMatchObject({ percent: 2, bottleneck: { key: 'shorts_views' } })
    expect(channel.principal.requirements).toEqual(expect.arrayContaining([
      expect.objectContaining({ key: 'subscribers', value: 900, source: 'official studio', official: true }),
      expect.objectContaining({ key: 'watch_hours', value: 10, source: 'collector', official: false }),
    ]))
    expect(channel.daily_views).toEqual([{ day: date, views: 300 }])
    expect(channel.recent_videos).toMatchObject([{ external_id: 'video-one', views: 90 }])
    expect(channel.intermediate.requirements).toEqual(expect.arrayContaining([
      expect.objectContaining({ key: 'public_uploads', value: 1, target: 3 }),
    ]))
  })

  it('switches the seeded YouTube thresholds on 2027-02-01', async () => {
    expect((await ingest()).status).toBe(200)
    expect((await detail()).principal.requirements).toEqual(expect.arrayContaining([
      expect.objectContaining({ key: 'watch_hours', target: 4000 }),
      expect.objectContaining({ key: 'shorts_views', target: 10_000_000 }),
    ]))
    now = new Date('2027-02-01T00:00:00Z')
    expect((await detail()).principal.requirements).toEqual(expect.arrayContaining([
      expect.objectContaining({ key: 'watch_hours', target: 8000 }),
      expect.objectContaining({ key: 'shorts_views', target: 20_000_000 }),
      expect.objectContaining({ key: 'subscribers', target: 1000 }),
    ]))
  })

  it('flags late just after 36 hours and ignores failed runs for freshness', async () => {
    expect((await ingest([{ ...valid, login_expired: true }])).status).toBe(200)
    now = new Date('2027-02-02T00:00:00Z')
    expect(await (await app.request('/api/v1/overview')).json()).toMatchObject({ stale: false })
    expect((await detail()).state).toBe('needs_you')
    now = new Date(now.getTime() + 1)
    expect((await ingest([{ ...valid, handle: '@missing' }])).status).toBe(207)
    const result = await (await app.request('/api/v1/overview')).json()
    expect(result).toMatchObject({ stale: true, data_through: date, source: 'collector',
      summary: { channels: 6, late: 6 } })
    expect((await detail()).state).toBe('late')
  })

  it('flags a reached goal for action in the UI', async () => {
    expect((await ingest([{ ...valid, followers_total: 1000, shorts_views: 10_000_000 }])).status).toBe(200)
    expect(await detail()).toMatchObject({ state: 'needs_you', principal: { met: true, percent: 100 } })
  })

  it('lists the ten most recent collection attempts, including failures', async () => {
    for (let index = 0; index < 11; index++) {
      now = new Date(now.getTime() + 1000)
      const response = await ingest(index === 10 ? [{ ...valid, handle: '@missing' }] : [valid])
      expect(response.status).toBe(index === 10 ? 207 : 200)
    }
    const response = await app.request('/api/v1/runs')
    expect(response.status).toBe(200)
    const { runs } = await response.json()
    expect(runs).toHaveLength(10)
    expect(runs[0]).toMatchObject({ finished_at: now.toISOString(), success_count: 0, error_count: 1 })
    expect(runs[0]).not.toHaveProperty('errors')
    expect(runs[9]).toMatchObject({ finished_at: new Date(now.getTime() - 9000).toISOString(), success_count: 1 })
  })
})

it('serves the demo and health route in memory with security headers', async () => {
  const now = new Date(date + 'T12:00:00Z')
  const app = createApp(new DemoRepository(now), undefined, () => now)
  const health = await app.request('/healthz')
  expect(health.status).toBe(200)
  expect(await health.text()).toBe('ok\n')
  expect(health.headers.get('Content-Security-Policy')).toContain("default-src 'none'")
  expect(health.headers.get('Content-Security-Policy')).toContain("font-src 'self'")
  expect(health.headers.get('Content-Security-Policy')).not.toMatch(/https?:|unsafe-inline/)
  expect(health.headers.get('X-Content-Type-Options')).toBe('nosniff')
  const overview = await app.request('/api/v1/overview')
  expect(overview.headers.get('Cache-Control')).toBe('no-store')
  expect(await overview.json()).toMatchObject({ stale: false, source: 'agente demo', summary: { channels: 6 } })
  expect((await app.request('/api/v1/channels/999')).status).toBe(404)
})
