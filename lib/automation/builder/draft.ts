/**
 * The builder's form as plain data, and the only place it becomes the documents the API takes.
 *
 * ── HOW THE FORM HOLDS A WORKFLOW ───────────────────────────────────────────
 *
 * Every value is held as TEXT, the way a box holds it, and typed only when a request is made (`draftToDefinition`), from the registry's typed list of what each step takes.
 * That is why a box can be empty, half typed or wrong without the form ever holding a value it cannot show. What the server decides is never decided here: a sentence about a
 * field comes from the preview or the save, and this file only mirrors the few mistakes the server cannot see (`localProblems`).
 *
 * ── THE THINGS THAT GO WRONG IF THIS IS SLOPPY ──────────────────────────────
 *
 *   - Step names never collide. A step's `key` is how the server matches its answer (`reaches`, the run history) to the step; two with one name would show one step's answer
 *     under the other. New names count up from the highest in use, so a removed step's name is never handed out while an older one might still be in a stored run.
 *   - A step's own conditions live INSIDE the step, so removing a step removes them, and the sentences the server filed under a step's place are moved with it
 *     (`removeStep` and `moveStep` hand back where each step went, for `remapStepKeys`). A sentence never points at a step it is not about.
 *   - The scope is chosen at creation and then fixed: the server's update ignores it. The form reads `scopeType` and `scopeRef` from the stored workflow and never sends them
 *     again.
 *   - A stored workflow, and above all a template, is not complete: templates carry no `settings`, no `when` and only the rule fields their frequency needs, and an unfinished
 *     draft holds whatever was typed. Everything is read defensively.
 *
 * Pure, no React. Tested in draft.test.ts.
 */
import type {
  AutomationDetail, AutomationInput, AutomationPreviewInput, AutomationRegistry, AutomationScopeType, AutomationTriggerKind, DefinitionDoc, DefinitionInput, RegistryAction,
  RegistryParam, RegistryTemplate, StepDoc, TriggerDoc,
} from '@/lib/platform/automations'
import { blankCondition, conditionToDoc, docToCondition, type ConditionDraft } from './conditions'
import { availableFacts, type Fact } from './facts'
import { takesNoValue } from './labels'
import { blankRule, docToRule, ruleProblems, ruleToDoc, type RuleDraft } from './schedule'
import { DEFAULT_SETTINGS, settingsFromDoc, settingsProblems, settingsToDoc, type SettingsDraft } from './settings'
import { actionOf, offeredScopes, triggerHasSubject, triggerOf, waitProblem } from './offers'
import { keys } from './errors'

export const MAX_NAME_LENGTH = 160
export const MAX_DESCRIPTION_LENGTH = 500

/** What the host screen has already decided (the builder's `defaults` prop). */
export interface BuilderDefaults {
  scope_type?: AutomationScopeType
  scope_ref?: number
  module?: string
}

export interface TriggerDraft {
  kind: AutomationTriggerKind | ''
  event: string
  /** `self` is read from a stored personal workflow and sent back unchanged; the form never offers it. */
  subject: 'any' | 'self'
  rule: RuleDraft
}

export interface StepDraft {
  /** The step's name for the server. Unique inside the workflow, and never shown. */
  key: string
  type: string
  params: Record<string, string>
  /** "Only run this step if": the same conditions as the workflow's own, for this step alone. */
  when: ConditionDraft[]
}

export interface BuilderDraft {
  name: string
  description: string
  scopeType: AutomationScopeType
  /** The department (department scope), the role's number (role scope) or the manager (team scope). Null until chosen. */
  scopeRef: number | null
  module: string | null
  templateKey: string | null
  trigger: TriggerDraft
  conditions: ConditionDraft[]
  steps: StepDraft[]
  settings: SettingsDraft
}

/** What the draft is built against. `today` is injected so a test is not tied to the day it runs. */
export interface DraftContext {
  registry: AutomationRegistry
  today: string
  defaults?: BuilderDefaults
  allowedScopes?: readonly AutomationScopeType[]
}

const KINDS: ReadonlySet<string> = new Set(['manual', 'event', 'schedule'])
const STEP_KEY = /^[a-z][a-z0-9_]{0,38}$/

const ruleDefaults = (ctx: DraftContext) => ({ tz: ctx.registry.timezone, today: ctx.today })

