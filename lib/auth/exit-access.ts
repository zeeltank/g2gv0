/**
 * WHAT THE BROWSER DOES WHEN THE SERVER SAYS A DOOR HAS BEEN CLOSED ON THIS PERSON (exit closes the doors, 30 Dec 2026).
 *
 * Two answers can arrive from any call, on any screen, for a person whose exit has gone through:
 *
 *   - 401 with `code: 'login_switched_off'`: the grace days after the last working day are over and the login is off. The browser signs the person out and shows the login page with
 *     the server's own sentence as the reason. This coded answer only arrives while the person's sign-in still exists.
 *   - A plain 401 (no code at all: "Invalid token") on the shell's own identity call, `GET /account/me`. When HR switches a login off the server DELETES the person's sign-ins, so a tab that
 *     still holds the old session is answered "Invalid token" by every call, the identity call among them, and would hang on its loading skeletons for ever. That one call is the signal
 *     that the session has ended: the browser signs the person out the same way and shows SESSION_ENDED, because "Invalid token" is not a sentence for a person. The rule is limited to
 *     that ONE call on purpose: other calls answer 401 for other reasons (a connector that has to be signed in again, a step of a two-step sign-in) and must never sign anybody out. The same
 *     guards apply (a stored session; not the sign-in call; not the sign-in page), and an answer to a request that was made with a session that has since been replaced is ignored
 *     (services/core/api-client.ts), so a late answer to an old session cannot sign out the new one.
 *   - 403 with `code: 'former_employee'`: the last working day has passed and everything but their own payslips and documents is closed. The browser sends the person to My HR and shows
 *     the server's own sentence at the top of it, instead of a generic error on the screen they were trying to open. My HR is the one page it does not send them from (a call that is refused
 *     there only keeps the sentence, for the page to say), because the server keeps only My HR and the person's own payslips and documents open: every other screen, the document library
 *     included, sends them to My HR. A run of departures that comes too fast is stopped (`nextHop`) whatever the page.
 *
 * Every other answer is left exactly as it was. The decision is a pure function of the status and the body, so it can be pinned with a table (exit-access.test.ts); what is done about it
 * (clearing the session, going to a page) lives in exit-access-actions.ts, which the API client calls.
 */

/** What to do about a refused request. */
export type RefusalAction = 'none' | 'signOut' | 'showFormerEmployeeNotice'

/** The words the server puts in `code` for the two answers. */
export const LOGIN_SWITCHED_OFF = 'login_switched_off'
export const FORMER_EMPLOYEE = 'former_employee'

/** My HR: the one page a person who left can always open (the menu row of Human Resources > My HR). */
export const MY_HR_PATH = '/module/hrit-solutions/my-hr'

/** Said on the sign-in page when the session ended and there is no sentence from the server a person could read (a plain 401, "Invalid token", on the identity call). */
export const SESSION_ENDED = 'You have been signed out. Sign in again, or ask HR if you think this is a mistake.'

/** Said when the server answered with the code and no sentence of its own. */
export const SWITCHED_OFF_FALLBACK = 'Your login has been switched off. Ask HR if you think this is a mistake.'
export const FORMER_EMPLOYEE_FALLBACK = 'You can still open your own payslips and documents. Everything else is closed now that you have left.'

function codeOf(body: unknown): string | null {
  if (typeof body !== 'object' || body === null) return null
  const code = (body as { code?: unknown }).code
  return typeof code === 'string' ? code : null
}

/**
 * What to do for this status, this body and, for the one rule that needs it, the call that was refused. Three things do anything: a 401 with the sign-out code (from any call), a 401 on the
 * identity call (`GET /account/me`) that carries no such code (the session is gone: see the header), and a 403 with the former-employee code. Every other refusal is an ordinary one: another
 * code, another status, or a plain 401 from any other call (a connector or a two-step step answers 401 for its own reasons and must not sign anybody out).
 */
export function decideOnRefusal(status: number, body: unknown, endpoint = ''): RefusalAction {
  const code = codeOf(body)

  if (status === 401 && code === LOGIN_SWITCHED_OFF) return 'signOut'
  if (status === 401 && isIdentityCall(endpoint)) return 'signOut'
  if (status === 403 && code === FORMER_EMPLOYEE) return 'showFormerEmployeeNotice'

  return 'none'
}

/** The server's sentence from a body, or the fallback when it sent none. */
export function sentenceOf(message: unknown, fallback: string): string {
  return typeof message === 'string' && message.trim() !== '' ? message.trim() : fallback
}

/**
 * The sentence the sign-in page is opened with. The coded answer carries the server's own sentence for a person ("Your login was switched off on 27 Jan 2027."); any other answer that signs
 * out (a plain 401 on the identity call: "Invalid token") carries none a person could read, so it says SESSION_ENDED, whatever the server wrote.
 */
