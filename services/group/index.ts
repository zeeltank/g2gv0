import { ApiError, apiClient, webClient } from '@/services/core'
import { isLoginSuccess, resolveLoginMessage, type LaravelLoginResponse } from '@/services/auth'

/**
 * GROUP OF INSTITUTES - who am I, which branches can I enter, enter one, come back.
 *
 * A "group admin" signs in once to a PARENT institute and can step into any of
 * its BRANCHES without a second password. The server does the stepping: it issues
 * a branch-scoped token and answers with the same body a sign-in does, so the
 * browser stores it exactly as it stores a login (see `applySwitchedSession` in
 * components/auth/gtg-auth.tsx).
 *
 *   GET  /api/group/me          anybody signed in - the FACT, so a menu can decide
 *   GET  /api/group/institutes  group admins only - 404 for everybody else
 *   GET  /api/group/overview    group admins only - the institutes side by side, with group totals
 *   POST /group/switch          group admins only - enter a branch
 *   POST /group/return          group admins only - back to the parent
 *
 * ── THE TWO POSTS ARE WEB ROUTES, AND SEND THE SESSION COOKIE ────────────────
 *
 * Entering a branch has to replace the server-side session as well as the token,
 * or the new token would meet the old identity's session. That only works if the
 * browser sends its session cookie, hence `credentials: 'include'`, and the
 * server only waives CSRF for a token-authenticated `type=API` call, hence the
 * `type: 'API'` in both bodies.
 *
 * ── AFTER A SUCCESSFUL SWITCH THE PREVIOUS TOKEN IS DEAD ─────────────────────
 *
 * The server retires the token that made the call. Whatever stored the old one
 * must be overwritten, never kept alongside.
 *
 * ── IT IS A COURTESY, NOT A CONTROL ──────────────────────────────────────────
 *
 * `/group/me` decides what the header SHOWS. Every switch is checked again on the
 * server against the group admin grant, so a forged `is_group_admin` in the
 * browser reaches a 404, not a branch.
 */

export type GroupMe = {
  status: number | boolean
  data: {
    is_group_admin: boolean
    /** True while acting as a branch delegate - the banner and "Return to group" key off this. */
    is_inside_branch: boolean
    parent_sub_institute_id: number | null
    acting_sub_institute_id: number | null
    home_user_id: number | null
  }
}

export type GroupInstitute = {
  id: number
  name: string | null
  short_code: string | null
  logo: string | null
  is_parent: boolean
  is_current: boolean
  /** False when the branch's academic term has ended: entering it is refused. */
  term_open: boolean
}

export type GroupInstitutes = {
  status: number | boolean
  /** Null only if the parent's own row is missing on the server. */
  parent: GroupInstitute | null
  current_sub_institute_id: number
  institutes: GroupInstitute[]
}

/**
 * ONE MEASUREMENT, AS THE SERVER MADE IT. Nothing here is ever recomputed in the browser.
 *
 * `value: null` means COULD NOT BE MEASURED - it is never zero, and `empty_reason` says why.
 * `kind: 'ratio'` carries its parts in `numerator` / `denominator`; `kind: 'percent'` is a
 * rate that cannot be added across institutes, which is why its group total is null.
 */
export type GroupOverviewMetric = {
  key: string
  /** Which area it belongs to (workforce, tasks, ...). The page groups by this, so a new one appears without a frontend change. */
  module: string
  label: string
  unit: '%' | null
  kind: 'count' | 'ratio' | 'percent'
  value: number | null
  numerator: number | null
  denominator: number | null
  empty_reason: string | null
}

/** A group total: the same measurement summed (or deliberately not) across institutes, with a caption where the server has one. */
export type GroupOverviewTotal = Omit<GroupOverviewMetric, 'empty_reason'> & {
  note: string | null
}

export type GroupOverviewEntity = {
  id: number
  name: string | null
  short_code: string | null
  /** The parent institute (the group's headquarters). */
  is_parent: boolean
  syear: string | null
  /** False when this institute's academic term has ended. */
  term_open: boolean
  metrics: Record<string, GroupOverviewMetric>
}

export type GroupOverview = {
  status: number | boolean
  data: {
    /** YYYY-MM-DD: the day "today" figures (attendance) are for. */
    as_of: string
    parent_sub_institute_id: number
    entities: GroupOverviewEntity[]
    totals: Record<string, GroupOverviewTotal>
  }
}

/**
 * The server said no, with a sentence a person can read.
 *
 * Most refusals arrive as an HTTP error and surface as the transport's `ApiError`
 * already carrying the server's `message`. This is for the one that does not:
 * "Academic Term Date Expired" is a plain HTTP 200 with `status: 0`, exactly as at
 * sign-in, so something has to read it off the body and throw.
 */
export class GroupSwitchError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'GroupSwitchError'
  }
}

/** The sentence to show for a failed group call: the server's own, else a plain fallback. */
export function describeGroupError(
  error: unknown,
  fallback = 'Could not change institute. Please try again.',
): string {
  if (error instanceof ApiError || error instanceof GroupSwitchError) {
    return error.message || fallback
  }
  // fetch() rejects with a TypeError when the server is unreachable.
  if (error instanceof TypeError) {
    return 'Unable to reach the server. Please check your connection and try again.'
  }
  return fallback
}

/** A switch or return that the server accepted: HTTP 200, status 1, and a new token to store. */
function requireSession(response: LaravelLoginResponse): LaravelLoginResponse {
  if (!isLoginSuccess(response.status) || !response.sessionData?.token) {
    throw new GroupSwitchError(
      resolveLoginMessage(response.message, 'The server did not return a session for that institute.'),
    )
  }

  return response
}

export const groupService = {
  me: () => apiClient.get<GroupMe>('/group/me'),

  institutes: () => apiClient.get<GroupInstitutes>('/group/institutes'),

  /** Every institute side by side, plus the group totals. Group admins only (404 for everybody else); works from the parent and from inside a branch. */
  overview: () => apiClient.get<GroupOverview>('/group/overview'),

  /** Enter a branch. Resolves to the sign-in-shaped body; rejects with the server's message otherwise. */
  switchTo: async (subInstituteId: number) =>
    requireSession(
      await webClient.post<LaravelLoginResponse>(
        '/group/switch',
        { sub_institute_id: subInstituteId, type: 'API' },
        { credentials: 'include' },
      ),
    ),

  /** Leave the branch and come back to the parent as the group admin. */
  returnToGroup: async () =>
    requireSession(
      await webClient.post<LaravelLoginResponse>(
        '/group/return',
        { type: 'API' },
        { credentials: 'include' },
      ),
    ),
}
