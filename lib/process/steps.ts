/**
 * The step list as data: add, remove, reorder and re-link, with no React in it.
 *
 * ── THE LIST IS WHAT A PERSON EDITS, THE EDGES ARE WHAT THE SERVER RUNS ───────
 *
 * A process is a set of steps and the edges between them (CONTRACT section 3). The editor shows the steps as a numbered list, so the list's order has to stay true to the edges
 * without the person ever drawing one. The rule that does it: a step is AUTO-LINKED when its one way out is unlabelled and goes to the step that follows it in the list.
 * Auto-linked steps follow the list wherever it is reordered, inserted into or cut from; every other edge (a decision's outcomes, a jump to a later step, two steps started
 * together) names its target by key and is never touched by moving rows. That is how a graph made elsewhere, with branches this editor cannot draw, survives a save here.
 *
 * `model.steps` always holds the Start step first and the End step(s) last, with the numbered steps between them in list order. Everything in this file keeps that true.
 */

import { isBookendType, stepTypeLabel } from './labels'
import type { AssigneeType, EdgeRow, SlaUnit, StepRow, StepType } from './types'

export interface EditorStep {
  node_key: string
  step_type: StepType
  title: string
  /** The instructions, plain text. */
  description: string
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
}

export interface EditorEdge {
  source_node_key: string
  target_node_key: string
  label: string | null
}

export interface GraphModel {
  steps: EditorStep[]
  edges: EditorEdge[]
}

/** Stands for "the step that follows in the list" wherever a target is chosen. */
export const AUTO = '__auto__'

let keyCounter = 0

/** A new step's key. `node_key` is a 36-character column, which a UUID fills exactly; the fallback stays inside it. */
export function newKey(): string {
  const generator = (globalThis as { crypto?: { randomUUID?: () => string } }).crypto

  if (generator?.randomUUID) return generator.randomUUID()
  keyCounter += 1

  return `n${Date.now().toString(36)}${keyCounter.toString(36)}`.slice(0, 36)
}

/* ── reading and writing the payload ──────────────────────────────────────── */

export function stepFromRow(row: StepRow): EditorStep {
  return {
    node_key: row.node_key,
    step_type: row.step_type,
    title: row.title,
    description: row.description ?? '',
    assignee_type: row.assignee_type,
    assignee_value: row.assignee_value,
    assignee_label: row.assignee_label,
    sla_value: row.sla_value,
    sla_unit: row.sla_unit,
    linked_sop_id: row.linked_sop_id,
    linked_policy_id: row.linked_policy_id,
    linked_rule_id: row.linked_rule_id,
    is_required: row.is_required,
    config: { ...row.config },
    position_x: row.position_x,
    position_y: row.position_y,
  }
}

function bookend(type: 'start' | 'end', makeKey: () => string): EditorStep {
  return { ...blankStep(makeKey(), type), title: stepTypeLabel(type) }
}

/** Puts the Start step first and the End step(s) last, adding either when the process has none. A graph with no edges at all is a blank process and is chained, so the first step added is reachable. */
export function ensureBookends(model: GraphModel, makeKey: () => string = newKey): GraphModel {
  const starts = model.steps.filter((step) => step.step_type === 'start')
  const ends = model.steps.filter((step) => step.step_type === 'end')
  const middle = model.steps.filter((step) => !isBookendType(step.step_type))
  const steps = [...(starts.length > 0 ? starts : [bookend('start', makeKey)]), ...middle, ...(ends.length > 0 ? ends : [bookend('end', makeKey)])]

  return { steps, edges: model.edges.length === 0 ? chainEdges(steps) : model.edges }
}

function chainEdges(steps: EditorStep[]): EditorEdge[] {
  const edges: EditorEdge[] = []

  steps.forEach((step, index) => {
    const next = steps[index + 1]
    if (step.step_type !== 'end' && next) edges.push({ source_node_key: step.node_key, target_node_key: next.node_key, label: null })
  })

  return edges
}

/** The steps and edges as the server holds them, in the order it numbered them. No step is added or moved: this is what a save would be compared with. */
export function rawModel(source: { steps: StepRow[]; edges: EdgeRow[] }): GraphModel {
  return {
    steps: [...source.steps].sort((a, b) => a.order - b.order).map(stepFromRow),
    edges: [...source.edges]
      .sort((a, b) => a.order - b.order)
      .map((edge) => ({ source_node_key: edge.source_node_key, target_node_key: edge.target_node_key, label: edge.label?.trim() ? edge.label : null })),
  }
}

