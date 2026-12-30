import { useEffect, useRef } from 'react'
import { Bar, BarChart, CartesianGrid, Rectangle, ResponsiveContainer, Tooltip, XAxis } from 'recharts'
import type { BarShapeProps } from 'recharts'
import { shiftDay } from '../../src/domain/dates.ts'
import { Meter } from './Overview.tsx'
import type { Navigate } from './Overview.tsx'
import { Sprite } from './Sprite.tsx'
import type { Channel, ChannelDetail, Requirement } from './data.ts'
import { collectedAt, compact, forecast, percent, shortDay, signedPercent } from './format.ts'
import { goalRule, requirementProgress, requirementTitle, visual } from './visual.ts'

function RequirementRow({ goal, platform }: { goal: Requirement; platform: Channel['platform'] }) {
  const label = requirementTitle(goal, platform)
  const progress = requirementProgress(goal)
  const forecastText = goal.value >= goal.target ? null : goal.projected_day
    ? `faltam ${compact(goal.target - goal.value)} · previsão ${forecast(goal.projected_day)}`
    : `ritmo ${compact(goal.observed_per_day * 28)} / 28 d · precisa de ${compact(goal.required_per_day === null ? null : goal.required_per_day * 28)} / 28 d`
  const support = [forecastText, goal.official ? goal.source : null].filter(Boolean).join(' · ')
  return (
    <li className="requirement">
      <p className="requirement-label"><span>{label}</span>
        <strong>{progress}</strong></p>
      <Meter label={label} value={goal.percent} valueText={progress} />
      {support && <p className="label">{support}</p>}
    </li>
  )
}

function chartBar({ x, y, width, height, payload }: BarShapeProps) {
  return <Rectangle x={x} y={y} width={width} height={height} fill={payload.latest ? 'var(--accent)' : 'var(--idle)'} />
}

function ViewsChart({ channel }: { channel: Channel }) {
  const through = channel.latest_metrics?.day
  if (!through) return <p className="label">sem dados de views</p>
  const views = new Map(channel.daily_views.map((entry) => [entry.day, entry.views]))
  const latest = channel.daily_views.at(-1)?.day
  const data = Array.from({ length: 28 }, (_, index) => {
    const day = shiftDay(through, index - 27)
    return { day: shortDay(day), views: views.get(day) ?? null, latest: day === latest }
  })
  return (
    <figure className="views-chart">
      <figcaption className="subheading">views por dia · 28 d</figcaption>
      <ResponsiveContainer width="100%" height={145} minWidth={0} initialDimension={{ width: 300, height: 145 }}>
        <BarChart data={data} margin={{ top: 8, right: 2, bottom: 0, left: 2 }} accessibilityLayer>
          <CartesianGrid vertical={false} stroke="var(--line)" />
          <XAxis dataKey="day" interval={8} tickLine={false} axisLine={false} tick={{ fill: 'var(--muted)', fontSize: 10 }} />
          <Tooltip isAnimationActive={false} cursor={false}
            contentStyle={{ background: 'var(--panel)', borderColor: 'var(--button-line)', borderRadius: 0 }}
            itemStyle={{ color: 'var(--text)' }} labelStyle={{ color: 'var(--muted)' }}
            formatter={(value) => [compact(typeof value === 'number' ? value : null), 'views']} />
          <Bar dataKey="views" isAnimationActive={false} shape={chartBar} />
        </BarChart>
      </ResponsiveContainer>
    </figure>
  )
}

// These are public platform destinations. The browser only navigates there after a click.
function studioUrl(channel: Channel) {
  const platform = channel.platform
  const domain = [platform === 'youtube' ? 'studio' : 'www', platform, 'com'].join('.')
  const path = platform === 'tiktok' ? '/tiktokstudio'
    : channel.external_id && !channel.external_id.startsWith('demo-') ? '/channel/' + encodeURIComponent(channel.external_id) : '/'
  return `https://${domain}${path}`
}

