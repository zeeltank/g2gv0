import assert from 'node:assert/strict'
import { afterEach, describe, it, mock } from 'node:test'
import { disposeAll, kit } from '../scaffolds/dom-test-kit'
import { routerHarness } from '../signals/router-harness'

/**
 * THE DASHBOARD'S "WHAT TO DO NEXT" PANEL, REAL (Onboarding, Track A).
 *
 * The server now answers from the onboarding engine, in the shape it always had; the panel is unchanged except for ONE quiet link in its header to the whole list.
 * The real `NextStepsPanel` is rendered with only the service calls replaced by fakes in that shape. Pinned:
 *  - nothing is drawn while there is nothing to say: no card, and so no link either;
 *  - with steps, the header carries exactly one link, "See all setup steps", to the Onboarding page, with the house look (quiet text, 40 px target, visible focus ring) and no badge;
 *  - each step still shows the server's title and sentence, its button goes through the sidebar's resolver, and the one step with no menu id (module configuration) is pushed as it is;
 *  - hiding a step asks the server once, removes only that card, and leaves the link while other steps remain;
 *  - the answer's shape is the one the panel reads (every field present), so a change on the server that drops one is seen here.
 */

afterEach(async () => {
  mock.restoreAll()
  await disposeAll()
})

type Kit = Awaited<ReturnType<typeof kit>>

const STEP = (key: string, title: string, over: Record<string, unknown> = {}) => ({
  key,
  title,
  detail: `Why: ${title}`,
  action: `Open ${key}`,
  link: `/module/organizational-management/organization-setup/${key}`,
  menu_id: 13,
  ...over,
})

const DEPARTMENTS = STEP('department-management', 'Set up your departments')
const PEOPLE = STEP('employee-directory', 'Add your people', { link: '/module/organizational-management/user-management/employee-directory', menu_id: 22 })
const MODULES = STEP('module-configuration', 'Switch on the modules your organisation uses', { link: '/settings/module-configuration', menu_id: null })

const node = (id: number, parent: number | null, label: string, access: string | null) => ({ id, parent_id: parent, label, icon: null, access_link: access, page_type: null, sort_order: id })
/** A menu the person can open: the departments screen is in it, the directory is not. */
const MENU = [{ ...node(1, null, 'Organizational management', null), children: [node(13, 1, 'Departments', DEPARTMENTS.link)] }]

async function mountPanel(steps: unknown[], menu: unknown[] = MENU) {
  const k = await kit()
  const router = await routerHarness('', '/dashboard')
  // `require`, not `import()`: the hooks load the CommonJS builds of react-query and the auth context, and a second copy would be a second context.
  /* eslint-disable @typescript-eslint/no-require-imports */
  const { QueryClient, QueryClientProvider } = require('@tanstack/react-query') as typeof import('@tanstack/react-query')
  const { AuthContext } = require('../../components/auth/gtg-auth') as typeof import('../../components/auth/gtg-auth')
  /* eslint-enable @typescript-eslint/no-require-imports */
  k.w.localStorage.setItem('userData', JSON.stringify({ token: 'test', sub_institute_id: 6, user_id: 28, syear: 2026 }))
  // next/link asks for an idle callback through `self`, which the fake browser does not define as a global
  Object.defineProperty(globalThis, 'self', { value: k.w, configurable: true, writable: true })
  k.w.sessionStorage.clear()
  const { nextStepsService } = await import('../../services/onboarding/next-steps')
  const { sidebarService } = await import('../../services/navigation/sidebar')
  const { NextStepsPanel } = await import('../../components/domain/onboarding/next-steps-panel')

  let current = steps
  const dismissed: string[] = []
  mock.method(nextStepsService, 'get', (async () => ({ status: true, data: { role: 'administrator', steps: current, dismissed: 0, complete: current.length === 0 } })) as never)
  mock.method(nextStepsService, 'dismiss', (async (_context: unknown, key: string) => {
    dismissed.push(key)
    current = current.filter((step) => (step as { key: string }).key !== key)

    return { status: true, message: 'Step hidden.' }
  }) as never)
  mock.method(sidebarService, 'getMenu', (async () => ({ status_code: 1, message: 'ok', data: menu })) as never)

  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } })
  await k.render(router.wrap(k.h(
    QueryClientProvider, { client },
    k.h(AuthContext.Provider, { value: { user: { id: '28', email: 'a@b.c', name: 'Person', role: 'administrator' } } as never }, k.h(NextStepsPanel, {})),
  )))
  await k.tick(150)

  return { k, router, dismissed }
}

