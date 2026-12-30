/**
 * Workflows and Schedules: the client of `/api/platform/automations`.
 *
 * Mirrors `app/Http/Controllers/Platform/AutomationController.php` and `AutomationRunController.php` in hp_erp (Docs/platform-services/workflows-schedules/
 * CONTRACT.md section 10). One object serves both halves of the old menus: a schedule is only one way a workflow starts (`trigger.kind`), so there is no separate
 * "schedule" type here.
 *
 * ── THINGS A SCREEN MUST NOT GET WRONG ──────────────────────────────────────
 *
 * - Every time the server sends for a RUN is `{ utc, local, label }`. `label` is already written in the organisation's own zone with the zone named
 *   ("Fri 18 Dec 2026, 4:00 PM (Asia/Kolkata)"); show that, never `new Date(utc).toLocaleString()` (the browser's zone is not the organisation's).
 * - `errors` on a 422 is `{ "steps.0.params.to": "one plain sentence" }`: a STRING per field, not the list the older platform endpoints send. `fieldErrorsOf`
 *   reads either shape. The keys are exactly where the sentence belongs: `name`, `trigger.kind`, `trigger.event`, `trigger.rule.<field>`, `conditions.<i>.<field>`,
 *   `steps`, `steps.<i>.key`, `steps.<i>.type`, `steps.<i>.params.<param>`, `steps.<i>.when.<j>.<field>`, `settings.<name>`.
 * - What a person cannot see is 404, never 403. A 403 means "you can see it but may not do this".
 * - `can` on a row is what THIS person may do to THAT workflow. Draw a button only when it is true; the server decides again anyway.
 * - Reading never needs the clock to be alive, but a scheduled workflow only starts while it is: show `ClockHealth` wherever a schedule is shown.
 */

import { platformRequest, type PlatformPage } from './client'

// ─── vocabulary ────────────────────────────────────────────────────────────────────────────────────────────────────────────────────

/** Who a workflow is for. `role` and `tenant` are the only scopes that may change shared records of a module. */
export type AutomationScopeType = 'personal' | 'team' | 'department' | 'role' | 'tenant'

export type AutomationStatus = 'draft' | 'active' | 'paused' | 'archived'

/** How a workflow starts. A schedule is a trigger kind. */
export type AutomationTriggerKind = 'manual' | 'event' | 'schedule'

export type RunStatus = 'queued' | 'running' | 'waiting' | 'succeeded' | 'failed' | 'cancelled' | 'skipped' | 'missed'

export type StepStatus = 'pending' | 'running' | 'waiting' | 'succeeded' | 'failed' | 'skipped' | 'retry_wait' | 'cancelled'

/** The module a workflow belongs to: `platform` means "no one module" (and is what every personal workflow is). */
export type AutomationModule = string

export type ScheduleFrequency = 'once' | 'hourly' | 'daily' | 'weekly' | 'monthly' | 'yearly'

export type Weekday = 'MO' | 'TU' | 'WE' | 'TH' | 'FR' | 'SA' | 'SU'

export type ConditionOperator = '=' | '!=' | '>' | '>=' | '<' | '<=' | 'in' | 'not_in' | 'contains' | 'is_empty' | 'is_not_empty'

export type OverlapPolicy = 'skip' | 'queue_one' | 'allow'

export type MisfirePolicy = 'fire_once' | 'skip' | 'catch_up'

// ─── the definition document (what the builder writes and the server validates) ────────────────────────────────────────────────────

export interface ScheduleRuleDoc {
  freq: ScheduleFrequency
  /** Every N days, weeks, months, years, or hours. 1 when left empty. */
  interval: number
  /** Weekly: the days; monthly "first Monday": exactly one. Empty otherwise. */
  byweekday: Weekday[]
  /** Monthly: days of the month, 1 to 31, or -1 for the last day. Yearly: exactly one. */
  bymonthday: number[]
  /** Monthly "first Monday": 1 to 4, or -1 for the last. */
  bysetpos: number | null
  /** Yearly: 1 to 12. */
  month: number | null
  /** `HH:MM`, 24-hour, in `tz`. */
  time: string
  /** An IANA zone name from the registry's `zones` (or any name PHP knows). */
  tz: string
  /** `YYYY-MM-DD`: the first date, and for hourly the anchor of the phase. */
  start: string
  until: string | null
  count: number | null
}

export interface ConditionDoc {
  field: string
  op: ConditionOperator
  /** Absent for `is_empty` and `is_not_empty`. */
  value?: string | number | boolean | string[] | null
}

