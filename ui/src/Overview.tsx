import type { MouseEvent } from 'react'
import { shiftDay } from '../../src/domain/dates.ts'
import { Sprite } from './Sprite.tsx'
import type { Channel, Overview, Run } from './data.ts'
import { collectedAt, compact, elapsed, percent, shortDay } from './format.ts'
import { goalRule, requirementLabel, requirementProgress, requirementTitle, states, visual } from './visual.ts'

export type Navigate = (event: MouseEvent<HTMLAnchorElement>, url: string) => void

export function Meter({ value, label, valueText, max = 100 }: {
  value: number; label: string; valueText?: string; max?: number
}) {
  return <progress aria-label={label} aria-valuetext={valueText} value={Math.max(0, Math.min(max, value))} max={max} />
}

function Card({ channel, look, now, selected, search, navigate }: {
  channel: Channel; look: number; now: string; selected: boolean; search: string; navigate: Navigate
}) {
  const { state, act, tag, status } = visual(channel, now)
  const goal = state === 'empty' ? null : channel.principal
  const bottleneck = goal?.requirements.find((entry) => entry.key === goal.bottleneck.key)
  const href = `/canal/${channel.id}${search}`
  const descriptionId = `card-description-${channel.id}`
  return (
    <a className={`card${selected ? ' selected' : ''}`} data-state={state}
      href={href} onClick={(event) => navigate(event, href)} aria-current={selected ? 'page' : undefined}
      aria-label={channel.name} aria-describedby={descriptionId}>
      <span className="scan" aria-hidden="true" />
      <span className="card-top">
        <Sprite look={look} act={act} className="card-sprite" />
        {tag && <span className="tag" aria-hidden="true">{tag}</span>}
      </span>
      <span className="card-identity">
        <strong className="name">{channel.name}</strong>
        <strong className="metadata" data-origin={channel.platform}>{channel.platform}</strong>
        <span className="metadata handle" title={channel.handle}>{channel.handle}</span>
      </span>
      <span className="card-description" id={descriptionId}>
        <span className="status">{status}</span>
        <span className="label">meta {percent(goal?.percent ?? null)}
          {bottleneck && goal && !goal.met && ` · falta ${requirementLabel(bottleneck.metric, channel.platform)}`}
        </span>
      </span>
      <Meter label="progresso da meta principal" value={goal?.percent ?? 0}
        valueText={goal ? `meta em ${percent(goal.percent)}` : 'meta sem dados'} />
    </a>
  )
}

function Empty({ data }: { data: Overview }) {
  return (
    <section className="empty-panel" aria-labelledby="empty-heading">
      <Sprite look={6113} act="think" className="empty-sprite" />
      <div>
        <h2 id="empty-heading">sem dados ainda</h2>
        <p>o painel enche quando o agente gravar a primeira coleta.</p>
        <ul className="checklist">
          <li>[ok] {data.channels.length} canais cadastrados</li>
          <li>{data.ingest_configured ? '[ok]' : '[  ]'} token de ingestão</li>
          <li>[  ] primeira coleta</li>
        </ul>
      </div>
    </section>
  )
}

function Late({ data }: { data: Overview }) {
  return (
    <section className="alert late-banner" aria-labelledby="late-heading">
      <span className="scan" aria-hidden="true" />
      <span className="tag alert-tag" aria-hidden="true">!</span>
      <div>
        <h2 id="late-heading">coleta atrasada · há {elapsed(data.last_success_at, data.generated_at, 'hours')} h</h2>
        <p>última coleta com dados · {collectedAt(data.last_success_at, data.display_tz)}</p>
      </div>
      <a className="action" href="#runs">ver coletas</a>
    </section>
  )
}

function Runs({ runs, error, timeZone }: { runs: Run[] | null; error: string | null; timeZone: string }) {
  return (
    <section id="runs" aria-labelledby="runs-heading">
      <header className="section-header"><h2 id="runs-heading">últimas coletas</h2></header>
      <div className="table-wrap">
        <table>
          <thead><tr><th scope="col">quando</th><th scope="col">resultado</th><th scope="col">detalhe</th></tr></thead>
          <tbody>
            {runs?.map((run, index) => (
              <tr key={run.started_at + index}>
                <td>{collectedAt(run.finished_at, timeZone)}</td>
                <td>{run.error_count === 0 ? 'ok' : run.success_count > 0 ? 'parcial' : 'falhou'}</td>
                <td>{run.source} · {run.success_count} ok · {run.error_count} com erro</td>
              </tr>
            ))}
            {!runs?.length && <tr><td colSpan={3}>{error ?? (runs ? 'sem coletas registradas' : 'carregando coletas…')}</td></tr>}
          </tbody>
        </table>
      </div>
    </section>
  )
}

function GeneralLimits({ channels, today }: { channels: Channel[]; today: string }) {
  const limits = [
    { label: 'meta batida', count: channels.filter((channel) => channel.principal?.met).length },
    { label: 'coleta de hoje', count: channels.filter((channel) => channel.latest_collection_at?.slice(0, 10) === today).length },
  ]
  return (
    <div className="limits">
      {limits.map(({ label, count }) => (
        <div className="limit" key={label}>
          <p className="label">{label} {count} / {channels.length} canais</p>
          <Meter label={label} value={count} max={Math.max(1, channels.length)} valueText={`${count} de ${channels.length} canais`} />
        </div>
      ))}
    </div>
  )
}

