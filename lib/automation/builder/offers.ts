/**
 * What the registry offers, narrowed to what is allowed for the scope the person chose.
 *
 * The server is the one that decides (DefinitionValidator refuses a step or an event that does not fit the scope, and says why in a sentence), but a person who is only
 * ever offered what fits never meets that refusal. So this file mirrors the same rules as choices:
 *
 *   - a personal workflow only reminds its owner and gives them tasks: only steps of the core module (`platform`);
 *   - a step that changes shared records (`affects: 'records'`) is for a role or whole-organisation workflow only;
 *   - an event that is not about one person (`has_subject: false`) is for a role or whole-organisation workflow only, because a personal, team or department workflow is
 *     about a person;
 *   - the words a step's "Who" may use come from the scope (`registry.scopes[].targets`), never from this file.
 *
 * `wait` is offered whether or not the registry lists it: it is a built-in step (the engine puts the whole run to sleep), and a registry that left it out would otherwise
 * leave no way to say "wait two days, then carry on".
 *
 * Pure, no React. Tested in offers.test.ts.
 */
import type { AutomationRegistry, AutomationScopeType, AutomationTriggerKind, RegistryAction, RegistryTemplate, RegistryTrigger } from '@/lib/platform/automations'
import { moduleLabel, SCOPE_ORDER } from './labels'

export const NO_SUBJECT_REASON = 'This is not about one particular person, so it needs a workflow for a role or the whole organisation.'

/** The built-in "wait" step, as the server declares it (CoreProvider). */
export const WAIT_ACTION: RegistryAction = {
  key: 'wait',
  label: 'Wait',
  module: 'platform',
  affects: 'targets',
  description: 'Pauses the workflow, then carries on. It can wait up to 30 days.',
  params: [
    { key: 'amount', label: 'For how long', type: 'number', required: true, options: [], min: 1, max: 43200, default: null, help: '', pick: '' },
    { key: 'unit', label: 'Unit', type: 'enum', required: false, options: ['minutes', 'hours', 'days'], min: null, max: null, default: 'hours', help: '', pick: '' },
  ],
}

/** How many minutes one of each unit is, and the longest a run may sleep (30 days). */
export const WAIT_MINUTES: Readonly<Record<string, number>> = { minutes: 1, hours: 60, days: 1440 }

export const WAIT_MAX_MINUTES = 43200

/** The most of a unit that fits in 30 days: 43,200 minutes, 720 hours, 30 days. The registry's own limit counts minutes whatever the unit is, which is not what a person means. */
export function waitMax(unit: string): number {
  return Math.floor(WAIT_MAX_MINUTES / (WAIT_MINUTES[unit] ?? 60))
}

/** The server's sentences for a wait, so the form can say them beside the box before anything is sent. Null when it is fine. */
export function waitProblem(amount: string, unit: string): string | null {
  const t = amount.trim()
  const n = Number(t)
  if (t === '' || !Number.isFinite(n) || !Number.isInteger(n) || n < 1) return 'Enter how long to wait, as a whole number of 1 or more.'
  if (n * (WAIT_MINUTES[unit] ?? 60) > WAIT_MAX_MINUTES) return 'A workflow can wait at most 30 days.'

  return null
}

// ─── scopes ───────────────────────────────────────────────────────────────────────────────────────────────────────────────────────

/** The scopes this person can choose from: those the registry lists, narrowed to what the host screen allows, from the narrowest to the widest. */
export function offeredScopes(registry: AutomationRegistry, allowed?: readonly AutomationScopeType[]): AutomationScopeType[] {
  const listed = new Set(registry.scopes.map((s) => s.key))

  return SCOPE_ORDER.filter((s) => listed.has(s) && (allowed === undefined || allowed.includes(s)))
}

/**
 * The ready-made workflows this screen may start from: those whose scope the person may choose here, and, when the host screen fixed the scope (a department head's screen
 * fixes "one department"), only those of that scope. A template for a scope that cannot be chosen would only open a form that is already wrong.
 */
export function usableTemplates(registry: AutomationRegistry, allowed?: readonly AutomationScopeType[], fixedScope?: AutomationScopeType): RegistryTemplate[] {
  const scopes = new Set(offeredScopes(registry, allowed))

  return registry.templates.filter((t) => scopes.has(t.scope_type) && (fixedScope === undefined || fixedScope === t.scope_type))
}

