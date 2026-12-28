'use client'

/**
 * Client for the shared engine's common request — `POST /api/ai/orchestration/agent/run` — and the agent list.
 *
 * One request shape for every agent: `{ agent, product, module, context }`. An agent only lists what it would do unless
 * its `context` says `generate: true`; the screens send that only after the person has confirmed. The organisation is
 * never a parameter: the server takes it from the signed-in token (see `client.ts`).
 */

import { aiRequest } from './client'

export interface AgentKnowledge {
  tables?: string[]
  graph?: string[]
  knowledge_base?: string[]
  tools?: string[]
}

export interface EngineAgent {
  agent_key: string
  name: string
  product: string
  module: string
  purpose: string
  available: boolean
  may_execute_actions: boolean
  allowed_roles: string[]
  knowledge_sources: AgentKnowledge
}

export interface AgentRunOutcome<T = Record<string, unknown>> {
  agent: string
  product: string
  module: string
  run_reference: string
  status: 'completed' | 'failed' | 'rejected' | string
  summary: string
  result: T
  counters: Record<string, number>
  error: string | null
}

export function fetchEngineAgents(): Promise<{ count: number; agents: EngineAgent[] }> {
  return aiRequest('/orchestration/agents')
}

export function runAgent<T = Record<string, unknown>>(
  agent: string,
  context: Record<string, unknown> = {},
  module = 'lms',
  product = 'g2g',
): Promise<AgentRunOutcome<T>> {
  return aiRequest('/orchestration/agent/run', 'POST', { agent, product, module, context })
}
