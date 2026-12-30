import { expect, it } from 'vitest'
import { Bots } from '../src/bots.ts'
import { collectedAt, compact, percent, shortDay, signedPercent } from '../src/format.ts'
import { states } from '../src/visual.ts'

it('maps each state to the corresponding reference pose and tag', () => {
  expect(Object.fromEntries(Object.entries(states).map(([state, { act, tag }]) => [state, [act, tag]]))).toEqual({
    growing: ['type', '>_'], goal_met: ['cheer', 'meta'], needs_you: ['wait', '!'], flat: ['think', ''],
    no_posts: ['sleep', ''], late: ['error', ''], empty: ['rest', ''],
  })
})

it('formats counts, percentages and dates in pt-BR', () => {
  expect([compact(5514), compact(488900), compact(1900000), compact(2196.57), compact(10_000_000)])
    .toEqual(['5.514', '489k', '1,9M', '2.197', '10M'])
  expect([percent(54.914), percent(0.5), percent(0), signedPercent(3), signedPercent(-1.8), shortDay('2027-02-01')])
    .toEqual(['55%', '0,5%', '0,0%', '+3%', '-2%', '01/02'])
})

it('formats midnight without a year or timezone suffix', () => {
  expect(collectedAt('2026-12-30T15:00:00Z', 'Asia/Tokyo')).toBe('31/12 00:00')
})

it('draws deterministic layers with the original geometry, battery and palette', () => {
  const robot = Bots.draw(0, 'type', true)
  expect(robot).toEqual(Bots.draw(0, 'type', true))
  expect(robot.base[0]).toEqual({ x: 2, y: 2, w: 7, h: 6, c: '#FF5A1F' })
  expect(robot.eyes[0]).toEqual({ x: 3, y: 4, w: 2, h: 2, c: '#0B0B0C' })
  expect(robot.charge).toEqual([{ x: 13, y: 7, w: 1, h: 1, c: '#FF3B3B' }])
  expect(Bots.draw(6113, 'cheer').label).toEqual(['ghost', 'top hat', 'cheeks'])
  expect(Bots.COUNT).toBe(7680)
})

it('picks the same appearances as the Rust reference and excludes used looks', () => {
  const visible: number[] = []
  for (const name of ['Atlas', 'Pixel', 'Nova', 'Comet', 'Orbit', 'Ember', 'Quill']) {
    visible.push(Bots.pick(name, visible))
  }
  expect(visible).toEqual([6113, 6184, 2099, 4305, 3962, 6618, 727])
  const used = new Set(visible)
  expect(used.has(Bots.pick('Atlas', visible, used, 1))).toBe(false)
})
