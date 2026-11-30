import assert from 'node:assert/strict'
import { afterEach, describe, it } from 'node:test'
import { disposeAll, kit } from '../scaffolds/dom-test-kit'
import type { LaravelLoginResponse } from '../../services/auth'

/**
 * `applySwitchedSession`: what a group admin's browser looks like the moment a switch or a return has succeeded. The real AuthProvider and the real QueryProvider
 * are mounted (in the order app/layout.tsx mounts them), and the page "reload" is caught instead of performed.
 */

type Auth = ReturnType<typeof import('../../components/auth/gtg-auth').useAuth>
type Client = import('@tanstack/react-query').QueryClient

const mounted: Array<() => void> = []

const OLD = 'OLD-TOKEN'
const NEW = 'NEW-TOKEN'

const sessionData = (over: Record<string, unknown> = {}) => ({
  user_id: 99, user_name: 'delegate', first_name: 'Group', last_name: 'Admin', user_email: 'ga@example.com', user_image: null,
  user_profile_name: 'Admin', user_profile_id: 1, sub_institute_id: 21, birthdate: null, employee_no: null, org_name: 'Branch Campus',
  org_id: 21, org_short_code: 'BC', org_logo: null, org_type: 'school', year_title: null, syear: 2026, start_date: null, end_date: null,
  org_user: 'GA', token: NEW, ...over,
})

/** A successful switch, shaped like a sign-in. `data.status` is 0 on purpose: the server uses it as an internal marker for a branch delegate. */
const switched = (over: Partial<LaravelLoginResponse> = {}) => ({
  status: 1, message: 'Entered Branch Campus', data: { id: 99, status: 0 }, academicTerms: [], academicYears: [], sessionData: sessionData(), ...over,
}) as unknown as LaravelLoginResponse

async function mount(remember: boolean) {
  const k = await kit()
  /* eslint-disable @typescript-eslint/no-require-imports */
  // `require`, not `import()`: the provider and the test must share one copy of each module, or the cache the provider clears is not the one the test seeded.
  const { AuthProvider, useAuth } = require('../../components/auth/gtg-auth') as typeof import('../../components/auth/gtg-auth')
  const { QueryProvider } = require('../../components/providers/query-provider') as typeof import('../../components/providers/query-provider')
  const { useQueryClient } = require('@tanstack/react-query') as typeof import('@tanstack/react-query')
  /* eslint-enable @typescript-eslint/no-require-imports */
  const { w } = k

  w.localStorage.clear()
  w.sessionStorage.clear()
  w.document.cookie = 'gtg-session=; path=/; max-age=0'

  // Signed in to the PARENT, with the previous token everywhere a token is kept.
  const old = sessionData({ user_id: 1, sub_institute_id: 10, org_name: 'Parent Group', token: OLD })
  const home = remember ? w.localStorage : w.sessionStorage
  home.setItem('userData', JSON.stringify(old))
  home.setItem('gtg-session', JSON.stringify({ user: { id: '1', orgName: 'Parent Group' }, isAuthenticated: true, isLoading: false }))
  w.localStorage.setItem('gtg-remember', remember ? '1' : '0')
  w.document.cookie = 'gtg-session=1; path=/'

  // Things fetched or remembered as the parent.
  w.sessionStorage.setItem('gtg-sidebar-cache-v3:10:1', '{"menu":"parent"}')
  w.sessionStorage.setItem('gtg-sidebar-cache:10:1', '{"menu":"legacy parent"}')
  w.sessionStorage.setItem(`gtg-account-me:1:${OLD}`, '{"name":"Parent Admin"}')
  w.sessionStorage.setItem('gtg-next-steps:1', '[]')
  w.localStorage.setItem('task-assign:last-used', '{"department":4}')
  w.localStorage.setItem('pendingTasksCount', '3')
  // Things that are the person's own, not the institute's.
  w.localStorage.setItem('gtg-theme', 'dark')
  w.localStorage.setItem('cm-competency-library:saved-views', '[]')

  let auth: Auth | null = null
  let client: Client | null = null
  function Probe() {
    auth = useAuth()
    client = useQueryClient()
    return null
  }

  await k.render(k.h(AuthProvider, null, k.h(QueryProvider, null, k.h(Probe))))
  await k.tick(20)
  // The real provider keeps a cached answer for five minutes, and a test process does not end while that timer is pending.
  mounted.push(() => client!.clear())
  client!.setQueryData(['sidebar-navigation-v3', OLD, '10', '1'], { menu: 'parent' })

  /**
   * Runs `apply` with `window.location.assign` replaced. jsdom's location cannot be spied on (its properties are unforgeable), so `window` itself is swapped for
   * a stand-in that answers `location` and forwards everything else to the real one.
   */
  async function apply(response: LaravelLoginResponse) {
    const navigations: string[] = []
    const real = Object.getOwnPropertyDescriptor(globalThis, 'window')!
    Object.defineProperty(globalThis, 'window', {
      configurable: true,
      writable: true,
      value: new Proxy(w, {
        get(target, prop) {
          if (prop === 'location') return { assign: (url: string) => { navigations.push(url) } }
          const value = Reflect.get(target, prop, target)
          return typeof value === 'function' ? value.bind(target) : value
        },
      }),
    })

    let thrown: unknown = null
    try {
      await k.act(async () => { auth!.applySwitchedSession(response) })
    } catch (error) {
      thrown = error
    } finally {
      Object.defineProperty(globalThis, 'window', real)
    }

    return { navigations, thrown }
  }

  const everything = () => {
    const out: string[] = []
    for (const store of [w.localStorage, w.sessionStorage]) {
      for (let i = 0; i < store.length; i += 1) out.push(`${store.key(i)}=${store.getItem(store.key(i)!)}`)
    }
    return out
  }

  return { k, w, apply, everything, client: () => client!, parse: (store: Storage, key: string) => JSON.parse(store.getItem(key) ?? 'null') }
}

