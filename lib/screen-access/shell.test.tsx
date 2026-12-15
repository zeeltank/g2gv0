/**
 * The shell itself (components/shell/gtg-app-shell.tsx) with the real sidebar hook, the real gate and the real screens-it-says-instead, against the fake back end:
 * what a person sees in the main area for a screen their role does not hold, for a role that holds nothing, and while - or if - the menu does not come.
 *
 * The chrome around the main area (sidebar, header, banner, launcher, agent drawer) is replaced with empty stand-ins, and so is the content map, which is
 * replaced by one that finds a stand-in screen for the address: none of those is what this is about, and each would bring a dozen unrelated requests into a test of
 * two conditions. What is real is everything that decides what the main area says.
 *
 * The stand-ins are put in place BEFORE the shell is first loaded, and the shell comes in through `require`: it must share one copy of the auth context and of the
 * query library with the harness (see harness.ts).
 */
/* eslint-disable @typescript-eslint/no-require-imports -- see above */
import assert from 'node:assert/strict'
import { afterEach, describe, it } from 'node:test'
import { isScreenAccessCall, menuRow, ROLE_PERMISSIONS_LINK, type FakeScreenAccessServer, type MenuRow, type Override } from './fake-server'
import { absent, cleanup, harness, waitFor } from './harness'

afterEach(cleanup)

const DIRECTORY = '/module/organizational-management/user-management/employee-directory'
const ORG_MODULE = '/module/organizational-management'

/** What the content map is told to find, by address: set per test. */
const content: { find: (pathname: string) => { accessLink?: string } | undefined; mounted: string[] } = { find: () => undefined, mounted: [] }

/** Puts an empty stand-in in place of a module before anything loads it. */
function stub(specifier: string, exports: Record<string, unknown>) {
  const filename = require.resolve(specifier)
  require.cache[filename] = { id: filename, filename, loaded: true, exports: { __esModule: true, ...exports }, children: [], paths: [] } as unknown as NodeJS.Module
}

const nothing = () => null
stub('../../components/shell/gtg-sidebar', { GtgSidebar: nothing })
stub('../../components/shell/gtg-header', { GtgHeader: nothing })
stub('../../components/shell/group-banner', { GroupBanner: nothing })
stub('../../components/shell/platform-services-subheader', { PlatformServicesSubheader: nothing })
stub('../../components/shell/gtg-platform-services-launcher', { default: nothing })
stub('../../components/shell/agent/agent-drawer', { AgentPanel: nothing })
// Without a provider the real hook falls back to defaults and warns for every render; the shell only reads these two things.
stub('../../components/providers/preferences-provider', { useAppPreferences: () => ({ preferences: { sidebar_collapsed: true }, loaded: true }) })
stub('../../hooks/use-content-map', {
  COMING_SOON_CONTENT: {},
  // The real map imports a module's screens by menu id and address; this finds a stand-in for whatever the test says exists.
  loadContentRoute: async (_active: unknown, pathname: string) => {
    const found = content.find(pathname)
    if (!found) return undefined
    const React = require('react') as typeof import('react')
    const component = React.lazy(async () => ({
      default: function StandIn() {
        content.mounted.push(pathname)
        return React.createElement('div', { 'data-screen': pathname }, 'The screen itself')
      },
    }))
    return { ...found, component }
  },
})

interface ShellOptions {
  pathname?: string
  menu?: MenuRow[]
  menuOverride?: Override | null
  /** Content passed to the shell, as the dashboard page passes its own. */
  children?: string
  /** The screens the role may not open, by address. */
  denied?: string[]
  override?: Override | null
  administrator?: boolean
  /** What the content map finds for the address. */
  finds?: (pathname: string) => { accessLink?: string } | undefined
  /** Runs last, to hold a request or change the fake in a way the options above do not say. */
  configure?: (server: FakeScreenAccessServer) => void
}

const HOME = menuRow(1, 'Home', '/dashboard')
const ORG = menuRow(2, 'Organizational Management', ORG_MODULE, [menuRow(3, 'Employee Directory', DIRECTORY)])

