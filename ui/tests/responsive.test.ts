// @vitest-environment jsdom
import { readFileSync } from 'node:fs'
import { expect, it } from 'vitest'

it('hides card handles through 760px and leaves room for the goal line at 390px', () => {
  const style = document.createElement('style')
  style.textContent = readFileSync('ui/src/app.css', 'utf8')
  document.head.append(style)
  try {
    const rules = Array.from(style.sheet!.cssRules)
    const media = (query: string) => Array.from(rules.find(
      (rule): rule is CSSMediaRule => rule instanceof CSSMediaRule && rule.conditionText === query,
    )!.cssRules)
    const property = (rules: CSSRule[], selector: string, name: string) => rules.find(
      (rule): rule is CSSStyleRule => rule instanceof CSSStyleRule && rule.selectorText === selector,
    )?.style.getPropertyValue(name)
    const mobile = media('(max-width: 760px)')
    const narrow = media('(max-width: 420px)')
    expect(property(rules, '.card .handle', 'display')).toBe('')
    expect(property(mobile, '.card .handle', 'display')).toBe('none')
    expect(property(mobile, '#cards', 'grid-template-columns')).toMatch(/^repeat\(2, minmax\(0(?:px)?, 1fr\)\)$/)

    const pageInset = Number.parseFloat(property(mobile, '.page', 'padding')?.split(' ')[1] ?? '')
    const gap = Number.parseFloat(property(mobile, '#cards', 'gap') ?? '')
    const padding = Number.parseFloat(property(narrow, '.card', 'padding-inline') ?? '')
    const border = Number.parseFloat(property(rules, '.card:is([data-state="growing"], [data-state="goal_met"], [data-state="needs_you"])', 'border') ?? '')
    const fontSize = Number.parseFloat(property(rules, '.metadata, .status, .label', 'font-size') ?? '')
    const available = (390 - 2 * pageInset - gap) / 2 - 2 * (border + padding)
    // The bundled JetBrains Mono font advances at most 0.6em per glyph.
    expect(fontSize).toBe(12)
    expect(available).toBeGreaterThanOrEqual('meta 55% · falta horas'.length * fontSize * 0.6)
  } finally {
    style.remove()
  }
})