/** The editor's model from what the server sent. Order comes from `order`; Start and End are put where they belong. */
export function fromDetail(source: { steps: StepRow[]; edges: EdgeRow[] }, makeKey: () => string = newKey): GraphModel {
  return ensureBookends(rawModel(source), makeKey)
}

export interface StepPayload extends Omit<EditorStep, 'assignee_label' | 'description'> {
  description: string | null
  order: number
}

export interface EdgePayload {
  source_node_key: string
  target_node_key: string
  label: string | null
  order: number
}

/** What `PUT /processes/{id}/graph` takes. An edge to a step that is not there is dropped, so a save can never carry a dangling connection. */
export function toPayload(model: GraphModel): { steps: StepPayload[]; edges: EdgePayload[] } {
  const keys = new Set(model.steps.map((step) => step.node_key))

  return {
    steps: model.steps.map((step, index) => {
      const { assignee_label: _label, description, ...rest } = step

      return { ...rest, description: description.trim() === '' ? null : description, order: index }
    }),
    edges: model.edges
      .filter((edge) => keys.has(edge.source_node_key) && keys.has(edge.target_node_key))
      .map((edge, index) => ({ ...edge, label: edge.label?.trim() ? edge.label.trim() : null, order: index })),
  }
}

/** The model as the rows a server sends, so it can be compared with a saved version (`diffGraphs`) with the same code that compares two saved ones. */
export function toRows(model: GraphModel): { steps: StepRow[]; edges: EdgeRow[] } {
  const payload = toPayload(model)

  return {
    steps: payload.steps.map((step, index) => ({ ...step, assignee_label: model.steps[index].assignee_label })),
    edges: payload.edges,
  }
}

/** True when two models would save as the same process. Edge order does not matter, so a re-link that writes the same edges in another order is not a change. */
export function sameModel(a: GraphModel, b: GraphModel): boolean {
  const canon = (model: GraphModel) => {
    const { steps, edges } = toPayload(model)

    return JSON.stringify({
      steps,
      edges: edges.map((edge) => `${edge.source_node_key}>${edge.target_node_key}|${edge.label ?? ''}`).sort(),
    })
  }

  return canon(a) === canon(b)
}

/* ── looking things up ────────────────────────────────────────────────────── */

/** The numbered steps: everything between Start and End. */
export function listSteps(model: GraphModel): EditorStep[] {
  return model.steps.filter((step) => !isBookendType(step.step_type))
}

export function stepByKey(model: GraphModel, key: string): EditorStep | null {
  return model.steps.find((step) => step.node_key === key) ?? null
}

/** The 1-based number a step has in the list, or null for Start and End. */
export function stepNumber(model: GraphModel, key: string): number | null {
  const index = listSteps(model).findIndex((step) => step.node_key === key)

  return index < 0 ? null : index + 1
}

export function outgoing(model: GraphModel, key: string): EditorEdge[] {
  return model.edges.filter((edge) => edge.source_node_key === key)
}

export function incoming(model: GraphModel, key: string): EditorEdge[] {
  return model.edges.filter((edge) => edge.target_node_key === key)
}

const TITLE_SHOWN = 48

/**
 * A title cut between two words and closed with "…" when it is long, never in the middle of a word ("first-day sched…"). A title that is one long word has nowhere to be cut and
 * is cut where it is. For a line that says the title on its own (a screen reader's sentence about the rail, "Moved “…” to step 2"); a sentence that goes on after it uses `shortTitle`.
 */
export function cutTitle(title: string, limit = TITLE_SHOWN): string {
  const text = title.trim() || 'Untitled'
  if (text.length <= limit) return text

  const head = text.slice(0, limit)
  // The character after the head decides it: a space means the head already ends on a whole word, anything else means the cut fell inside one and that word goes.
  const whole = /\s/.test(text.charAt(limit)) ? head : head.replace(/\s+\S*$/, '')

  return `${(whole.trim() === '' ? head : whole).trimEnd()}…`
}

/** A step's title as a sentence carries it: cut at a whole word, in curly quotes, so it cannot run into the words after it ("Confirm the signed contract is filed has nobody to do it"). */
export function shortTitle(title: string, limit = TITLE_SHOWN): string {
  return `“${cutTitle(title, limit)}”`
}

/** `Step 3: “Interview”`, `Start`, `End`: what a step is called in a sentence or a select. */
export function stepLabel(model: GraphModel, key: string): string {
  const step = stepByKey(model, key)
  if (!step) return 'a step that is no longer there'
  if (step.step_type === 'start') return 'Start'
  if (step.step_type === 'end') return 'End'

  return `Step ${stepNumber(model, key)}: ${shortTitle(step.title)}`
}

