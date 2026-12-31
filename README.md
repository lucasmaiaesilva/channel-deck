# Channel Deck

Channel Deck collects daily YouTube and TikTok metrics and summarizes channel activity and monetization goals.

## Run locally

Use Node.js 24 and npm. Run `npm ci`, `npm run build`, then `DEMO=1 npm start` for six synthetic channels. The server listens on port 3000 by default. Open `/` for the overview or `/canal/1` for a channel. Add `?demo=empty` or `?demo=late` to preview the empty or stale state. These query options are available only in demo mode. Demo writes are enabled only when an ingest token hash is configured.

The robot's random button changes its appearance for the current page session. The UI and its fonts are served from the same origin as the API.

Set `DISPLAY_TZ` to an IANA time zone to display collection times. The default is `America/Sao_Paulo`. Collection dates and calculations use UTC.

For PostgreSQL, run the application with the `channel_deck_app` role and set `INGEST_TOKEN_SHA256` to the hex SHA-256 digest of a high-entropy ingest token. See [.env.example](.env.example) for configuration keys.

## Deploy

Create a Dokploy Compose service with the Git provider, the `master` branch and `docker-compose.yml`. Ensure the external `supabase-apps` network exists and set `BIND_IP`, `HOST_PORT` and optionally `DISPLAY_TZ` in Dokploy. The app listens on port 8080 in the container.

On the server, create `/etc/dokploy/secrets/channel-deck.env` with the app role's `DATABASE_URL` and `INGEST_TOKEN_SHA256`. Apply the migrations with the schema-owning role before the first deploy.

Use the GitHub deploy workflow as the deploy trigger. Disable direct Git-triggered auto-deploy in Dokploy if enabled. Set the repository variables `TS_OAUTH_CLIENT_ID` and `TS_AUDIENCE` and the secret `DOKPLOY_WEBHOOK_URL`. The workflow runs CI before requesting a deploy.

## Apply migrations

Provision `channel_deck_app` first. From the project root, set `DATABASE_URL` for the schema-owning role and choose either method:

- Run `npm run migrate`. It skips recorded files and commits each new migration and its `schema_migration` entry together.
- On a fresh database, apply both files in order with `psql`. The SQL and both ledger entries commit in one transaction.

```sh
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 --single-transaction \
  -f db/migrations/0001_init.sql \
  -f db/migrations/0002_seed.sql \
  -c "INSERT INTO channel_deck.schema_migration (version) VALUES ('0001_init.sql'), ('0002_seed.sql');"
```

## API

- `GET /healthz` reports process liveness.
- `GET /api/v1/overview` returns active channels and a collection summary.
- `GET /api/v1/channels/<id>` returns one active channel by numeric ID.
- `GET /api/v1/runs` returns up to ten recent collection attempts, newest first.
- `POST /api/v1/ingest` accepts a bearer token and JSON. Send `day` and `data_through` as UTC calendar dates, a `source`, and a `channels` array. For each channel send `platform`, `handle` or `external_id`, and `followers_total`, `views_total`, `views`, `long_video_minutes`, `shorts_views`, and `likes`. Both identifiers on a known handle can bind its external ID. Optional fields are `login_expired` and `warning`.
- Optional `goal_progress` entries carry `goal_key`, `value`, `source`, and `level` (defaults to `principal`). Optional `videos` entries carry `external_id`, `published_day`, `views`, `likes`, and optionally `title`, `duration_seconds`, and `public` (defaults to true). Each list upserts its supplied entries. A batch with channel failures returns HTTP 207 and a result for each input index. A collection counts as successful for overview freshness when at least one channel is written. Each channel also tracks its own freshness. The freshness threshold is 36 hours.

Goal definitions are selected for the current UTC date. Values and daily view comparisons use each channel's latest metric day. Missing activity days count as zero. View growth is null when views rose from zero. Forecasts use observed pace, account for rolling activity aging out, and spread any difference between official and calculated rolling totals evenly over the window. The required daily pace targets the next 28 days, shortened to the goal window or validity end as applicable. A reached main goal raises `needs_you` and sets `principal.met`.

Run `npm test`, `npm run typecheck`, `npm run lint`, and `npm run build` to verify changes. Tests use pg-mem, pure domain functions and Testing Library.
