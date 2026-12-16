/**
 * The Process builder's payloads, as `docs/platform-services/process-builder/CONTRACT.md` section 5 writes them.
 *
 * Where the contract names a shape (ProcessSummary, ProcessDetail, Run, RunStep) the field names here are the contract's. Where it only names a list (the catalogue: modules,
 * departments, groups, templates, step types, assignee types) the item shapes are this file's reading of section 5.1, and `read.ts` fills what is missing with a safe default
 * so a screen never has to ask "is this array there". Anything optional is marked so, and a screen never relies on it for a decision the server owns.
 */

export type ScopeType = 'organization' | 'module' | 'department'
/** `active` is what a person reads as "Published": a snapshot exists and runs may start. */
export type ProcessStatus = 'draft' | 'active' | 'archived'
export type StartPolicy = 'everyone' | 'builders'

export type StepType =
  | 'start'
  | 'end'
  | 'task'
  | 'approval'
  | 'decision'
  | 'milestone'
  | 'wait_delay'
  | 'notification'
  | 'sop_reference'
  | 'policy_reference'
  | 'rule_reference'
  | 'sub_process'

export type AssigneeType =
  | 'specific_user'
  | 'role'
  | 'department_head'
  | 'dynamic_field'
  | 'run_starter'
  | 'previous_doer'
  | 'subject_manager'

export type SlaUnit = 'hours' | 'days'

/** One thing wrong with a process. `node_key` names the step it is about, or null when it is about the whole process. */
export interface Problem {
  code: string
  node_key: string | null
  message: string
}

export interface ProcessCan {
  edit: boolean
  delete: boolean
  start: boolean
  publish: boolean
}

export interface ProcessSummary {
  id: number
  name: string
  code: string | null
  description: string | null
  scope_type: ScopeType
  module_key: string | null
  module_label: string | null
  submodule_key: string | null
  submodule_label: string | null
  department_id: number
  department_name: string | null
  group_key: string | null
  group_label: string | null
  group_is_custom: boolean
  status: ProcessStatus
  current_version: number
  is_template: boolean
  start_policy: StartPolicy
  step_count: number
  running_runs: number
  updated_at: string | null
  updated_by_name: string | null
  can: ProcessCan
}

export interface StepRow {
  node_key: string
  step_type: StepType
  title: string
  description: string | null
  assignee_type: AssigneeType | null
  assignee_value: string | null
  assignee_label: string | null
  sla_value: number | null
  sla_unit: SlaUnit | null
  linked_sop_id: number | null
  linked_policy_id: number | null
  linked_rule_id: number | null
  is_required: boolean
  config: Record<string, unknown>
  position_x: number
  position_y: number
  order: number
}

export interface EdgeRow {
  source_node_key: string
  target_node_key: string
  label: string | null
  order: number
}

export interface ProcessDetail extends ProcessSummary {
  steps: StepRow[]
  edges: EdgeRow[]
  validation: Problem[]
  /** The working copy differs from the published version. A server that does not say is read as "yes" (`read.ts`), so Publish stays prominent rather than being quietly demoted. */
  unpublished_changes: boolean
  etag: string
}

/** What `PUT /processes/{id}/graph` and `PUT /processes/{id}` answer: the new etag and the problems the server found. A full detail is accepted too. */
export interface SaveResult {
  etag: string | null
  validation: Problem[]
  detail: ProcessDetail | null
}

export interface PublishResult {
  current_version: number | null
  status: ProcessStatus | null
  validation: Problem[]
}

export interface VersionRow {
  version: number
  is_current: boolean
  created_at: string | null
  created_by_name: string | null
  name: string | null
  steps: StepRow[]
  edges: EdgeRow[]
  /** A comparison with the version before it, as a list of sentences, when the server sent one. `read.ts` keeps it as written; `diff.ts` computes one when absent. */
  changes: string[] | null
  /** The server's own one-sentence account of what changed (`changes.summary`: "3 steps changed."), when it sent one. History shows it as written. */
  summary: string | null
}

/* ── the catalogue (GET /catalog) ─────────────────────────────────────────── */

export interface CatalogCan {
  view: boolean
  add: boolean
  edit: boolean
  delete: boolean
}

export interface CatalogSubmodule {
  key: string
  label: string
  process_count: number | null
}

export interface CatalogModule {
  key: string
  label: string
  process_count: number | null
  submodules: CatalogSubmodule[]
  can: CatalogCan
}

export interface CatalogDepartment {
  id: number
  name: string
  process_count: number | null
}

export interface CatalogGroup {
  key: string
  label: string
  /** A group made for one module; null for a standard group, which every module may use. */
  module_key: string | null
  is_custom: boolean
}

export interface TemplateStep {
  title: string
  step_type: StepType
  actor_hint: string | null
}

export interface CatalogTemplate {
  key: string
  name: string
  description: string | null
  group_key: string | null
  module_key: string | null
  step_count: number
  steps: TemplateStep[]
}

export interface CatalogStepType {
  key: StepType
  label: string
  description: string | null
}

