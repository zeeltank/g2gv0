/**
 * `loaded` on the sidebar hook: the one fact the shell needs to tell "the role has no screens" from "the menu did not come". Both leave `modules` empty and
 * `loading` false; only a menu that was READ - an empty one included - may be called empty. With the real hook and the fake back end behind `fetch`.
 */
/* eslint-disable @typescript-eslint/no-require-imports -- the code under test must share one copy of React Query and the auth context with the harness (see harness.ts) */
import assert from 'node:assert/strict'
import { afterEach, describe, it } from 'node:test'
import { shouldShowNoScreens } from '../screen-access'
import { menuRow, type FakeScreenAccessServer, type Override } from './fake-server'
import { cleanup, harness, waitFor, type HarnessOptions } from './harness'

afterEach(cleanup)

/** The hook in a component that records what it says, and the question the shell asks of it with nothing else on the page. */
async function sidebar(options: HarnessOptions = {}) {
  const t = await harness(options)
  const { useSidebarNavigation } = require('../../hooks/use-sidebar-navigation') as typeof import('../../hooks/use-sidebar-navigation')
  const seen: Array<ReturnType<typeof useSidebarNavigation>> = []
  function Probe() {
    seen.push(useSidebarNavigation())
    return null
  }
  await t.mount(t.k.h(Probe))

  const now = () => seen.at(-1)!
  const settled = () => waitFor(t.k, () => !now().loading && (now().loaded || now().error !== null), 'the menu to come or to fail')
  const emptyPageSays = () =>
    shouldShowNoScreens({ hasChildren: false, hasActive: false, sidebarSucceeded: now().loaded, moduleCount: now().modules.length })
  return { ...t, seen, now, settled, emptyPageSays }
}

const menuIs = (menu: FakeScreenAccessServer['state']['menu']) => (server: FakeScreenAccessServer) => { server.state.menu = menu }
const menuFails = (override: Override) => (server: FakeScreenAccessServer) => { server.state.menuOverride = override }

describe('the sidebar hook\'s `loaded`', () => {
  it('is false while the menu is on its way, and the shell has nothing to say yet', async () => {
    let release = () => {}
    const t = await sidebar({ configure: (server) => { release = server.hold((call) => call.path.endsWith('/ajax_sidebar_menu_g2g')) } })
    await t.k.tick(20)

    assert.equal(t.now().loading, true)
    assert.equal(t.now().loaded, false)
    assert.equal(t.emptyPageSays(), false)

    release()
    await t.settled()
    assert.equal(t.now().loaded, true)
  })

  it('is true for a menu with screens in it, and then the shell never says "no screens"', async () => {
    const t = await sidebar()
    await t.settled()

    assert.equal(t.now().loaded, true)
    assert.equal(t.now().modules.length, 1)
    assert.equal(t.emptyPageSays(), false)
  })

  it('is true for an EMPTY menu - that is what a role with no screens gets - and then the shell says so', async () => {
    const t = await sidebar({ configure: menuIs([]) })
    await t.settled()

    assert.equal(t.now().loaded, true)
    assert.equal(t.now().loading, false)
    assert.equal(t.now().modules.length, 0)
    assert.equal(t.now().error, null)
    assert.equal(t.emptyPageSays(), true)
  })

  it('is false when the menu request fails, which also leaves it empty: the shell must NOT say "your role has no screens"', async () => {
    const t = await sidebar({ configure: menuFails({ kind: 'status', status: 500, message: 'Server error' }) })
    await t.settled()

    assert.equal(t.now().loaded, false)
    assert.equal(t.now().loading, false)
    assert.equal(t.now().modules.length, 0, 'empty, exactly as for a role with no screens')
    assert.ok(t.now().error, 'and the hook says why')
    assert.equal(t.emptyPageSays(), false)
  })

  it('is false for a dropped connection and for an answer that is not JSON', async () => {
    for (const fail of [menuFails({ kind: 'dropped' }), menuFails({ kind: 'text', text: '<html>Maintenance</html>' }), menuFails({ kind: 'status', status: 401 })]) {
      const t = await sidebar({ configure: fail })
      await t.settled()

      assert.equal(t.now().loaded, false)
      assert.equal(t.now().modules.length, 0)
      assert.equal(t.emptyPageSays(), false)
      await cleanup()
    }
  })

  it('is false, and asks nothing, when nobody is signed in', async () => {
    const t = await sidebar({ session: null })
    await t.k.tick(30)

    assert.equal(t.now().loaded, false)
    assert.equal(t.emptyPageSays(), false)
    assert.equal(t.server.calls('GET', '/ajax_sidebar_menu_g2g').length, 0)
  })

  // The menu is kept per tab in sessionStorage and served as fresh for five minutes from every page load. That is fine for a menu with screens in it; for an EMPTY one it
  // would keep telling a person "your role has no screens yet" after an administrator had given the role its screens.
  describe('the copy of the menu kept in the tab', () => {
    const KEY = 'gtg-sidebar-cache-v3:6:1' // organisation 6, role 1: the harness's signed-in person
    const stored = (menu: unknown[]) => JSON.stringify({ status_code: 1, message: 'Success', data: menu })

    it('keeps a menu with screens in it (the control: the guard below does not switch the cache off)', async () => {
      const t = await sidebar()
      await t.settled()

      assert.ok(t.k.w.sessionStorage.getItem(KEY) !== null, 'a menu with a screen in it is kept for the tab')
    })

    it('does NOT keep an empty menu', async () => {
      const t = await sidebar({ configure: menuIs([]) })
      await t.settled()

      assert.equal(t.now().loaded, true)
      assert.equal(t.emptyPageSays(), true, 'the shell does say "no screens yet"')
      assert.ok(t.k.w.sessionStorage.getItem(KEY) === null, 'but it does not keep that for the tab')
    })

    it('does not serve an empty menu an earlier load left in the tab: it asks again, and the screens the administrator has since given are there', async () => {
      const t = await sidebar({ tabStorage: { [KEY]: stored([]) } })
      await t.settled()
      await waitFor(t.k, () => t.now().modules.length === 1, 'the fresh menu to replace the stored empty one')

      assert.equal(t.server.calls('GET', '/ajax_sidebar_menu_g2g').length, 1, 'it asked the server')
      assert.equal(t.now().modules.length, 1)
      assert.equal(t.emptyPageSays(), false)
    })

    it('still serves a menu with screens from the tab, without asking (the speed the cache exists for is kept)', async () => {
      const t = await sidebar({ tabStorage: { [KEY]: stored([menuRow(1, 'Home', '/dashboard')]) } })
      await t.settled()

      assert.equal(t.now().modules.length, 1)
      assert.equal(t.server.calls('GET', '/ajax_sidebar_menu_g2g').length, 0)
    })

    it('does not trip over a copy that is not a menu at all', async () => {
      for (const junk of ['not json', JSON.stringify({ data: 'x' }), JSON.stringify(null)]) {
        const t = await sidebar({ tabStorage: { [KEY]: junk } })
        await t.settled()

        assert.equal(t.now().modules.length, 1, `junk: ${junk}`)
        await cleanup()
      }
    })
  })

  it('keeps the rest of what the hook said as it was', async () => {
    const t = await sidebar({ configure: menuIs([menuRow(1, 'Home', '/dashboard'), menuRow(2, 'People', '/module/people', [menuRow(3, 'Directory', '/module/people/directory')])]) })
    await t.settled()

    assert.equal(t.now().modules.length, 2)
    assert.equal(t.now().sidebarModules.length, 2)
    assert.equal(t.now().modules[0].standalone, true)
    assert.equal(t.now().error, null)
  })
})
