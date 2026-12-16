/**
 * Turns what the server sent into the shapes in `types.ts`, once, at the edge.
 *
 * The API is built beside these screens, so a field can arrive as `null`, as a number-as-text, or not at all. Reading it here means a screen asks "how many steps" of a number
 * that is there, never of `undefined`; an array is always an array; and a field the contract names but a response leaves out gets a plain default instead of a crash.
 * Nothing here invents a fact: a default is the empty or the safe value, and a screen never takes a decision (a right, a status) from a default it was given.
 */

import { deriveState } from './run-state'
import type {
  Attention, Catalog, CatalogAssigneeType, CatalogCan, CatalogDepartment, CatalogGroup, CatalogModule, CatalogStepType, CatalogSubmodule, CatalogTemplate, EdgeRow,
  ImportIssue, ImportPreview, Page, ProcessCan, ProcessDetail, ProcessStatus, ProcessSummary, Problem, PublishResult, QueueItem, Run, RunEvent, RunStatus,
  RunStep, RunSummary, SaveResult, StartPolicy, StepRow, StepType, TemplateStep, VersionRow, WaitingOn,
} from './types'

type Rec = Record<string, unknown>

const rec = (value: unknown): Rec => (value && typeof value === 'object' && !Array.isArray(value) ? (value as Rec) : {})
const arr = (value: unknown): unknown[] => (Array.isArray(value) ? value : [])

function str(value: unknown, fallback = ''): string {
  if (typeof value === 'string') return value
  if (typeof value === 'number' && Number.isFinite(value)) return String(value)

  return fallback
}

const strOrNull = (value: unknown): string | null => {
  const text = str(value)

  return text === '' ? null : text
}

function num(value: unknown, fallback = 0): number {
  if (typeof value === 'number' && Number.isFinite(value)) return value
  if (typeof value === 'string' && value.trim() !== '' && Number.isFinite(Number(value))) return Number(value)

  return fallback
}

const numOrNull = (value: unknown): number | null => {
  const result = num(value, Number.NaN)

  return Number.isNaN(result) ? null : result
}

function bool(value: unknown, fallback = false): boolean {
  if (typeof value === 'boolean') return value
  if (value === 1 || value === '1') return true
  if (value === 0 || value === '0') return false

  return fallback
}

const STEP_TYPES: ReadonlySet<string> = new Set(['start', 'end', 'task', 'approval', 'decision', 'milestone', 'wait_delay', 'notification', 'sop_reference', 'policy_reference', 'rule_reference', 'sub_process'])
const ASSIGNEE_TYPES: ReadonlySet<string> = new Set(['specific_user', 'role', 'department_head', 'dynamic_field', 'run_starter', 'previous_doer', 'subject_manager'])

/**
 * The kind of a step. One this screen does not know is kept as it is, not turned into a task: the type column is open on purpose (the config can add kinds), and a save that
 * quietly rewrote a step a person did not touch would be worse than a step that is shown plainly as "Step".
 */
function stepType(value: unknown, fallback: StepType = 'task'): StepType {
  if (typeof value === 'string' && STEP_TYPES.has(value)) return value as StepType

  return typeof value === 'string' && value.trim() !== '' ? (value.trim() as StepType) : fallback
}

/** `config` arrives as an object, or as the JSON text of one (the column is text on the older database). */
function config(value: unknown): Record<string, unknown> {
  if (typeof value === 'string') {
    try {
      return rec(JSON.parse(value))
    } catch {
      return {}
    }
  }

  return { ...rec(value) }
}

/* ── problems, steps, edges ───────────────────────────────────────────────── */

export function readProblem(raw: unknown): Problem {
  const item = rec(raw)

  return { code: str(item.code, 'problem'), node_key: strOrNull(item.node_key), message: str(item.message, 'Something is wrong with this process.') }
}

export const readProblems = (raw: unknown): Problem[] => arr(raw).map(readProblem)