/** The words a step's "Who" may use in this scope. */
export function scopeWords(registry: AutomationRegistry, scope: AutomationScopeType): string[] {
  return registry.scopes.find((s) => s.key === scope)?.targets ?? []
}

// ─── events ───────────────────────────────────────────────────────────────────────────────────────────────────────────────────────

export function triggerOf(registry: AutomationRegistry, type: string): RegistryTrigger | null {
  return registry.triggers.find((t) => t.type === type) ?? null
}

/** An event that is not about one person may start only a role or whole-organisation workflow. */
export function triggerAllowedFor(trigger: RegistryTrigger, scope: AutomationScopeType): boolean {
  return trigger.has_subject || scope === 'role' || scope === 'tenant'
}

/**
 * What happens when the event happens, said for the scope of the workflow. The engine (EventIntake::scopeMatches) starts a workflow only for the people inside its scope: a
 * personal one for its owner, a team's for the people who report to its manager, a department's for the people in it, a role's for the people who hold it; only a
 * whole-organisation workflow reaches everyone. "Once for each person it happens to" is therefore true of that one alone.
 */
export function eventRunsWords(trigger: RegistryTrigger, scope: AutomationScopeType): string {
  if (!trigger.has_subject) {
    return scope === 'role' || scope === 'tenant' ? 'It is not about one person: it runs once each time it happens.' : NO_SUBJECT_REASON
  }
  switch (scope) {
    case 'personal': return 'It runs only when it happens to you.'
    case 'team': return 'It runs only for people who report to you, once for each one it happens to.'
    case 'department': return 'It runs only for people in the department, once for each one it happens to.'
    case 'role': return 'It runs only for people with the role, once for each one it happens to.'
    default: return 'It runs once for each person it happens to.'
  }
}

/**
 * Is a run of this workflow ABOUT one person? A personal workflow always is (the owner); one that starts on an event is when the event names a person; a workflow someone
 * presses Run on, or the clock starts, for a team, department, role or the whole organisation is about nobody in particular.
 * That decides whether "the person it is about" (and their manager, and their department head) mean anything.
 */
export function triggerHasSubject(kind: AutomationTriggerKind | '', trigger: RegistryTrigger | null, scope: AutomationScopeType): boolean {
  if (scope === 'personal') return true

  return kind === 'event' && trigger?.has_subject === true
}

// ─── steps ────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────

/** Every step the registry offers, with the built-in "wait" added when the registry does not list it. */
export function allActions(registry: AutomationRegistry): RegistryAction[] {
  return registry.actions.some((a) => a.key === 'wait') ? registry.actions : [...registry.actions, WAIT_ACTION]
}

export function actionOf(registry: AutomationRegistry, key: string): RegistryAction | null {
  return allActions(registry).find((a) => a.key === key) ?? null
}

/** The steps that may be chosen in this scope. */
export function actionsFor(registry: AutomationRegistry, scope: AutomationScopeType): RegistryAction[] {
  return allActions(registry).filter((a) => {
    if (scope === 'personal' && a.module !== 'platform') return false
    if (a.affects === 'records' && scope !== 'role' && scope !== 'tenant') return false

    return true
  })
}

/** Why a step is not offered in this scope, as a sentence. Null when it is. Used to explain a step that is already on the form but no longer fits. */
export function whyActionNotOffered(action: RegistryAction, scope: AutomationScopeType): string | null {
  if (scope === 'personal' && action.module !== 'platform') return 'A personal workflow can only remind you or give you tasks.'
  if (action.affects === 'records' && scope !== 'role' && scope !== 'tenant') return 'This step changes shared records, so it needs a workflow for a role or the whole organisation.'

  return null
}

// ─── grouping ─────────────────────────────────────────────────────────────────────────────────────────────────────────────────────

export interface ModuleGroup<T> {
  module: string
  label: string
  items: T[]
}

/** Items grouped by their module: the everyday steps first, then the other modules by name. Inside a group the order is the registry's. */
export function groupByModule<T extends { module: string }>(items: readonly T[]): Array<ModuleGroup<T>> {
  const groups = new Map<string, T[]>()
  for (const item of items) {
    const list = groups.get(item.module)
    if (list) list.push(item)
    else groups.set(item.module, [item])
  }

  return [...groups.entries()]
    .map(([module, list]) => ({ module, label: moduleLabel(module), items: list }))
    .sort((a, b) => (a.module === 'platform' ? -1 : b.module === 'platform' ? 1 : a.label.localeCompare(b.label)))
}
