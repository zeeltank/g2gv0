/**
 * The hook behind the shell's "no access" screen, with its real query client and the fake back end behind `fetch` (see fake-server.ts and harness.ts): what it
 * says while the answer is on its way and once it has come, what it does with every way the call can fail - it never refuses anything it was not told to -, what it
 * remembers and for whom, and that a Role & Permissions save makes it ask again.
 */
/* eslint-disable @typescript-eslint/no-require-imports -- the code under test must share one copy of React Query and the auth context with the harness (see harness.ts) */
import assert from 'node:assert/strict'
import { afterEach, describe, it } from 'node:test'
import { DIRECTORY_LINK, LEADS_LINK, ROLE_PERMISSIONS_LINK, isScreenAccessCall, type FakeScreenAccessServer } from './fake-server'
import { cleanup, harness, SESSION, waitFor, type HarnessOptions } from './harness'

afterEach(cleanup)

/** The links the probe asks about: two the server refuses by default, one it does not, a page beneath a refused one, and one that is not a menu row. */
const LINKS = [ROLE_PERMISSIONS_LINK, LEADS_LINK, DIRECTORY_LINK, `${LEADS_LINK}/123`, '/dashboard']

const hookModule = () => require('../../hooks/use-screen-access') as typeof import('../../hooks/use-screen-access')

/** The hook in a component that writes what it says into the page, and every status it has ever said into `renders`. */
async function probe(options: HarnessOptions = {}) {
  const t = await harness(options)
  const { useScreenAccess } = hookModule()
  const { h } = t.k
  const renders: string[] = []

  function Probe() {
    const access = useScreenAccess()
    renders.push(access.status)
    return h('div', { 'data-status': access.status }, LINKS.map((link) => h('i', { key: link, 'data-link': link, 'data-denied': String(access.isDenied(link)) })))
  }
  function Toggle({ on }: { on: boolean }) {
    return on ? h(Probe) : null
  }

  await t.mount(h(Toggle, { on: true }))

  const status = () => t.k.one('[data-status]')?.getAttribute('data-status') ?? 'none'
  const denied = (link: string) => t.k.one(`[data-link="${link}"]`)?.getAttribute('data-denied') === 'true'
  const refused = () => LINKS.filter(denied)
  const settled = (what = 'an answer') => waitFor(t.k, () => status() !== 'loading', what)
  /** Renders the same tree again, as a parent re-rendering would. */
  const rerender = () => t.mount(h(Toggle, { on: true }))
  return { ...t, h, renders, status, denied, refused, settled, rerender, Toggle }
}

describe('while the answer is on its way', () => {
  it('is loading and refuses nothing - not even what it will refuse - and asks once, as the signed-in role', async () => {
    let release = () => {}
    const t = await probe({
      configure: (server) => {
        release = server.hold(isScreenAccessCall)
      },
    })

    assert.equal(t.status(), 'loading')
    assert.deepEqual(t.refused(), [], 'nothing is refused before the server has spoken')
    assert.equal(t.server.asked(), 1)

    const call = t.server.calls('GET', '/user/ajax_screen_access_g2g')[0]
    assert.equal(call.query.get('token'), 'test-token')
    assert.equal(call.query.get('sub_institute_id'), '6')
    assert.equal(call.query.get('profile_id'), '1')

    release()
    await t.settled()
    assert.equal(t.status(), 'ready')
  })

  it('asks nothing, and keeps waiting, when nobody is signed in', async () => {
    const t = await probe({ session: null })
    await t.k.tick(30)

    assert.equal(t.status(), 'loading')
    assert.equal(t.server.asked(), 0, 'there is no token to ask with')
  })
})

