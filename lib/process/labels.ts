/**
 * The words of the Process builder, in one place.
 *
 * A screen never writes "approval" or "run_starter" to a person: it asks here. The vocabulary is the contract's (section 1): step, group, where it belongs, waiting on, run.
 * Never: procedure, convert, canvas, node, workflow. `forbiddenWordIn` is the test of that rule, run over every label here and over what the screens draw.
 */

import { ROLES } from '@/types/role'
import type { AssigneeType, ProcessStatus, RunStatus, RunStepState, StepType } from './types'

/** Words that must not reach a first-time user (CONTRACT section 1). Matched as whole words, any case. */
const FORBIDDEN = /\b(procedures?|convert(?:ed|s|ing|ion|er)?|canvas(?:es)?|nodes?|workflows?)\b/i

/** The first forbidden word in `text`, or null. */
export function forbiddenWordIn(text: string): string | null {
  return FORBIDDEN.exec(text)?.[1]?.toLowerCase() ?? null
}

/* ── step types ───────────────────────────────────────────────────────────── */

const STEP_TYPE_LABEL: Record<string, string> = {
  start: 'Start',
  end: 'End',
  task: 'Task',
  approval: 'Approval',
  decision: 'Decision',
  milestone: 'Milestone',
  wait_delay: 'Wait',
  notification: 'Notify',
  sop_reference: 'Reference',
  policy_reference: 'Reference',
  rule_reference: 'Reference',
  sub_process: 'Another process',
}

export function stepTypeLabel(type: string): string {
  return STEP_TYPE_LABEL[type] ?? 'Step'
}

/** The seven things a person can add, in the order the menu shows them, each with the one line that says what it is for. */
export const ADDABLE_TYPES: ReadonlyArray<{ type: StepType; label: string; hint: string }> = [
  { type: 'task', label: 'Task', hint: 'Someone does a piece of work' },
  { type: 'approval', label: 'Approval', hint: 'Someone signs it off' },
  { type: 'decision', label: 'Decision', hint: 'The process goes one way or another' },
  { type: 'milestone', label: 'Milestone', hint: 'A point worth marking' },
  { type: 'wait_delay', label: 'Wait', hint: 'Nothing happens for a while' },
  { type: 'notification', label: 'Notify', hint: 'Someone is told in the app' },
  { type: 'sop_reference', label: 'Reference', hint: 'Point to a policy or a written guide' },
]

/** The step types a person is given a piece of work in: a task appears in their list. Everything else is the process doing its own thing. */
export const HUMAN_TYPES: ReadonlySet<string> = new Set(['task', 'approval', 'decision', 'milestone'])

export function isHumanStep(type: string): boolean {
  return HUMAN_TYPES.has(type)
}

export function isBookendType(type: string): boolean {
  return type === 'start' || type === 'end'
}

export function isReferenceType(type: string): boolean {
  return type === 'sop_reference' || type === 'policy_reference' || type === 'rule_reference'
}

/* ── status words ─────────────────────────────────────────────────────────── */

const STATUS_LABEL: Record<ProcessStatus, string> = { draft: 'Draft', active: 'Published', archived: 'Archived' }

export function statusLabel(status: ProcessStatus | string): string {
  return STATUS_LABEL[status as ProcessStatus] ?? 'Draft'
}

const RUN_STATUS_LABEL: Record<RunStatus, string> = { running: 'In progress', completed: 'Finished', cancelled: 'Cancelled' }

export function runStatusLabel(status: RunStatus | string): string {
  return RUN_STATUS_LABEL[status as RunStatus] ?? 'In progress'
}

const RUN_STATE_LABEL: Record<RunStepState, string> = {
  done: 'Done',
  now: 'Now',
  next: 'Next',
  upcoming: 'Upcoming',
  skipped: 'Skipped',
  cancelled: 'Cancelled',
}

export function runStateLabel(state: RunStepState): string {
  return RUN_STATE_LABEL[state] ?? 'Upcoming'
}

export const ATTENTION_LABEL = { needs_person: 'Needs a new person', needs_attention: 'Needs attention' } as const

/* ── who ──────────────────────────────────────────────────────────────────── */

/** `Reporting Manager` -> `Reporting manager`, `HR Executive` -> `HR executive`: sentence case that leaves a short acronym alone. */
export function sentenceCase(text: string): string {
  const words = text.trim().split(/\s+/)

  return words
    .map((word, index) => {
      if (/^[A-Z]{2,4}$/.test(word)) return word
      const lower = word.toLowerCase()

      return index === 0 ? lower.charAt(0).toUpperCase() + lower.slice(1) : lower
    })
    .join(' ')
}