/** Does a scope need a number picked (a department, a role)? A team's is the owner, which the server fills in. */
export function scopeNeedsRef(scope: AutomationScopeType): boolean {
  return scope === 'department' || scope === 'role'
}

/** The host's choice of department or role, if it fixed one for this scope. */
function hostRef(scope: AutomationScopeType, defaults: BuilderDefaults | undefined): number | null {
  return defaults?.scope_type === scope && typeof defaults.scope_ref === 'number' && defaults.scope_ref > 0 ? defaults.scope_ref : null
}

// ─── building a draft ─────────────────────────────────────────────────────────────────────────────────────────────────────────────

export function blankDraft(ctx: DraftContext): BuilderDraft {
  const scopes = offeredScopes(ctx.registry, ctx.allowedScopes)
  const scopeType = ctx.defaults?.scope_type ?? scopes[0] ?? 'personal'

  return {
    name: '',
    description: '',
    scopeType,
    scopeRef: hostRef(scopeType, ctx.defaults),
    module: ctx.defaults?.module ?? null,
    templateKey: null,
    trigger: { kind: '', event: '', subject: 'any', rule: blankRule('weekly', ruleDefaults(ctx)) },
    conditions: [],
    steps: [],
    settings: { ...DEFAULT_SETTINGS },
  }
}

function paramText(value: unknown): string {
  return value === null || value === undefined ? '' : String(value)
}

/** The name for a new step: the lowest `s<number>` above every one in use, and not equal to any name in use. */
export function nextStepKey(existing: readonly string[]): string {
  const taken = new Set(existing)
  let n = existing.reduce((highest, key) => {
    const m = /^s(\d+)$/.exec(key)

    return m ? Math.max(highest, Number(m[1])) : highest
  }, 0)
  do n += 1
  while (taken.has(`s${n}`))

  return `s${n}`
}

function stepFromDoc(doc: Partial<StepDoc> | null | undefined, used: string[]): StepDraft {
  const d = doc ?? {}
  const wanted = typeof d.key === 'string' ? d.key : ''
  const key = STEP_KEY.test(wanted) && !used.includes(wanted) ? wanted : nextStepKey(used)
  used.push(key)

  return {
    key,
    type: typeof d.type === 'string' ? d.type : '',
    params: Object.fromEntries(Object.entries(d.params ?? {}).map(([k, v]) => [k, paramText(v)])),
    when: Array.isArray(d.when) ? d.when.map(docToCondition) : [],
  }
}

/** The parts of a stored definition, however incomplete it is. */
function partsFromDefinition(definition: Partial<DefinitionDoc> | null | undefined, ctx: DraftContext): Pick<BuilderDraft, 'trigger' | 'conditions' | 'steps' | 'settings'> {
  const d = definition ?? {}
  const t: Partial<TriggerDoc> = d.trigger ?? {}
  const kind = typeof t.kind === 'string' && KINDS.has(t.kind) ? t.kind : ''
  const used: string[] = []

  return {
    trigger: {
      kind,
      event: typeof t.event === 'string' ? t.event : '',
      subject: t.subject === 'self' ? 'self' : 'any',
      rule: t.rule ? docToRule(t.rule, ruleDefaults(ctx)) : blankRule('weekly', ruleDefaults(ctx)),
    },
    conditions: Array.isArray(d.conditions) ? d.conditions.map(docToCondition) : [],
    steps: Array.isArray(d.steps) ? d.steps.map((s) => stepFromDoc(s, used)) : [],
    settings: settingsFromDoc(d.settings),
  }
}

/**
 * A ready-made workflow as a draft: complete and valid, but nothing is saved until the person saves. A department or role template has no department or role (a template
 * cannot know them), so those stay empty until she chooses. The host's choice wins when it fixed one.
 */
export function draftFromTemplate(template: RegistryTemplate, ctx: DraftContext): BuilderDraft {
  return {
    name: template.name,
    description: '',
    scopeType: template.scope_type,
    scopeRef: hostRef(template.scope_type, ctx.defaults),
    module: ctx.defaults?.module ?? null,
    templateKey: template.key,
    ...partsFromDefinition(template.definition, ctx),
  }
}

/**
 * A stored workflow as a draft. The server sends `scope_ref` with every workflow (the department or role, the manager or the person, 0 for the whole organisation); a 0 for a
 * department or role means it was removed, and is read as "not known".
 */
