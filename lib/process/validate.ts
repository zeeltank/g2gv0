/**
 * "Is this process fit to publish?", asked of the screen's own copy while it is being edited.
 *
 * The server asks the same question when a save lands and again when Publish is pressed (`GraphValidator`, CONTRACT section 3), and its answer is the one that counts. This is the
 * same question asked instantly, so the list of problems is true after every keystroke instead of after a round trip, and a person never presses Publish to find out. The codes
 * are the server's. Two are this screen's own (`no_title`, `wait_duration`): a step with no title cannot be told from another in a list, and a Wait with no length never ends.
 *
 * A sentence about a step names it by its title in curly quotes and says what is wrong after a colon (`“Set up a laptop”: nobody to do it`); the list has a "Go to step 2" beside
 * each line, so the number is not said twice.
 */

import { hasNobody, isHumanStep } from './labels'
import { listSteps, outgoing, incoming, stepName, stepNumber, type GraphModel } from './steps'
import type { Problem, ScopeType } from './types'

export const MAX_STEPS = 200
export const MAX_TITLE = 191

function problem(code: string, node_key: string | null, message: string): Problem {
  return { code, node_key, message }
}

export function validateModel(model: GraphModel, scope: ScopeType = 'department'): Problem[] {
  const found: Problem[] = []
  const list = listSteps(model)
  const starts = model.steps.filter((step) => step.step_type === 'start')
  const ends = model.steps.filter((step) => step.step_type === 'end')

  if (list.length === 0) found.push(problem('empty', null, 'Add at least one step before you publish.'))
  if (list.length > MAX_STEPS) found.push(problem('too_many_steps', null, `A process can have up to ${MAX_STEPS} steps.`))
  if (starts.length === 0) found.push(problem('no_start', null, 'The process has no start.'))
  if (starts.length > 1) found.push(problem('many_starts', null, 'The process has more than one start.'))
  if (ends.length === 0) found.push(problem('no_end', null, 'The process has no end.'))

  const flagged = new Set<string>()
  const hanging = new Set<string>()

  for (const step of model.steps) {
    const key = step.node_key
    const label = stepName(model, key)
    const out = outgoing(model, key)
    const isStart = step.step_type === 'start'
    const isEnd = step.step_type === 'end'

    if (!isEnd && out.length === 0) {
      found.push(problem('no_outgoing', key, `${label} does not lead anywhere. Choose what happens after it.`))
      flagged.add(key)
      hanging.add(key)
    }
    if (!isStart && incoming(model, key).length === 0) {
      found.push(problem('no_incoming', key, `Nothing leads to ${label}. Choose it as the next step of another step.`))
      flagged.add(key)
    }
    if (isStart || isEnd) continue

    if (step.title.trim() === '') found.push(problem('no_title', key, `${label} needs a title.`))
    else if (step.title.length > MAX_TITLE) found.push(problem('title_too_long', key, `${label} has a title longer than ${MAX_TITLE} characters.`))

    if (step.step_type === 'decision' && (out.length < 2 || out.some((edge) => !edge.label?.trim()))) {
      found.push(problem('decision_branches', key, `${label} needs at least two ways out, each with a name.`))
    } else if (step.step_type === 'approval' && out.length >= 2 && out.some((edge) => !edge.label?.trim())) {
      found.push(problem('decision_branches', key, `${label} has more than one way out, so each one needs a name.`))
    }

    if (isHumanStep(step.step_type) && hasNobody(step)) {
      found.push(problem('no_assignee', key, `${label}: nobody to do it`))
    }
    // The server's own rule (`GraphValidator`, code `no_one_told`): a Notify step tells one person in the app, and a role has no single person to tell.
    if (step.step_type === 'notification' && nobodyToTell(step)) {
      found.push(problem('no_one_told', key, `${label}: nobody to tell`))
    }
    if (step.assignee_type === 'department_head' && scope !== 'department') {
      found.push(problem('scope_assignee', key, `${label} goes to the head of a department, but this process does not belong to one. Choose someone else.`))
    }
    if (step.step_type === 'wait_delay' && !(step.sla_value && step.sla_value > 0)) {
      found.push(problem('wait_duration', key, `${label} needs a length of time to wait.`))
    }
  }

  if (starts.length === 1) {
    const reachable = reach(model, starts[0].node_key, 'forward')

    // Only the numbered steps are named: "End can never be reached" says nothing a person can act on, and it follows from the step that is already listed.
    for (const step of list) {
      if (!reachable.has(step.node_key) && !flagged.has(step.node_key)) {
        found.push(problem('unreachable', step.node_key, `${stepName(model, step.node_key)} can never be reached from the start.`))
        flagged.add(step.node_key)
      }
    }
  }

  if (ends.length > 0) {
    const canFinish = new Set<string>()

    for (const end of ends) for (const key of reach(model, end.node_key, 'backward')) canFinish.add(key)

    for (const step of list) {
      // A step that leads into a step already listed as going nowhere is held up by that one; naming it too would list one mistake twice.
      const behindAHangingStep = [...reach(model, step.node_key, 'forward')].some((key) => hanging.has(key))

      if (!canFinish.has(step.node_key) && !flagged.has(step.node_key) && !behindAHangingStep) {
        found.push(problem('dead_end', step.node_key, `${stepName(model, step.node_key)} never reaches the end of the process.`))
      }
    }
  }

  if (hasLoop(model)) found.push(problem('cycle', null, 'The steps go round in a loop. A process must move forward to its end.'))

  return orderProblems(model, found)
}