export function Detail({ channel, now, look, random, search, navigate }: {
  channel: ChannelDetail; now: string; look: number; random: () => void; search: string; navigate: Navigate
}) {
  const { act, label, status, state } = visual(channel, now)
  const metric = channel.latest_metrics
  const principal = metric ? channel.principal : null
  const intermediate = metric ? channel.intermediate : null
  const program = channel.platform === 'youtube' ? 'programa de parcerias' : 'creator rewards'
  const bestVideo = channel.recent_videos.find((video) => video.views !== null)
  const back = '/' + search
  const heading = useRef<HTMLHeadingElement>(null)
  useEffect(() => { heading.current?.focus({ preventScroll: true }) }, [channel.id])
  return (
    <aside id="detail" data-state={state} aria-labelledby="detail-name">
      <a href={back} onClick={(event) => navigate(event, back)} id="back" className="action back">voltar</a>
      <div className="stage">
        <button className="action random" type="button" onClick={random}>random</button>
        <Sprite look={look} act={act} className="stage-sprite" />
        <span className="floor" aria-hidden="true" />
      </div>
      <span className="badge">{label}</span>
      <div className="identity">
        <h2 id="detail-name" ref={heading} tabIndex={-1}>{channel.name}</h2>
        <p className="metadata"><strong data-origin={channel.platform}>{channel.platform}</strong> · {channel.handle}</p>
        {status !== label && <p className="status">{status}</p>}
      </div>
      <div className="detail-data">
        <section aria-label="meta principal">
          <h3 className="subheading">meta · {program}</h3>
          {principal ? <>
            <p className="rule">{goalRule(principal.requirements, channel.platform)}</p>
            <ul className="requirements">
              {principal.requirements.map((goal) => <RequirementRow goal={goal} platform={channel.platform} key={goal.id} />)}
            </ul>
          </> : <p className="label">meta —</p>}
        </section>
        {channel.next_goal && (
          <div className="alert goal-alert">
            <strong>! meta muda em {shortDay(channel.next_goal.day)}</strong>
            <p>{goalRule(channel.next_goal.requirements, channel.platform)}</p>
          </div>
        )}
        {intermediate && (
          <section className="intermediate" aria-label="meta intermediária">
            <h3 className="subheading">meta intermediária · {percent(intermediate.percent)}</h3>
            <p className="rule">{goalRule(intermediate.requirements, channel.platform)}</p>
            <Meter label="progresso da meta intermediária" value={intermediate.percent} />
          </section>
        )}
        <div className="stats" aria-label="métricas">
          <div className="metric"><span className="label">{channel.platform === 'youtube' ? 'inscritos' : 'seguidores'}</span>
            <strong>{compact(metric?.followers_total ?? null)}</strong><span className="label">total atual</span></div>
          <div className="metric"><span className="label">views · 28 d</span>
            <strong>{compact(metric ? channel.pace.recent : null)}</strong>
            <span className="label">{metric ? signedPercent(channel.pace.change_percent) + ' no ritmo' : '—'}</span></div>
          <div className="metric"><span className="label">views totais</span>
            <strong>{compact(metric?.views_total ?? null)}</strong><span className="label">acumuladas</span></div>
          <div className="metric"><span className="label">curtidas</span>
            <strong>{compact(metric?.likes ?? null)}</strong><span className="label">no último dia</span></div>
        </div>
        <ViewsChart channel={channel} />
        <section className="best-video">
          <h3 className="subheading">melhor vídeo · 28 d</h3>
          {bestVideo ? <><strong>{bestVideo.title ?? 'vídeo sem título'}</strong>
            <p className="label">{compact(bestVideo.views)} views · publicado em {shortDay(bestVideo.published_day)}</p></>
            : <p className="label">sem dados de vídeos</p>}
        </section>
        <footer className="detail-footer">
          <p>dados até · {shortDay(channel.data_through)}</p>
          <p>coletado em · {collectedAt(metric?.collected_at ?? null, channel.display_tz)}</p>
          <p>fonte · {channel.source ?? '—'}</p>
        </footer>
        <div className="detail-actions">
          <a className="action" href={studioUrl(channel)} target="_blank" rel="noreferrer">abrir no studio</a>
          <details className="video-list">
            <summary className="action">ver vídeos</summary>
            {channel.recent_videos.length ? <ul>{channel.recent_videos.map((video) =>
              <li key={video.external_id}>{video.title ?? 'vídeo sem título'} <span className="label">· {compact(video.views)} views</span></li>)}</ul>
              : <p className="label">sem vídeos no período</p>}
          </details>
        </div>
      </div>
    </aside>
  )
}
