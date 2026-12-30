import { readdir, readFile } from 'node:fs/promises'
import { join } from 'node:path'
import pg from 'pg'

async function migrate() {
  const connectionString = process.env.DATABASE_URL
  if (!connectionString) throw new Error('DATABASE_URL is required')
  const directory = 'db/migrations'
  const files = (await readdir(directory)).filter((name) => /^\d{4}_[a-z0-9_]+\.sql$/.test(name)).sort()
  const pool = new pg.Pool({ connectionString, connectionTimeoutMillis: 5000 })
  try {
    const client = await pool.connect()
    try {
      await client.query('SELECT pg_advisory_lock(637520102)')
      const ledger = await client.query<{ name: string | null }>(
        "SELECT to_regclass('channel_deck.schema_migration')::text AS name")
      const applied = new Set(ledger.rows[0].name === null ? [] : (
        await client.query<{ version: string }>('SELECT version FROM channel_deck.schema_migration')
      ).rows.map((row) => row.version))
      for (const file of files) {
        if (applied.has(file)) continue
        const sql = await readFile(join(directory, file), 'utf8')
        await client.query('BEGIN')
        try {
          await client.query(sql)
          await client.query('INSERT INTO channel_deck.schema_migration (version) VALUES ($1)', [file])
          await client.query('COMMIT')
        } catch (error) {
          await client.query('ROLLBACK')
          throw error
        }
        console.log(`Applied ${file}`)
      }
    } finally {
      // Closing the session also releases its advisory lock after any error.
      client.release(true)
    }
  } finally {
    await pool.end()
  }
}

if (import.meta.main) {
  try {
    await migrate()
  } catch {
    console.error('Migration failed. Check the database connection, permissions and migration SQL.')
    process.exitCode = 1
  }
}