export interface StepDoc {
  /** Lower-case letters, digits and underscores; unique inside the workflow. The server names an empty one `s<position>`. */
  key: string
  /** An action key from the registry, or `wait`. */
  type: string
  /** Step-level conditions: the step is skipped unless all hold. */
  when: ConditionDoc[]
  params: Record<string, string | number | boolean | null>
}

export interface SettingsDoc {
  /** 0 to 3 extra attempts for a failure that may pass. */
  retries: number
  overlap: OverlapPolicy
  misfire: MisfirePolicy
  /** 0 to 1440: how late a missed slot may still fire. */
  misfire_grace_min: number
  /** 0 (never) to 20 failed runs in a row before the workflow pauses itself. */
  pause_after_failures: number
}

export interface TriggerDoc {
  kind: AutomationTriggerKind
  /** `event` only: an event type from the registry's `triggers`. */
  event?: string
  /** `event` only: `self` listens for events about the owner alone (personal workflows). */
  subject?: 'any' | 'self'
  /** `schedule` only. */
  rule?: ScheduleRuleDoc
}

export interface DefinitionDoc {
  trigger: TriggerDoc
  conditions: ConditionDoc[]
  steps: StepDoc[]
  settings: SettingsDoc
  /** Written by the server when a version is published. */
  meta?: { summary?: string }
}

/** What a client may send: everything but `trigger.kind` can be left out of a draft, and the server fills the defaults in. */
export type DefinitionInput = {
  trigger?: Partial<TriggerDoc>
  conditions?: ConditionDoc[]
  steps?: Array<Partial<StepDoc> & { type?: string }>
  settings?: Partial<SettingsDoc>
}

// ─── times ─────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────

/** An instant of a run, three ways. Show `label`. */
export interface AutomationTime {
  /** `2026-12-18T10:30:00Z` */
  utc: string
  /** `2026-12-18T16:00:00+05:30` in the organisation's zone */
  local: string
  /** `Fri 18 Dec 2026, 4:00 PM (Asia/Kolkata)` */
  label: string
}

/** An upcoming time of a schedule. */
export interface UpcomingRun {
  utc: string
  label: string
  /** Present in a preview only. */
  local?: string
}

// ─── workflows ─────────────────────────────────────────────────────────────────────────────────────────────────────────────────────

export interface AutomationAbilities {
  edit: boolean
  /** The workflow is on, starts by hand or by schedule, and this person may run it. */
  run: boolean
  /** Pause when it is on, start again when it is paused. */
  pause: boolean
  archive: boolean
}

export interface AutomationLastRun {
  id: number
  status: RunStatus
  status_label: string
  /** ISO UTC; format it with the organisation's zone from `zone`. */
  at: string | null
}

export interface AutomationRow {
  id: number
  name: string
  description: string | null
  module: AutomationModule
  /** The modules whose steps or events the workflow uses. */
  modules: string[]
  scope_type: AutomationScopeType
  /** What the scope points at: the department or role id, the manager's or the person's user id; 0 for the whole organisation. The builder needs it to ask "what would this do?" for a workflow it is editing. */
  scope_ref: number
  /** "Whole organisation", "Department: Finance", "Role: HR Manager", "Just the owner" ... */
  scope_label: string
  owner: { id: number; name: string | null }
  status: AutomationStatus
  trigger_kind: AutomationTriggerKind
  /** The whole workflow as one plain sentence: "Every week on Monday at 9:00 AM (Asia/Kolkata), give each person a task." */
  sentence: string
  last_run: AutomationLastRun | null
  /** ISO UTC; only for an active scheduled workflow. */
  next_run_at: string | null
  runs_7d: { done: number; failed: number; other: number }
  /** Paused, or its last run failed. */
  needs_attention: boolean
  paused_reason: string | null
  can: AutomationAbilities
  /** The zone to show this row's times in. */
  zone: string
}

export interface AutomationScheduleState {
  next_fire_at: string | null
  last_fire_at: string | null
  fired_count: number
  overlap: OverlapPolicy
  misfire: MisfirePolicy
  misfire_grace_min: number
  /** A "once" schedule that has fired, or a rule that has run out. */
  finished: boolean
}

export interface AutomationVersionRow {
  version: number
  summary: string | null
  by: string | null
  at: string | null
}

export interface AutomationDetail extends AutomationRow {
  /** The published definition, or the draft being worked on. */
  definition: DefinitionDoc
  is_draft: boolean
  timezone: string
  schedule: AutomationScheduleState | null
  /** The next five times, for an active scheduled workflow. */
  next_runs: UpcomingRun[]
  versions: AutomationVersionRow[]
  /** For a draft: what is still missing, keyed like `fieldErrorsOf`. */
  problems: Record<string, string>
}

