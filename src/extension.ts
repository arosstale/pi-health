/**
 * pi-health — Session health dashboard for Pi
 * /health — uptime, token rate, errors, tool usage, efficiency score
 */
import type { ExtensionAPI } from '@anthropic-ai/claude-code'

const state = {
  start: Date.now(),
  messages: 0,
  toolCalls: 0,
  errors: 0,
  tokens: 0,
  toolBreakdown: new Map<string, number>(),
}

function uptimeStr(): string {
  const s = Math.round((Date.now() - state.start) / 1000)
  if (s < 60) return `${s}s`
  if (s < 3600) return `${Math.floor(s / 60)}m ${s % 60}s`
  return `${Math.floor(s / 3600)}h ${Math.floor((s % 3600) / 60)}m`
}

function healthScore(): number {
  let score = 100
  if (state.errors > 5) score -= 20
  else if (state.errors > 0) score -= state.errors * 3
  const mins = (Date.now() - state.start) / 60000
  const rate = mins > 0 ? state.messages / mins : 0
  if (rate < 0.5 && mins > 5) score -= 10 // slow session
  return Math.max(0, Math.min(100, score))
}

function format(): string {
  const h = healthScore()
  const icon = h >= 80 ? '💚' : h >= 50 ? '💛' : '❤️'
  const mins = Math.max(1, Math.round((Date.now() - state.start) / 60000))
  const tokRate = Math.round(state.tokens / mins)

  const lines = [
    `## Session Health ${icon} ${h}/100`,
    '',
    '| Metric | Value |',
    '|--------|-------|',
    `| Uptime | ${uptimeStr()} |`,
    `| Messages | ${state.messages} |`,
    `| Tool calls | ${state.toolCalls} |`,
    `| Errors | ${state.errors} |`,
    `| Tokens | ~${state.tokens.toLocaleString()} |`,
    `| Token rate | ~${tokRate}/min |`,
    `| Msg rate | ${(state.messages / mins).toFixed(1)}/min |`,
  ]

  if (state.toolBreakdown.size > 0) {
    lines.push('', '**Top tools:**')
    const sorted = Array.from(state.toolBreakdown.entries()).sort((a, b) => b[1] - a[1]).slice(0, 5)
    for (const [tool, count] of sorted) {
      lines.push(`- \`${tool}\`: ${count} calls`)
    }
  }

  return lines.join('\n')
}

export default function init(pi: ExtensionAPI) {
  pi.on('message_end', (event: any) => {
    state.messages++
    if (event.usage) state.tokens += (event.usage.input_tokens || 0) + (event.usage.output_tokens || 0)
    return event
  })

  pi.on('tool_result', (event: any) => {
    state.toolCalls++
    const name = event.name || event.toolName || 'unknown'
    state.toolBreakdown.set(name, (state.toolBreakdown.get(name) || 0) + 1)
    if (event.error || event.isError) state.errors++
    return event
  })

  pi.addCommand({ name: 'health', description: 'Session health dashboard',
    handler: async () => {
      pi.sendMessage({ content: format(), display: true }, { triggerTurn: false })
    }
  })

  pi.addTool({ name: 'health_check', description: 'Get session health score and stats.',
    parameters: { type: 'object', properties: {} },
    handler: async () => format()
  })
}