/** What a sentence about one step calls it: its title in quotes, or "Step 3" while it has none, so the line says which step without a number in front of every title. */
export function stepName(model: GraphModel, key: string): string {
  const step = stepByKey(model, key)
  if (!step) return 'a step that is no longer there'
  if (step.step_type === 'start') return 'Start'
  if (step.step_type === 'end') return 'End'

  return step.title.trim() === '' ? `Step ${stepNumber(model, key)}` : shortTitle(step.title)
}

/** The step a step flows to when nothing says otherwise: the next one down the list, or the End after the last. */
export function autoTargetKey(model: GraphModel, key: string): string | null {
  const index = model.steps.findIndex((step) => step.node_key === key)
  const step = model.steps[index]
  if (!step || step.step_type === 'end') return null

  return model.steps[index + 1]?.node_key ?? null
}

export function isAutoLinked(model: GraphModel, key: string): boolean {
  const out = outgoing(model, key)
  const target = autoTargetKey(model, key)

  return target !== null && out.length === 1 && !out[0].label && out[0].target_node_key === target
}

/* ── structure: add, remove, move ─────────────────────────────────────────── */

/**
 * Re-links every step that was auto-linked before the change (and every new step) to what now follows it, leaving every other edge exactly as it was.
 * `before` is the model the change started from; `after` is the same model with its steps rearranged.
 */
function relink(before: GraphModel, after: GraphModel): GraphModel {
  const known = new Set(before.steps.map((step) => step.node_key))
  const auto = new Set<string>()

  for (const step of after.steps) {
    if (step.step_type === 'end') continue
    if (!known.has(step.node_key) || isAutoLinked(before, step.node_key)) auto.add(step.node_key)
  }

  const edges = after.edges.filter((edge) => !auto.has(edge.source_node_key))

  for (const key of auto) {
    const target = autoTargetKey(after, key)
    if (target) edges.push({ source_node_key: key, target_node_key: target, label: null })
  }

  return { steps: after.steps, edges }
}

function firstEndIndex(steps: EditorStep[]): number {
  const index = steps.findIndex((step) => step.step_type === 'end')

  return index < 0 ? steps.length : index
}

const NEW_TITLE: Partial<Record<StepType, string>> = {
  task: 'New task',
  approval: 'New approval',
  decision: 'New decision',
  milestone: 'New milestone',
  wait_delay: 'Wait',
  notification: 'Notify',
  sop_reference: 'Reference',
  policy_reference: 'Reference',
  rule_reference: 'Reference',
}

export function blankStep(key: string, type: StepType, title?: string): EditorStep {
  const waits = type === 'wait_delay'

  return {
    node_key: key,
    step_type: type,
    title: title ?? NEW_TITLE[type] ?? stepTypeLabel(type),
    description: '',
    assignee_type: null,
    assignee_value: null,
    assignee_label: null,
    sla_value: waits ? 1 : null,
    sla_unit: waits ? 'days' : null,
    linked_sop_id: null,
    linked_policy_id: null,
    linked_rule_id: null,
    is_required: true,
    config: {},
    position_x: 0,
    position_y: 0,
  }
}

/** A decision starts with two ways out, both to the step that follows, so it is publishable the moment it is added; the person points them somewhere real. */
function fanOutDecision(model: GraphModel, key: string): GraphModel {
  const out = outgoing(model, key)
  if (out.length >= 2 && out.every((edge) => edge.label)) return model
  const target = out[0]?.target_node_key ?? autoTargetKey(model, key)
  if (!target) return model
  const others = model.edges.filter((edge) => edge.source_node_key !== key)

  return { ...model, edges: [...others, ...defaultOutcomeLabels('decision').map((label) => ({ source_node_key: key, target_node_key: target, label }))] }
}

function defaultOutcomeLabels(type: string): [string, string] {
  return type === 'approval' ? ['Approved', 'Rejected'] : ['Yes', 'No']
}

export function addStep(
  model: GraphModel,
  type: StepType,
  options: { afterKey?: string | null; title?: string; makeKey?: () => string } = {},
): { model: GraphModel; key: string } {
  const key = (options.makeKey ?? newKey)()
  const steps = [...model.steps]
  const limit = firstEndIndex(steps)
  const anchor = options.afterKey ? steps.findIndex((step) => step.node_key === options.afterKey) : -1
  const at = anchor < 0 ? limit : Math.min(anchor + 1, limit)

  steps.splice(at, 0, blankStep(key, type, options.title))
  let next = relink(model, { steps, edges: model.edges })
  if (type === 'decision') next = fanOutDecision(next, key)

  return { model: next, key }
}

