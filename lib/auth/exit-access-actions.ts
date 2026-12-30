/**
 * WHAT IS DONE WHEN THE SERVER CLOSES A DOOR ON THE PERSON (the other half of exit-access.ts, which only decides).
 *
 * `reactToRefusal` is called by the API client with every refused request. For the answers that mean "this person has left" it
 *   - signs the browser out (the stored session, the presence cookie and everything the next person must not inherit, the same sweep as the Sign out button) and goes to the sign-in page,
 *     with a sentence kept for the page to show: the server's own for the coded 401 (`login_switched_off`), or SESSION_ENDED for a plain 401 ("Invalid token", no code) on the identity call,
 *     `GET /account/me`. That plain 401 is what a tab that still holds the session of a person whose login HR has just switched off is answered with, because the server deletes their
 *     sign-ins; without it the tab would sit on its loading skeletons for ever. It is limited to that ONE call, because other calls answer 401 for other reasons (a connector that needs
 *     signing in again, a step of a two-step sign-in) and must never sign anybody out; or
 *   - keeps the server's sentence for My HR and goes there, from every page but My HR itself (the one page the server keeps open: a refused call there only keeps the sentence). A run of
 *     departures that comes too fast is stopped, whatever the page.
 * Both go with a full page load, for the reason sign-out does: many hooks read the session during render and never subscribe to it, so nothing in memory may outlive the change.
 *
 * The sentences are kept in the tab's own storage (sessionStorage), never in an address: an address can be made up by anybody and would let a link put words on the sign-in page. Every key
 * kept here (the two sentences and the count of departures for My HR) is in the sign-out sweep (lib/browser-storage.ts), so the next person at this browser never reads them.
 *
 * Everything that touches the page goes through a `RefusalEnvironment`, so the whole thing can be run in a test with a fake one and no browser.
 */

import { clearBrowserStateOnSignOut } from '@/lib/browser-storage'
import { clearLaravelSession, readLaravelSession } from '@/lib/laravel-session'
import {
  FORMER_EMPLOYEE_FALLBACK,
  MY_HR_PATH,
  decideOnRefusal,
  nextHop,
  parseHops,
  sentenceOf,
  shouldGoToMyHr,
  shouldSignOut,
  signOutSentence,
  type RefusalAction,
} from './exit-access'

/** Where the sign-in page finds why it was opened. */
export const LOGIN_NOTICE_KEY = 'gtg-login-notice'

/** Where My HR finds why everything else is closed. */
export const FORMER_NOTICE_KEY = 'gtg-former-employee-notice'

/** Sent to the window when a new sentence for My HR has been kept, for a My HR that is already on screen. */
export const FORMER_NOTICE_EVENT = 'gtg:former-employee-notice'

/** Where the tab remembers how often it has just left for My HR (see `nextHop`), so a page that sends the person straight back cannot make it go round without end. */
export const HOPS_KEY = 'gtg-former-employee-hops'

/** What the page does, so a test can say what the page is and see what was done. */
export interface RefusalEnvironment {
  /** The address of the page now, without its host. */
  path: () => string
  /** Whether a session is stored for this browser. */
  hasSession: () => boolean
  /** Ends the session in this browser. */
  endSession: () => void
  rememberLoginNotice: (message: string) => void
  rememberFormerNotice: (message: string) => void
  /** Counts a departure for My HR and says whether this one may go ahead (false once the browser has just gone there too often). */
  allowHop: () => boolean
  /** Goes to a page with a full page load. */
  go: (to: string) => void
}

function readKey(key: string): string {
  if (typeof window === 'undefined') return ''

  try {
    return window.sessionStorage.getItem(key) ?? ''
  } catch {
    return ''
  }
}

function writeKey(key: string, value: string) {
  if (typeof window === 'undefined') return

  try {
    window.sessionStorage.setItem(key, value)
  } catch {
    // Storage blocked: the person still ends up on the right page, just without the sentence.
  }
}

