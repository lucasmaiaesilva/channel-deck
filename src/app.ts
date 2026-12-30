import { createHash, timingSafeEqual } from 'node:crypto'
import { serveStatic } from '@hono/node-server/serve-static'
import { Hono } from 'hono'
import { secureHeaders } from 'hono/secure-headers'
import { DEFAULT_DISPLAY_TZ } from './config.ts'
import { utcDay } from './domain/dates.ts'
import type { IngestResult } from './domain/model.ts'
import { overview } from './domain/overview.ts'
import { batchSchema, channelSchema } from './ingest-schema.ts'
import { ChannelInputError } from './repositories/repository.ts'
import type { Repository } from './repositories/repository.ts'

interface AppOptions {
  staticRoot?: string
  displayTz?: string
  demo?: { empty: Repository; late: Repository }
}

export function createApp(repository: Repository, tokenHash?: string, clock = () => new Date(), options: AppOptions = {}) {
  if (tokenHash !== undefined && !/^[a-f0-9]{64}$/i.test(tokenHash)) {
    throw new Error('INGEST_TOKEN_SHA256 must be a SHA-256 hex digest')
  }
  const displayTz = options.displayTz || DEFAULT_DISPLAY_TZ
  try {
    new Intl.DateTimeFormat('pt-BR', { timeZone: displayTz })
  } catch {
    throw new Error('Invalid DISPLAY_TZ')
  }
  const expected = tokenHash === undefined ? null : Buffer.from(tokenHash, 'hex')
  const app = new Hono()
  app.use('*', secureHeaders({
    contentSecurityPolicy: {
      defaultSrc: ["'none'"], scriptSrc: ["'self'"], styleSrc: ["'self'"], fontSrc: ["'self'"],
      imgSrc: ["'self'"], connectSrc: ["'self'"], frameAncestors: ["'none'"], baseUri: ["'none'"],
      formAction: ["'none'"],
    },
    referrerPolicy: 'no-referrer',
  }))
  app.use('/api/*', async (context, next) => {
    context.header('Cache-Control', 'no-store')
    await next()
  })
  app.onError((error, context) => {
    console.error('Request failed', { type: error.name })
    return context.json({ error: 'Internal server error' }, 500)
  })
  app.get('/healthz', (context) => context.text('ok\n'))
  app.post('/api/v1/ingest', async (context) => {
    const token = /^Bearer ([^\s]+)$/i.exec(context.req.header('Authorization') ?? '')?.[1]
    if (!token || expected === null || !timingSafeEqual(createHash('sha256').update(token).digest(), expected)) {
      context.header('WWW-Authenticate', 'Bearer')
      return context.json({ error: 'Unauthorized' }, 401)
    }
    const body = batchSchema.safeParse(await context.req.json().catch(() => undefined))
    if (!body.success) return context.json({ error: 'Invalid batch' }, 400)
    const { channels, ...batch } = body.data
    const startedAt = clock()
    const today = utcDay(startedAt)
    if (batch.day > today || batch.data_through > today) {
      return context.json({ error: 'Batch dates cannot be in the future' }, 400)
    }

    const results: IngestResult[] = []
    for (const [index, raw] of channels.entries()) {
      const channel = channelSchema.safeParse(raw)
      if (!channel.success) {
        results.push({ index, ok: false, error: 'Invalid channel payload' })
        continue
      }
      const input = channel.data
      const identifiers = { platform: input.platform, handle: input.handle, external_id: input.external_id }
      try {
        if (input.videos.some((video) => video.published_day > batch.day)) {
          throw new ChannelInputError('Video publication cannot be after the batch day')
        }
        const channelId = await repository.ingestChannel(batch, input, startedAt)
        results.push({ index, ok: true, channel_id: channelId })
      } catch (error) {
        if (!(error instanceof ChannelInputError)) console.error('Channel ingest failed')
        results.push({ index, ok: false, ...identifiers,
          error: error instanceof ChannelInputError ? error.message : 'Channel write failed' })
      }
    }
    const errors = results.filter((result) => !result.ok)
    await repository.recordRun({
      started_at: startedAt, finished_at: clock(), data_through: batch.data_through, source: batch.source,
      success_count: results.length - errors.length, errors,
    })
    return context.json({ results }, errors.length === 0 ? 200 : 207)
  })
  function readRepository(scenario: string | undefined) {
    return options.demo && (scenario === 'empty' || scenario === 'late') ? options.demo[scenario] : repository
  }

  app.get('/api/v1/overview', async (context) => {
    const result = overview(await readRepository(context.req.query('demo')).snapshot(), clock())
    return context.json({ ...result, display_tz: displayTz, ingest_configured: expected !== null, demo: options.demo !== undefined })
  })
  app.get('/api/v1/runs', async (context) => {
    const runs = await readRepository(context.req.query('demo')).recentRuns()
    return context.json({ runs: runs.map(({ errors, ...run }) => ({ ...run, error_count: errors.length })) })
  })
  app.get('/api/v1/channels/:id', async (context) => {
    const id = context.req.param('id')
    if (!/^[1-9]\d*$/.test(id) || Number(id) > 2_147_483_647) {
      return context.json({ error: 'Channel not found' }, 404)
    }
    const result = overview(await readRepository(context.req.query('demo')).snapshot(Number(id)), clock())
    const channel = result.channels[0]
    return channel ? context.json({ ...channel, stale: result.stale, display_tz: displayTz })
      : context.json({ error: 'Channel not found' }, 404)
  })
  if (options.staticRoot) {
    const page = serveStatic({ root: options.staticRoot, path: 'index.html' })
    app.get('/', page)
    app.get('/canal/:id', page)
    app.get('/assets/*', serveStatic({ root: options.staticRoot }))
  }
  return app
}