describe('once the server has answered', () => {
  it('refuses exactly the screens it listed', async () => {
    const t = await probe()
    await t.settled()

    assert.equal(t.status(), 'ready')
    assert.deepEqual(t.refused(), [ROLE_PERMISSIONS_LINK, LEADS_LINK])
  })

  it('allows a link it did not list: another screen, a page beneath a listed one, and the dashboard', async () => {
    const t = await probe()
    await t.settled()

    assert.equal(t.denied(DIRECTORY_LINK), false)
    assert.equal(t.denied(`${LEADS_LINK}/123`), false, 'a detail page is not a menu row')
    assert.equal(t.denied('/dashboard'), false)
  })

  it('compares an address as the menu writes it: no query string, no hash, no trailing slash', async () => {
    const t = await harness()
    const { useScreenAccess } = hookModule()
    const seen: Array<ReturnType<typeof useScreenAccess>> = []
    function Reader() {
      seen.push(useScreenAccess())
      return null
    }
    await t.mount(t.k.h(Reader))
    await waitFor(t.k, () => seen.at(-1)?.status === 'ready', 'the answer')

    const access = seen.at(-1)!
    assert.equal(access.isDenied(LEADS_LINK), true)
    assert.equal(access.isDenied(`${LEADS_LINK}/`), true)
    assert.equal(access.isDenied(`${LEADS_LINK}?tab=2#top`), true)
    assert.equal(access.isDenied(null), false)
    assert.equal(access.isDenied(undefined), false)
  })

  it('refuses an administrator nothing', async () => {
    const t = await probe({ configure: (server) => { server.state.administrator = true } })
    await t.settled()

    assert.equal(t.status(), 'ready', 'an administrator is an answer, not a missing one')
    assert.deepEqual(t.refused(), [])
  })

  it('refuses an administrator nothing even when the server lists links along with the flag', async () => {
    const t = await probe({
      configure: (server) => {
        server.state.override = { kind: 'json', json: { status_code: 1, message: 'Success', data: { administrator: true, denied_links: [ROLE_PERMISSIONS_LINK, LEADS_LINK] } } }
      },
    })
    await t.settled()

    assert.equal(t.status(), 'ready')
    assert.deepEqual(t.refused(), [], 'the flag wins')
  })

  it('is ready with nothing refused when the role is refused nothing', async () => {
    const t = await probe({ configure: (server) => { server.state.denied = [] } })
    await t.settled()

    assert.equal(t.status(), 'ready')
    assert.deepEqual(t.refused(), [])
  })
})

describe('when the answer cannot be had, it is unavailable and nothing is refused', () => {
  const body = (data: unknown, status_code: number | undefined = 1) => ({ kind: 'json' as const, json: { ...(status_code === undefined ? {} : { status_code }), message: 'Success', data } })
  const failures: Array<[string, FakeScreenAccessServer['state']['override']]> = [
    ['a 401 (the session was refused)', { kind: 'status', status: 401 }],
    ['a 403', { kind: 'status', status: 403, message: 'Forbidden' }],
    ['a 404 (an older server without this endpoint)', { kind: 'status', status: 404 }],
    ['a 500', { kind: 'status', status: 500 }],
    ['a 503', { kind: 'status', status: 503 }],
    ['a dropped connection', { kind: 'dropped' }],
    ['a 200 that is a web page, not JSON', { kind: 'text', text: '<html>Maintenance</html>' }],
    ['a 200 whose body is null', { kind: 'json', json: null }],
    ['a 200 whose body is an empty object', { kind: 'json', json: {} }],
    ['a 200 with no data', { kind: 'json', json: { status_code: 1, message: 'Success' } }],
    ['a 200 whose data is text', body('oops')],
    ['a 200 whose data is a list', body([ROLE_PERMISSIONS_LINK])],
    ['a 200 whose list is not a list', body({ administrator: false, denied_links: ROLE_PERMISSIONS_LINK })],
    ['a 200 that says it failed (status_code 0), even with a list in it', body({ administrator: false, denied_links: [ROLE_PERMISSIONS_LINK] }, 0)],
  ]

  for (const [name, override] of failures) {
    it(`for ${name}`, async () => {
      const t = await probe({ configure: (server) => { server.state.override = override } })
      await t.settled('the failure')

      assert.equal(t.status(), 'unavailable')
      assert.deepEqual(t.refused(), [], 'the screen the server would have refused is opened as it always was')
    })
  }

  it('without ever saying "ready" on the way', async () => {
    const t = await probe({ configure: (server) => { server.state.override = { kind: 'status', status: 500 } } })
    await t.settled()

    assert.ok(!t.renders.includes('ready'), t.renders.join(','))
  })

  it('judges a body with no status_code by its data: a good list is a good answer', async () => {
    const t = await probe({ configure: (server) => { server.state.override = body({ administrator: false, denied_links: [LEADS_LINK] }, undefined) } })
    await t.settled()

    assert.equal(t.status(), 'ready')
    assert.deepEqual(t.refused(), [LEADS_LINK])
  })
})

