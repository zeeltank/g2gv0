'use client'

/**
 * Client for "build an automation for a module" — `/api/ai/orchestration/automation/*`.
 *
 * The steps are always: propose (nothing is changed), preview on your real data (read only), approve, activate. An
 * automation made here only reports; it never writes to the module. The organisation is taken from the signed-in token.
 */

import { aiRequest } from './client'

export interface AutomationModule {
  module: string
  label: string
  featured: boolean
  routes: number
  has_agents: boolean
  agents: { agent_key: string; name: string }[]
}

export interface AutomationCheck {
  check: string
  passed: boolean
  detail: string
}

export interface AutomationAgent {
  name: string
  role: string
  responsibility: string
}

export interface PreviewTable {
  name: string
  total: number
  breakdown: { by: string; values: { value: string; count: number }[] } | null
  missing: { column: string; missing: number; percent: number }[]
}

export interface AutomationReport {
  ok: boolean
  summary: string
  tables: PreviewTable[]
  refused: string[]
  generated_at: string
}

export type AutomationStatus = 'proposed' | 'approved' | 'active' | 'paused'

export interface Automation {
  id: string
  module: string
  status: AutomationStatus
  instruction: string
  agents: AutomationAgent[]
  validation: { valid: boolean; errors?: string[]; checks: AutomationCheck[] }
  preview: AutomationReport | null
  notes: string[]
  writable_tables: { name: string; columns: string[] }[]
  changes: AutomationChange[]
  created_at: string
}

export interface AutomationChange {
  id: string
  table: string
  column: string
  value: string | number | null
  where: { column: string; op: 'empty' | 'eq'; value?: string | number | null }[]
  status: 'proposed' | 'approved' | 'applied' | 'undone'
  preview: { count: number; too_many: boolean; sample_ids: number[] } | null
  applied?: { count: number }
  undone?: { restored: number; skipped_because_edited_since: number }
  backed_up_rows: number
}

const BASE = '/orchestration/automation'

export function fetchAutomationModules(): Promise<{ modules: AutomationModule[] }> {
  return aiRequest(`${BASE}/modules`)
}

export function fetchAutomations(): Promise<{ automations: Automation[] }> {
  return aiRequest(BASE)
}

export function proposeAutomation(module: string, instruction: string): Promise<Automation> {
  return aiRequest(`${BASE}/propose`, 'POST', { module, instruction })
}

export function previewAutomation(id: string): Promise<AutomationReport> {
  return aiRequest(`${BASE}/${encodeURIComponent(id)}/preview`, 'POST', {})
}

export function stepAutomation(id: string, step: 'approve' | 'activate' | 'pause' | 'resume'): Promise<unknown> {
  return aiRequest(`${BASE}/${encodeURIComponent(id)}/${step}`, 'POST', {})
}

export function removeAutomation(id: string): Promise<unknown> {
  return aiRequest(`${BASE}/${encodeURIComponent(id)}`, 'DELETE')
}

export function proposeChange(
  id: string,
  change: { table: string; column: string; value: string; where: AutomationChange['where'] },
): Promise<AutomationChange> {
  return aiRequest(`${BASE}/${encodeURIComponent(id)}/change`, 'POST', change)
}

export function stepChange(id: string, changeId: string, step: 'preview' | 'approve' | 'apply' | 'undo'): Promise<unknown> {
  return aiRequest(`${BASE}/${encodeURIComponent(id)}/change/${encodeURIComponent(changeId)}/${step}`, 'POST', {})
}

export type AskResult =
  | { decision: 'use_existing'; message: string; agent: { agent_key: string; name: string; purpose: string } }
  | { decision: 'need_info'; message: string; questions: { question: string; why: string }[] }
  | { decision: 'proposal'; message: string; proposal_id: string; tables: string[] }
  | { decision: 'suggest'; message: string; suggestions: { title: string; description: string; agent_key: string | null }[] }
  | { decision: 'cannot'; message: string }

/** "Tell me what you need": the AI uses an existing agent, asks a question, or builds a proposal, from the module's real data. */
export function askAutomation(
  module: string,
  requirement: string,
  answers: { question: string; answer: string }[] = [],
  buildAnyway = false,
): Promise<AskResult> {
  return aiRequest(`${BASE}/ask`, 'POST', { module, requirement, answers, build_anyway: buildAnyway })
}