export interface AutomationFilters {
  /** Also picks which module's right is checked, so a module screen always passes its own. */
  module?: string
  scope?: AutomationScopeType
  status?: AutomationStatus
  trigger?: AutomationTriggerKind
  /** A word in the name. */
  q?: string
  /** `1`: only mine. */
  mine?: 0 | 1
  page?: number
  /** 1 to 100; 25 when left out. */
  limit?: number
}

export interface AutomationInput {
  name: string
  description?: string | null
  /** Left out: the server files it under the module the steps belong to, or `platform`. */
  module?: string
  scope_type: AutomationScopeType
  /** Department id (department), profile id (role), manager id (team). Ignored for personal and organisation. */
  scope_ref?: number
  definition: DefinitionInput
  /** The template it was started from, for the record. */
  template_key?: string
}

/** What saving says. `problems` is empty when the draft is complete; a draft with problems is still saved. */
export interface AutomationSaved {
  id: number
  problems: Record<string, string>
  /** A live workflow publishes a new version; null for a draft. */
  version?: number | null
}

export interface AutomationPreviewStep {
  key: string
  type: string
  sentence: string
  /** How many people the step would reach right now; null when it cannot be told yet. */
  reaches: number | null
  /** Why it cannot be told ("Nobody reports to the owner of this workflow."). */
  note: string | null
}

/** "Try it": nothing is saved and nothing happens. */
export interface AutomationPreview {
  problems: Record<string, string>
  sentence: string
  /** The next five times of a schedule, in the schedule's own zone. */
  next_runs: UpcomingRun[]
  steps: AutomationPreviewStep[]
  modules: string[]
}

export interface AutomationPreviewInput {
  scope_type: AutomationScopeType
  scope_ref?: number
  definition: DefinitionInput
  /** An event workflow: preview as if the event were about this person. */
  sample_user_id?: number
}

// ─── runs ──────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────

export interface AutomationRunStep {
  key: string
  /** What the step does, as a sentence: "Give each person in the department a task". */
  sentence: string
  status: StepStatus
  status_label: string
  /** What it did, in one plain sentence. */
  result: string | null
  /** What went wrong, in one plain sentence. Never SQL, never a stack trace. */
  error: string | null
  records_affected: number
  next_attempt_at: AutomationTime | null
  started_at: AutomationTime | null
  finished_at: AutomationTime | null
}

export interface AutomationRun {
  id: number
  automation: { id: number; name: string; module: string } | null
  status: RunStatus
  status_label: string
  trigger_kind: AutomationTriggerKind
  /** Why it ran: "It was due at Mon 21 Dec 2026, 10:00 AM (Asia/Kolkata).", "Asha Rao pressed Run.", "A person joined, and it was about Meera Shah." */
  why: string
  /** The person an event or a personal workflow is about. */
  subject: string | null
  created_at: AutomationTime | null
  scheduled_for: AutomationTime | null
  started_at: AutomationTime | null
  finished_at: AutomationTime | null
  duration_seconds: number | null
  /** What the whole run did. */
  summary: string | null
  /** Why it failed, was skipped or was missed. */
  reason: string | null
  records_affected: number
  /** What happens next, for a run still going. */
  next: string | null
  can_cancel: boolean
  can_retry: boolean
}

/** One run with its steps (the detail view). */
export interface AutomationRunDetail extends AutomationRun {
  steps: AutomationRunStep[]
}

export interface AutomationRunFilters {
  automation_id?: number
  /** The workflow's own module (the same word the list filters on; `platform` is the "several areas" filing). */
  module?: string
  status?: RunStatus
  /** ISO date or date-time. */
  from?: string
  to?: string
  page?: number
  limit?: number
}

// ─── the clock ─────────────────────────────────────────────────────────────────────────────────────────────────────────────────────

export type ClockState = 'running' | 'late' | 'stopped' | 'never'

export interface ClockHost {
  host: string
  last_tick_at: string
  last_ok_at: string | null
  ticks: number
  last_duration_ms: number
  last_error: string | null
}