export function readStep(raw: unknown, index = 0): StepRow {
  const item = rec(raw)
  const assignee = str(item.assignee_type)
  const unit = str(item.sla_unit)

  return {
    node_key: str(item.node_key),
    step_type: stepType(item.step_type),
    title: str(item.title),
    description: strOrNull(item.description),
    // A way of naming a person that this screen does not know is kept, as the step type is: clearing it on a save would quietly change a step nobody touched.
    assignee_type: assignee === '' ? null : (assignee as StepRow['assignee_type']),
    assignee_value: strOrNull(item.assignee_value),
    assignee_label: strOrNull(item.assignee_label),
    sla_value: numOrNull(item.sla_value),
    sla_unit: unit === 'hours' || unit === 'days' ? unit : null,
    linked_sop_id: numOrNull(item.linked_sop_id),
    linked_policy_id: numOrNull(item.linked_policy_id),
    linked_rule_id: numOrNull(item.linked_rule_id),
    is_required: bool(item.is_required, true),
    config: config(item.config),
    position_x: num(item.position_x),
    position_y: num(item.position_y),
    order: num(item.order, index),
  }
}

export function readEdge(raw: unknown, index = 0): EdgeRow {
  const item = rec(raw)

  return { source_node_key: str(item.source_node_key), target_node_key: str(item.target_node_key), label: strOrNull(item.label), order: num(item.order, index) }
}

/* ── processes ────────────────────────────────────────────────────────────── */

function status(value: unknown): ProcessStatus {
  const text = str(value, 'draft')
  if (text === 'published') return 'active'

  return text === 'active' || text === 'archived' ? text : 'draft'
}

export function readSummary(raw: unknown): ProcessSummary {
  const item = rec(raw)
  const can = rec(item.can)
  const policy = str(item.start_policy)
  const scope = str(item.scope_type, 'department')

  return {
    id: num(item.id),
    name: str(item.name),
    code: strOrNull(item.code),
    description: strOrNull(item.description),
    scope_type: scope === 'organization' || scope === 'module' ? scope : 'department',
    module_key: strOrNull(item.module_key),
    module_label: strOrNull(item.module_label),
    submodule_key: strOrNull(item.submodule_key),
    submodule_label: strOrNull(item.submodule_label),
    department_id: num(item.department_id),
    department_name: strOrNull(item.department_name),
    group_key: strOrNull(item.group_key),
    group_label: strOrNull(item.group_label),
    group_is_custom: bool(item.group_is_custom),
    status: status(item.status),
    current_version: num(item.current_version),
    is_template: bool(item.is_template),
    start_policy: (policy === 'builders' ? 'builders' : 'everyone') as StartPolicy,
    step_count: num(item.step_count),
    running_runs: num(item.running_runs),
    updated_at: strOrNull(item.updated_at),
    updated_by_name: strOrNull(item.updated_by_name),
    can: { edit: bool(can.edit), delete: bool(can.delete), start: bool(can.start), publish: bool(can.publish) } satisfies ProcessCan,
  }
}

export function readDetail(raw: unknown): ProcessDetail {
  const item = rec(raw)

  return {
    ...readSummary(raw),
    steps: arr(item.steps).map(readStep),
    edges: arr(item.edges).map(readEdge),
    validation: readProblems(item.validation),
    // An older server does not say. "Something to publish" is the safe reading: it keeps Publish where a person looks for it, and the server still decides what is published.
    unpublished_changes: bool(item.unpublished_changes, true),
    etag: str(item.etag),
  }
}

export function readPage<T>(raw: unknown, map: (item: unknown) => T): Page<T> {
  const item = rec(raw)
  const rows = (Array.isArray(raw) ? raw : arr(item.rows ?? item.data)).map(map)

  return { rows, total: num(item.total, rows.length), page: num(item.page, 1), per_page: num(item.per_page, rows.length), has_more: bool(item.has_more) }
}

export function readSaveResult(raw: unknown): SaveResult {
  const item = rec(raw)
  const full = Array.isArray(item.steps) && Array.isArray(item.edges)

  return { etag: strOrNull(item.etag), validation: readProblems(item.validation ?? item.problems), detail: full ? readDetail(raw) : null }
}

