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

export type EngineStatus = 'answered' | 'need_info' | 'needs_approval' | 'open_screen' | 'suggest' | 'cannot' | 'failed' | 'task' | 'role_tasks' | 'role_agents' | 'choose_agent' | 'agent_created'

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
  /** "Do the tasks of a job role": every task worked on and reported as completed / partly done / not done. */
  role_tasks?: RoleTasksRun
  /** "Make an agent from a job role": the roles with their readiness, to pick one from. */
  role_agents?: RoleAgentList
  /** The agents that already fit the requirement, to pick from before any work starts. */
  agent_choice?: AgentChoice
  /** An agent made from the requirement itself: saved as not active; the person switches it on, then it does the work. */
  new_agent?: NewAgent
  change?: PendingChange
  /** Daily tasks linked to job role tasks: counts and the suggestions waiting for a yes. */
  task_mapping?: TaskMapping
  /** Checking completed tasks and approving them. */
  task_review?: TaskReview
  /** Present when the requirement is about making courses from a module's own records (skills, competencies). */
  course_automation?: CourseAutomationPlan
  course_automation_started?: boolean
  permission?: string
  action?: { label: string; href: string }
  next?: string
}

export interface TaskMapping {
  working?: boolean
  active?: boolean
  agent_name: string | null
  total: number
  linked: number
  unlinked: number
  without_role: number
  not_checked: number
  no_match: number
  can_undo: number
  auto: boolean
  auto_since: string | null
  include_old: boolean
  last_auto: { at: string; checked: number; linked: number; waiting: number; error?: string } | null
  suggestions: { task_id: number; task: string; employee: string; role_task: string; confidence: 'high' | 'medium' | 'low'; reason: string }[]
  saved?: number
  removed?: number
}

export function taskMapping(step: 'activate' | 'suggest' | 'apply' | 'undo' | 'auto' | 'old', body: { task_ids?: number[]; on?: boolean; include_old?: boolean } = {}): Promise<TaskMapping> {
  return aiRequest<TaskMapping>(`/orchestration/task-mapping/${step}`, 'POST', body)
}

export interface TaskReview {
  agent_name: string | null
  waiting: number
  auto: boolean
  send_back: boolean
  preview: { task_id: number; task: string; employee: string; decision: 'approve' | 'unclear'; remark: string; written?: string; attachment?: string }[]
  approved_now?: number
  include_old?: boolean
  active?: boolean
  refused?: string[]
  history: { at: string; task: string; employee: string; outcome: string; decision?: string; remark?: string }[]
  last_auto: { at: string; checked: number; approved: number; sent_back: number; left: number; error?: string } | null
}

export function taskReview(step: 'preview' | 'activate' | 'approve' | 'auto', body: { on?: boolean; send_back?: boolean; include_old?: boolean; task_ids?: number[] } = {}): Promise<TaskReview> {
  return aiRequest<TaskReview>(`/orchestration/task-review/${step}`, 'POST', body)
}

export interface DailyAgent {
  id: number
  name: string
  requirement: string
  on: boolean
  last_at: string | null
  last_status: string | null
  /** Records as the last run read them. */
  tables?: import('./ai-task').RecordTable[]
  answer: string
}

export function dailyAgents(step: 'list' | 'add' | 'run' | 'switch', body: { requirement?: string; id?: number; on?: boolean } = {}): Promise<{ agents: DailyAgent[] }> {
  return step === 'list' ? aiRequest<{ agents: DailyAgent[] }>('/orchestration/daily-agents', 'GET') : aiRequest<{ agents: DailyAgent[] }>(`/orchestration/daily-agents/${step}`, 'POST', body)
}

export const taskMappingStatus = () => aiRequest<TaskMapping>('/orchestration/task-mapping', 'GET')
export const taskReviewStatus = () => aiRequest<TaskReview>('/orchestration/task-review', 'GET')

export interface RoleTask {
  n: number
  function: string
  task: string
  status: 'queued' | 'completed' | 'partly' | 'not_done'
  deliverable: string
  reason: string
  /** Why a task was not done: the data is not there, it needs a person, or it needs another system. */
  blocker: '' | 'not_enough_data' | 'needs_person' | 'needs_system'
  /** The data of this organisation that was read for the task. */
  data: { source: string; total: number }[]
  /** The published procedure (ESO) this task was done by, when it has one. */
  eso?: { id: number; version: number }
}

