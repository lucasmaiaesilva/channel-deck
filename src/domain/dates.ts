const DAY_MS = 86_400_000

export function utcDay(date: Date): string {
  return date.toISOString().slice(0, 10)
}

export function shiftDay(day: string, days: number): string {
  return utcDay(new Date(Date.parse(day) + days * DAY_MS))
}

export function daysBetween(start: string, end: string): number {
  return (Date.parse(end) - Date.parse(start)) / DAY_MS
}