function PlatformLimits({ platform, entries }: { platform: Channel['platform']; entries: Channel[] }) {
  const closest = entries.filter((channel) => channel.principal !== null)
    .sort((a, b) => (b.principal?.percent ?? 0) - (a.principal?.percent ?? 0))[0]
  const requirements = closest?.principal?.requirements ?? []
  const limits = [
    requirements.find((goal) => goal.metric === 'followers'),
    requirements.filter((goal) => goal.metric !== 'followers').sort((a, b) => b.percent - a.percent)[0],
  ]
  return (
    <div className="limits">
      <p className="label">{closest ? `mais perto · ${closest.name}` : 'mais perto · —'}</p>
      {limits.map((goal, index) => {
        const label = goal ? requirementTitle(goal, platform)
          : index === 0 ? requirementLabel('followers', platform) : 'alcance'
        const progress = goal ? requirementProgress(goal) : '—'
        return (
          <div className="limit" key={label}>
            <p className="label">{label} {progress}</p>
            <Meter label={label} value={goal?.percent ?? 0} valueText={progress} />
          </div>
        )
      })}
    </div>
  )
}

function Widget({ kind, channels, through, today }: {
  kind: 'geral' | Channel['platform']; channels: Channel[]; through: string; today: string
}) {
  const entries = channels.filter((channel) => channel.latest_metrics !== null)
  const days = kind === 'tiktok' ? 30 : 28
  const cutoff = shiftDay(through, -days)
  const daily = new Map<string, number>()
  for (const channel of entries) {
    for (const { day, views } of channel.daily_views) {
      if (day > cutoff && day <= through) daily.set(day, (daily.get(day) ?? 0) + views)
    }
  }
  const spark = Array.from({ length: 7 }, (_, index) => {
    const day = shiftDay(through, index - 6)
    return { day, value: daily.get(day) }
  })
  const latest = spark.findLast((row) => row.value !== undefined)?.day
  const max = Math.max(1, ...spark.map((row) => row.value ?? 0))
  const change = channels.find((channel) => channel.next_goal)?.next_goal
  const note = channels.flatMap((channel) => channel.principal?.requirements ?? []).find((goal) => goal.note)?.note

  return (
    <article className={`widget ${kind}`}>
      <header className="widget-header">
        <h3><span className="swatch" aria-hidden="true" />{kind}</h3>
        <span className="label">{channels.length} {channels.length === 1 ? 'canal' : 'canais'}</span>
      </header>
      <div className="stats widget-stats">
        <div className="metric"><span className="label">{kind === 'youtube' ? 'inscritos' : 'seguidores'}</span>
          <strong>{compact(entries.length ? entries.reduce((sum, channel) => sum + (channel.latest_metrics?.followers_total ?? 0), 0) : null)}</strong>
        </div>
        <div className="metric"><span className="label">views {days} d</span>
          <strong>{compact(daily.size ? [...daily.values()].reduce((sum, views) => sum + views, 0) : null)}</strong>
        </div>
      </div>
      <div>
        <div className="spark">
          {spark.map(({ day, value }) => value === undefined
            ? <span key={day} className="spark-gap" aria-label={`${shortDay(day)}, sem dados`} role="img" />
            : <span key={day} className={day === latest ? 'today' : ''}
                title={`${shortDay(day)} · ${compact(value)} views`}>
                <Meter label={`${shortDay(day)}, ${compact(value)} views`} value={value} max={max} valueText={`${compact(value)} views`} />
              </span>)}
        </div>
        <p className="label">views · últimos 7 d</p>
      </div>
      {kind === 'geral' ? <GeneralLimits channels={channels} today={today} /> : <PlatformLimits platform={kind} entries={entries} />}
      {kind === 'youtube' && change && <p className="label">meta muda em {shortDay(change.day)} · {goalRule(change.requirements, 'youtube')}</p>}
      {kind === 'tiktok' && note && <p className="label">{note.replace('video com menos de 1 min nao paga', 'vídeo com menos de 1 min não paga')}</p>}
    </article>
  )
}

function Legend() {
  const looks = [6113, 4305, 3962, 6184, 2099, 6618]
  return (
    <section aria-labelledby="states-heading">
      <header className="section-header"><h2 id="states-heading">estados</h2></header>
      <ul className="legend">
        {Object.entries(states).filter(([key]) => key !== 'empty').map(([key, { act, label, description }], index) =>
          <li key={key}>
            <Sprite look={looks[index]} act={act} className="legend-sprite" />
            <div><strong>{label}</strong><p className="label">{description}</p></div>
          </li>)}
      </ul>
    </section>
  )
}

export function OverviewPanel({ data, selected, looks, search, navigate, runs, runsError }: {
  data: Overview; selected: number | null; looks: Record<number, number>; search: string; navigate: Navigate;
  runs: Run[] | null; runsError: string | null
}) {
  const today = data.generated_at.slice(0, 10)
  const through = data.data_through ?? today
  return (
    <main className="overview" aria-label="visão geral">
      {data.last_success_at === null ? <Empty data={data} /> : data.stale && <Late data={data} />}
      <div id="cards" aria-label="canais cadastrados">
        {data.channels.map((channel) => <Card key={channel.id} channel={channel} look={looks[channel.id] ?? channel.robot_look}
          selected={selected === channel.id} now={data.generated_at} search={search} navigate={navigate} />)}
      </div>
      {data.last_success_at && data.stale && <Runs runs={runs} error={runsError} timeZone={data.display_tz} />}
      <section aria-labelledby="goals-heading">
        <header className="section-header"><h2 id="goals-heading">metas</h2></header>
        <div id="widgets">
          <Widget kind="geral" channels={data.channels} through={through} today={today} />
          <Widget kind="youtube" channels={data.channels.filter((channel) => channel.platform === 'youtube')} through={through} today={today} />
          <Widget kind="tiktok" channels={data.channels.filter((channel) => channel.platform === 'tiktok')} through={through} today={today} />
        </div>
      </section>
      <Legend />
    </main>
  )
}