export function signOutSentence(failure: { message: string; refusalCode?: string }): string {
  return failure.refusalCode === LOGIN_SWITCHED_OFF ? sentenceOf(failure.message, SWITCHED_OFF_FALLBACK) : SESSION_ENDED
}

/**
 * The part of an address that names the page: no host, no query, no fragment, no trailing slash ("/" stays "/"). A call is named by the address the API client was given ("/account/me"), a
 * page by its path; a whole address ("https://erp.example/api/account/me?x=1") is read the same way.
 */
export function pathOnly(address: string): string {
  const withoutHost = address.replace(/^[a-z][a-z0-9+.-]*:\/\/[^/?#]*/i, '')
  const cut = withoutHost.split(/[?#]/)[0] ?? ''
  const trimmed = cut.length > 1 ? cut.replace(/\/+$/, '') : cut

  return trimmed === '' ? '/' : trimmed
}

/**
 * True when the call is the shell's own identity call (`GET /account/me`, which the root layout makes on every page for a signed-in person). The API client names a call by what follows its
 * own base, "/account/me"; the whole address, "/api/account/me", is the same call. No other call (not "/account/me/..." and not "/account/memo") is.
 */
export function isIdentityCall(endpoint: string): boolean {
  const path = pathOnly(endpoint)

  return path === '/account/me' || path === '/api/account/me'
}

/** True on the sign-in page (and anything under it). */
export function isLoginPath(address: string): boolean {
  const path = pathOnly(address)

  return path === '/login' || path.startsWith('/login/')
}

/** True when the call is the sign-in call itself (`/login`, with or without a query). A refusal of that call is the login screen's own to show. */
export function isLoginCall(endpoint: string): boolean {
  return pathOnly(endpoint) === '/login'
}

/** True on My HR (and anything under it), where the notice is shown without going anywhere. */
export function isMyHrPath(address: string): boolean {
  const path = pathOnly(address)

  return path === MY_HR_PATH || path.startsWith(`${MY_HR_PATH}/`)
}

/**
 * Whether to sign out for a "login switched off" answer. Not for the sign-in call itself and not while the sign-in page is open: the server's sentence is already in front of the person
 * there, and signing out again from the sign-in page is how a loop starts. Not when there is no session to end either: a second answer to a call that was already in the air.
 */
export function shouldSignOut(where: { endpoint: string; path: string; hasSession: boolean }): boolean {
  return where.hasSession && !isLoginCall(where.endpoint) && !isLoginPath(where.path)
}

/**
 * True on the one page the server keeps open to a person who has left: My HR (and anything under it). Their own payslips and documents are listed inside it. The document library, the
 * Directory and every other screen call routes the server closes, so it is a refused call THERE that sends the person to My HR.
 */
export function isOpenPlace(address: string): boolean {
  return isMyHrPath(address)
}

/**
 * Whether to leave for My HR: not when the person is already there. A call of My HR itself that is refused with the same code would otherwise send them round in circles; there the server's
 * sentence is only kept, for the page to say. From every other page, the document library included, the person is sent to My HR.
 */
export function shouldGoToMyHr(where: { path: string }): boolean {
  return !isOpenPlace(where.path)
}

/** How many times the browser may leave for My HR within `HOP_WINDOW_MS` before it stops leaving. */
export const HOP_LIMIT = 3
export const HOP_WINDOW_MS = 10_000

/** A run of departures for My HR: how many, and when the first of them was (milliseconds). */
export interface Hops {
  count: number
  since: number
}

/**
 * Whether the browser may leave for My HR now, and what to remember of it. Sending a person to My HR is a full page load, so a page that sends them straight back (a menu that has no My HR for
 * them) would go round and round without end. A run of departures that is older than the window starts again at one; a run longer than the limit inside the window is stopped, and the person stays
 * where they are with the server's sentence kept for My HR. A clock that went backwards starts a new run.
 */
export function nextHop(previous: Hops | null, now: number): { allowed: boolean; hops: Hops } {
  const fresh = previous === null || previous.since > now || now - previous.since > HOP_WINDOW_MS
  const count = fresh ? 1 : previous.count + 1

  return { allowed: count <= HOP_LIMIT, hops: { count, since: fresh ? now : previous.since } }
}

/** What was kept of a run of departures, or null when it is missing or is not one. */
export function parseHops(text: string): Hops | null {
  try {
    const value = JSON.parse(text) as { count?: unknown; since?: unknown } | null
    const count = value?.count
    const since = value?.since

    return typeof count === 'number' && Number.isInteger(count) && count > 0 && typeof since === 'number' && Number.isFinite(since) ? { count, since } : null
  } catch {
    return null
  }
}
