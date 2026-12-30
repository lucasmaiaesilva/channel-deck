// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { createApp } from '../../src/app.ts'
import { DemoRepository } from '../../src/repositories/demo.ts'
import { App } from '../src/App.tsx'

const now = new Date('2026-12-30T16:00:00Z')

function mockServer(displayTz?: string) {
  const server = createApp(new DemoRepository(now), undefined, () => now, {
    displayTz,
    demo: { empty: new DemoRepository(now, 'empty'), late: new DemoRepository(now, 'late') },
  })
  vi.stubGlobal('fetch', vi.fn((path: string, init?: RequestInit) => server.request(path, init)))
}

beforeEach(() => {
  window.history.replaceState(null, '', '/')
  vi.stubGlobal('ResizeObserver', undefined)
  mockServer()
})

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

it('renders six channels with states, totals, goal widgets and legend', async () => {
  render(<App />)
  const card = await screen.findByRole('link', { name: 'Manual Moderno' })
  expect(card).toHaveAttribute('data-state', 'growing')
  expect(card).toHaveAccessibleDescription(/meta 55% · falta horas/)
  expect(within(card).getByText('@omanualmoderno')).toBeVisible()
  expect(within(card).getByRole('progressbar')).toHaveAttribute('aria-valuetext', 'meta em 55%')
  expect(screen.getByRole('link', { name: /memes em dados/i })).toHaveAttribute('data-state', 'flat')
  expect(screen.getByRole('link', { name: /jogos em dados/i })).toHaveAttribute('data-state', 'no_posts')
  expect(screen.getByRole('link', { name: /manual em shorts/i })).toHaveAttribute('data-state', 'needs_you')
  expect(screen.getByText(/2 crescendo/)).toHaveTextContent('2 crescendo · 1 precisa de você · 6 no total')
  expect(screen.getByText('coleta ok · dados até 30/12')).toBeVisible()
  expect(screen.getAllByRole('article')).toHaveLength(3)
  expect(screen.getByText('5.514')).toBeVisible()
  expect(screen.getByText('meta batida 0 / 6 canais')).toBeVisible()
  expect(screen.getByText('coleta de hoje 6 / 6 canais')).toBeVisible()
  expect(screen.getByText('views · 30 d ok · 374k / 100k')).toBeVisible()
  expect(screen.getByRole('heading', { name: 'estados' })).toBeVisible()
})

it('routes to detail, shows goals and chart, and changes the robot only in the UI', async () => {
  render(<App />)
  const card = await screen.findByRole('link', { name: /manual moderno/i })
  fireEvent.click(card)
  const detail = within(await screen.findByRole('complementary', { name: 'Manual Moderno' }, { timeout: 4000 }))
  expect(detail.getByText(/@omanualmoderno/)).toBeVisible()
  expect(window.location.pathname).toBe('/canal/1')
  expect(card).toHaveAttribute('aria-current', 'page')
  expect(detail.getByText('meta · programa de parcerias')).toBeVisible()
  expect(detail.getByText('55% · 2.197 / 4.000')).toBeVisible()
  expect(detail.getByText('7% · 735k / 10M')).toBeVisible()
  expect(detail.getByRole('progressbar', { name: 'horas · 365 d' })).toBeVisible()
  expect(detail.getByRole('progressbar', { name: 'Shorts · 90 d' })).toBeVisible()
  expect(detail.getByText('! meta muda em 01/02')).toBeVisible()
  expect(detail.getByLabelText('meta intermediária')).toBeVisible()
  expect(detail.getByText('views por dia · 28 d')).toBeVisible()
  const chart = await detail.findByRole('application')
  expect(chart.querySelectorAll('.recharts-bar-rectangle')).toHaveLength(28)
  expect(chart.querySelectorAll('path[fill="var(--accent)"]')).toHaveLength(1)
  expect(detail.getByText('melhor vídeo · 28 d')).toBeVisible()
  expect(detail.getByText('fonte · agente demo')).toBeVisible()
  expect(detail.getByText('coletado em · 30/12 13:00')).toBeVisible()
  const sprite = document.querySelector('#detail .stage-sprite svg')
  const before = sprite?.innerHTML
  expect(before).toBeTruthy()
  fireEvent.click(detail.getByRole('button', { name: 'random' }))
  expect(sprite?.innerHTML).not.toBe(before)
  expect(vi.mocked(fetch).mock.calls.map(([path]) => path)).toEqual(['/api/v1/overview', '/api/v1/channels/1'])
  fireEvent.click(detail.getByRole('link', { name: 'voltar' }))
  expect(window.location.pathname).toBe('/')
})

it('shows a completed requirement as ok with a full progress bar', async () => {
  window.history.replaceState(null, '', '/canal/5')
  render(<App />)
  const detail = within(await screen.findByRole('complementary', { name: 'Manual em Shorts' }, { timeout: 4000 }))
  expect(detail.getByText('ok · 374k / 100k')).toBeVisible()
  const meter = detail.getByRole('progressbar', { name: 'views · 30 d' })
  expect(meter).toHaveAttribute('value', '100')
  expect(meter).toHaveAttribute('aria-valuetext', 'ok · 374k / 100k')
})

it('renders empty demo with checklist and six resting robots', async () => {
  window.history.replaceState(null, '', '/?demo=empty')
  render(<App />)
  expect(await screen.findByRole('heading', { name: 'sem dados ainda' })).toBeVisible()
  expect(screen.getByText('6 cadastrados · nenhuma coleta ainda')).toBeVisible()
  expect(screen.queryByText(/0 crescendo/)).not.toBeInTheDocument()
  expect(screen.getByText('[ok] 6 canais cadastrados')).toBeVisible()
  expect(screen.getByText(/token de ingestão/)).toHaveTextContent('[ ] token de ingestão')
  expect(screen.getAllByText('meta —')).toHaveLength(6)
  const card = screen.getByRole('link', { name: /manual moderno/i })
  expect(card).toHaveAttribute('href', '/canal/1?demo=empty')
  expect(card.querySelector('.sprite')).toHaveAttribute('data-act', 'rest')
})

it('renders the stale banner, late cards and recent collection results', async () => {
  mockServer('Asia/Tokyo')
  window.history.replaceState(null, '', '/?demo=late')
  render(<App />)
  expect(await screen.findByRole('heading', { name: 'coleta atrasada · há 42 h' })).toBeVisible()
  expect(screen.getByText('6 no total · números de 28/12')).toBeVisible()
  expect(screen.queryByText(/0 crescendo/)).not.toBeInTheDocument()
  expect(screen.getByText('última coleta com dados · 29/12 07:00')).toBeVisible()
  expect(screen.getByRole('link', { name: 'ver coletas' })).toHaveAttribute('href', '#runs')
  const table = within(screen.getByRole('table'))
  expect(await table.findByText('falhou')).toBeVisible()
  expect(table.getByText('31/12 00:00')).toBeVisible()
  expect(table.getAllByRole('columnheader')).toHaveLength(3)
  expect(screen.getByRole('link', { name: /manual moderno/i })).toHaveAttribute('data-state', 'late')
  expect(screen.getByText('coleta de hoje 0 / 6 canais')).toBeVisible()
})