/** The name of a role as a person says it. Unknown keys are made readable instead of shown raw. */
export function roleName(key: string | null | undefined, options?: ReadonlyArray<{ value: string; label: string }>): string {
  if (!key) return 'a role'
  const fromCatalog = options?.find((option) => option.value === key)?.label
  const known = ROLES.find((role) => role.id === key)?.label
  const label = fromCatalog ?? known ?? key.replace(/[_-]+/g, ' ')

  return sentenceCase(label)
}

/** The one way the person who starts the process is named, in the step list, the drawer and the map. */
export const STARTER_WORDS = 'The person who starts the process'

/** Under "Anyone with a role": a role has no single person to tell, so a step given to one waits to be taken and nobody hears of it by themselves. */
export const ROLE_STEP_NOTE = 'Nobody is told by themselves. People who can open the Process builder see this step waiting and take it. To tell one person, name them.'

export interface AssigneeFields {
  assignee_type: AssigneeType | string | null
  assignee_value: string | null
  assignee_label?: string | null
}

/** Who does a step, in words. "Nobody yet" is a state of its own, never an empty cell. */
export function assigneeWords(step: AssigneeFields, roleOptions?: ReadonlyArray<{ value: string; label: string }>): string {
  switch (step.assignee_type) {
    case 'specific_user':
      return step.assignee_value ? (step.assignee_label?.trim() || 'A named person') : 'Nobody yet'
    case 'role':
      return step.assignee_value ? `Anyone who is ${withArticle(roleName(step.assignee_value, roleOptions))}` : 'Nobody yet'
    case 'department_head':
      return 'Head of the department'
    case 'run_starter':
      return STARTER_WORDS
    case 'previous_doer':
      return 'Whoever did the step before'
    case 'subject_manager':
      return 'The manager of the person it is about'
    case 'dynamic_field':
      return 'A person named when it starts'
    default:
      return 'Nobody yet'
  }
}

/** `HR manager` -> `an HR manager`, `Auditor` -> `an auditor`, `Reporting manager` -> `a reporting manager`. */
function withArticle(name: string): string {
  const lower = /^[A-Z]{2,4}\b/.test(name) ? name : name.charAt(0).toLowerCase() + name.slice(1)
  const vowel = /^[aeiou]/i.test(name) || /^(HR|MBA|SOP)\b/.test(name)

  return `${vowel ? 'an' : 'a'} ${lower}`
}

/** True when the words above would say "Nobody yet": the step has no usable who. */
export function hasNobody(step: AssigneeFields): boolean {
  return assigneeWords(step) === 'Nobody yet'
}

export const ASSIGNEE_CHOICES: ReadonlyArray<{ value: AssigneeType | ''; label: string }> = [
  { value: '', label: 'Nobody yet' },
  { value: 'specific_user', label: 'A named person' },
  { value: 'role', label: 'Anyone with a role' },
  { value: 'department_head', label: 'The head of the department' },
  { value: 'run_starter', label: STARTER_WORDS },
  { value: 'previous_doer', label: 'Whoever did the step before' },
  { value: 'subject_manager', label: 'The manager of the person it is about' },
]

/* ── when ─────────────────────────────────────────────────────────────────── */

/** The due time of a step that has none written: the engine's own default (CONTRACT section 4). */
export const DEFAULT_DUE_DAYS = 3

export function plural(count: number, one: string, many = `${one}s`): string {
  return `${count} ${count === 1 ? one : many}`
}

export function durationWords(value: number, unit: string | null | undefined): string {
  return unit === 'hours' ? plural(value, 'hour') : plural(value, 'day')
}

export interface DueFields {
  step_type: string
  sla_value: number | null
  sla_unit: string | null
}

/** When a step is due, in words that say what it is counted from. Steps nobody is waiting on say nothing. */
export function dueWords(step: DueFields): string {
  if (step.step_type === 'wait_delay') {
    return step.sla_value ? `Waits ${durationWords(step.sla_value, step.sla_unit)}` : 'Needs a length of time'
  }
  if (!isHumanStep(step.step_type)) return ''
  if (step.sla_value) return `Due ${durationWords(step.sla_value, step.sla_unit)} after it starts`

  return `Due ${plural(DEFAULT_DUE_DAYS, 'day')} after it starts (default)`
}
