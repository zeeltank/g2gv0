/**
 * A ROLE ADOPTS A FRAMEWORK - the pure parts (FO9, DEC3 = A, 7 Dec 2026). No React, no network: the dialog and the hook take their words, their defaults and their "is this offered" rule from here.
 *
 *   GET  /competency/frameworks/{id}/adopt-preview?jobrole_id=   what adopting would add; writes nothing
 *   POST /competency/frameworks/{id}/adopt                       { jobrole_id, competency_ids } adds ONLY those, at the framework's own default levels
 *
 * Membership is the competency's own filing (`competency.framework_id`); a framework's target row only gives a member its optional DEFAULT level. A member with no default level is shown, flagged and
 * never written: nothing in the app invents a level.
 */

export type ProposalStatus = 'ready' | 'no_default' | 'blocked'

export interface AdoptionProposal {
  competency_id: number
  name: string
  code?: string | null
  /** The framework's default level for this member, 1-5, or null when it gave none. */
  proposed_level: number | null
  status: ProposalStatus
  /** Why a row cannot be added now (no default level, or waiting for approval). */
  reason: string | null
}

export interface AlreadyRequired {
  competency_id: number
  name: string
  required_level: number | null
  framework_default: number | null
  /** The role's own level is not the framework's default: a deliberate override, left alone. */
  differs: boolean
}

export interface AdoptionPreview {
  framework: { id: number; name: string; status: string; jobrole_id: number | null }
  role: { id: number; name: string }
  /** Active people who hold the role: the ones whose gap changes. */
  people_in_role: number
  adoptable: boolean
  /** The plain sentence when nothing can be added (archived, no members, no default levels, everything already required). */
  message: string | null
  members: number
  proposals: AdoptionProposal[]
  already_required: AlreadyRequired[]
  archived_skipped: number
  counts: { ready: number; no_default: number; blocked: number; already_required: number }
}

export interface AdoptionAdded {
  id: number
  competency_id: number
  name: string | null
  level: number
}

export interface AdoptionResult {
  framework: { id: number; name: string }
  role: { id: number; name: string }
  added: AdoptionAdded[]
  already_there: Array<{ competency_id: number; name: string | null }>
  people_in_role: number
}

/** The two sentences the server uses for "that is not yours" - the only 404 answers a back end that HAS the routes gives. */
const KNOWN_NOT_FOUND = ['framework not found', 'job role not found.', 'job role not found']

/**
 * Does this failure mean the back end has no adoption routes at all (an older deploy)? A 404 whose message is not one of the server's own "not found" sentences is a missing route.
 * Anything else (403 no right, 422, a network error) means the routes exist, or that we cannot tell - and then the action stays.
 */
export function isAdoptionUnavailable(error: unknown): boolean {
  const status = (error as { status?: unknown } | null)?.status
  if (status !== 404) return false
  const message = String((error as { message?: unknown } | null)?.message ?? '').trim().toLowerCase()
  return !KNOWN_NOT_FOUND.includes(message)
}

/** Is "Use for a role" offered? Only to HR and administrators, and never once the back end has answered that it has no such route. `available` is null while that is not known yet. */
export function offersAdoption(hrOrAdmin: boolean, available: boolean | null): boolean {
  return hrOrAdmin && available !== false
}

/** The rows a person can tick: the ones with a default level that nothing blocks. */
export function readyRows(preview: AdoptionPreview | null): AdoptionProposal[] {
  return (preview?.proposals ?? []).filter((p) => p.status === 'ready' && p.proposed_level !== null)
}

/** What is ticked when a preview first appears: every ready row (the person unticks what they do not want). */
export function initialSelection(preview: AdoptionPreview | null): number[] {
  return readyRows(preview).map((p) => p.competency_id)
}

/** Only ready rows can be sent, in the order the table shows them, whatever else was ticked. */
export function selectionToSend(preview: AdoptionPreview | null, ticked: ReadonlySet<number>): number[] {
  return readyRows(preview).filter((p) => ticked.has(p.competency_id)).map((p) => p.competency_id)
}

const plural = (n: number, one: string, many: string) => (n === 1 ? one : many)

/** The confirm step: names how many requirements will be added, to which role, and whom it touches. */
export function confirmSentence(count: number, roleName: string, people: number): string {
  const add = `Add ${count} ${plural(count, 'requirement', 'requirements')} to ${roleName} at the levels shown.`
  const touch = people === 0
    ? 'Nobody holds this role yet.'
    : `${people} ${plural(people, 'person holds', 'people hold')} this role and will be measured against ${plural(count, 'it', 'them')} from now on.`
  return `${add} ${touch} Requirements the role already has are not changed.`
}

/** The line that tells HR whom the change reaches, shown with the table before anything is ticked. */
export function peopleSentence(people: number, roleName: string): string {
  if (people === 0) return `Nobody holds ${roleName} yet, so no gap changes today.`
  return `${people} ${plural(people, 'person holds', 'people hold')} ${roleName}. Their gap will include what you add.`
}

/** After a successful apply. */
export function resultSentence(result: AdoptionResult): string {
  const n = result.added.length
  if (n === 0) return `Nothing was added: ${result.role.name} already requires these competencies.`
  return `Added ${n} ${plural(n, 'requirement', 'requirements')} to ${result.role.name} from "${result.framework.name}".`
}

/** The short reason shown on a row that cannot be ticked. */
export function disabledReason(row: AdoptionProposal): string | null {
  if (row.status === 'ready') return null
  if (row.status === 'no_default') return 'No default level: choose one in Role requirements.'
  return row.reason ?? 'Waiting for approval.'
}

/** Roles in the picker: the framework's own role first, then the rest in the order they came. */
export function orderRoles<T extends { id: number }>(roles: T[], firstId: number | null): T[] {
  if (firstId === null) return roles
  const own = roles.filter((r) => r.id === firstId)
  return [...own, ...roles.filter((r) => r.id !== firstId)]
}