describe('what it remembers', () => {
  it('keeps one answer for a minute: a screen mounted later reads it without asking again, and without waiting', async () => {
    const t = await probe()
    await t.settled()

    await t.mount(t.h(t.Toggle, { on: false }))
    t.renders.length = 0
    await t.mount(t.h(t.Toggle, { on: true }))

    assert.equal(t.renders[0], 'ready', 'the first thing the second screen says is the answer')
    assert.deepEqual(t.refused(), [ROLE_PERMISSIONS_LINK, LEADS_LINK])
    assert.equal(t.server.asked(), 1)
  })

  it('keeps a failure for the minute too, so an endpoint that is down is not asked at every step', async () => {
    const t = await probe({ configure: (server) => { server.state.override = { kind: 'status', status: 404 } } })
    await t.settled()
    assert.equal(t.status(), 'unavailable')

    await t.mount(t.h(t.Toggle, { on: false }))
    t.renders.length = 0
    await t.mount(t.h(t.Toggle, { on: true }))

    assert.equal(t.renders[0], 'unavailable', 'no placeholder on the way to the next screen')
    assert.equal(t.server.asked(), 1)
  })

  it('shares one request between screens that mount together', async () => {
    const t = await harness()
    const { useScreenAccess } = hookModule()
    const statuses: string[] = []
    function Reader() {
      statuses.push(useScreenAccess().status)
      return null
    }
    await t.mount(t.k.h('div', null, t.k.h(Reader), t.k.h(Reader), t.k.h(Reader)))
    await waitFor(t.k, () => statuses.at(-1) === 'ready', 'the answer')
    await t.k.tick(30)

    assert.equal(t.server.asked(), 1)
  })

  it('does not loop: re-rendering, and waiting, never asks again', async () => {
    const t = await probe()
    await t.settled()

    for (let round = 0; round < 6; round += 1) await t.rerender()
    await t.k.tick(60)
    const rendered = t.renders.length
    await t.k.tick(60)

    assert.equal(t.server.asked(), 1)
    assert.equal(t.renders.length, rendered, 'and it has stopped rendering')
    assert.ok(rendered < 40, `${rendered} renders for one answer`)
  })

  it('is keyed by role: another role is asked for itself, never shown the first one\'s list, and the first one\'s answer is still there when it comes back', async () => {
    const t = await probe({
      configure: (server) => {
        server.state.byProfile = { '1': [ROLE_PERMISSIONS_LINK], '2': [LEADS_LINK] }
      },
    })
    await t.settled()
    assert.deepEqual(t.refused(), [ROLE_PERMISSIONS_LINK])

    // The same person signs in under another role. The second answer is held back, to see what the screen says in the meantime.
    const release = t.server.hold((call) => isScreenAccessCall(call) && call.query.get('profile_id') === '2')
    t.signIn({ ...SESSION, user_profile_id: 2 })
    await t.rerender()
    await t.k.tick(20)

    assert.equal(t.status(), 'loading', 'the first role\'s answer is not the second role\'s')
    assert.deepEqual(t.refused(), [], 'and none of its list is applied')
    assert.equal(t.server.asked(), 2)
    assert.equal(t.server.calls('GET', '/ajax_screen_access_g2g')[1].query.get('profile_id'), '2')

    release()
    await waitFor(t.k, () => t.status() === 'ready', 'the second role\'s answer')
    assert.deepEqual(t.refused(), [LEADS_LINK])

    const keys = t.client.getQueryCache().findAll({ queryKey: ['screen-access'] }).map((query) => query.queryKey.join('|')).sort()
    assert.deepEqual(keys, ['screen-access|test-token|6|1', 'screen-access|test-token|6|2'])

    t.signIn(SESSION)
    await t.rerender()
    await t.k.tick(20)
    assert.equal(t.status(), 'ready')
    assert.deepEqual(t.refused(), [ROLE_PERMISSIONS_LINK])
    assert.equal(t.server.asked(), 2, 'the first role\'s answer was kept, not asked for again')
  })

  it('is keyed by organisation too: the same role number in another organisation is not the same answer', async () => {
    const t = await probe()
    await t.settled()

    t.signIn({ ...SESSION, sub_institute_id: 7 })
    await t.rerender()
    await waitFor(t.k, () => t.server.asked() === 2, 'a second request')

    assert.equal(t.server.calls('GET', '/ajax_screen_access_g2g')[1].query.get('sub_institute_id'), '7')
  })
})