export function readPublish(raw: unknown): PublishResult {
  const item = rec(raw)
  const published = item.status === undefined ? null : status(item.status)

  return { current_version: numOrNull(item.current_version ?? item.version), status: published, validation: readProblems(item.validation ?? item.problems) }
}

export function readVersion(raw: unknown): VersionRow {
  const item = rec(raw)
  const snapshot = rec(item.snapshot)
  const changes = item.changes ?? item.diff

  return {
    version: num(item.version ?? item.version_number ?? item.n),
    is_current: bool(item.is_current),
    created_at: strOrNull(item.created_at),
    created_by_name: strOrNull(item.created_by_name ?? item.published_by_name),
    name: strOrNull(item.name ?? snapshot.name),
    steps: arr(item.steps ?? snapshot.steps).map(readStep),
    edges: arr(item.edges ?? snapshot.edges).map(readEdge),
    changes: Array.isArray(changes) ? changes.map((entry) => str(typeof entry === 'string' ? entry : rec(entry).text)).filter(Boolean) : null,
    // The server writes `changes` as an object whose `summary` is a sentence ("3 steps changed."); a list of sentences has no summary to read.
    summary: str(rec(changes).summary).trim() || null,
  }
}

/* ── the catalogue ────────────────────────────────────────────────────────── */

function readCan(raw: unknown): CatalogCan {
  const item = rec(raw)
  const known = Object.keys(item).length > 0

  // A catalogue that says nothing about rights is read as "ask the server": nothing is hidden for it, and the server refuses what it will not allow.
  return { view: bool(item.view, true), add: bool(item.add, !known), edit: bool(item.edit, !known), delete: bool(item.delete, !known) }
}

function readSubmodule(raw: unknown): CatalogSubmodule {
  const item = rec(raw)

  return { key: str(item.key ?? item.submodule_key), label: str(item.label ?? item.name), process_count: numOrNull(item.process_count ?? item.count) }
}

function readModule(raw: unknown): CatalogModule {
  const item = rec(raw)

  return {
    key: str(item.key ?? item.module_key),
    label: str(item.label ?? item.name),
    process_count: numOrNull(item.process_count ?? item.count),
    submodules: arr(item.submodules ?? item.children).map(readSubmodule).filter((sub) => sub.key !== ''),
    can: readCan(item.can),
  }
}

function readDepartment(raw: unknown): CatalogDepartment {
  const item = rec(raw)

  return { id: num(item.id ?? item.department_id), name: str(item.name ?? item.department_name), process_count: numOrNull(item.process_count ?? item.count) }
}

export function readGroup(raw: unknown): CatalogGroup {
  const item = rec(raw)
  const key = str(item.key ?? item.group_key)

  return { key, label: str(item.label ?? item.name, key), module_key: strOrNull(item.module_key), is_custom: bool(item.is_custom ?? item.group_is_custom, key.startsWith('u_')) }
}

function readTemplateStep(raw: unknown): TemplateStep {
  const item = rec(raw)

  // A template step carries its hint at the top (`actor_hint`); a step read out of a pasted list carries it in `config` (what the server stores beside the step).
  return { title: str(item.title ?? item.name), step_type: stepType(item.step_type ?? item.type), actor_hint: strOrNull(item.actor_hint ?? item.actor ?? rec(item.config).actor_hint) }
}

function readTemplate(raw: unknown): CatalogTemplate {
  const item = rec(raw)
  const steps = arr(item.steps).map(readTemplateStep).filter((step) => step.step_type !== 'start' && step.step_type !== 'end')

  return {
    key: str(item.key ?? item.template_key),
    name: str(item.name ?? item.label),
    description: strOrNull(item.description),
    group_key: strOrNull(item.group_key ?? item.category),
    module_key: strOrNull(item.module_key),
    step_count: num(item.step_count, steps.length),
    steps,
  }
}

function readStepTypeInfo(raw: unknown): CatalogStepType {
  const item = rec(raw)

  return { key: stepType(item.key ?? item.step_type), label: str(item.label ?? item.name), description: strOrNull(item.description ?? item.hint) }
}

