/**
 * Where a sentence from the server belongs on the form, and back.
 *
 * The server files every complaint under the field it is about, as a dotted key: `name`, `scope_ref`, `trigger.event`, `trigger.rule.time`, `conditions.0.value`,
 * `steps`, `steps.2.params.title`, `steps.1.when.0.field`, `settings.overlap`. The preview answers with them as `problems` and a refused save as `errors`, in the same
 * words, so one grammar serves both.
 *
 * `locate` turns a key into WHERE it belongs: which section, and the ids of the controls it could be about, most likely first. A key can name more than one control because
 * the same rule field is a different control in different cases (`trigger.rule.byweekday` is the weekday buttons of a weekly rule and the weekday box of "the first Monday";
 * `trigger.rule.until` is the date box, or the "Ends" choice when the date box is not drawn). `keyFor` goes back, so the controls and the server never disagree on a name.
 *
 * Two more jobs that belong with the keys:
 *   - `sortKeys` puts problems in the order the form reads, so "the first problem" is the one at the top and focus lands on it;
 *   - `remapStepKeys` moves step sentences when a step is moved or removed, so a sentence never points at a step it is not about.
 *
 * Pure, no React. Tested in errors.test.ts.
 */

export type Section = 'name' | 'who' | 'when' | 'conditions' | 'steps' | 'options' | 'general'

export type Kind =
  | 'name' | 'description' | 'scope' | 'scope_ref' | 'module'
  | 'trigger_kind' | 'trigger_event' | 'trigger_subject' | 'rule' | 'rule_part'
  | 'conditions' | 'condition' | 'steps' | 'step' | 'step_type' | 'step_param' | 'step_when' | 'step_condition'
  | 'setting' | 'general'

export interface Location {
  kind: Kind
  section: Section
  /** The ids of the controls this could be about, the most likely first. Focus goes to the first one that is on the page. */
  targets: string[]
  /** The step, for a key under `steps.<i>`. */
  step?: number
  /** The condition, for a key under `conditions.<i>` or `steps.<i>.when.<j>`. */
  condition?: number
  /** The field of the rule, condition or setting, or the parameter of a step. */
  part?: string
}

/** The ids of the controls. The components put these on the controls and `locate` points at them, so the two cannot drift apart. */
export const ids = {
  form: 'wfb-form',
  name: 'wfb-name',
  description: 'wfb-description',
  scope: 'wfb-scope',
  scopeRef: 'wfb-scope-ref',
  kind: 'wfb-kind',
  event: 'wfb-event',
  rule: (part: string) => `wfb-rule-${part}`,
  addCondition: 'wfb-add-condition',
  conditions: 'wfb-conditions',
  condition: (i: number, part: string) => `wfb-cond-${i}-${part}`,
  addStep: 'wfb-add-step',
  steps: 'wfb-steps',
  step: (i: number) => `wfb-step-${i}`,
  stepType: (i: number) => `wfb-step-${i}-type`,
  stepParam: (i: number, param: string) => `wfb-step-${i}-param-${param}`,
  stepWhen: (i: number) => `wfb-step-${i}-when`,
  stepCondition: (i: number, j: number, part: string) => `wfb-step-${i}-when-${j}-${part}`,
  setting: (name: string) => `wfb-set-${name}`,
  /** The button that folds More options open and shut: where a sentence about a setting lands when the box it is about is not on the page. */
  optionsToggle: 'wfb-options-toggle',
} as const

/** The keys the server files problems under, built the way it builds them. */
export const keys = {
  name: 'name',
  description: 'description',
  scope: 'scope_type',
  scopeRef: 'scope_ref',
  module: 'module',
  kind: 'trigger.kind',
  event: 'trigger.event',
  subject: 'trigger.subject',
  rule: 'trigger.rule',
  rulePart: (part: string) => `trigger.rule.${part}`,
  conditions: 'conditions',
  condition: (i: number, part: string) => `conditions.${i}.${part}`,
  steps: 'steps',
  step: (i: number, part: string) => `steps.${i}.${part}`,
  stepParam: (i: number, param: string) => `steps.${i}.params.${param}`,
  stepWhen: (i: number) => `steps.${i}.when`,
  stepCondition: (i: number, j: number, part: string) => `steps.${i}.when.${j}.${part}`,
  setting: (name: string) => `settings.${name}`,
} as const

/** The rule fields, in the order the schedule part of the form draws them. */
const RULE_ORDER = ['freq', 'interval', 'byweekday', 'bymonthday', 'bysetpos', 'month', 'time', 'tz', 'start', 'until', 'count'] as const