describe('a Role & Permissions save', () => {
  /** The screen-access hook and the real Role & Permissions hook in one client, against the Role & Permissions fake for everything the screen-access fake does not know. */
  async function withRoles() {
    const { fakeServer } = require('../role-permissions/fake-server') as typeof import('../role-permissions/fake-server')
    const { useRolePermissions } = require('../../hooks/use-role-permissions') as typeof import('../../hooks/use-role-permissions')
    const { useScreenAccess } = hookModule()
    const roles = fakeServer()
    const t = await harness({ delegate: (call) => roles.handle(call) })

    const live = { api: null as ReturnType<typeof useRolePermissions> | null }
    const statuses: string[] = []
    function Both() {
      const access = useScreenAccess()
      live.api = useRolePermissions()
      statuses.push(access.status)
      return t.k.h('div', { 'data-status': access.status })
    }
    await t.mount(t.k.h(Both))
    const api = () => live.api!
    await waitFor(t.k, () => statuses.at(-1) === 'ready' && api().roles.length === 4, 'the answer and the roles')

    // The second role is picked and a tick is put on a screen it did not hold.
    await t.k.act(async () => api().setActiveRoleId('2'))
    await waitFor(t.k, () => api().activeRoleId === '2' && !api().permissionsLoading && api().permissions.length > 0, 'the rights of the second role')
    await t.k.act(async () => api().toggleAction('7', 'view', true))
    assert.equal(api().hasChanges, true)
    statuses.length = 0
    return { ...t, roles, api, statuses }
  }

  it('makes the screens that are open ask again, without the screen flickering through a placeholder', async () => {
    const t = await withRoles()
    assert.equal(t.server.asked(), 1)

    await t.k.act(async () => t.api().save())
    await waitFor(t.k, () => t.server.calls('POST', 'save_groupwiserights_g2g').length === 1, 'the save')
    await waitFor(t.k, () => t.server.asked() === 2, 'the screens to be asked again')

    assert.ok(!t.statuses.includes('loading'), `no placeholder on the way: ${t.statuses.join(',')}`)
    assert.equal(t.statuses.at(-1), 'ready')
  })

  it('and a save that was refused does not: nothing changed on the server', async () => {
    const t = await withRoles()

    t.roles.someoneElseSaves(2)
    await t.k.act(async () => t.api().save())
    await waitFor(t.k, () => t.server.calls('POST', 'save_groupwiserights_g2g').length === 1, 'the save')
    await waitFor(t.k, () => t.api().staleMessage !== null, 'the refusal')
    await t.k.tick(40)

    assert.equal(t.server.asked(), 1, 'the screens were not asked again for a save that did not happen')
  })
})
