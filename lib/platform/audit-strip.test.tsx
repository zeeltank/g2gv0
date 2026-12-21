/**
 * The Audit Log in the navigation bar's Platform Services strip (components/shell/platform-services-subheader.tsx): listed in every module's strip, for a person who holds
 * the Audit right and nobody else, opening the module's view of the log and, from a page inside one of its sections, that section too.
 *
 * What is real: the registry, the strip and the rule that picks and links its pills. What is a stand-in: the hooks that read the signed-in person's rights, the menu tree and
 * the address (each test says what they answer), and the Help guide pill, which has nothing to do with this. The stand-ins are put in place BEFORE the strip is first loaded.
 */
import assert from 'node:assert/strict'
import { afterEach, describe, it } from 'node:test'
import { disposeAll, kit, w } from '../scaffolds/dom-test-kit'
import { DECENTRALIZED_MODULES, PLATFORM_SERVICES } from '../../packages/platform-services-core/src/registry'

;(globalThis as { self?: unknown }).self = w

afterEach(disposeAll)

const control = {
  pathname: '/dashboard',
  /** What `useCurrentPlatformModule()` answers: the module named by `?module=` or by the page. */
  module: null as string | null,
  access: { audit: true, loading: false },
}

function stub(specifier: string, exports: Record<string, unknown>) {
  const filename = require.resolve(specifier)
  require.cache[filename] = { id: filename, filename, loaded: true, exports: { __esModule: true, ...exports }, children: [], paths: [] } as unknown as NodeJS.Module
}

stub('../../hooks/use-platform-services-access', { usePlatformServicesAccess: () => control.access })
stub('../../hooks/use-current-platform-module', { useCurrentPlatformModule: () => control.module })
stub('../../hooks/use-active-module', { useActiveModule: () => ({ moduleId: null, platformKey: null, navModule: null, loading: false, label: null, stack: null }) })
stub('../../hooks/use-sidebar-navigation', { useSidebarNavigation: () => ({ modules: [], loading: false }) })
stub('next/navigation', { usePathname: () => control.pathname, useSearchParams: () => new URLSearchParams(), useRouter: () => ({ push() {}, replace() {}, prefetch() {} }) })
try {
  stub('../../components/domain/help-guides/help-sheet', { HelpGuidePill: () => null })
} catch {
  /* not in this checkout: nothing to stand in for */
}

const AUDIT_HREF = '/platform-services/audit-log'

async function strip(options: { module: string | null; pathname: string; audit?: boolean }) {
  control.module = options.module
  control.pathname = options.pathname
  control.access = { audit: options.audit ?? true, loading: false }

  const k = await kit()
  const { PlatformServicesSubheader } = await import('../../components/shell/platform-services-subheader')

  await k.render(k.h(PlatformServicesSubheader, { open: true }))

  const pills = k.all('nav[aria-label="Platform services"] a').map((link) => ({ name: link.textContent?.trim() ?? '', href: link.getAttribute('href') ?? '' }))

  return { k, pills, audit: pills.find((pill) => pill.name === 'Audit log') }
}

describe('the registry', () => {
  it('scopes the Audit Log to all seven modules, so every module\'s strip lists it', () => {
    const audit = PLATFORM_SERVICES.find((service) => service.id === 'platform.audit')

    assert.ok(audit)
    assert.deepEqual([...(audit.decentralizedModules ?? [])], [...DECENTRALIZED_MODULES])
    assert.equal(DECENTRALIZED_MODULES.length, 7)
    assert.deepEqual(audit.destination, { kind: 'own-route', href: AUDIT_HREF })
  })
})

describe('the Audit Log pill in the Platform Services strip', () => {
  it('is listed in the strip of every one of the seven modules, for a person who holds the Audit right, opening that module\'s view', async () => {
    for (const key of DECENTRALIZED_MODULES) {
      const { audit } = await strip({ module: key, pathname: '/dashboard' })

      assert.ok(audit, `${key} lists the Audit log`)
      assert.equal(audit.href, `${AUDIT_HREF}?module=${key}`, key)
      await disposeAll()
    }
  })

  it('is NOT listed for a person without the Audit right, in any module or in the central strip, and the other pills are untouched', async () => {
    for (const scope of [...DECENTRALIZED_MODULES, null]) {
      const { pills, audit } = await strip({ module: scope, pathname: '/dashboard', audit: false })

      assert.equal(audit, undefined, `${scope ?? 'central'} hides the Audit log`)
      assert.ok(pills.some((pill) => pill.name === 'Workflows'), `${scope ?? 'central'} still lists Workflows`)
      await disposeAll()
    }
  })

  it('adds the section when the page is inside one, and only then', async () => {
    const inside: Array<[string, string, string]> = [
      ['talent', '/module/talent-management/recruitment', 'recruitment'],
      ['talent', '/module/talent-management/mobility-and-succession', 'mobility'],
      ['hrms', '/dashboard/leave-management', 'leave'],
      ['hrms', '/module/hrit-solutions/payroll-management/form-16', 'payroll'],
      ['crm', '/module/crm/support/tickets', 'support'],
      ['crm', '/signals', 'signals'],
    ]

    for (const [scope, pathname, section] of inside) {
      const { audit } = await strip({ module: scope, pathname })

      assert.equal(audit?.href, `${AUDIT_HREF}?module=${scope}&section=${section}`, pathname)
      await disposeAll()
    }

    for (const [scope, pathname] of [['talent', '/module/talent-management/talent-dashboard'], ['hrms', '/module/hrit-solutions/my-hr'], ['lms', '/module/lms/learning/my-learning']]) {
      const { audit } = await strip({ module: scope, pathname })

      assert.equal(audit?.href, `${AUDIT_HREF}?module=${scope}`, pathname)
      await disposeAll()
    }
  })

  it('opens the central log outside any module', async () => {
    const { audit } = await strip({ module: null, pathname: '/dashboard' })

    assert.equal(audit?.href, AUDIT_HREF)
  })

  it('does not decide the right from the module: a module the person has no row for still hides it, a person with the right sees it in all', async () => {
    const without = await strip({ module: 'task', pathname: '/module/task-management', audit: false })

    assert.equal(without.audit, undefined)
    await disposeAll()

    const withRight = await strip({ module: 'task', pathname: '/module/task-management', audit: true })

    assert.equal(withRight.audit?.href, `${AUDIT_HREF}?module=task`)
  })
})