async function shell(options: ShellOptions = {}) {
  content.mounted = []
  content.find = options.finds ?? ((pathname) => ({ accessLink: pathname }))
  const t = await harness({
    pathname: options.pathname ?? DIRECTORY,
    configure: (server) => {
      server.state.menu = options.menu ?? [HOME, ORG]
      server.state.menuOverride = options.menuOverride ?? null
      server.state.override = options.override ?? null
      server.state.administrator = options.administrator ?? false
      if (options.denied) server.state.denied = options.denied
      options.configure?.(server)
    },
  })
  const { GtgAppShell } = require('../../components/shell/gtg-app-shell') as typeof import('../../components/shell/gtg-app-shell')
  await t.mount(t.k.h(GtgAppShell, null, options.children === undefined ? undefined : t.k.h('div', { 'data-children': 'yes' }, options.children)))

  const main = () => t.k.one('main')!
  const headings = () => Array.from(main().querySelectorAll('h2')).map((heading) => heading.textContent)
  const screen = () => main().querySelector('[data-screen]')
  const skeleton = () => main().querySelectorAll('div.h-24.rounded-lg').length === 3
  const link = (text: string) => Array.from(main().querySelectorAll('a')).find((anchor) => anchor.textContent?.trim() === text) ?? null
  const text = () => main().textContent ?? ''
  const settle = async (ms = 80) => { await t.k.tick(ms); await t.k.tick(ms) }
  return { ...t, main, headings, screen, skeleton, link, text, settle }
}

describe('a role that holds no screen at all', () => {
  it('is told so, in words, in place of grey blocks that never go away', async () => {
    const t = await shell({ menu: [] })
    await waitFor(t.k, () => t.headings().length > 0, 'the sentence')

    assert.deepEqual(t.headings(), ['Your role has no screens yet'])
    assert.match(t.text(), /An administrator has not given your role any screens\. Ask them to open Role & Permissions and give it View on at least one screen\./)
    assert.equal(t.skeleton(), false, 'no placeholder')
    assert.equal(t.main().querySelectorAll('a, button').length, 0, 'nowhere to go, so no button')
  })

  it('is told so on every address, not only one', async () => {
    for (const pathname of ['/module/crm/marketing/leads/anything', '/module/x/y', ORG_MODULE]) {
      const t = await shell({ menu: [], pathname: pathname.replace('/crm/marketing/leads', '/organizational-management/other') })
      await waitFor(t.k, () => t.headings().length > 0, 'the sentence')
      assert.deepEqual(t.headings(), ['Your role has no screens yet'], pathname)
      await cleanup()
    }
  })
})

describe('a menu that has not come', () => {
  it('shows the placeholder while it is on its way, and says nothing about the role', async () => {
    let release = () => {}
    const t = await shell({ menu: [], configure: (server) => { release = server.hold((call) => call.path.endsWith('/ajax_sidebar_menu_g2g')) } })
    await t.k.tick(40)

    assert.equal(t.skeleton(), true, 'the placeholder')
    assert.deepEqual(t.headings(), [], 'and no sentence')

    release()
    await waitFor(t.k, () => t.headings().length > 0, 'the sentence, now that the menu has come empty')
    assert.deepEqual(t.headings(), ['Your role has no screens yet'])
  })

  for (const [name, override] of [
    ['a server error', { kind: 'status', status: 500 }],
    ['a refused session', { kind: 'status', status: 401 }],
    ['a dropped connection', { kind: 'dropped' }],
    ['a body that is not JSON', { kind: 'text', text: '<html>Maintenance</html>' }],
  ] as Array<[string, Override]>) {
    it(`never says "no screens yet" after ${name}: the menu is empty only because it did not come`, async () => {
      const t = await shell({ menuOverride: override })
      await t.settle(120)

      assert.deepEqual(t.headings(), [], 'no sentence about the role')
      assert.equal(t.skeleton(), true, 'the placeholder stays, as before')
      absent(t.screen())
    })
  }
})

describe('a page that brings its own content', () => {
  it('keeps it, whatever the menu says', async () => {
    for (const menu of [[], [HOME, ORG]]) {
      const t = await shell({ menu, children: 'The dashboard' })
      await t.settle()

      assert.ok(t.main().querySelector('[data-children]'), 'its own content')
      assert.deepEqual(t.headings(), [])
      assert.equal(t.skeleton(), false)
      await cleanup()
    }
  })

  it('is never judged, and the server is never asked about it', async () => {
    const t = await shell({ children: 'The dashboard', pathname: ROLE_PERMISSIONS_LINK })
    await t.settle()

    assert.ok(t.main().querySelector('[data-children]'))
    assert.equal(t.server.asked(), 0)
  })
})

