const decimals = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 1 })
const tenths = new Intl.NumberFormat('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 })
const integers = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 0 })
const month = new Intl.DateTimeFormat('pt-BR', { month: 'short', year: 'numeric', timeZone: 'UTC' })

export function compact(value: number | null): string {
  if (value === null) return '—'
  const magnitude = Math.abs(value)
  if (magnitude >= 1_000_000_000) return decimals.format(value / 1_000_000_000) + 'B'
  if (magnitude >= 999_500) return decimals.format(value / 1_000_000) + 'M'
  if (magnitude >= 100_000) return integers.format(value / 1_000) + 'k'
  if (magnitude >= 10_000) return decimals.format(value / 1_000) + 'k'
  return integers.format(value)
}

export function percent(value: number | null) {
  if (value === null) return '—'
  return (Math.abs(value) < 1 ? tenths : integers).format(value) + '%'
}

export function signedPercent(value: number | null) {
  return value === null ? 'novo ritmo' : (value > 0 ? '+' : '') + percent(value)
}

export function shortDay(day: string | null) {
  return day === null ? '—' : day.slice(8, 10) + '/' + day.slice(5, 7)
}

export function collectedAt(instant: string | null, timeZone: string) {
  if (instant === null) return '—'
  return new Intl.DateTimeFormat('pt-BR', {
    timeZone, day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).format(new Date(instant)).replace(',', '')
}

export function forecast(day: string) {
  return month.format(new Date(day)).replace('. de ', '/').replace(' de ', '/')
}

export function elapsed(instant: string | null, now: string, unit: 'hours' | 'days') {
  if (instant === null) return 0
  return Math.max(0, Math.floor((Date.parse(now) - Date.parse(instant)) / (unit === 'hours' ? 3_600_000 : 86_400_000)))
}
