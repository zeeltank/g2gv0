/**
 * A run, read for the person looking at it: which step is current, who is waited on, and which buttons each step may show to this person.
 *
 * The server owns every decision ("only the assignee may complete a step", CONTRACT section 6) and refuses what it will not allow. These functions only decide what to DRAW:
 * a button a person can never use is a dead control, so it is not drawn. When the server says what the person may do (`step.can`, `run.can`) that wins; when it does not, the
 * screen falls back to the plain facts it has (who holds the step, who started the run).
 */

import { dueState, formatDay } from './format'
import { plural } from './labels'
import type { Run, RunStatus, RunStep, RunStepState } from './types'

const STATES: ReadonlySet<string> = new Set(['done', 'now', 'next', 'upcoming', 'skipped', 'cancelled'])

const FROM_STATUS: Record<string, RunStepState> = {
  completed: 'done',
  complete: 'done',
  done: 'done',
  in_progress: 'now',
  active: 'now',
  pending: 'next',
  skipped: 'skipped',
  cancelled: 'cancelled',
}

/** A step's state for the screen. The server sends one; an older answer that only has a status is read from that, and anything unreadable is "upcoming". */
export function deriveState(row: { state?: unknown; status?: string | null }): RunStepState {
  if (typeof row.state === 'string' && STATES.has(row.state)) return row.state as RunStepState

  return FROM_STATUS[String(row.status ?? '').toLowerCase()] ?? 'upcoming'
}

export function isRunning(run: Pick<Run, 'status'>): boolean {
  return run.status === 'running'
}

export function currentSteps(run: Pick<Run, 'steps'>): RunStep[] {
  return run.steps.filter((step) => step.state === 'now')
}

function lowerFirst(text: string): string {
  return text.charAt(0).toLowerCase() + text.slice(1)
}

/**
 * The line at the top of a run: "Waiting on Priya Shah, due 19 Dec". To the person it is waiting on (`viewerId`, who is looking) it says "Waiting on you, due 19 Dec", and with
 * others "Waiting on you and Ravi Nair": a person is never made to find their own name in a list to learn it is their turn.
 */
export function waitingOnWords(run: Pick<Run, 'status' | 'steps' | 'waiting_on' | 'completed_at'>, now: Date = new Date(), viewerId: number | null = null): string {
  if (run.status === 'completed') return run.completed_at ? `Finished on ${formatDay(run.completed_at, now)}` : 'Finished'
  if (run.status === 'cancelled') return 'Cancelled'

  const waiting = run.waiting_on.length > 0
    ? run.waiting_on.map((item) => ({ title: item.title, name: item.assignee_name, who: item.assignee_id, due: item.due_at }))
    : currentSteps(run).map((step) => ({ title: step.title, name: step.assignee_name, who: step.assignee_user_id, due: step.due_at }))

  if (waiting.length === 0) return 'Not waiting on anyone'

  const yours = (who: number | null) => isHolder({ assignee_user_id: who }, { id: viewerId })
  const you = waiting.some((item) => yours(item.who))
  const others = [...new Set(waiting.filter((item) => !yours(item.who) && item.name).map((item) => item.name as string))]
  // The person looking comes first, as "you".
  const names = you ? ['you', ...others] : others
  const nobody = waiting.some((item) => !yours(item.who) && !item.name)
  const due = waiting.length === 1 ? dueState(waiting[0].due, now) : null
  const tail = due ? `, ${lowerFirst(due.text)}` : ''

  if (names.length === 0) return `Waiting for someone to take “${waiting[0].title}”`
  if (names.length === 1 && !nobody) return `Waiting on ${names[0]}${tail}`
  if (names.length === 2 && !nobody) return `Waiting on ${names[0]} and ${names[1]}`
  if (you && !nobody) return `Waiting on you and ${plural(names.length - 1, 'other')}`

  return `Waiting on ${plural(waiting.length, 'step')} at once`
}

/**
 * What a run is called: what it is about when it was given something ("Asha Verma joins on 4 January"), else the name it was given, else the process it is a run of. A run made
 * from the Process builder is named after its process, so the name comes second: five runs that all read "Onboard a new joiner" tell nobody which is which.
 */
