'use client'

/**
 * Client for the shared engine's front door — `/orchestration/engine/*`.
 *
 * `runEngine` takes a requirement in any words (and optionally a module) and returns a run report: the steps, the agents used
 * (existing or new), the model asked, and either the answer, a question, a permission request, or the exact reason it could
 * not be done. `approveEngine` is the person's permission to switch the newly designed agent on.
 */

import { aiRequest } from './client'
import type { AutomationReport } from './ai-automation'

export interface EngineStep {
  label: string
  detail: string
  ok: boolean
}

export interface EngineAgentUsed {
  key: string
  name: string
  origin: 'existing' | 'new'
  job: string
}

export interface EngineQuestion {
  question: string
  why?: string
  options?: { id: string; label: string }[]
}

export type EngineStatus = 'answered' | 'need_info' | 'needs_approval' | 'open_screen' | 'suggest' | 'cannot' | 'failed'

export interface EngineReport {
  status: EngineStatus
  message: string
  module: string
  steps: EngineStep[]
  agents: EngineAgentUsed[]
  agent_summary: { existing: number; new: number }
  model: { calls: number; used: string[]; waited_seconds?: number }
  seconds: number
  questions?: EngineQuestion[]
  suggestions?: { title: string; description: string; agent_key: string | null }[]
  result?: AutomationReport
  /** The question answered in plain words, worked out from the figures the agent really read. */
  answer?: string | null
  automation_id?: string
  permission?: string
  action?: { label: string; href: string }
  next?: string
}

const BASE = '/orchestration/engine'

export function runEngine(input: {
  requirement: string
  module?: string
  answers?: { question: string; answer: string }[]
  build_anyway?: boolean
}): Promise<EngineReport> {
  return aiRequest<EngineReport>(`${BASE}/run`, 'POST', input)
}

export function approveEngine(id: string): Promise<EngineReport> {
  return aiRequest<EngineReport>(`${BASE}/${encodeURIComponent(id)}/approve`, 'POST', {})
}