describe('applySwitchedSession', () => {
  afterEach(async () => {
    for (const clear of mounted.splice(0)) clear()
    await disposeAll()
  })

  it('overwrites the stored session with the new token, and the old token is nowhere in the browser afterwards', async () => {
    const t = await mount(true)
    const { navigations, thrown } = await t.apply(switched())

    assert.equal(thrown, null)
    const stored = t.parse(t.w.localStorage, 'userData')
    assert.equal(stored.token, NEW)
    assert.equal(stored.sub_institute_id, 21)
    assert.equal(stored.org_name, 'Branch Campus')
    assert.deepEqual(t.everything().filter((entry) => entry.includes(OLD)), [], 'no key or value still names the dead token')
    assert.deepEqual(navigations, ['/dashboard'], 'a hard navigation, not a router push')
  })

  it('writes the gtg-session mirror and the presence cookie, as a sign-in does', async () => {
    const t = await mount(true)
    await t.apply(switched())

    const mirror = t.parse(t.w.localStorage, 'gtg-session')
    assert.equal(mirror.isAuthenticated, true)
    assert.equal(mirror.user.id, '99')
    assert.equal(mirror.user.orgName, 'Branch Campus')
    assert.equal(mirror.user.subInstituteId, '21')
    assert.match(t.w.document.cookie, /(?:^|;\s*)gtg-session=1(?:;|$)/)
  })

  it('drops the React Query cache and every tenant-bound browser key, and leaves the person\'s own keys alone', async () => {
    const t = await mount(true)
    assert.notEqual(t.client().getQueryData(['sidebar-navigation-v3', OLD, '10', '1']), undefined, 'seeded')

    await t.apply(switched())

    assert.equal(t.client().getQueryCache().getAll().length, 0, 'every cached answer was fetched as the old institute')
    for (const key of ['gtg-sidebar-cache-v3:10:1', 'gtg-sidebar-cache:10:1', `gtg-account-me:1:${OLD}`, 'gtg-next-steps:1']) {
      assert.equal(t.w.sessionStorage.getItem(key), null, `${key} is gone`)
    }
    assert.equal(t.w.localStorage.getItem('task-assign:last-used'), null)
    assert.equal(t.w.localStorage.getItem('pendingTasksCount'), null)
    assert.equal(t.w.localStorage.getItem('gtg-theme'), 'dark', 'the theme is the person\'s, not the institute\'s')
    assert.equal(t.w.localStorage.getItem('cm-competency-library:saved-views'), '[]')
    assert.ok(t.w.localStorage.getItem('userData'), 'and the new session itself is not swept with them')
  })

  it('keeps a temporary sign-in temporary: the new session goes to sessionStorage and never to localStorage', async () => {
    const t = await mount(false)
    await t.apply(switched())

    assert.equal(t.parse(t.w.sessionStorage, 'userData').token, NEW)
    assert.equal(t.w.localStorage.getItem('userData'), null, 'not promoted to a thirty-day sign-in')
    assert.equal(t.parse(t.w.sessionStorage, 'gtg-session').user.orgName, 'Branch Campus')
    assert.equal(t.w.localStorage.getItem('gtg-session'), null)
    assert.equal(t.w.localStorage.getItem('gtg-remember'), '0')
  })

  it('a delegate\'s body (data.status 0) is an ordinary signed-in session, not an inactive one', async () => {
    const t = await mount(true)
    const { thrown, navigations } = await t.apply(switched({ data: { id: 99, status: 0 } as never }))

    assert.equal(thrown, null)
    assert.equal(t.parse(t.w.localStorage, 'gtg-session').isAuthenticated, true)
    assert.deepEqual(navigations, ['/dashboard'])
  })

  it('a body that is not a success changes NOTHING and does not navigate', async () => {
    const t = await mount(true)
    const before = t.everything().sort()

    const { thrown, navigations } = await t.apply({ status: 0, message: 'Academic Term Date Expired' } as LaravelLoginResponse)

    assert.ok(thrown instanceof Error)
    assert.equal(thrown.message, 'Academic Term Date Expired')
    assert.deepEqual(t.everything().sort(), before, 'the current, still-valid session is exactly as it was')
    assert.notEqual(t.client().getQueryData(['sidebar-navigation-v3', OLD, '10', '1']), undefined, 'and its cache is intact')
    assert.deepEqual(navigations, [])
  })

  it('a success with no token is refused the same way', async () => {
    const t = await mount(true)
    const { thrown, navigations } = await t.apply(switched({ sessionData: undefined }))

    assert.ok(thrown instanceof Error)
    assert.equal(t.parse(t.w.localStorage, 'userData').token, OLD)
    assert.deepEqual(navigations, [])
  })
})
