import { serve } from '@hono/node-server'
import pg from 'pg'
import { createApp } from './app.ts'
import { DemoRepository } from './repositories/demo.ts'
import { PostgresRepository } from './repositories/postgres.ts'

const demo = process.env.DEMO === '1'
const tokenHash = process.env.INGEST_TOKEN_SHA256 || undefined
const databaseUrl = process.env.DATABASE_URL
const port = Number(process.env.PORT ?? 3000)
if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('Invalid PORT')
if (!demo && (!databaseUrl || !tokenHash)) {
  throw new Error('DATABASE_URL and INGEST_TOKEN_SHA256 are required outside demo mode')
}

const pool = demo ? null : new pg.Pool({
  connectionString: databaseUrl,
  connectionTimeoutMillis: 5000,
  types: {
    getTypeParser: (oid, format) => oid === pg.types.builtins.DATE && format !== 'binary'
      ? (value: string) => value : pg.types.getTypeParser(oid, format),
  },
  options: '-c DateStyle=ISO,YMD',
})
pool?.on('error', () => console.error('Idle database connection failed'))
const now = new Date()
const repository = pool ? new PostgresRepository(pool) : new DemoRepository(now)
const app = createApp(repository, tokenHash, undefined, {
  staticRoot: './ui/dist',
  displayTz: process.env.DISPLAY_TZ,
  demo: demo ? { empty: new DemoRepository(now, 'empty'), late: new DemoRepository(now, 'late') } : undefined,
})
const server = serve({ fetch: app.fetch, port })
for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.once(signal, () => server.close(() => { void pool?.end() }))
}