export interface RoleTasksRun {
  id: string
  status: 'working' | 'paused' | 'done'
  message: string
  role: { id: number; name: string; department: string | null }
  total_tasks: number
  tasks: RoleTask[]
  counts: { completed: number; partly: number; not_done: number; queued: number; total: number }
  note: string
}

export interface AgentOption {
  key: string
  name: string
  purpose: string
  module: string
  kind: string
  active: boolean
  why_not: string | null
  last_run: { at: string; status: string } | null
  matched: string[]
}

export interface AgentChoice {
  requirement: string
  /** What the engine understood, shown before anything is done. */
  understanding?: { goal: string; output: string[]; reads: string[]; changes: string }
  agents: AgentOption[]
}

export interface RoleCandidate {
  id: number
  name: string
  department: string | null
  checks: { description: boolean; tasks: boolean; skills: boolean; tools: boolean }
  score: number
  ready: boolean
  missing: string[]
  counts: { tasks: number; skills: number; agent_tasks: number }
  agent_id: number | null
}

export interface RoleAgentList {
  institute: string | null
  department: string | null
  not_ready: number
  ready: number
  total: number
  candidates: RoleCandidate[]
}

export interface RoleAgentBuilt {
  id: number
  key: string
  name: string
  role: string
  department: string | null
  status: string
  tools: string[]
  tasks: number
  skills: number
  already_existed: boolean
}

const BASE = '/orchestration/engine'

export function runEngine(input: {
  requirement: string
  module?: string
  answers?: { question: string; answer: string }[]
  build_anyway?: boolean
  /** An agent that already exists, chosen by the person: the work goes to it. */
  use_agent?: string
  /** The person chose to make a new agent instead of using one that exists. */
  skip_choice?: boolean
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

/** Works on the next few tasks of a job-role run; the screen calls this while it says "working". */
export function continueRoleTasks(id: string): Promise<RoleTasksRun> {
  return aiRequest<RoleTasksRun>(`${BASE}/role-tasks/${encodeURIComponent(id)}/continue`, 'POST', {})
}

/** The person picked a job role: its draft agent is built from the role's own data. */
export function buildRoleAgent(jobRoleId: number): Promise<RoleAgentBuilt> {
  return aiRequest<RoleAgentBuilt>(`${BASE}/role-agent`, 'POST', { job_role_id: jobRoleId })
}

export interface NewAgent {
  id: number
  key: string
  name: string
  purpose: string
  status: string
  already_existed: boolean
  requirement: string
}

export interface MyRoleAgent {
  /** Made from a job role, or from a requirement. */
  kind?: 'job_role' | 'requirement'
  id: number
  job_role_id: number
  key: string
  name: string
  description: string
  department: string
  tools: string[]
  status: string
  created_at: string | null
}

/** Every agent made from a job role in the signed-in organisation. */
export function listRoleAgents(): Promise<{ agents: MyRoleAgent[] }> {
  return aiRequest<{ agents: MyRoleAgent[] }>(`${BASE}/role-agents`, 'GET')
}

/** The agent is given its job: every task of its role, worked on and reported as completed / partly done / not done. */
export function startRoleAgentTasks(agentId: number): Promise<RoleTasksRun> {
  return aiRequest<RoleTasksRun>(`${BASE}/role-agent/${agentId}/tasks`, 'POST', {})
}

/** The agent is given a request in plain words; it works with the application's own APIs and asks before any change. */
export function startRoleAgentWork(agentId: number, request: string): Promise<TaskState> {
  return aiRequest<TaskState>(`${BASE}/role-agent/${agentId}/work`, 'POST', { request })
}

/** The person's yes to switching a job-role agent on (active) or pausing it. */
export function setRoleAgentActive(agentId: number, active: boolean): Promise<{ id: number; key: string; name: string; status: string }> {
  return aiRequest(`${BASE}/role-agent/${agentId}/status`, 'POST', { active })
}

/** Opens a finished or running job-role run again, by its id. */
export function getRoleTasksRun(id: string): Promise<RoleTasksRun> {
  return aiRequest<RoleTasksRun>(`${BASE}/role-tasks/${encodeURIComponent(id)}`, 'GET')
}

export interface RoleRunSummary {
  id: string
  at: string
  status: 'working' | 'paused' | 'done'
  counts: RoleTasksRun['counts']
}

/** The runs a job-role agent has already made, newest first. */
export function listRoleAgentRuns(agentId: number): Promise<{ runs: RoleRunSummary[] }> {
  return aiRequest<{ runs: RoleRunSummary[] }>(`${BASE}/role-agent/${agentId}/runs`, 'GET')
}