/** The sentence the sign-in page was opened with, or an empty string. Reading does not remove it: a reload of the page shows it again, and the next sign-out sweeps it. */
export function readLoginNotice(): string {
  return readKey(LOGIN_NOTICE_KEY)
}

/** The sentence My HR shows at the top, or an empty string. */
export function readFormerNotice(): string {
  return readKey(FORMER_NOTICE_KEY)
}

/** Calls `listener` whenever a new sentence for My HR is kept (this tab) or storage changes (another tab). Returns the way to stop. */
export function subscribeToFormerNotice(listener: () => void): () => void {
  if (typeof window === 'undefined') return () => {}

  window.addEventListener(FORMER_NOTICE_EVENT, listener)
  window.addEventListener('storage', listener)

  return () => {
    window.removeEventListener(FORMER_NOTICE_EVENT, listener)
    window.removeEventListener('storage', listener)
  }
}

let leaving = false

/** The real page. Each step is on its own, so a browser that refuses one of them (blocked storage) still gets to the next. */
export const browserEnvironment: RefusalEnvironment = {
  path: () => (typeof window === 'undefined' ? '' : window.location.pathname),
  hasSession: () => readLaravelSession() !== null,
  endSession: () => {
    if (typeof window === 'undefined') return

    try {
      // The presence marker proxy.ts routes on, the same one Sign out removes.
      document.cookie = 'gtg-session=; path=/; max-age=0; samesite=lax'
    } catch {
      // Nothing to remove.
    }
    try {
      clearLaravelSession()
    } catch {
      // Storage blocked: the registry sweep below tries again.
    }
    try {
      clearBrowserStateOnSignOut()
    } catch {
      // Same.
    }
  },
  rememberLoginNotice: (message) => writeKey(LOGIN_NOTICE_KEY, message),
  rememberFormerNotice: (message) => {
    writeKey(FORMER_NOTICE_KEY, message)
    if (typeof window !== 'undefined') window.dispatchEvent(new Event(FORMER_NOTICE_EVENT))
  },
  allowHop: () => {
    const { allowed, hops } = nextHop(parseHops(readKey(HOPS_KEY)), Date.now())
    writeKey(HOPS_KEY, JSON.stringify(hops))

    return allowed
  },
  go: (to) => {
    if (typeof window === 'undefined' || leaving) return

    leaving = true
    // eslint-disable-next-line @next/next/no-location-assign-relative-destination -- deliberate: a full page load is the point (see the note above), and a router push would keep every provider's state.
    window.location.assign(to)
  },
}

/**
 * Acts on a refused request when it is one of the answers above; anything else is left alone and the caller throws the error as it always did. Returns what was done, for a test.
 *
 * `failure` is the API client's own error (its status, the server's sentence and the server's `code`); `endpoint` is the call that was refused: it tells the sign-in call apart (never signed out
 * from) and is the one call whose plain 401 means the session has ended.
 */
export function reactToRefusal(
  failure: { status: number; message: string; refusalCode?: string },
  endpoint: string,
  env: RefusalEnvironment = browserEnvironment,
): RefusalAction {
  const action = decideOnRefusal(failure.status, { code: failure.refusalCode }, endpoint)

  if (action === 'signOut') {
    if (!shouldSignOut({ endpoint, path: env.path(), hasSession: env.hasSession() })) return 'none'

    env.endSession()
    // After the sweep, not before it: the sweep would take the sentence with it.
    env.rememberLoginNotice(signOutSentence(failure))
    env.go('/login')

    return 'signOut'
  }

  if (action === 'showFormerEmployeeNotice') {
    env.rememberFormerNotice(sentenceOf(failure.message, FORMER_EMPLOYEE_FALLBACK))
    // The sentence is kept either way, so My HR can say it whenever the person does get there; `allowHop` is asked last, so a departure is counted only when one was going to be made.
    if (shouldGoToMyHr({ path: env.path() }) && env.allowHop()) env.go(MY_HR_PATH)

    return 'showFormerEmployeeNotice'
  }

  return 'none'
}