export function draftFromDetail(detail: AutomationDetail, ctx: DraftContext): BuilderDraft {
  return {
    name: detail.name,
    description: detail.description ?? '',
    scopeType: detail.scope_type,
    scopeRef: typeof detail.scope_ref === 'number' && detail.scope_ref > 0 ? detail.scope_ref : null,
    module: detail.module,
    templateKey: null,
    ...partsFromDefinition(detail.definition, ctx),
  }
}

// ─── changing a draft ─────────────────────────────────────────────────────────────────────────────────────────────────────────────

/** Another scope. The department or role chosen for the old one means nothing for the new one, so it is cleared unless the host fixed one for it. */
export function changeScope(draft: BuilderDraft, scopeType: AutomationScopeType, defaults?: BuilderDefaults): BuilderDraft {
  return { ...draft, scopeType, scopeRef: hostRef(scopeType, defaults) }
}

export function changeKind(draft: BuilderDraft, kind: AutomationTriggerKind): BuilderDraft {
  return { ...draft, trigger: { ...draft.trigger, kind } }
}

/** The text a new step starts with: what the server says is the usual (a task is due in 7 days), and a switch starts off. */
export function blankParams(action: RegistryAction): Record<string, string> {
  const params: Record<string, string> = {}
  for (const p of action.params) {
    if (p.default !== null && p.default !== undefined) params[p.key] = String(p.default)
    else if (p.type === 'bool') params[p.key] = 'false'
  }

  return params
}

export function addStep(draft: BuilderDraft, action: RegistryAction, maxSteps: number): BuilderDraft {
  if (draft.steps.length >= maxSteps) return draft
  const step: StepDraft = { key: nextStepKey(draft.steps.map((s) => s.key)), type: action.key, params: blankParams(action), when: [] }

  return { ...draft, steps: [...draft.steps, step] }
}

/** Another thing for a step to do. What was typed carries over to the details the new step has under the same name and kind (a task's title becomes a notice's title). */
export function changeStepType(draft: BuilderDraft, index: number, from: RegistryAction | null, to: RegistryAction): BuilderDraft {
  return updateStep(draft, index, (step) => {
    const params = blankParams(to)
    for (const p of to.params) {
      const before = from?.params.find((q) => q.key === p.key && q.type === p.type)
      const typed = step.params[p.key]
      if (before && typed !== undefined && typed !== '') params[p.key] = typed
    }

    return { ...step, type: to.key, params }
  })
}

export function updateStep(draft: BuilderDraft, index: number, change: (step: StepDraft) => StepDraft): BuilderDraft {
  if (index < 0 || index >= draft.steps.length) return draft

  return { ...draft, steps: draft.steps.map((s, i) => (i === index ? change(s) : s)) }
}

export function setStepParam(draft: BuilderDraft, index: number, param: string, value: string): BuilderDraft {
  return updateStep(draft, index, (step) => ({ ...step, params: { ...step.params, [param]: value } }))
}

/** Takes a step out, with its own conditions. */
export function removeStep(draft: BuilderDraft, index: number): BuilderDraft {
  if (index < 0 || index >= draft.steps.length) return draft

  return { ...draft, steps: draft.steps.filter((_, i) => i !== index) }
}

/** Moves a step one place earlier (-1) or later (1). A move off either end changes nothing. */
export function moveStep(draft: BuilderDraft, index: number, delta: -1 | 1): BuilderDraft {
  const to = index + delta
  if (index < 0 || to < 0 || index >= draft.steps.length || to >= draft.steps.length) return draft
  const steps = [...draft.steps]
  ;[steps[index], steps[to]] = [steps[to], steps[index]]

  return { ...draft, steps }
}

// ─── conditions ───────────────────────────────────────────────────────────────────────────────────────────────────────────────────

/** The facts the workflow's conditions, and its steps' own conditions, can test. */
export function factsOf(draft: BuilderDraft, registry: AutomationRegistry): Fact[] {
  const trigger = draft.trigger.kind === 'event' ? triggerOf(registry, draft.trigger.event) : null

  return availableFacts({ kind: draft.trigger.kind, trigger, hasSubject: triggerHasSubject(draft.trigger.kind, trigger, draft.scopeType) })
}

export function addCondition(rows: readonly ConditionDraft[], facts: readonly Fact[]): ConditionDraft[] {
  return [...rows, blankCondition(facts[0])]
}

// ─── to the API ───────────────────────────────────────────────────────────────────────────────────────────────────────────────────