function readAssigneeTypeInfo(raw: unknown): CatalogAssigneeType {
  const item = rec(raw)
  const key = str(item.key ?? item.assignee_type)

  return {
    key: (ASSIGNEE_TYPES.has(key) ? key : 'role') as CatalogAssigneeType['key'],
    label: str(item.label ?? item.name),
    options: arr(item.options).map((option) => ({ value: str(rec(option).value ?? rec(option).key), label: str(rec(option).label ?? rec(option).name) })).filter((option) => option.value !== ''),
  }
}

export function readCatalog(raw: unknown): Catalog {
  const item = rec(raw)
  const modules = arr(item.modules).map(readModule).filter((module) => module.key !== '')
  const can = rec(item.can)
  // The server describes the whole organisation as `organization {label, process_count, can}` and a department's rights as `department_can`, beside each module's own `can`.
  const organization = rec(item.organization)
  const departments = arr(item.departments).map(readDepartment).filter((department) => department.id > 0)
  const organizationCan = readCan(organization.can)
  const departmentCan = readCan(item.department_can)
  // `add` anywhere: the top-level `can.add` when a server says it that way, otherwise any one place that allows it.
  const canAdd = 'add' in can ? bool(can.add, true) : organizationCan.add || (departmentCan.add && departments.length > 0) || modules.some((module) => module.can.add)

  return {
    modules,
    departments,
    groups: arr(item.groups).map(readGroup).filter((group) => group.key !== ''),
    templates: arr(item.templates).map(readTemplate).filter((template) => template.key !== ''),
    step_types: arr(item.step_types).map(readStepTypeInfo),
    assignee_types: arr(item.assignee_types).map(readAssigneeTypeInfo),
    organization_process_count: numOrNull(organization.process_count ?? item.organization_process_count ?? item.organisation_process_count),
    organization_can: organizationCan,
    department_can: departmentCan,
    can_add: canAdd,
  }
}

/* ── import ───────────────────────────────────────────────────────────────── */

function readIssue(raw: unknown): ImportIssue {
  const item = rec(raw)

  // The server words an issue as "Line 3: ..." so that it reads on its own; the screens put the number and the words in front already, so a leading "Line N:" is taken off here
  // and the number is never said twice ("Line 3 “...”: Line 3: ...").
  const message = str(item.message ?? item.reason, 'This line could not be read.').replace(/^Line\s+\d+\s*:\s*/i, '')

  return {
    line: num(item.line ?? item.line_number),
    text: strOrNull(item.text ?? item.source),
    message: message === '' ? 'This line could not be read.' : message,
    // Only a line the server calls a note was read; anything else, or nothing said, was not.
    severity: str(item.severity).trim().toLowerCase() === 'note' ? 'note' : 'problem',
  }
}

export function readPreview(raw: unknown): ImportPreview {
  const item = rec(raw)

  return {
    steps: arr(item.steps).map((entry) => {
      const step = readTemplateStep(entry)

      return { title: step.title, step_type: step.step_type, actor_hint: step.actor_hint }
    }).filter((step) => step.step_type !== 'start' && step.step_type !== 'end'),
    issues: arr(item.issues).map(readIssue),
  }
}

/* ── runs ─────────────────────────────────────────────────────────────────── */

function runStatus(value: unknown): RunStatus {
  const text = str(value, 'running')

  return text === 'completed' || text === 'cancelled' ? text : 'running'
}

function readWaitingOn(raw: unknown): WaitingOn {
  const item = rec(raw)

  return { node_key: str(item.node_key), title: str(item.title), assignee_id: numOrNull(item.assignee_id), assignee_name: strOrNull(item.assignee_name), due_at: strOrNull(item.due_at), task_id: numOrNull(item.task_id) }
}