/** Nobody for a Notify step to tell: no one named, a role (it has no single person), or a way of naming a person with nothing in it. The same test as the server's. */
function nobodyToTell(step: { assignee_type: string | null; assignee_value: string | null }): boolean {
  const kind = step.assignee_type ?? ''
  if (kind === '' || kind === 'role') return true

  return (kind === 'specific_user' || kind === 'dynamic_field') && (step.assignee_value ?? '').trim() === ''
}

function reach(model: GraphModel, from: string, direction: 'forward' | 'backward'): Set<string> {
  const seen = new Set<string>()
  const stack = [from]

  while (stack.length > 0) {
    const key = stack.pop() as string
    if (seen.has(key)) continue
    seen.add(key)

    for (const edge of model.edges) {
      if (direction === 'forward' && edge.source_node_key === key) stack.push(edge.target_node_key)
      if (direction === 'backward' && edge.target_node_key === key) stack.push(edge.source_node_key)
    }
  }

  return seen
}

/** A loop, found without recursion so a long process cannot overflow the stack. */
function hasLoop(model: GraphModel): boolean {
  const next = new Map<string, string[]>()
  for (const edge of model.edges) next.set(edge.source_node_key, [...(next.get(edge.source_node_key) ?? []), edge.target_node_key])

  const state = new Map<string, 1 | 2>()

  for (const step of model.steps) {
    if (state.has(step.node_key)) continue
    const stack: Array<{ key: string; index: number }> = [{ key: step.node_key, index: 0 }]
    state.set(step.node_key, 1)

    while (stack.length > 0) {
      const top = stack[stack.length - 1]
      const targets = next.get(top.key) ?? []

      if (top.index >= targets.length) {
        state.set(top.key, 2)
        stack.pop()
        continue
      }

      const target = targets[top.index]
      top.index += 1
      const seen = state.get(target)
      if (seen === 1) return true
      if (seen === undefined && model.steps.some((candidate) => candidate.node_key === target)) {
        state.set(target, 1)
        stack.push({ key: target, index: 0 })
      }
    }
  }

  return false
}

/** Whole-process problems first, then step by step in list order, so the list reads top to bottom like the process does. */
function orderProblems(model: GraphModel, problems: Problem[]): Problem[] {
  const rank = (item: Problem) => (item.node_key === null ? -1 : (stepNumber(model, item.node_key) ?? 0))

  return problems.map((item, index) => ({ item, index })).sort((a, b) => rank(a.item) - rank(b.item) || a.index - b.index).map(({ item }) => item)
}

const keyOf = (item: Problem) => `${item.code}|${item.node_key ?? ''}`

/**
 * What to show: the screen's own list while the copy has unsaved edits (the server's list is about an older copy and would point at steps that have moved), and the two lists
 * joined once it is saved, so a problem only the server can see (a person who has since left, say) is not hidden. A problem both found is shown once, in this screen's wording,
 * because the server numbers steps its own way and a list that says "step 3" twice for two different steps is worse than none.
 */
export function mergeProblems(client: Problem[], server: Problem[], hasUnsavedEdits: boolean): Problem[] {
  if (hasUnsavedEdits) return client
  const have = new Set(client.map(keyOf))

  return [...client, ...server.filter((item) => !have.has(keyOf(item)))]
}

/** `2 things to fix before you can publish`. */
export function problemHeading(count: number): string {
  return count === 1 ? '1 thing to fix before you can publish' : `${count} things to fix before you can publish`
}

/** One line of the list of problems, and the step its "Go to step" opens (the first one when several are said together). */
export interface ProblemLine {
  code: string
  text: string
  node_key: string | null
  /** How many problems the line stands for. */
  count: number
}

/** What several steps with the same problem are said to share, after "4 steps: ". A code not listed here is never folded: each of its lines says something of its own. */
const SHARED_REASON: Readonly<Record<string, string>> = {
  no_assignee: 'nobody to do them',
  no_one_told: 'nobody to tell',
  no_title: 'need a title',
  wait_duration: 'need a length of time to wait',
  decision_branches: 'need at least two ways out, each with a name',
}

/**
 * The problems as the list shows them: one line each, except that steps with the same problem are said once with a count ("4 steps: nobody to do them"), at the place the first of
 * them would have been, with the link to that first one. Fixing it moves the link to the next, so the list can be worked from the top. A problem about the whole process, and a
 * problem only one step has, keep their own sentence.
 */
export function problemLines(problems: Problem[]): ProblemLine[] {
  const lines: ProblemLine[] = []
  const shared = new Map<string, ProblemLine>()

  for (const item of problems) {
    const foldable = item.node_key !== null && SHARED_REASON[item.code] !== undefined
    const seen = foldable ? shared.get(item.code) : undefined

    if (seen) {
      seen.count += 1
      seen.text = `${seen.count} steps: ${SHARED_REASON[item.code]}`
      continue
    }

    const line: ProblemLine = { code: item.code, text: item.message, node_key: item.node_key, count: 1 }
    if (foldable) shared.set(item.code, line)
    lines.push(line)
  }

  return lines
}

export function problemsForStep(problems: Problem[], key: string): Problem[] {
  return problems.filter((item) => item.node_key === key)
}
