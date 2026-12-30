// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { createApp } from '../../src/app.ts'
import { DemoRepository } from '../../src/repositories/demo.ts'
import { App } from '../src/App.tsx'

const now = new Date('2026-12-30T16:00:00Z')

beforeEach(() => {
  window.history.replaceState(null, '', '/')
  vi.stubGlobal('ResizeObserver', undefined)
  const server = createApp(new DemoRepository(now), undefined, () => now, {
    demo: { empty: new DemoRepository(now, 'empty'), late: new DemoRepository(now, 'late') },
  })
  vi.stubGlobal('fetch', vi.fn((path: string, init?: RequestInit) => server.request(path, init)))
})

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

it('renders six channels with states, totals, goal widgets and legend', async () => {
  render(<App />)
  expect(await screen.findByRole('link', { name: /manual moderno/i })).toHaveAttribute('data-state', 'growing')
  expect(screen.getByRole('link', { name: /memes em dados/i })).toHaveAttribute('data-state', 'flat')
  expect(screen.getByRole('link', { name: /jogos em dados/i })).toHaveAttribute('data-state', 'no_posts')
  expect(screen.getByRole('link', { name: /manual em shorts/i })).toHaveAttribute('data-state', 'needs_you')
  expect(screen.getByText(/2 crescendo/)).toHaveTextContent('2 crescendo · 1 precisa de você · 6 no total')
  expect(screen.getByText('coleta ok · dados até 30/12')).toBeVisible()
  expect(screen.getAllByRole('article')).toHaveLength(3)
  expect(screen.getByText('5.514')).toBeVisible()
  expect(screen.getByRole('heading', { name: 'estados' })).toBeVisible()
})

it('routes to detail, shows goals and chart, and changes the robot only in the UI', async () => {
  render(<App />)
  const card = await screen.findByRole('link', { name: /manual moderno/i })
  fireEvent.click(card)
  const detail = within(await screen.findByRole('complementary', { name: 'Manual Moderno' }, { timeout: 4000 }))
  expect(window.location.pathname).toBe('/canal/1')
  expect(card).toHaveAttribute('aria-current', 'page')
  expect(detail.getByText('meta · programa de parcerias')).toBeVisible()
  expect(detail.getByText('! meta muda em 01/02')).toBeVisible()
  expect(detail.getByLabelText('meta intermediária')).toBeVisible()
  expect(detail.getByText('views por dia · 28 d')).toBeVisible()
  const chart = await detail.findByRole('application')
  expect(chart.querySelectorAll('.recharts-bar-rectangle')).toHaveLength(28)
  expect(chart.querySelectorAll('path[fill="var(--accent)"]')).toHaveLength(1)
  expect(detail.getByText('melhor vídeo · 28 d')).toBeVisible()
  expect(detail.getByText('fonte · agente demo')).toBeVisible()
  const sprite = document.querySelector('#detail .stage-sprite svg')
  const before = sprite?.innerHTML
  expect(before).toBeTruthy()
  fireEvent.click(detail.getByRole('button', { name: 'random' }))
  expect(sprite?.innerHTML).not.toBe(before)
  expect(vi.mocked(fetch).mock.calls.map(([path]) => path)).toEqual(['/api/v1/overview', '/api/v1/channels/1'])
  fireEvent.click(detail.getByRole('link', { name: 'voltar' }))
  expect(window.location.pathname).toBe('/')
})

it('renders empty demo with checklist and six resting robots', async () => {
  window.history.replaceState(null, '', '/?demo=empty')
  render(<App />)
  expect(await screen.findByRole('heading', { name: 'sem dados ainda' })).toBeVisible()
  expect(screen.getByText('[ok] 6 canais cadastrados')).toBeVisible()
  expect(screen.getByText(/token de ingestão/)).toHaveTextContent('[ ] token de ingestão')
  expect(screen.getAllByText('meta —')).toHaveLength(6)
  const card = screen.getByRole('link', { name: /manual moderno/i })
  expect(card).toHaveAttribute('href', '/canal/1?demo=empty')
  expect(card.querySelector('.sprite')).toHaveAttribute('data-act', 'rest')
})

it('renders the stale banner, late cards and recent collection results', async () => {
  window.history.replaceState(null, '', '/?demo=late')
  render(<App />)
  expect(await screen.findByRole('heading', { name: 'coleta atrasada · há 42 h' })).toBeVisible()
  expect(screen.getByRole('link', { name: 'ver coletas' })).toHaveAttribute('href', '#runs')
  const table = within(screen.getByRole('table'))
  expect(await table.findByText('falhou')).toBeVisible()
  expect(table.getAllByRole('columnheader')).toHaveLength(3)
  expect(screen.getByRole('link', { name: /manual moderno/i })).toHaveAttribute('data-state', 'late')
})