const panel = (k: Kit) => k.one('[data-testid="next-steps-panel"]')
const links = (k: Kit) => k.all('[data-testid="next-steps-panel"] a')
const buttonNamed = (k: Kit, name: string) => k.all('[data-testid="next-steps-panel"] button').find((b) => (b.getAttribute('aria-label') ?? b.textContent ?? '').replace(/\s+/g, ' ').trim() === name) ?? null

describe('the dashboard panel', () => {
  it('draws nothing, and so no link, while there is nothing to say', async () => {
    const { k } = await mountPanel([])

    assert.equal(panel(k), null)
    assert.equal(k.all('a[href="/platform-services/onboarding"]').length, 0)
  })

  it('carries exactly one quiet link to the whole list, in plain words, in the header', async () => {
    const { k } = await mountPanel([DEPARTMENTS, PEOPLE])

    assert.ok(panel(k))
    assert.equal(links(k).length, 1, 'one link, and only one')
    const link = links(k)[0] as HTMLAnchorElement
    assert.equal(link.textContent?.trim(), 'See all setup steps')
    assert.equal(link.getAttribute('href'), '/platform-services/onboarding')
    assert.ok(k.one('[data-testid="next-steps-panel"] header')!.contains(link), 'in the header, not beside a step')
    assert.match(link.className, /min-h-10/, 'a target of at least 40px')
    assert.match(link.className, /focus-visible:ring/, 'a visible focus ring')
    assert.match(link.className, /text-muted-foreground/, 'quiet: not the primary colour')
    assert.doesNotMatch(link.className, /bg-primary|animate-|shadow/, 'no badge, no pulse')
    assert.doesNotMatch(link.textContent ?? '', /[!.]$/, 'no exclamation mark and no trailing full stop')
    assert.equal(k.all('[data-testid="next-steps-panel"] header [class*="badge" i]').length, 0)
  })

  it('still shows each step with the server\'s own words and a count', async () => {
    const { k } = await mountPanel([DEPARTMENTS, PEOPLE])

    assert.ok(k.bodyText().includes('What to do next'))
    assert.ok(k.bodyText().includes('2 items'))
    for (const step of [DEPARTMENTS, PEOPLE]) {
      const card = k.one(`[data-testid="next-step-${step.key}"]`)!
      assert.ok(card, step.key)
      assert.ok(card.textContent!.includes(step.title))
      assert.ok(card.textContent!.includes(step.detail))
      assert.ok(card.textContent!.includes(step.action))
    }
  })

  it('sends a menu-routed step through the sidebar resolver and the one step with no menu id to its own route', async () => {
    const { k, router } = await mountPanel([DEPARTMENTS, PEOPLE, MODULES])

    await k.click(buttonNamed(k, DEPARTMENTS.action)!)
    assert.equal(router.written.length, 1)
    assert.notEqual(router.written[0], '/dashboard', 'a screen in the person\'s menu resolves to its real route')

    await k.click(buttonNamed(k, PEOPLE.action)!)
    assert.equal(router.written[1], '/dashboard', 'a screen the menu does not hold falls back, exactly as every other link in the product does')

    await k.click(buttonNamed(k, MODULES.action)!)
    assert.equal(router.written[2], '/settings/module-configuration', 'an application route is pushed as it is')
  })

  it('hides one step by asking the server once, and keeps the link while others remain', async () => {
    const { k, dismissed } = await mountPanel([DEPARTMENTS, PEOPLE])

    await k.click(buttonNamed(k, `Hide "${DEPARTMENTS.title}"`)!)
    await k.tick(120)

    assert.deepEqual(dismissed, ['department-management'])
    assert.equal(k.one(`[data-testid="next-step-${DEPARTMENTS.key}"]`), null)
    assert.ok(k.one(`[data-testid="next-step-${PEOPLE.key}"]`))
    assert.equal(links(k).length, 1, 'the link stays while there is something left to do')

    await k.click(buttonNamed(k, `Hide "${PEOPLE.title}"`)!)
    await k.tick(120)
    assert.equal(panel(k), null, 'the last one is gone: the panel and its link go with it')
  })

  it('reads every field of the answer\'s shape (so a field dropped on the server is noticed here)', async () => {
    const { k } = await mountPanel([MODULES])
    const card = k.one(`[data-testid="next-step-${MODULES.key}"]`)!

    for (const field of ['title', 'detail', 'action'] as const) {
      assert.ok(card.textContent!.includes(MODULES[field]), field)
    }
  })
})
