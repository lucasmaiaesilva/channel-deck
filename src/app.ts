import { createHash, timingSafeEqual } from 'node:crypto'
import { Hono } from 'hono'
import { secureHeaders } from 'hono/secure-headers'
import { utcDay } from './domain/dates.ts'
import type { IngestResult } from './domain/model.ts'
import { overview } from './domain/overview.ts'
import { batchSchema, channelSchema } from './ingest-schema.ts'
import { ChannelInputError } from './repositories/repository.ts'
import type { Repository } from './repositories/repository.ts'

export function createApp(repository: Repository, tokenHash?: string, clock = () => new Date()) {
  if (tokenHash !== undefined && !/^[a-f0-9]{64}$/i.test(tokenHash)) {
    throw new Error('INGEST_TOKEN_SHA256 must be a SHA-256 hex digest')
  }
  const expected = tokenHash === undefined ? null : Buffer.from(tokenHash, 'hex')
  const app = new Hono()
  app.use('*', secureHeaders({
    contentSecurityPolicy: { defaultSrc: ["'none'"], frameAncestors: ["'none'"], baseUri: ["'none'"], formAction: ["'none'"] },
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
  app.get('/api/v1/overview', async (context) => context.json(overview(await repository.snapshot(), clock())))
  app.get('/api/v1/channels/:id', async (context) => {
    const id = context.req.param('id')
    if (!/^[1-9]\d*$/.test(id) || Number(id) > 2_147_483_647) {
      return context.json({ error: 'Channel not found' }, 404)
    }
    const result = overview(await repository.snapshot(Number(id)), clock())
    const channel = result.channels[0]
    return channel ? context.json({ ...channel, stale: result.stale }) : context.json({ error: 'Channel not found' }, 404)
  })
  return app
}
