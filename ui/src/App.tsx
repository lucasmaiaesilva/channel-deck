import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import { OverviewPanel } from './Overview.tsx'
import type { Navigate } from './Overview.tsx'
import { Bots } from './bots.ts'
import { readApi } from './data.ts'
import type { Channel, ChannelDetail, Overview, Run } from './data.ts'
import { shortDay } from './format.ts'

const Detail = lazy(async () => ({ default: (await import('./Detail.tsx')).Detail }))

function location() {
  return { pathname: window.location.pathname, search: window.location.search }
}

function useResource<T>(path: string | null, search: string) {
  const key = path === null ? null : path + search
  const [result, setResult] = useState<{ key: string | null; data: T | null; error: string | null }>({
    key: null, data: null, error: null,
  })
  useEffect(() => {
    if (path === null) return
    const abort = new AbortController()
    void readApi<T>(path, search, abort.signal)
      .then((data) => { if (!abort.signal.aborted) setResult({ key, data, error: null }) })
      .catch((error: unknown) => {
        if (!abort.signal.aborted) {
          setResult({ key, data: null, error: error instanceof Error ? error.message : 'erro ao carregar' })
        }
      })
    return () => abort.abort()
  }, [key, path, search])
  return result.key === key ? result : { data: null, error: null }
}

function Header({ data }: { data: Overview | null }) {
  const growing = data?.channels.filter((channel) => channel.state === 'growing').length ?? 0
  return (
    <header className="page-header">
      <h1>canais</h1>
      {data && <>
        <p id="summary">
          {data.last_success_at === null ? `${data.summary.channels} cadastrados · nenhuma coleta ainda`
            : data.stale ? `${data.summary.channels} no total · números de ${shortDay(data.data_through)}`
              : <>{growing} crescendo · <strong>{data.summary.needs_you} precisa de você</strong> · {data.summary.channels} no total</>}
        </p>
        <p id="connection">
          {data.last_success_at === null ? 'sem coleta ainda' : data.stale
            ? <><span className="tag alert-tag" aria-hidden="true">!</span> coleta atrasada</>
            : <><span className="connection-dot" aria-hidden="true" />coleta ok · dados até {shortDay(data.data_through)}</>}
        </p>
      </>}
    </header>
  )
}

export function App() {
  const [route, setRoute] = useState(location)
  const selected = /^\/canal\/([1-9]\d*)\/?$/.exec(route.pathname)?.[1] ?? null
  const id = selected === null ? null : Number(selected)
  const overview = useResource<Overview>('overview', route.search)
  const detail = useResource<ChannelDetail>(selected ? 'channels/' + selected : null, route.search)
  const stale = overview.data?.stale === true && overview.data.last_success_at !== null
  const runs = useResource<{ runs: Run[] }>(stale ? 'runs' : null, route.search)
  const [looks, setLooks] = useState<Record<number, number>>({})
  const reserved = useRef(new Set<number>())
  const rolls = useRef<Record<number, number>>({})

  useEffect(() => {
    const restore = () => setRoute(location())
    window.addEventListener('popstate', restore)
    return () => window.removeEventListener('popstate', restore)
  }, [])

  const navigate: Navigate = (event, url) => {
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
    event.preventDefault()
    if (window.location.pathname + window.location.search !== url) {
      window.history.pushState(null, '', url)
      setRoute(location())
      if (window.innerWidth <= 760) window.scrollTo({ top: 0 })
    }
  }

  function random(channel: Channel) {
    const visible = (overview.data?.channels ?? [channel]).map(({ id, robot_look }) => looks[id] ?? robot_look)
    const used = new Set([...reserved.current, ...visible, channel.robot_look])
    if (used.size >= Bots.COUNT) {
      reserved.current.clear()
      used.clear()
      for (const look of visible) used.add(look)
      used.add(channel.robot_look)
    }
    const roll = (rolls.current[channel.id] ?? 0) + 1
    const look = Bots.pick(channel.name, visible, used, roll)
    reserved.current.add(looks[channel.id] ?? channel.robot_look)
    reserved.current.add(look)
    rolls.current[channel.id] = roll
    setLooks((current) => ({ ...current, [channel.id]: look }))
  }

  const back = '/' + route.search
  const channel = detail.data
  const pendingDetail = selected && (
    <aside id="detail">
      <a href={back} id="back" className="action back" onClick={(event) => navigate(event, back)}>voltar</a>
      <p role={detail.error ? 'alert' : 'status'}>{detail.error ?? 'carregando canal…'}</p>
    </aside>
  )
  return (
    <div className={`page${selected ? ' detail-open' : ''}`}>
      <Header data={overview.data} />
      <div className="layout">
        {overview.data
          ? <OverviewPanel data={overview.data} selected={id} looks={looks} search={route.search} navigate={navigate}
              runs={runs.data?.runs ?? null} runsError={runs.error} />
          : <main className="overview" role={overview.error ? 'alert' : 'status'}>
              {overview.error ?? 'carregando canais…'}
            </main>}
        {selected && channel
          ? <Suspense fallback={pendingDetail}>
              <Detail channel={channel} now={overview.data?.generated_at ?? new Date().toISOString()}
                look={looks[channel.id] ?? channel.robot_look} random={() => random(channel)}
                search={route.search} navigate={navigate} />
            </Suspense>
          : pendingDetail}
      </div>
    </div>
  )
}