function dedupeEdges(edges: EditorEdge[]): EditorEdge[] {
  const seen = new Set<string>()

  return edges.filter((edge) => {
    const id = `${edge.source_node_key}>${edge.target_node_key}|${edge.label ?? ''}`
    if (seen.has(id)) return false
    seen.add(id)

    return true
  })
}

/** Takes a step out. Whatever led into it now leads to what it led to, so cutting a step from the middle does not cut the process in two. */
export function removeStep(model: GraphModel, key: string): GraphModel {
  const step = stepByKey(model, key)
  if (!step || isBookendType(step.step_type)) return model

  const out = outgoing(model, key)
  const bypass = out.length === 1 ? out[0].target_node_key : null
  const rewired: EditorEdge[] = []

  for (const edge of model.edges) {
    if (edge.source_node_key === key) continue
    if (edge.target_node_key !== key) rewired.push(edge)
    else if (bypass && bypass !== edge.source_node_key) rewired.push({ ...edge, target_node_key: bypass })
  }

  return relink(model, { steps: model.steps.filter((candidate) => candidate.node_key !== key), edges: dedupeEdges(rewired) })
}

/** Moves a numbered step to a place in the list (0-based among the numbered steps). */
export function moveStep(model: GraphModel, key: string, toIndex: number): GraphModel {
  const list = listSteps(model)
  const from = list.findIndex((step) => step.node_key === key)
  if (from < 0) return model
  const to = Math.max(0, Math.min(list.length - 1, toIndex))
  if (from === to) return model

  const moved = [...list]
  const [step] = moved.splice(from, 1)
  moved.splice(to, 0, step)

  const starts = model.steps.filter((candidate) => candidate.step_type === 'start')
  const ends = model.steps.filter((candidate) => candidate.step_type === 'end')

  return relink(model, { steps: [...starts, ...moved, ...ends], edges: model.edges })
}

export function moveStepBy(model: GraphModel, key: string, delta: number): GraphModel {
  const from = listSteps(model).findIndex((step) => step.node_key === key)

  return from < 0 ? model : moveStep(model, key, from + delta)
}

/* ── editing one step ─────────────────────────────────────────────────────── */

export function updateStep(model: GraphModel, key: string, patch: Partial<EditorStep>): GraphModel {
  return { ...model, steps: model.steps.map((step) => (step.node_key === key ? { ...step, ...patch } : step)) }
}

/** Sets who does a step. Changing the kind clears the old value, so a role key is never left behind on a "named person". */
export function setAssignee(
  model: GraphModel,
  key: string,
  assignee: { type: AssigneeType | null; value?: string | null; label?: string | null },
): GraphModel {
  return updateStep(model, key, { assignee_type: assignee.type, assignee_value: assignee.type ? (assignee.value ?? null) : null, assignee_label: assignee.type ? (assignee.label ?? null) : null })
}

/** Changes what kind of step it is. To or from a decision the ways out are rebuilt so the step stays valid; every other change keeps them. */
export function changeStepType(model: GraphModel, key: string, type: StepType): GraphModel {
  const step = stepByKey(model, key)
  if (!step || isBookendType(step.step_type) || step.step_type === type) return model

  let next = updateStep(model, key, {
    step_type: type,
    ...(type === 'wait_delay' && !step.sla_value ? { sla_value: 1, sla_unit: 'days' as const } : {}),
  })

  if (type === 'decision') return fanOutDecision(next, key)

  if (step.step_type === 'decision') {
    const first = outgoing(next, key)[0]
    next = { ...next, edges: next.edges.filter((edge) => edge.source_node_key !== key) }
    if (first) next = { ...next, edges: [...next.edges, { source_node_key: key, target_node_key: first.target_node_key, label: null }] }
  }

  return next
}

/** Every place a step may go next: any later-or-earlier numbered step except itself, and the End. Start is never a target. */
export function targetOptions(model: GraphModel, key: string): Array<{ value: string; label: string }> {
  return model.steps
    .filter((step) => step.node_key !== key && step.step_type !== 'start')
    .map((step) => ({ value: step.node_key, label: step.step_type === 'end' ? 'End the process' : stepLabel(model, step.node_key) }))
}

