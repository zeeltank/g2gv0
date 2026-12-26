/**
 * What the "Hiring team" panel of the employee drawer says, as plain words (Talent round 2, 25 Dec 2026, track H-B2). Pure, so the rules can be proved without a screen.
 *
 * The answer of `GET /employees-management/{id}/hiring-team` is read line by line and nothing is calculated or guessed:
 *   - "Role in hiring" is the hiring role's name, with " (inactive role)" after it when the server says the role is switched off. It is never a bare "Role": "HR Manager" is also the name of a system role;
 *   - "Status" is Active or Inactive, as the row says; "Department (on the team)" and "Added on" are what the row holds, or a dash;
 *   - "System role" is the person's own system role, or "None" when the server says they have none;
 *   - one sentence says the system role cannot open Recruitment, and ONLY when the server says so plainly (`can_open_recruitment` false). Null is "cannot be known": no sentence, never a "no".
 * A person who is not on the team gives `{ kind: 'none' }`. An answer that is not an answer (a list, a body without `member`, another person's id) gives null, and the panel then draws nothing.
 */
import { dayText } from './shared'

export const HEADING = 'Hiring team'
export const NOT_ON_THE_TEAM = 'Not on the hiring team.'
export const ADD_LINK = 'Add to the hiring team'
export const OPEN_LINK = 'Open hiring team'
export const COULD_NOT_LOAD = 'The hiring team could not be loaded.'
export const TRY_AGAIN = 'Try again'
export const LOADING = 'Loading the hiring team'

/** What stands where a value is not known or not recorded. */
export const DASH = '—'

export type HiringTeamLineKey = 'role' | 'status' | 'department' | 'added_on' | 'system_role'

export interface HiringTeamLine {
  key: HiringTeamLineKey
  label: string
  value: string
}

export type HiringTeamView =
  | { kind: 'none' }
  | {
      kind: 'member'
      lines: HiringTeamLine[]
      /** The sentence about the system role, or null when there is nothing to say (the role can open Recruitment, or it cannot be known). */
      recruitmentSentence: string | null
    }

function recordOf(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : null
}

/** The words of a value, trimmed; null for nothing, for blanks and for anything that is not text. */
function wordsOf(value: unknown): string | null {
  const text = typeof value === 'string' ? value.trim() : ''
  return text === '' ? null : text
}

/** The first name to speak of the person by: the one the drawer holds, else the first word of the full name, else nothing. */
export function firstNameOf(firstName: string | null | undefined, fullName: string | null | undefined): string {
  const first = wordsOf(firstName)
  if (first) return first
  return wordsOf(fullName)?.split(/\s+/)[0] ?? ''
}

/** The name of the person's system role, null when they have none or it has no name. */
function systemRoleName(member: Record<string, unknown>): string | null {
  return wordsOf(recordOf(member.system_role)?.name)
}

function lineOf(key: HiringTeamLineKey, label: string, value: string): HiringTeamLine {
  return { key, label, value }
}

function memberView(member: Record<string, unknown>, firstName: string): HiringTeamView {
  const roleName = wordsOf(member.role)
  const role = roleName ? (member.role_active === false ? `${roleName} (inactive role)` : roleName) : DASH

  const status = member.active === true ? 'Active' : member.active === false ? 'Inactive' : DASH

  // `null` is the server's way of saying "no system role"; a key that is missing altogether says nothing, and is not turned into "None".
  const systemRole = member.system_role === null ? 'None' : (systemRoleName(member) ?? DASH)

  const roleOfSystem = systemRoleName(member)
  const recruitmentSentence = member.can_open_recruitment === false && roleOfSystem
    ? `${firstName || 'This person'}'s system role is ${roleOfSystem}, which cannot open Recruitment.`
    : null

  return {
    kind: 'member',
    lines: [
      lineOf('role', 'Role in hiring', role),
      lineOf('status', 'Status', status),
      lineOf('department', 'Department (on the team)', wordsOf(member.department) ?? DASH),
      lineOf('added_on', 'Added on', dayText(wordsOf(member.added_on)) || DASH),
      lineOf('system_role', 'System role', systemRole),
    ],
    recruitmentSentence,
  }
}

/**
 * The panel's view of an answer (the `data` of the response) for the person asked about.
 *
 * `personId` is the person the read was made for: an answer that names somebody else is not an answer to this question and gives null.
 */
export function hiringTeamView(answer: unknown, personId: number, firstName = ''): HiringTeamView | null {
  const data = recordOf(answer)
  if (!data || Number(data.employee_id) !== personId || !('member' in data)) return null

  if (data.member === null) return { kind: 'none' }

  const member = recordOf(data.member)
  return member ? memberView(member, firstName) : null
}

/**
 * What a failed read means for the panel. A server error, a dropped connection and a body that was not an answer are worth a "Try again"; a refusal (403: not HR), a 404 (the person is
 * not in this organisation, or the server has no such route yet) and every other 4xx say nothing, and the panel draws nothing.
 *
 * Read by the `status` the error carries, not by its class, so it does not depend on which copy of the API client threw it.
 */
export function failureOf(error: unknown): 'retry' | 'hidden' {
  const status = Number((error as { status?: unknown } | null)?.status)
  return Number.isFinite(status) && status >= 400 && status < 500 ? 'hidden' : 'retry'
}

/** The address of the Hiring team tab of Talent > Administration, only when the menu resolved the screen to itself (the person may open it); otherwise null and no link is drawn. */
export function hiringTeamHref(resolved: string, link: string): string | null {
  return resolved === link ? `${link}?tab=hiring-team` : null
}
