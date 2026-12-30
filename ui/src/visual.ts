import type { Act } from './bots.ts'
import type { Channel, Requirement } from './data.ts'
import { compact, elapsed, percent, signedPercent } from './format.ts'

type State = Channel['state'] | 'empty'

export const states = {
  growing: { act: 'type', label: 'crescendo', tag: '>_', description: 'mais views que nos 28 dias anteriores' },
  goal_met: { act: 'cheer', label: 'meta batida', tag: 'meta', description: 'requisitos da meta principal concluídos' },
  needs_you: { act: 'wait', label: 'precisa de você', tag: '!', description: 'aviso, login expirado ou meta alcançada' },
  flat: { act: 'think', label: 'parado', tag: '', description: 'ritmo igual ou menor que o anterior' },
  no_posts: { act: 'sleep', label: 'sem postar', tag: '', description: 'sete dias ou mais sem publicar' },
  late: { act: 'error', label: 'coleta atrasada', tag: '', description: 'mais de 36 horas desde a coleta' },
  empty: { act: 'rest', label: 'sem coleta ainda', tag: '', description: '' },
} satisfies Record<State, { act: Act; label: string; tag: string; description: string }>

export function visual(channel: Channel, now: string) {
  const state = channel.latest_metrics === null ? 'empty' : channel.state
  const { act, label, tag } = states[state]
  let status: string = label
  switch (state) {
    case 'growing':
    case 'flat':
      status += ' · ' + signedPercent(channel.pace.change_percent)
      break
    case 'needs_you':
      status += ' · ' + (channel.login_expired ? 'login expirado' : channel.warning ?? 'meta batida')
      break
    case 'no_posts':
      status = channel.last_post_day ? `sem postar há ${elapsed(channel.last_post_day, now, 'days')} d` : 'sem postar ainda'
      break
    case 'late':
      status = `sem coleta há ${elapsed(channel.latest_collection_at, now, 'hours')} h`
      break
  }
  return { state, act, label, tag, status }
}

export function requirementLabel(metric: Requirement['metric'], platform: Channel['platform']) {
  switch (metric) {
    case 'followers': return platform === 'youtube' ? 'inscritos' : 'seguidores'
    case 'long_video_hours': return 'horas'
    case 'shorts_views': return 'Shorts'
    case 'public_uploads': return 'envios públicos'
    case 'views': return 'views'
  }
}

export function requirementTitle(goal: Pick<Requirement, 'metric' | 'window_days'>, platform: Channel['platform']) {
  const label = requirementLabel(goal.metric, platform)
  return goal.window_days ? `${label} · ${goal.window_days} d` : label
}

export function requirementProgress(goal: Requirement) {
  const status = goal.value >= goal.target ? 'ok' : percent(goal.percent)
  return `${status} · ${compact(goal.value)} / ${compact(goal.target)}`
}

export function goalRule(requirements: Pick<Requirement, 'metric' | 'target' | 'window_days' | 'alternative_group'>[],
  platform: Channel['platform']) {
  const rules = new Map<string, string[]>()
  requirements.forEach((requirement, index) => {
    const key = requirement.alternative_group ?? String(index)
    const rule = compact(requirement.target) + ' ' + requirementLabel(requirement.metric, platform) +
      (requirement.window_days ? ` em ${requirement.window_days} d` : '')
    rules.set(key, [...rules.get(key) ?? [], rule])
  })
  return [...rules.values()].map((group) => group.length === 1 ? group[0] : '(' + group.join(' ou ') + ')').join(' e ')
}