export interface ClockHealth {
  status: ClockState
  /** One plain sentence for the strip: "The clock is running." / "The clock is not running. ..." */
  message: string
  last_tick_at: string | null
  seconds_since: number | null
  hosts: ClockHost[]
  /** Schedules and runs whose time has come and have not started yet. */
  due_now: number
  /** Runs claimed by a worker that stopped. */
  stuck_runs: number
  /** The server's own clock (ISO UTC) when it answered. "How long ago" is measured against this, never against the visitor's computer. */
  now?: string
  /** The organisation's own time zone, so the clock's Details can name a day in the organisation's calendar without another request. */
  zone?: string
  /**
   * How often the clock really starts, from the gaps between its starts and not from the age of the last one (docs: Docs/week-2026-12-28/S4-CLOCK-CONTRACT.md). `every_minute`,
   * `slow` (a start every few minutes, such as every 30) or `unknown`. Absent from a server older than the contract: the strip then draws what it always drew.
   */
  rhythm?: ClockRhythm
  /** The typical gap between starts, in seconds, or null when there are too few starts to tell. */
  cadence_seconds?: number | null
  /** `failing`: the clock starts, but nothing it starts gets done (every recent start failed or never reported). Null otherwise. */
  problem?: 'failing' | null
  /** The starts of the last hour, oldest first, at most 60: the one-hour picture. */
  ticks?: ClockTick[]
  /** When the clock last started, whatever came of it (ISO UTC), or null. */
  ledger_last_start_at?: string | null
}

export type ClockRhythm = 'every_minute' | 'slow' | 'unknown'

export interface ClockTick {
  /** ISO UTC. */
  at: string
  outcome: 'ok' | 'failed' | 'skipped' | 'open'
}

/** A page of workflows or runs, with the server's clock and (for runs) the organisation's zone. */
export type AutomationPage<T> = PlatformPage<T> & {
  /** The server's own clock (ISO UTC) when it answered. */
  now?: string
  /** Runs only: the organisation's own time zone, so a screen need not fetch the whole catalogue to learn it. */
  zone?: string
}

// ─── what the builder offers ──────────────────────────────────────────────────────────────────────────────────────────────────────

export interface RegistryField {
  key: string
  label: string
  type: string
  options: string[]
}

/** An event that may start a workflow. */
export interface RegistryTrigger {
  type: string
  label: string
  module: string
  description: string
  /** False: it is not about one person, so only role and organisation workflows may listen for it. */
  has_subject: boolean
  /** The facts a condition may test and a `{{word}}` may use. */
  fields: RegistryField[]
}

export type RegistryParamType = 'string' | 'text' | 'number' | 'bool' | 'enum' | 'target' | 'id' | 'path'

export interface RegistryParam {
  key: string
  label: string
  type: RegistryParamType
  required: boolean
  /** `enum`: the choices. */
  options: string[]
  min: number | null
  max: number | null
  default: string | number | boolean | null
  help: string
  /**
   * What an `id` parameter picks, so the builder can draw a list and not a box for a number: `lms.course` is a course of this organisation. Empty for every
   * other type. An `id` whose `pick` the builder does not know cannot be helped to choose: say so, never show a bare number box.
   */
  pick: string
}

/** A thing a step may do. */
export interface RegistryAction {
  key: string
  label: string
  module: string
  /** `records`: changes shared records, so only role and organisation workflows may use it. */
  affects: 'targets' | 'records'
  description: string
  params: RegistryParam[]
}

export interface RegistryScope {
  key: AutomationScopeType
  /** The `to` words a step of this scope may use: owner, subject, subject_manager, subject_department_head, team, department, user, role. */
  targets: string[]
}

/** A ready-made workflow: a complete valid draft the builder pre-fills; nothing is saved until the person saves. */
export interface RegistryTemplate {
  key: string
  title: string
  /** Who it suits. */
  for: string
  about: string
  scope_type: AutomationScopeType
  module: string
  name: string
  definition: DefinitionDoc
}

export interface AutomationRegistry {
  modules: string[]
  triggers: RegistryTrigger[]
  actions: RegistryAction[]
  scopes: RegistryScope[]
  /** The organisation's own zone. */
  timezone: string
  /** The zones to offer: the organisation's own first. */
  zones: string[]
  templates: RegistryTemplate[]
  limits: { max_steps: number; max_people_per_step: number }
  /** The role keys a `role:<key>` target may name. */
  roles: string[]
}

// ─── calls ─────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────

const BASE = '/automations'

type Query = Record<string, string | number | undefined>

function query(filters: object | undefined): Query | undefined {
  if (!filters) return undefined
  const out: Query = {}
  for (const [key, value] of Object.entries(filters as Record<string, unknown>)) {
    if (value === undefined || value === null || value === '') continue
    out[key] = typeof value === 'number' ? value : String(value)
  }

  return out
}

