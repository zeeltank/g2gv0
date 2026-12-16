/**
 * What changed between two versions of a process, step by step.
 *
 * Used twice: Publish shows what changed since the last published version, and History shows each version against the one before it. The comparison is by step key, so a
 * step that was retitled is one step that changed and not one removed and one added, and a step that only moved because another was inserted above it is not "moved".
 */

import { assigneeWords, dueWords, plural } from './labels'
import { fromDetail, isAutoLinked, listSteps, outgoing, stepLabel, type EditorStep, type GraphModel } from './steps'
import type { EdgeRow, StepRow } from './types'

export interface GraphSnapshot {
  name?: string | null
  steps: StepRow[]
  edges: EdgeRow[]
}

export interface Change {
  kind: 'renamed' | 'added' | 'removed' | 'changed' | 'moved' | 'flow'
  key: string | null
  text: string
}

/** Fixed keys for the Start and End a snapshot may lack, so two comparisons of the same data agree. */
function snapshotModel(snapshot: GraphSnapshot, tag: string): GraphModel {
  let n = 0

  return fromDetail(snapshot, () => `${tag}-${(n += 1)}`)
}

function evidenceKind(step: EditorStep): string {
  return ((step.config as { evidence?: { kind?: string } }).evidence?.kind ?? 'none') as string
}

/** The things about one step that can differ, each as "what: before → after". */
function fieldChanges(before: EditorStep, after: EditorStep): string[] {
  const out: string[] = []
  const quote = (text: string) => `“${text}”`

  if (before.title !== after.title) out.push(`title ${quote(before.title)} → ${quote(after.title)}`)
  if (before.step_type !== after.step_type) out.push('type')
  if (before.description.trim() !== after.description.trim()) out.push('instructions')

  const who = (step: EditorStep) => assigneeWords(step)
  if (who(before) !== who(after)) out.push(`who: ${who(before)} → ${who(after)}`)

  const due = (step: EditorStep) => dueWords(step) || 'none'
  if (due(before) !== due(after)) out.push(`due: ${due(before)} → ${due(after)}`)

  if (evidenceKind(before) !== evidenceKind(after)) out.push('note when done')
  if (before.linked_sop_id !== after.linked_sop_id || before.linked_policy_id !== after.linked_policy_id || before.linked_rule_id !== after.linked_rule_id) {
    out.push('linked document')
  }

  return out
}

/** Every way out of a step that is not simply "the next one down the list", as text, for comparing two versions. */
function explicitWays(model: GraphModel, key: string): string[] {
  if (isAutoLinked(model, key)) return []

  return outgoing(model, key)
    .map((edge) => `${edge.label ?? ''}>${edge.target_node_key}`)
    .sort()
}

export function diffGraphs(before: GraphSnapshot | null, after: GraphSnapshot): Change[] {
  const changes: Change[] = []
  const next = snapshotModel(after, 'after')

  if (before === null) {
    return listSteps(next).map((step) => ({ kind: 'added' as const, key: step.node_key, text: `Added ${stepLabel(next, step.node_key)}` }))
  }

  const prev = snapshotModel(before, 'before')
  const prevSteps = listSteps(prev)
  const nextSteps = listSteps(next)
  const prevByKey = new Map(prevSteps.map((step) => [step.node_key, step]))
  const nextByKey = new Map(nextSteps.map((step) => [step.node_key, step]))

  if (before.name != null && after.name != null && before.name !== after.name) {
    changes.push({ kind: 'renamed', key: null, text: `The process was renamed from “${before.name}” to “${after.name}”` })
  }

  for (const step of nextSteps) {
    if (!prevByKey.has(step.node_key)) changes.push({ kind: 'added', key: step.node_key, text: `Added ${stepLabel(next, step.node_key)}` })
  }

  for (const step of prevSteps) {
    if (!nextByKey.has(step.node_key)) changes.push({ kind: 'removed', key: step.node_key, text: `Removed ${stepLabel(prev, step.node_key)}` })
  }

  for (const step of nextSteps) {
    const old = prevByKey.get(step.node_key)
    if (!old) continue
    const fields = fieldChanges(old, step)
    if (fields.length > 0) changes.push({ kind: 'changed', key: step.node_key, text: `${stepLabel(next, step.node_key)} changed: ${fields.join('; ')}` })
  }

  // Order is compared among the steps both versions have, so inserting or removing a step does not make every step below it look moved.
  const common = nextSteps.filter((step) => prevByKey.has(step.node_key)).map((step) => step.node_key)
  const orderBefore = prevSteps.filter((step) => nextByKey.has(step.node_key)).map((step) => step.node_key)

  common.forEach((key, index) => {
    if (orderBefore[index] !== key) changes.push({ kind: 'moved', key, text: `${stepLabel(next, key)} moved` })
  })

  for (const step of nextSteps) {
    if (!prevByKey.has(step.node_key)) continue
    const was = explicitWays(prev, step.node_key).join('|')
    const now = explicitWays(next, step.node_key).join('|')
    if (was !== now) changes.push({ kind: 'flow', key: step.node_key, text: `What happens after ${stepLabel(next, step.node_key)} changed` })
  }

  return changes
}

/**
 * What changed, counted and named: `3 steps changed`, `1 step added and 2 removed`, `No changes` when there are none.
 *
 * "step" is said once, with the first count whichever kind that is, so a longer list does not stutter ("2 steps added, 1 removed and 3 changed") and a list that is only
 * changes still says what was changed ("3 changed" alone means nothing to a person who has not seen the code). A rename is not a step; it is a part of its own.
 */
export function changeSummary(changes: Change[]): string {
  if (changes.length === 0) return 'No changes'
  const count = (kind: Change['kind']) => changes.filter((change) => change.kind === kind).length
  const parts: string[] = []
  let named = false

  const step = (kind: Change['kind'], what: string) => {
    const n = count(kind)
    if (n === 0) return
    parts.push(named ? `${n} ${what}` : `${plural(n, 'step')} ${what}`)
    named = true
  }

  step('added', 'added')
  step('removed', 'removed')
  step('changed', 'changed')
  step('moved', 'moved')
  step('flow', 'with a new way out')
  if (count('renamed') > 0) parts.push('the process was renamed')
  // A kind this function was never taught is still counted, never dropped.
  if (parts.length === 0) return plural(changes.length, 'change')

  const text = parts.length > 1 ? `${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]}` : parts[0]

  return text.charAt(0).toUpperCase() + text.slice(1)
}

