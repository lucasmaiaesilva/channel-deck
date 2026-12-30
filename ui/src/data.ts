import type { overview } from '../../src/domain/overview.ts'

type Wire<T> = T extends Date ? string : T extends object ? { [K in keyof T]: Wire<T[K]> } : T

export type Overview = Wire<ReturnType<typeof overview>> & { display_tz: string; ingest_configured: boolean; demo: boolean }
export type Channel = Overview['channels'][number]
export type ChannelDetail = Channel & { display_tz: string }
export type Requirement = NonNullable<Channel['principal']>['requirements'][number]

export interface Run {
  started_at: string
  finished_at: string
  data_through: string
  source: string
  success_count: number
  error_count: number
}

export async function readApi<T>(path: string, search: string, signal: AbortSignal): Promise<T> {
  const demo = new URLSearchParams(search).get('demo')
  const suffix = demo === 'empty' || demo === 'late' ? '?demo=' + demo : ''
  const response = await fetch('/api/v1/' + path + suffix, { signal })
  if (!response.ok) throw new Error(response.status === 404 ? 'canal não encontrado' : 'não foi possível carregar os dados')
  return response.json() as Promise<T>
}
