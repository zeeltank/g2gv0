/**
 * A small stand-in for the two endpoints the shell reads before it draws a screen, for the tests that run the real hooks:
 *
 *   GET /user/ajax_screen_access_g2g   the screens the signed-in role may NOT open (what the shell's "no access" screen is built from)
 *   GET /user/ajax_sidebar_menu_g2g    the menu the role holds (what decides "your role has no screens yet")
 *
 * It answers the way the real ones do where the shell depends on it - `{ status_code: 1, message: 'Success', data: ... }` - and can be told to fail in each of the
 * ways that matter: a refused request, a server error, a dropped connection, a body that is not JSON, a body that is JSON and not an answer, and a 200 that says it
 * failed. Anything else it is asked is a 404, as an endpoint the server does not have. It is a fixture, not a copy of the back end: the real one has its own tests.
 *
 * Nothing here may import React or a component (it is loaded before the fake DOM).
 */

export interface Call {
  method: string
  path: string
  query: URLSearchParams
  headers: Record<string, string>
  body: Record<string, unknown> | undefined
}

export interface Reply {
  status: number
  /** What is sent as the body: JSON for an object, the text itself for a string. */
  body: unknown
  /** Set to make `fetch` itself reject, as a dropped connection does. */
  dropped?: boolean
}

/** The screens the Role & Permissions screen and the lead list are told to refuse, as the real server writes the link. */
export const ROLE_PERMISSIONS_LINK = '/module/organizational-management/user-management/role-and-permissions'
export const LEADS_LINK = '/module/crm/marketing/leads'
export const DIRECTORY_LINK = '/module/organizational-management/user-management/employee-directory'

/** A menu row as `ajax_sidebar_menu_g2g` sends it (levels nested under `menus`). */
export interface MenuRow {
  id: number
  label: string
  access_link: string | null
  menus?: MenuRow[]
}

export const menuRow = (id: number, label: string, access_link: string | null, menus: MenuRow[] = []) => ({
  id,
  parent_id: null,
  level: 1,
  label,
  icon: null,
  page_type: null,
  sort_order: id,
  access_link,
  menus,
})

/** A way for a call to go wrong, or a body of the test's own making. */
export type Override =
  | { kind: 'status'; status: number; message?: string }
  | { kind: 'dropped' }
  | { kind: 'text'; text: string }
  | { kind: 'json'; json: unknown }

export function fakeScreenAccessServer(delegate?: (call: Call) => Reply | null) {
  const log: Call[] = []
  const holds: Array<{ match: (call: Call) => boolean; promise: Promise<void>; release: () => void }> = []
  const everHeld: Array<() => void> = []

  const state = {
    administrator: false,
    /** What the role is refused, for any role not named in `byProfile`. */
    denied: [ROLE_PERMISSIONS_LINK, LEADS_LINK] as string[],
    /** The answer of a particular role, by the `profile_id` the call carries (the real one reads the role from the token). */
    byProfile: {} as Record<string, string[]>,
    /** When set, the screen-access call answers with this instead of a proper answer: it fails in one of the ways a real call can, or sends a body of the test's own making. */
    override: null as Override | null,
    /** What the menu holds. */
    menu: [menuRow(1, 'Home', '/dashboard')] as MenuRow[],
    /** The same, for the menu call. */
    menuOverride: null as Override | null,
  }

  const reply = (status: number, body: unknown, dropped = false): Reply => ({ status, body, dropped })

  const overridden = (override: Override | null): Reply | null => {
    if (override?.kind === 'dropped') return reply(0, null, true)
    if (override?.kind === 'status') return reply(override.status, { status_code: 0, message: override.message ?? 'Failed' })
    if (override?.kind === 'text') return reply(200, override.text)
    if (override?.kind === 'json') return reply(200, override.json)
    return null
  }

  function screenAccess(call: Call): Reply {
    const failed = overridden(state.override)
    if (failed) return failed

    const profile = call.query.get('profile_id') ?? ''
    const denied = state.administrator ? [] : (state.byProfile[profile] ?? state.denied)
    return reply(200, { status_code: 1, message: 'Success', data: { administrator: state.administrator, denied_links: denied } })
  }

  function handle(call: Call): Reply {
    const name = call.path.replace(/.*\/user\//, '')
    if (call.method === 'GET' && name === 'ajax_screen_access_g2g') return screenAccess(call)
    if (call.method === 'GET' && name === 'ajax_sidebar_menu_g2g') {
      return overridden(state.menuOverride) ?? reply(200, { status_code: 1, message: 'Success', data: state.menu })
    }
    return delegate?.(call) ?? reply(404, { status_code: 0, message: `No such route: ${call.method} ${name}` })
  }

  return {
    state,
    log,
    handle,
    /** Calls made so far, by method and the end of the path. */
    calls: (method: string, endsWith: string) => log.filter((call) => call.method === method && call.path.endsWith(endsWith)),
    /** How many times the screen-access endpoint has been asked. */
    asked: () => log.filter((call) => call.method === 'GET' && call.path.endsWith('/ajax_screen_access_g2g')).length,
    /** Holds the answer to the next request that `match` accepts until the returned function is called. */
    hold(match: (call: Call) => boolean) {
      let release = () => {}
      const promise = new Promise<void>((resolve) => {
        release = resolve
      })
      holds.push({ match, promise, release })
      everHeld.push(release)
      return release
    },
    /** Lets every held request go, so a test that failed before it could does not leave a request hanging. */
    releaseAll() {
      for (const release of everHeld.splice(0)) release()
    },
    takeHold(call: Call) {
      const index = holds.findIndex((hold) => hold.match(call))
      return index === -1 ? null : holds.splice(index, 1)[0].promise
    },
  }
}

export type FakeScreenAccessServer = ReturnType<typeof fakeScreenAccessServer>

/** Holds the next screen-access call. */
export const isScreenAccessCall = (call: Call) => call.method === 'GET' && call.path.endsWith('/ajax_screen_access_g2g')