export function listAutomations(filters?: AutomationFilters): Promise<AutomationPage<AutomationRow>> {
  return platformRequest<AutomationPage<AutomationRow>>(BASE, query(filters))
}

export function getAutomation(id: number): Promise<AutomationDetail> {
  return platformRequest<AutomationDetail>(`${BASE}/${id}`)
}

export function getAutomationRegistry(): Promise<AutomationRegistry> {
  return platformRequest<AutomationRegistry>(`${BASE}/registry`)
}

export function getClockHealth(): Promise<ClockHealth> {
  return platformRequest<ClockHealth>(`${BASE}/health`)
}

export function createAutomation(input: AutomationInput): Promise<AutomationSaved> {
  return platformRequest<AutomationSaved>(BASE, undefined, { method: 'POST', body: input })
}

export function updateAutomation(
  id: number,
  input: { name?: string; description?: string | null; definition?: DefinitionInput },
): Promise<AutomationSaved> {
  return platformRequest<AutomationSaved>(`${BASE}/${id}`, undefined, { method: 'PUT', body: input })
}

/** Switch a finished draft on. A 422 lists what is still missing (`fieldErrorsOf`). */
export function activateAutomation(id: number): Promise<{ id: number; status: AutomationStatus }> {
  return platformRequest(`${BASE}/${id}/activate`, undefined, { method: 'POST', body: {} })
}

export function pauseAutomation(id: number): Promise<{ id: number; status: AutomationStatus }> {
  return platformRequest(`${BASE}/${id}/pause`, undefined, { method: 'POST', body: {} })
}

/** "Start again" for a paused workflow. A schedule never back-fills what it missed while paused. */
export function resumeAutomation(id: number): Promise<{ id: number; status: AutomationStatus }> {
  return platformRequest(`${BASE}/${id}/resume`, undefined, { method: 'POST', body: {} })
}

export function archiveAutomation(id: number): Promise<{ id: number }> {
  return platformRequest(`${BASE}/${id}`, undefined, { method: 'DELETE' })
}

/**
 * Press Run: queues a run, answers 202, and the clock carries it out within a minute. Pass the same `idempotencyKey` for the same click (a double click, a
 * retry after a dropped connection) and only one run is made.
 */
export function runAutomationNow(id: number, idempotencyKey?: string): Promise<{ run_id: number; created: boolean; status: RunStatus }> {
  return platformRequest(`${BASE}/${id}/run`, undefined, { method: 'POST', body: idempotencyKey ? { idempotency_key: idempotencyKey } : {} })
}

/** "Try it": validates, writes the plan in plain words, lists the next five times and how many people each step reaches. Saves nothing. */
export function previewAutomation(input: AutomationPreviewInput): Promise<AutomationPreview> {
  return platformRequest<AutomationPreview>(`${BASE}/preview`, undefined, { method: 'POST', body: input })
}

export function listAutomationRuns(filters?: AutomationRunFilters): Promise<AutomationPage<AutomationRun>> {
  return platformRequest<AutomationPage<AutomationRun>>(`${BASE}/runs`, query(filters))
}

export function getAutomationRun(id: number): Promise<AutomationRunDetail> {
  return platformRequest<AutomationRunDetail>(`${BASE}/runs/${id}`)
}

export function cancelAutomationRun(id: number): Promise<{ run_id: number; status: RunStatus }> {
  return platformRequest(`${BASE}/runs/${id}/cancel`, undefined, { method: 'POST', body: {} })
}

/** Try a failed run again (at most five times by hand). */
export function retryAutomationRun(id: number): Promise<{ run_id: number; status: RunStatus }> {
  return platformRequest(`${BASE}/runs/${id}/retry`, undefined, { method: 'POST', body: {} })
}

// ─── errors ────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────

/**
 * The field sentences of a failed call, whichever shape the server used. This API sends a string per field; the older platform endpoints send a list, and
 * `PlatformApiError` is typed for the list. An empty object when the failure had no fields (a 403, a 404, a dropped connection).
 */
export function fieldErrorsOf(cause: unknown): Record<string, string> {
  const raw = (cause as { fieldErrors?: Record<string, unknown> } | null)?.fieldErrors
  if (!raw || typeof raw !== 'object') return {}

  const out: Record<string, string> = {}
  for (const [key, value] of Object.entries(raw)) {
    const first = Array.isArray(value) ? value.find((v) => typeof v === 'string' && v.trim() !== '') : value
    if (typeof first === 'string' && first.trim() !== '') out[key] = first
  }

  return out
}