describe('a screen opened from the address', () => {
  it('is opened for a role that holds it', async () => {
    const t = await shell({ pathname: DIRECTORY })
    await waitFor(t.k, () => t.screen() !== null, 'the screen')

    assert.deepEqual(t.headings(), [])
    assert.deepEqual(content.mounted, [DIRECTORY])
  })

  it('is replaced by "no access" for a role that does not hold it, and is never mounted', async () => {
    const t = await shell({ pathname: ROLE_PERMISSIONS_LINK, denied: [ROLE_PERMISSIONS_LINK] })
    await waitFor(t.k, () => t.headings().length > 0, 'the sentence')

    assert.deepEqual(t.headings(), ["You don't have access to this screen"])
    assert.match(t.text(), /Your role does not include this screen\. Ask an administrator to give your role View on it in Role & Permissions\./)
    absent(t.screen())
    assert.deepEqual(content.mounted, [], 'the screen never started')
  })

  it('sends "Back to my screens" to the first screen in the sidebar', async () => {
    const t = await shell({ pathname: ROLE_PERMISSIONS_LINK, denied: [ROLE_PERMISSIONS_LINK] })
    await waitFor(t.k, () => t.link('Back to my screens') !== null, 'the way back')

    assert.equal(t.link('Back to my screens')!.getAttribute('href'), '/dashboard')
  })

  it('sends it to the first screen beneath the first module when that module is a heading, not to the heading\'s own address', async () => {
    const t = await shell({ menu: [ORG], pathname: ROLE_PERMISSIONS_LINK, denied: [ROLE_PERMISSIONS_LINK] })
    await waitFor(t.k, () => t.link('Back to my screens') !== null, 'the way back')

    assert.equal(t.link('Back to my screens')!.getAttribute('href'), DIRECTORY)
  })

  it('is judged by its address even when the content map has nothing for it: "not built yet" is not what a refused role should be told', async () => {
    const t = await shell({ pathname: ROLE_PERMISSIONS_LINK, denied: [ROLE_PERMISSIONS_LINK], finds: () => undefined })
    await waitFor(t.k, () => t.headings().length > 0, 'the sentence')

    assert.deepEqual(t.headings(), ["You don't have access to this screen"])
  })

  it('still says "not available yet" for an address nobody is refused and the map does not know', async () => {
    const t = await shell({ pathname: '/module/organizational-management/other/unbuilt', finds: () => undefined })
    await waitFor(t.k, () => t.headings().length > 0, 'the sentence')

    assert.deepEqual(t.headings(), ['This screen is not available yet'])
  })

  it('is opened when the server cannot say, as it was before the check existed', async () => {
    const t = await shell({ pathname: ROLE_PERMISSIONS_LINK, denied: [ROLE_PERMISSIONS_LINK], override: { kind: 'status', status: 404 } })
    await waitFor(t.k, () => t.screen() !== null, 'the screen')

    assert.deepEqual(t.headings(), [])
    assert.deepEqual(content.mounted, [ROLE_PERMISSIONS_LINK])
  })

  it('is opened for an administrator whatever the list says', async () => {
    const t = await shell({ pathname: ROLE_PERMISSIONS_LINK, denied: [ROLE_PERMISSIONS_LINK], administrator: true })
    await waitFor(t.k, () => t.screen() !== null, 'the screen')
  })

  it('waits for the server before opening anything, with the placeholder in its place', async () => {
    let release = () => {}
    const t = await shell({ pathname: DIRECTORY, configure: (server) => { release = server.hold(isScreenAccessCall) } })
    await waitFor(t.k, () => t.server.asked() === 1, 'the question')
    await t.k.tick(40)

    assert.deepEqual(content.mounted, [], 'not mounted while the question is open')
    assert.equal(t.skeleton(), true)
    absent(t.screen())

    release()
    await waitFor(t.k, () => t.screen() !== null, 'the screen')
    assert.deepEqual(content.mounted, [DIRECTORY])
  })
})