function triggerToDoc(draft: BuilderDraft): Partial<TriggerDoc> {
  const t = draft.trigger
  if (t.kind === '') return {}
  if (t.kind === 'manual') return { kind: 'manual' }
  if (t.kind === 'event') return { kind: 'event', event: t.event, subject: draft.scopeType === 'personal' ? t.subject : 'any' }

  return { kind: 'schedule', rule: ruleToDoc(t.rule) }
}

/** A step's detail as the server wants it typed. An empty box is left out, so the server fills in its default or says it is needed. */
function paramValue(def: RegistryParam, raw: string): string | number | boolean | undefined {
  const t = raw.trim()
  switch (def.type) {
    case 'bool':
      return raw === '' ? undefined : raw === 'true'
    case 'number':
      return t === '' ? undefined : Number.isFinite(Number(t)) ? Number(t) : t
    case 'id':
      return t === '' ? undefined : /^\d+$/.test(t) ? Number(t) : t
    case 'target':
    case 'path':
    case 'enum':
      return t === '' ? undefined : t
    default:
      return t === '' ? undefined : raw
  }
}

function stepToDoc(step: StepDraft, action: RegistryAction | null, typeOf: (field: string) => Fact['type']): Partial<StepDoc> & { type?: string } {
  const params: Record<string, string | number | boolean | null> = {}
  for (const def of action?.params ?? []) {
    const value = paramValue(def, step.params[def.key] ?? '')
    if (value !== undefined) params[def.key] = value
  }
  // A detail the step does not take is sent as typed, so the server says so beside the step instead of the form quietly forgetting it.
  for (const [key, raw] of Object.entries(step.params)) {
    if (!(action?.params ?? []).some((p) => p.key === key) && raw.trim() !== '') params[key] = raw
  }

  return { key: step.key, type: step.type, when: step.when.map((c) => conditionToDoc(c, typeOf(c.field))), params }
}

/** The definition document the API takes, from the form. */
export function draftToDefinition(draft: BuilderDraft, registry: AutomationRegistry): DefinitionInput {
  const facts = factsOf(draft, registry)
  const typeOf = (field: string): Fact['type'] => facts.find((f) => f.key === field)?.type ?? 'string'

  return {
    trigger: triggerToDoc(draft),
    conditions: draft.conditions.map((c) => conditionToDoc(c, typeOf(c.field))),
    steps: draft.steps.map((s) => stepToDoc(s, actionOf(registry, s.type), typeOf)),
    settings: settingsToDoc(draft.settings, draft.trigger.kind),
  }
}

const trimmedOrNull = (text: string): string | null => (text.trim() === '' ? null : text.trim())

/** The request that makes a new workflow (a draft). */
export function draftToCreate(draft: BuilderDraft, registry: AutomationRegistry): AutomationInput {
  const input: AutomationInput = {
    name: draft.name.trim(),
    description: trimmedOrNull(draft.description),
    scope_type: draft.scopeType,
    definition: draftToDefinition(draft, registry),
  }
  if (draft.module) input.module = draft.module
  if (draft.scopeRef !== null && draft.scopeRef > 0 && draft.scopeType !== 'personal' && draft.scopeType !== 'tenant') input.scope_ref = draft.scopeRef
  if (draft.templateKey) input.template_key = draft.templateKey

  return input
}

/** The request that changes a workflow. The scope is not in it: the server does not change it. */
export function draftToUpdate(draft: BuilderDraft, registry: AutomationRegistry): { name: string; description: string | null; definition: DefinitionInput } {
  return { name: draft.name.trim(), description: trimmedOrNull(draft.description), definition: draftToDefinition(draft, registry) }
}

/**
 * The request for "Try it", or null when it cannot be made yet: a department or role workflow with no department or role chosen is refused by the server with "Choose the
 * department", and asking on every keystroke would only repeat that.
 */
export function previewInputOf(draft: BuilderDraft, registry: AutomationRegistry, sampleUserId: number | null = null): AutomationPreviewInput | null {
  if (scopeNeedsRef(draft.scopeType) && (draft.scopeRef === null || draft.scopeRef <= 0)) return null
  const input: AutomationPreviewInput = { scope_type: draft.scopeType, definition: draftToDefinition(draft, registry) }
  if (draft.scopeRef !== null && draft.scopeRef > 0 && draft.scopeType !== 'personal' && draft.scopeType !== 'tenant') input.scope_ref = draft.scopeRef
  if (draft.trigger.kind === 'event' && sampleUserId !== null && sampleUserId > 0) input.sample_user_id = sampleUserId

  return input
}

