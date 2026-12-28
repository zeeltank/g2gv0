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
import type { TaskState } from './ai-task'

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

/** What switching on "make courses from my data" would do, from the real records, before anything starts. */
export interface CourseAutomationPlan {
  source: string
  source_label: string
  noun: string
  requirement: string
  filters: Record<string, string>
  filter_labels: { name: string; value: string }[]
  language: string
  total: number
  done: number
  todo: number
  sample: string[]
  already_asked: boolean
  enabled: boolean
  pace: string
}

/** What the QA tester really found: one entry per screen API it opened. */
export interface QaCheck {
  uri: string
  status: number
  ms: number
  detail: string
}

export interface QaReport {
  id: string
  available: number
  tested: number
  passed: number
  bugs: QaCheck[]
  slow: QaCheck[]
  not_tested: QaCheck[]
  tickets: { uri: string; ticket_no: string; existing: boolean }[]
}

/** A data change waiting for the person's yes: the records are already counted, nothing is written. */
export interface PendingChange {
  automation_id: string
  change_id: string
  table: string
  column: string
  value: string
  count: number
  sample_ids: number[]
}

export type EngineStatus = 'answered' | 'need_info' | 'needs_approval' | 'open_screen' | 'suggest' | 'cannot' | 'failed' | 'task'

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
  qa?: QaReport
  /** A general agent working on the requirement. */
  task?: TaskState
  change?: PendingChange
  /** Present when the requirement is about making courses from a module's own records (skills, competencies). */
  course_automation?: CourseAutomationPlan
  course_automation_started?: boolean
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

/** The person's yes to reporting the bugs a test run found: one support ticket per bug. */
export function fileBugs(qaId: string): Promise<EngineReport> {
  return aiRequest<EngineReport>(`${BASE}/qa/${encodeURIComponent(qaId)}/file`, 'POST', {})
}

/** The administrator's yes to a course automation: stores the requirement, switches it on and starts the first cycle. */
export function approveCourseAutomation(plan: CourseAutomationPlan): Promise<EngineReport> {
  return aiRequest<EngineReport>(`${BASE}/course-automation`, 'POST', {
    source: plan.source,
    requirement: plan.requirement,
    filters: plan.filters,
    language: plan.language,
    run_now: true,
  })
}