const RULE_TARGETS: Readonly<Record<string, readonly string[]>> = {
  freq: [ids.rule('freq')],
  interval: [ids.rule('interval')],
  byweekday: [ids.rule('weekdays'), ids.rule('monthly-weekday')],
  bymonthday: [ids.rule('monthdays'), ids.rule('year-day')],
  bysetpos: [ids.rule('position')],
  month: [ids.rule('year-month')],
  time: [ids.rule('time-hour')],
  tz: [ids.rule('tz')],
  start: [ids.rule('start')],
  until: [ids.rule('until'), ids.rule('end')],
  count: [ids.rule('count'), ids.rule('end')],
}

const SETTING_ORDER = ['retries', 'overlap', 'misfire', 'misfire_grace_min', 'pause_after_failures'] as const

const CONDITION_PARTS = ['field', 'op', 'value'] as const

const GENERAL: Location = { kind: 'general', section: 'general', targets: [ids.form] }

const whole = (text: string): number | null => (/^\d+$/.test(text) ? Number(text) : null)

/** Which part of the form a key is about. A key this screen does not know is "general": it is still shown, in the summary, never lost. */
export function locate(key: string): Location {
  const parts = key.split('.')
  const [head, second, third, fourth, fifth] = parts

  switch (head) {
    case 'name':
      return parts.length === 1 ? { kind: 'name', section: 'name', targets: [ids.name] } : GENERAL
    case 'description':
      return parts.length === 1 ? { kind: 'description', section: 'name', targets: [ids.description] } : GENERAL
    case 'scope_type':
      return { kind: 'scope', section: 'who', targets: [ids.scope] }
    case 'scope_ref':
      return { kind: 'scope_ref', section: 'who', targets: [ids.scopeRef, ids.scope] }
    case 'module':
      return { kind: 'module', section: 'general', targets: [ids.form] }
    case 'trigger': {
      if (second === 'kind' && parts.length === 2) return { kind: 'trigger_kind', section: 'when', targets: [ids.kind] }
      if (second === 'event' && parts.length === 2) return { kind: 'trigger_event', section: 'when', targets: [ids.event, ids.kind] }
      if (second === 'subject' && parts.length === 2) return { kind: 'trigger_subject', section: 'when', targets: [ids.event, ids.kind] }
      if (second === 'rule' && parts.length === 2) return { kind: 'rule', section: 'when', targets: [ids.rule('freq'), ids.kind] }
      if (second === 'rule' && parts.length === 3 && third) {
        return { kind: 'rule_part', section: 'when', part: third, targets: [...(RULE_TARGETS[third] ?? [ids.rule('freq')]), ids.rule('freq'), ids.kind] }
      }

      return GENERAL
    }
    case 'conditions': {
      if (parts.length === 1) return { kind: 'conditions', section: 'conditions', targets: [ids.addCondition, ids.conditions] }
      const i = whole(second ?? '')
      if (i === null) return GENERAL
      if (parts.length === 3 && (CONDITION_PARTS as readonly string[]).includes(third)) {
        return { kind: 'condition', section: 'conditions', condition: i, part: third, targets: [ids.condition(i, third), ids.condition(i, 'field')] }
      }

      return GENERAL
    }
    case 'steps': {
      if (parts.length === 1) return { kind: 'steps', section: 'steps', targets: [ids.addStep, ids.steps] }
      const i = whole(second ?? '')
      if (i === null) return GENERAL
      if (parts.length === 3 && third === 'key') return { kind: 'step', section: 'steps', step: i, targets: [ids.step(i)] }
      if (parts.length === 3 && third === 'type') return { kind: 'step_type', section: 'steps', step: i, targets: [ids.stepType(i), ids.step(i)] }
      if (parts.length === 4 && third === 'params' && fourth) {
        return { kind: 'step_param', section: 'steps', step: i, part: fourth, targets: [ids.stepParam(i, fourth), ids.stepType(i), ids.step(i)] }
      }
      if (parts.length === 3 && third === 'when') return { kind: 'step_when', section: 'steps', step: i, targets: [ids.stepWhen(i), ids.step(i)] }
      if (parts.length === 5 && third === 'when') {
        const j = whole(fourth ?? '')
        if (j !== null && (CONDITION_PARTS as readonly string[]).includes(fifth)) {
          return { kind: 'step_condition', section: 'steps', step: i, condition: j, part: fifth, targets: [ids.stepCondition(i, j, fifth), ids.stepCondition(i, j, 'field'), ids.step(i)] }
        }
      }

      return GENERAL
    }
    case 'settings':
      return parts.length === 2 && second ? { kind: 'setting', section: 'options', part: second, targets: [ids.setting(second), ids.optionsToggle] } : GENERAL
    default:
      return GENERAL
  }
}

