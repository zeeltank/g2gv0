/**
 * Master setup: who a rule is for. Pure.
 *
 * A "level" is the rule for one group: everyone, one department, one category of staff, one person. The server lists them with `applies_to` in words ("the Sales department");
 * what the form edits is always the rule of ONE level, and a new exception is a level that does not exist yet.
 */

import type { AreaDetail, PolicyLevel, PolicyPayload, ScopeRef, ScopeType } from '@/types/master-setup'
import { ORGANISATION_SCOPE } from './payload'

export function scopeKey(scope: ScopeRef): string {
  return `${scope.scope_type}:${scope.scope_id}`
}

export function sameScope(a: ScopeRef, b: ScopeRef): boolean {
  return scopeKey(a) === scopeKey(b)
}

export function isOrganisation(scope: ScopeRef): boolean {
  return scope.scope_type === 'organisation'
}

/** "everyone" becomes "Everyone", "the Sales department" becomes "The Sales department". */
export function capital(text: string): string {
  return text === '' ? text : text.charAt(0).toUpperCase() + text.slice(1)
}

/** The level for everyone: the server's, or the organisation scope when nothing has been saved yet. */
export function organisationLevel(levels: readonly PolicyLevel[]): PolicyLevel | null {
  return levels.find((level) => level.scope_type === 'organisation') ?? null
}

/** The scope the organisation-wide rule is saved under: the server's own level when there is one. */
export function organisationScope(levels: readonly PolicyLevel[]): ScopeRef {
  const level = organisationLevel(levels)

  return level ? { scope_type: level.scope_type, scope_id: level.scope_id } : ORGANISATION_SCOPE
}

export function levelFor(levels: readonly PolicyLevel[], scope: ScopeRef): PolicyLevel | null {
  return levels.find((level) => sameScope(level, scope)) ?? null
}

/** The rule a form starts from for a level: the change that is scheduled (the newest word on it), else the one in force. */
export function basePayload(level: PolicyLevel | null): PolicyPayload | null {
  const scheduled = level?.scheduled
  if (scheduled && scheduled.state === 'set' && scheduled.payload) return scheduled.payload

  const current = level?.in_force
  return current && current.state === 'set' && current.payload ? current.payload : null
}

/** The day the rule the form starts from (the one `basePayload` reads) begins, or null when nothing is saved for the level. */
export function savedStart(level: PolicyLevel | null): string | null {
  const scheduled = level?.scheduled
  if (scheduled && scheduled.state === 'set' && scheduled.payload) return scheduled.effective_from

  const current = level?.in_force
  return current && current.state === 'set' && current.payload ? current.effective_from : null
}

/**
 * What the phone's header says about the day, from `savedStart` of the level: the day the SAVED rule started (`saved`), unless a draft is open, when it is the draft's day as a CHANGE (`saved` null, `change` true). With nothing
 * saved there is no rule to name, so it is the draft's own day and not a change.
 */
export function headerDay(start: string | null, dirty: boolean): { saved: string | null; change: boolean } {
  if (start === null) return { saved: null, change: false }

  return dirty ? { saved: null, change: true } : { saved: start, change: false }
}

/** The rule in force today for a level, to put next to the one being written. */
export function inForcePayload(level: PolicyLevel | null): PolicyPayload | null {
  const current = level?.in_force
  return current && current.state === 'set' && current.payload ? current.payload : null
}

/** An exception exists while it is in force or scheduled. An ended one is history. */
export function isLive(level: PolicyLevel): boolean {
  return level.status === 'in_force' || level.status === 'scheduled'
}

/** The exceptions a person may end: every level but the organisation's that is in force or coming. */
export function endable(level: PolicyLevel): boolean {
  return level.scope_type !== 'organisation' && isLive(level)
}

/** Departments, categories or people that already have an exception, so the picker does not offer them again. */
export function takenIds(levels: readonly PolicyLevel[], type: ScopeType): Set<string> {
  return new Set(levels.filter((level) => level.scope_type === type && isLive(level)).map((level) => String(level.scope_id)))
}

/** True when the area has any rule at all, for the organisation or for a group. */
export function hasAnyRule(detail: Pick<AreaDetail, 'levels'>): boolean {
  return detail.levels.some((level) => level.in_force !== null || level.scheduled !== null)
}