/** Sends a step's one way out to a chosen step (or back to "the next one in the list"), replacing whatever ways out it had. */
export function setNextStep(model: GraphModel, key: string, target: string): GraphModel {
  const to = target === AUTO ? autoTargetKey(model, key) : target
  if (!to) return model
  const others = model.edges.filter((edge) => edge.source_node_key !== key)

  return { ...model, edges: [...others, { source_node_key: key, target_node_key: to, label: null }] }
}

/** The ways out of a decision or an approval, in the order they are written, as the drawer lists them. */
export function outcomesOf(model: GraphModel, key: string): EditorEdge[] {
  return outgoing(model, key)
}

/** Turns a step's single way out into two labelled ones ("Yes" and "No", "Approved" and "Rejected"), both to where it went. */
export function startOutcomes(model: GraphModel, key: string): GraphModel {
  const step = stepByKey(model, key)
  if (!step) return model
  const out = outgoing(model, key)
  if (out.length >= 2) return model
  const target = out[0]?.target_node_key ?? autoTargetKey(model, key)
  if (!target) return model
  const [first, second] = defaultOutcomeLabels(step.step_type)

  return {
    ...model,
    edges: [
      ...model.edges.filter((edge) => edge.source_node_key !== key),
      { source_node_key: key, target_node_key: target, label: first },
      { source_node_key: key, target_node_key: target, label: second },
    ],
  }
}

/** Adds one more way out of a step, to the step that follows. */
export function addOutcome(model: GraphModel, key: string, label = ''): GraphModel {
  const target = autoTargetKey(model, key)
  if (!target) return model

  return { ...model, edges: [...model.edges, { source_node_key: key, target_node_key: target, label: label.trim() ? label : null }] }
}

/** Changes the label or the target of one way out (counted among that step's ways out, in order). */
export function setOutcome(model: GraphModel, key: string, index: number, patch: { label?: string; target?: string }): GraphModel {
  let seen = -1

  return {
    ...model,
    edges: model.edges.map((edge) => {
      if (edge.source_node_key !== key) return edge
      seen += 1
      if (seen !== index) return edge

      return {
        ...edge,
        label: patch.label !== undefined ? patch.label : edge.label,
        target_node_key: patch.target !== undefined ? (patch.target === AUTO ? (autoTargetKey(model, key) ?? edge.target_node_key) : patch.target) : edge.target_node_key,
      }
    }),
  }
}

export function removeOutcome(model: GraphModel, key: string, index: number): GraphModel {
  let seen = -1

  return {
    ...model,
    edges: model.edges.filter((edge) => {
      if (edge.source_node_key !== key) return true
      seen += 1

      return seen !== index
    }),
  }
}

/** Adds a way out that starts another step at the same time as the first. */
export function addParallel(model: GraphModel, key: string, target: string): GraphModel {
  if (outgoing(model, key).some((edge) => edge.target_node_key === target)) return model

  return { ...model, edges: [...model.edges, { source_node_key: key, target_node_key: target, label: null }] }
}

/** What happens after a step, in words: "Then goes to step 5", "Yes: step 4, No: step 6", "Starts step 4 and step 5 together". */
export function thenWords(model: GraphModel, key: string): string {
  const out = outgoing(model, key)
  const where = (target: string) => {
    const found = stepByKey(model, target)
    if (!found) return 'a step that is no longer there'

    return found.step_type === 'end' ? 'the end' : `step ${stepNumber(model, target)}`
  }

  if (out.length === 0) return 'Goes nowhere yet'
  if (out.length === 1 && !out[0].label) return `Then goes to ${where(out[0].target_node_key)}`
  if (out.every((edge) => edge.label)) return out.map((edge) => `${edge.label}: ${where(edge.target_node_key)}`).join(', ')

  return `Starts ${out.map((edge) => where(edge.target_node_key)).join(' and ')} together`
}

/** The same sentence, but only when it says something: null for an auto-linked step, whose way out is simply the next row. */
export function flowWords(model: GraphModel, key: string): string | null {
  const step = stepByKey(model, key)
  if (!step || step.step_type === 'end' || isAutoLinked(model, key)) return null

  return thenWords(model, key)
}

/** True when the person has to choose an outcome to finish this step: a decision or an approval with more than one way out. */
export function needsOutcome(model: GraphModel, key: string): boolean {
  const step = stepByKey(model, key)

  return !!step && (step.step_type === 'decision' || step.step_type === 'approval') && outgoing(model, key).length >= 2
}