export interface CatalogAssigneeType {
  key: AssigneeType
  label: string
  /** For `role`: the roles a step may be given to. */
  options: Array<{ value: string; label: string }>
}

export interface Catalog {
  modules: CatalogModule[]
  departments: CatalogDepartment[]
  groups: CatalogGroup[]
  templates: CatalogTemplate[]
  step_types: CatalogStepType[]
  assignee_types: CatalogAssigneeType[]
  organization_process_count: number | null
  /** What this person may do to the processes of the whole organisation, and to those of a department (Track B sends both beside the modules' own `can`). */
  organization_can: CatalogCan
  department_can: CatalogCan
  /** Whether the person may make a process anywhere at all (any one `add` right, in any place). */
  can_add: boolean
}

/* ── lists ────────────────────────────────────────────────────────────────── */

export interface ProcessQuery {
  scope?: ScopeType
  module?: string
  submodule?: string
  department?: number
  group?: string
  status?: ProcessStatus
  q?: string
  templates?: boolean
  page?: number
  limit?: number
}

export interface Page<T> {
  rows: T[]
  total: number
  page: number
  per_page: number
  has_more: boolean
}

/* ── import ───────────────────────────────────────────────────────────────── */

export interface ImportStep {
  title: string
  step_type: StepType
  actor_hint: string | null
}

/**
 * A line the list reader had something to say about, with where it is and what to do about it.
 *
 * `problem` is a line that was NOT read as a step; `note` is a line that was read, with a caveat (a tag it took for another, a name it had to cut). A server that does not say is
 * read as `problem`: counting a line as read when it was not would be the worse mistake.
 */
export interface ImportIssue {
  line: number
  text: string | null
  message: string
  severity: 'problem' | 'note'
}

export interface ImportPreview {
  steps: ImportStep[]
  issues: ImportIssue[]
}

/* ── runs ─────────────────────────────────────────────────────────────────── */

export type RunStatus = 'running' | 'completed' | 'cancelled'
export type RunStepState = 'done' | 'now' | 'next' | 'upcoming' | 'skipped' | 'cancelled'
export type Attention = 'needs_person' | 'needs_attention'

export interface WaitingOn {
  node_key: string
  title: string
  assignee_id: number | null
  assignee_name: string | null
  due_at: string | null
  task_id: number | null
}

export interface RunStepCan {
  complete?: boolean
  claim?: boolean
  skip?: boolean
  reassign?: boolean
  override?: boolean
}

export interface RunStep {
  /** Null for an upcoming step: it has no row yet, it is read from the snapshot. */
  id: number | null
  node_key: string
  title: string
  step_type: StepType
  state: RunStepState
  status: string | null
  assignee_user_id: number | null
  assignee_name: string | null
  assignee_label: string | null
  due_at: string | null
  started_at: string | null
  completed_at: string | null
  completed_by_name: string | null
  outcome: string | null
  notes: string | null
  task: { id: number; status: string | null } | null
  attention: Attention | null
  /** What the server says this person may do with the step. Absent: the screen works it out from who started the run and who holds the step, and the server still decides. */
  can: RunStepCan | null
}

export interface RunEvent {
  at: string | null
  by: string | null
  text: string
}

export interface Run {
  id: number
  process_id: number
  process_name: string
  process_version: number
  scope_type: ScopeType
  module_key: string | null
  department_id: number
  subject_type: string | null
  subject_id: number | null
  subject_label: string | null
  name: string | null
  status: RunStatus
  progress: { done: number; total: number }
  started_by: number | null
  started_by_name: string | null
  started_at: string | null
  completed_at: string | null
  waiting_on: WaitingOn[]
  steps: RunStep[]
  definition: { steps: StepRow[]; edges: EdgeRow[] }
  events: RunEvent[]
  /** Run-level rights, when the server sends them. */
  can: { cancel?: boolean; reassign?: boolean; override?: boolean } | null
}

export interface RunSummary {
  id: number
  process_id: number
  process_name: string
  name: string | null
  subject_label: string | null
  status: RunStatus
  progress: { done: number; total: number }
  started_by_name: string | null
  started_at: string | null
  completed_at: string | null
  waiting_on: WaitingOn[]
  /** The rail of this run, when the list carries one. */
  steps: RunStep[]
}

/** A step of someone's role that nobody has taken yet (`GET /queue`). */
export interface QueueItem {
  run_id: number
  node_key: string
  step_title: string
  process_name: string
  run_name: string | null
  subject_label: string | null
  role_label: string | null
  due_at: string | null
}

export interface StartRunInput {
  subject_label?: string
  name?: string
  idempotency_key: string
}

export interface CompleteStepInput {
  outcome?: string
  notes?: string
  override_reason?: string
}

export interface CreateProcessInput {
  name: string
  scope_type: ScopeType
  module_key?: string
  submodule_key?: string
  department_id?: number
  group_key?: string
  from:
    | { kind: 'blank' }
    | { kind: 'template'; key: string }
    | { kind: 'process'; id: number }
    | { kind: 'import'; spec: string }
}