export function readRunStep(raw: unknown): RunStep {
  const item = rec(raw)
  const task = rec(item.task)
  const attention = str(item.attention)
  const can = rec(item.can)

  return {
    id: numOrNull(item.id),
    node_key: str(item.node_key),
    title: str(item.title),
    step_type: stepType(item.step_type),
    state: deriveState({ state: item.state, status: strOrNull(item.status) }),
    status: strOrNull(item.status),
    assignee_user_id: numOrNull(item.assignee_user_id),
    assignee_name: strOrNull(item.assignee_name),
    assignee_label: strOrNull(item.assignee_label),
    due_at: strOrNull(item.due_at),
    started_at: strOrNull(item.started_at),
    completed_at: strOrNull(item.completed_at),
    completed_by_name: strOrNull(item.completed_by_name),
    outcome: strOrNull(item.outcome),
    notes: strOrNull(item.notes),
    task: item.task && Object.keys(task).length > 0 ? { id: num(task.id), status: strOrNull(task.status) } : null,
    attention: attention === 'needs_person' || attention === 'needs_attention' ? (attention as Attention) : null,
    can: Object.keys(can).length > 0
      ? { complete: typeof can.complete === 'boolean' ? can.complete : undefined, claim: typeof can.claim === 'boolean' ? can.claim : undefined, skip: typeof can.skip === 'boolean' ? can.skip : undefined, reassign: typeof can.reassign === 'boolean' ? can.reassign : undefined, override: typeof can.override === 'boolean' ? can.override : undefined }
      : null,
  }
}

function readEvent(raw: unknown): RunEvent {
  const item = rec(raw)

  return { at: strOrNull(item.at ?? item.created_at), by: strOrNull(item.by ?? item.by_name ?? item.actor_name), text: str(item.text ?? item.message ?? item.summary) }
}

function progress(raw: unknown): { done: number; total: number } {
  const item = rec(raw)

  return { done: num(item.done), total: num(item.total) }
}

export function readRun(raw: unknown): Run {
  const item = rec(raw)
  const definition = rec(item.definition)
  const can = rec(item.can)

  return {
    id: num(item.id),
    process_id: num(item.process_id),
    process_name: str(item.process_name),
    process_version: num(item.process_version),
    scope_type: (['organization', 'module'].includes(str(item.scope_type)) ? str(item.scope_type) : 'department') as Run['scope_type'],
    module_key: strOrNull(item.module_key),
    department_id: num(item.department_id),
    subject_type: strOrNull(item.subject_type),
    subject_id: numOrNull(item.subject_id),
    subject_label: strOrNull(item.subject_label),
    name: strOrNull(item.name),
    status: runStatus(item.status),
    progress: progress(item.progress),
    started_by: numOrNull(item.started_by),
    started_by_name: strOrNull(item.started_by_name),
    started_at: strOrNull(item.started_at),
    completed_at: strOrNull(item.completed_at),
    waiting_on: arr(item.waiting_on).map(readWaitingOn),
    steps: arr(item.steps).map(readRunStep),
    definition: { steps: arr(definition.steps).map(readStep), edges: arr(definition.edges).map(readEdge) },
    events: arr(item.events).map(readEvent).filter((event) => event.text !== ''),
    can: Object.keys(can).length > 0
      ? { cancel: typeof can.cancel === 'boolean' ? can.cancel : undefined, reassign: typeof can.reassign === 'boolean' ? can.reassign : undefined, override: typeof can.override === 'boolean' ? can.override : undefined }
      : null,
  }
}

export function readRunSummary(raw: unknown): RunSummary {
  const item = rec(raw)

  return {
    id: num(item.id),
    process_id: num(item.process_id),
    process_name: str(item.process_name),
    name: strOrNull(item.name),
    subject_label: strOrNull(item.subject_label),
    status: runStatus(item.status),
    progress: progress(item.progress),
    started_by_name: strOrNull(item.started_by_name),
    started_at: strOrNull(item.started_at),
    completed_at: strOrNull(item.completed_at),
    waiting_on: arr(item.waiting_on).map(readWaitingOn),
    steps: arr(item.steps).map(readRunStep),
  }
}

export function readQueueItem(raw: unknown): QueueItem {
  const item = rec(raw)

  return {
    run_id: num(item.run_id ?? item.id),
    node_key: str(item.node_key),
    step_title: str(item.step_title ?? item.title),
    process_name: str(item.process_name),
    run_name: strOrNull(item.run_name ?? item.name),
    subject_label: strOrNull(item.subject_label),
    role_label: strOrNull(item.role_label ?? item.role),
    due_at: strOrNull(item.due_at),
  }
}