export function runTitle(run: Pick<Run, 'subject_label' | 'name' | 'process_name'>): string {
  return run.subject_label?.trim() || run.name?.trim() || run.process_name
}

/** `3 of 7 steps done`. */
export function progressWords(run: Pick<Run, 'progress'>): string {
  const { done, total } = run.progress

  return `${done} of ${plural(total, 'step')} done`
}

export function runStatusTone(status: RunStatus): 'active' | 'processing' | 'error' {
  if (status === 'completed') return 'active'

  return status === 'cancelled' ? 'error' : 'processing'
}

/** The person looking at the run. */
export interface Viewer {
  id: number | null
}

export interface StepActions {
  /** Finish the step as its holder. */
  complete: boolean
  /** Finish it on the holder's behalf, with a reason. */
  override: boolean
  claim: boolean
  skip: boolean
  reassign: boolean
  openTask: boolean
}

const NONE: StepActions = { complete: false, override: false, claim: false, skip: false, reassign: false, openTask: false }

function isStarter(run: Pick<Run, 'started_by'>, viewer: Viewer): boolean {
  return viewer.id !== null && run.started_by !== null && Number(run.started_by) === Number(viewer.id)
}

/** The step is this person's to do (or was given to them), whatever state it is in. */
function isHolder(step: Pick<RunStep, 'assignee_user_id'>, viewer: Viewer): boolean {
  return viewer.id !== null && step.assignee_user_id !== null && Number(step.assignee_user_id) === Number(viewer.id)
}

/** True for the step the run is waiting on this person for: it is current, the run is still going, and it is theirs. */
export function isYourTurn(run: Pick<Run, 'status'>, step: Pick<RunStep, 'state' | 'assignee_user_id'>, viewer: Viewer): boolean {
  return isRunning(run) && step.state === 'now' && isHolder(step, viewer)
}

/**
 * Which buttons a step shows this person. Only a step that is current, in a run that is still going, can be acted on.
 *
 * The link to the task is for the person the task is in the list of: the holder of the current step. There is no page for one task, so the link opens the holder's own task
 * list, and on anybody else's step, or a step that is done, it would promise a task that is not theirs or is no longer there.
 */
export function stepActions(run: Pick<Run, 'status' | 'started_by' | 'can'>, step: RunStep, viewer: Viewer): StepActions {
  if (!isRunning(run) || step.state !== 'now') return { ...NONE }

  const holds = isHolder(step, viewer)
  const manages = isStarter(run, viewer)

  return {
    complete: step.can?.complete ?? holds,
    override: step.can?.override ?? (!holds && (run.can?.override ?? false)),
    claim: step.can?.claim ?? step.assignee_user_id === null,
    skip: step.can?.skip ?? manages,
    reassign: step.can?.reassign ?? (run.can?.reassign ?? manages),
    openTask: holds && step.task !== null,
  }
}

export function canCancelRun(run: Pick<Run, 'status' | 'started_by' | 'can'>, viewer: Viewer): boolean {
  return isRunning(run) && (run.can?.cancel ?? isStarter(run, viewer))
}

/** The names of the ways out of a step, as the run's own snapshot has them: what a person picks from to finish a decision. */
export function outcomeChoices(run: Pick<Run, 'definition'>, nodeKey: string): string[] {
  const labels = run.definition.edges.filter((edge) => edge.source_node_key === nodeKey && edge.label?.trim()).map((edge) => (edge.label as string).trim())

  return [...new Set(labels)]
}

/** True when finishing this step means choosing a way out: a decision or an approval with more than one. */
export function needsOutcomeChoice(run: Pick<Run, 'definition'>, nodeKey: string): boolean {
  const step = run.definition.steps.find((candidate) => candidate.node_key === nodeKey)
  if (!step || (step.step_type !== 'decision' && step.step_type !== 'approval')) return false

  return run.definition.edges.filter((edge) => edge.source_node_key === nodeKey).length >= 2
}

/** True when the step was written to ask for a note when it is done. */
export function noteRequired(run: Pick<Run, 'definition'>, nodeKey: string): boolean {
  const config = run.definition.steps.find((candidate) => candidate.node_key === nodeKey)?.config as { evidence?: { kind?: string } } | undefined

  return config?.evidence?.kind === 'note'
}