// ─── what the form can see for itself ─────────────────────────────────────────────────────────────────────────────────────────────

/** The ways to save: a draft (nothing starts), a draft made live, and a change to a workflow that is already on or paused. */
export type SaveMode = 'draft' | 'on' | 'changes'

/** What the form can see for itself, and what it knows about the situation it is in. */
export interface LocalOptions {
  /**
   * A new workflow is about to be made (true, the default), as against a stored one being changed. The server needs the department or role only to MAKE a workflow: a change
   * ignores the scope, so a stored workflow whose department is not known here (it was removed) must still be savable.
   */
  creating?: boolean
  /** The registry, for the mistakes that depend on what a fact is (a yes/no left unchosen). Left out, those are not looked for. */
  registry?: AutomationRegistry
}

const YES_OR_NO = 'Choose yes or no.'

/**
 * The mistakes the form can name without asking the server, in the server's own words and under the server's own keys, so whichever says it first the person reads the same
 * sentence. These are the ones the server's preview cannot see (the preview takes no name) or would read as "nothing given" (see `ruleProblems`), plus the two the form can
 * answer at once (a wait that is too long, the one refused pair of settings) and the one the server can only call "enter the value" (a yes/no left unchosen).
 */
export function localProblems(draft: BuilderDraft, options: LocalOptions = {}): Record<string, string> {
  const creating = options.creating ?? true
  const out: Record<string, string> = {}
  const name = draft.name.trim()
  if (name === '' || name.length > MAX_NAME_LENGTH) out[keys.name] = `Give the workflow a name of up to ${MAX_NAME_LENGTH} characters.`
  if (draft.description.trim().length > MAX_DESCRIPTION_LENGTH) out[keys.description] = `The description can be at most ${MAX_DESCRIPTION_LENGTH} characters.`
  if (creating && scopeNeedsRef(draft.scopeType) && (draft.scopeRef === null || draft.scopeRef <= 0)) {
    out[keys.scopeRef] = draft.scopeType === 'role' ? 'Choose the role.' : 'Choose the department.'
  }
  if (draft.trigger.kind === 'schedule') Object.assign(out, ruleProblems(draft.trigger.rule))
  Object.assign(out, settingsProblems(draft.settings, draft.trigger.kind))
  draft.steps.forEach((step, i) => {
    if (step.type !== 'wait') return
    const problem = waitProblem(step.params.amount ?? '', step.params.unit || 'hours')
    if (problem) out[keys.stepParam(i, 'amount')] = problem
  })
  if (options.registry) {
    const facts = factsOf(draft, options.registry)
    const unchosen = (rows: readonly ConditionDraft[], keyOf: (j: number) => string) => rows.forEach((row, j) => {
      const fact = facts.find((f) => f.key === row.field)
      if (fact?.type === 'bool' && row.op !== '' && !takesNoValue(row.op) && row.value.trim() === '') out[keyOf(j)] = YES_OR_NO
    })
    unchosen(draft.conditions, (j) => keys.condition(j, 'value'))
    draft.steps.forEach((step, i) => unchosen(step.when, (j) => keys.stepCondition(i, j, 'value')))
  }

  return out
}

/** What the server refuses even in a draft: a name, a description, and (to make one) the department or role. Everything else a draft is allowed to be missing. */
const REFUSED_IN_A_DRAFT: ReadonlySet<string> = new Set([keys.name, keys.description, keys.scopeRef])

/**
 * The problems that stop THIS kind of save. A draft is saved with whatever is still to do (the server says what is left, and the form says it too), so a draft is stopped only
 * by what the server would refuse outright; switching on and changing a live workflow need it whole, so every problem stops those.
 */
export function blockingProblems(problems: Readonly<Record<string, string>>, mode: SaveMode): Record<string, string> {
  if (mode !== 'draft') return { ...problems }

  return Object.fromEntries(Object.entries(problems).filter(([key]) => REFUSED_IN_A_DRAFT.has(key)))
}

/** The order a step's details are drawn in, for putting problems in reading order. */
export function paramRankOf(draft: BuilderDraft, registry: AutomationRegistry): (step: number, param: string) => number {
  return (step, param) => actionOf(registry, draft.steps[step]?.type ?? '')?.params.findIndex((p) => p.key === param) ?? 0
}