/** The key a location was made from. The inverse of `locate` for every key the server files. */
export function keyFor(loc: Location): string {
  switch (loc.kind) {
    case 'name': return keys.name
    case 'description': return keys.description
    case 'scope': return keys.scope
    case 'scope_ref': return keys.scopeRef
    case 'module': return keys.module
    case 'trigger_kind': return keys.kind
    case 'trigger_event': return keys.event
    case 'trigger_subject': return keys.subject
    case 'rule': return keys.rule
    case 'rule_part': return keys.rulePart(loc.part ?? '')
    case 'conditions': return keys.conditions
    case 'condition': return keys.condition(loc.condition ?? 0, loc.part ?? '')
    case 'steps': return keys.steps
    case 'step': return keys.step(loc.step ?? 0, 'key')
    case 'step_type': return keys.step(loc.step ?? 0, 'type')
    case 'step_param': return keys.stepParam(loc.step ?? 0, loc.part ?? '')
    case 'step_when': return keys.stepWhen(loc.step ?? 0)
    case 'step_condition': return keys.stepCondition(loc.step ?? 0, loc.condition ?? 0, loc.part ?? '')
    case 'setting': return keys.setting(loc.part ?? '')
    default: return ''
  }
}

// ─── reading order ────────────────────────────────────────────────────────────────────────────────────────────────────────────────

function order(loc: Location, paramRank?: (step: number, param: string) => number): number[] {
  const rule = (loc.part ? RULE_ORDER.indexOf(loc.part as never) : -1) + 1
  switch (loc.kind) {
    case 'name': return [0, 0]
    case 'description': return [0, 1]
    case 'scope': return [1, 0]
    case 'scope_ref': return [1, 1]
    case 'trigger_kind': return [2, 0]
    case 'trigger_event': return [2, 1]
    case 'trigger_subject': return [2, 2]
    case 'rule': return [2, 3]
    case 'rule_part': return [2, 4, rule]
    case 'conditions': return [3, 0]
    case 'condition': return [3, 1, loc.condition ?? 0, CONDITION_PARTS.indexOf((loc.part ?? 'value') as never)]
    case 'steps': return [4, 0]
    case 'step': return [4, 1, loc.step ?? 0, 0]
    case 'step_type': return [4, 1, loc.step ?? 0, 1]
    case 'step_param': return [4, 1, loc.step ?? 0, 2, paramRank?.(loc.step ?? 0, loc.part ?? '') ?? 0]
    case 'step_when': return [4, 1, loc.step ?? 0, 3]
    case 'step_condition': return [4, 1, loc.step ?? 0, 4, loc.condition ?? 0, CONDITION_PARTS.indexOf((loc.part ?? 'value') as never)]
    case 'setting': return [5, SETTING_ORDER.indexOf((loc.part ?? '') as never)]
    case 'module': return [6, 0]
    default: return [6, 1]
  }
}

function compareOrder(a: number[], b: number[]): number {
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    const d = (a[i] ?? -1) - (b[i] ?? -1)
    if (d !== 0) return d
  }

  return 0
}

/**
 * The keys in the order the form is read, top to bottom: so the summary lists them as the page does and "the first problem" is the one nearest the top.
 * `paramRank` gives the order of a step's parameters (they are drawn in the order the registry lists them, which the keys alone do not say).
 */
export function sortKeys(problemKeys: readonly string[], paramRank?: (step: number, param: string) => number): string[] {
  return [...problemKeys].sort((a, b) => compareOrder(order(locate(a), paramRank), order(locate(b), paramRank)) || a.localeCompare(b))
}

// ─── steps that move ──────────────────────────────────────────────────────────────────────────────────────────────────────────────

/**
 * Moves the sentences filed under a step when steps are moved or removed. `map` says where the step that WAS at an index IS now (or null when it is gone, which drops its
 * sentences). A sentence about the steps as a whole (`steps`) and every other key stay as they are.
 */
export function remapStepKeys(problems: Readonly<Record<string, string>>, map: (index: number) => number | null): Record<string, string> {
  const out: Record<string, string> = {}
  for (const [key, message] of Object.entries(problems)) {
    const m = /^steps\.(\d+)(\..+)$/.exec(key)
    if (!m) {
      out[key] = message
      continue
    }
    const moved = map(Number(m[1]))
    if (moved !== null) out[`steps.${moved}${m[2]}`] = message
  }

  return out
}

/** Where each step is after the step at `removed` is taken out: the ones before stay, the removed one is gone, the ones after move up. */
export function afterRemoval(removed: number): (index: number) => number | null {
  return (index) => (index === removed ? null : index > removed ? index - 1 : index)
}

/** Where each step is after the steps at `a` and `b` swap places. */
export function afterSwap(a: number, b: number): (index: number) => number | null {
  return (index) => (index === a ? b : index === b ? a : index)
}

/** "1 thing to fix", "3 things to fix". */
export function thingsToFix(n: number): string {
  return `${n} ${n === 1 ? 'thing' : 'things'} to fix`
}
