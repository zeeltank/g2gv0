/**
 * The Audit Log screen (app/platform-services/audit-log/page.tsx) opened from a module's bar: the address becomes the starting filters, the filters become the request, and
 * a server that cannot answer a module view is never shown as if it had.
 *
 * What is real: the page, its panel, the filter bar, the list and the feed hook. What is a stand-in: the rights hook (the person holds the Audit right), the facets hook
 * (the test says what the server's facets are), the address, and `auditService.page` (it records the parameters of every request the screen makes and answers an empty page).
 * The stand-ins are put in place BEFORE the page is first loaded.
 */
/* eslint-disable @typescript-eslint/no-require-imports -- the stand-ins must be in place before the page is loaded */
import assert from 'node:assert/strict'
import { afterEach, describe, it } from 'node:test'
import { disposeAll, kit, w } from '../scaffolds/dom-test-kit'
import type { AuditFacets } from '../../services/audit/types'
import type { FacetsState } from './module-view'

// next/link reads `self` (the window) when it schedules a prefetch; the fake DOM publishes `window` only.
;(globalThis as { self?: unknown }).self = w

afterEach(disposeAll)

interface Control {
  search: string
  facets: FacetsState
  requests: Array<Record<string, string>>
  /** Every address the screen asked the router to replace (found by the real-browser run: "All modules" left `?module=task` in the address). */
  replaced: string[]
}

const control: Control = { search: '', facets: { facets: null, failed: false, loading: true }, requests: [], replaced: [] }

function stub(specifier: string, exports: Record<string, unknown>) {
  const filename = require.resolve(specifier)
  require.cache[filename] = { id: filename, filename, loaded: true, exports: { __esModule: true, ...exports }, children: [], paths: [] } as unknown as NodeJS.Module
}

stub('../../hooks/use-platform-services-access', {
  usePlatformServicesAccess: () => ({ audit: true, eventBus: false, loading: false }),
})
stub('../../components/domain/audit/use-audit-facets', { useAuditFacets: () => control.facets })
stub('next/navigation', {
  useSearchParams: () => new URLSearchParams(control.search),
  usePathname: () => '/platform-services/audit-log',
  useRouter: () => ({ push() {}, replace: (href: string) => { control.replaced.push(href) }, prefetch() {} }),
})
stub('../../app/platform-services/event-bus/_components/event-bus-console', { EventBusConsole: () => null })

const SCOPES: AuditFacets['scopes'] = [
  {
    key: 'talent',
    name: 'Talent Management',
    sections: [
      { key: 'talent', name: 'General' },
      { key: 'recruitment', name: 'Recruitment' },
    ],
  },
  { key: 'lms', name: 'Learning (LMS)', sections: [{ key: 'lms', name: 'Learning' }] },
]

const facetsWith = (scopes: AuditFacets['scopes']): FacetsState => ({
  facets: {
    modules: [{ key: 'rbac', name: 'Roles and Permissions' }],
    actions: [
      { type: 'job.posted', label: 'Job posted', module: 'recruitment' },
      { type: 'role.assigned', label: 'Role assigned', module: 'rbac' },
    ],
    scopes,
  },
  failed: false,
  loading: false,
})

async function open(search: string, facets: FacetsState) {
  control.search = search
  control.facets = facets
  control.requests = []
  control.replaced = []

  const { auditService } = require('../../services/audit') as typeof import('../../services/audit')
  auditService.page = async (_source, params) => {
    control.requests.push({ ...params })

    return { entries: [], next_cursor: null }
  }
  auditService.health = async () => {
    throw new Error('not needed here')
  }

  const k = await kit()
  const { default: AuditLogPage } = await import('../../app/platform-services/audit-log/page')

  await k.render(k.h(AuditLogPage, {}))
  await k.tick(20)

  const chip = () => k.one('[role="group"][aria-label="Module view"]')
  const field = (label: string) => k.one(`[aria-label="${label}"]`)
  const typeSearch = async (text: string) => {
    const input = k.one('input[id$="-search"]') as HTMLInputElement
    const setter = Object.getOwnPropertyDescriptor(w.HTMLInputElement.prototype, 'value')!.set!

    setter.call(input, text)
    await k.act(async () => {
      input.dispatchEvent(new w.Event('input', { bubbles: true }))
    })
    await k.tick(450)
  }

  return { k, chip, field, typeSearch }
}

describe('the Audit Log screen opened from a module', () => {
  it('turns ?module= and &section= into the request: scope, and the section as module', async () => {
    const { k } = await open('module=talent&section=recruitment', facetsWith(SCOPES))

    assert.deepEqual(control.requests, [{ scope: 'talent', module: 'recruitment' }])
    assert.ok(!/Everything recorded for this organisation/.test(k.bodyText()), 'no explanatory paragraph in a module view')
  })

  it('shows the module as a chip with "All modules", and the section as a choice built from the server\'s own names', async () => {
    const { k, chip, field } = await open('module=talent&section=recruitment', facetsWith(SCOPES))

    assert.match(chip()?.textContent ?? '', /^Talent ManagementAll modules$/)
    assert.ok(k.withText('All modules'), 'the action that clears the module')
    assert.ok(field('Section'), 'a Section choice')
    assert.ok(field('Module') === null, 'the central module list is replaced, not shown beside it')
    assert.match(k.one('ul[aria-label="Active filters"]')?.textContent ?? '', /Section: Recruitment/)
  })

  it('asks for the whole module when no section is in the address, and offers no Section choice for a module with one part', async () => {
    const talent = await open('module=talent', facetsWith(SCOPES))

    assert.deepEqual(control.requests, [{ scope: 'talent' }])
    assert.ok(talent.field('Section'))
    await disposeAll()

    const lms = await open('module=lms', facetsWith(SCOPES))

    assert.deepEqual(control.requests, [{ scope: 'lms' }])
    assert.match(lms.chip()?.textContent ?? '', /Learning \(LMS\)/)
    assert.ok(lms.field('Section') === null)
    assert.ok(lms.field('Module') === null)
  })

  it('keeps the module when another filter changes, and when the filters are reset', async () => {
    const { k, typeSearch } = await open('module=talent&section=recruitment', facetsWith(SCOPES))

    await typeSearch('asha')
    assert.deepEqual(control.requests.at(-1), { scope: 'talent', module: 'recruitment', q: 'asha' })

    await k.click(k.withText('Reset')!)
    await k.tick(20)
    assert.deepEqual(control.requests.at(-1), { scope: 'talent' }, 'Reset clears what was chosen, not the module')
    assert.ok(k.withText('All modules'))
  })

  it('"All modules" asks for the whole log again and takes the chip, and the section with it', async () => {
    const { k, chip, field } = await open('module=talent&section=recruitment', facetsWith(SCOPES))

    await k.click(k.withText('All modules')!)
    await k.tick(20)

    assert.deepEqual(control.requests.at(-1), {})
    assert.ok(chip() === null)
    assert.ok(field('Section') === null)
    assert.ok(field('Module'), 'the central module list is back')
  })

  it('"All modules" also takes the module out of the ADDRESS, so a refresh or a shared link does not bring the module view back', async () => {
    const { k } = await open('module=talent&section=recruitment', facetsWith(SCOPES))

    assert.deepEqual(control.replaced, [], 'opening the module view does not rewrite the address')
    await k.click(k.withText('All modules')!)
    await k.tick(20)

    assert.deepEqual(control.replaced, ['/platform-services/audit-log'])
  })

  it('a change of another filter inside the module view leaves the address alone', async () => {
    const { k, typeSearch } = await open('module=talent', facetsWith(SCOPES))

    await typeSearch('asha')

    assert.deepEqual(control.replaced, [])
    assert.ok(k.one('[role="group"][aria-label="Module view"]'), 'still the module view')
  })

  it('asks for nothing until the server has said it offers the module, and shows a loading list meanwhile, not an empty one', async () => {
    const { k } = await open('module=talent&section=recruitment', { facets: null, failed: false, loading: true })

    assert.deepEqual(control.requests, [])
    assert.ok(k.one('[role="status"][aria-label="Loading the audit log"]'))
    assert.ok(!/Nothing to show here yet/.test(k.bodyText()))
  })

  it('an old server (no facets.scopes) gets the plain central request, one line that says so, and no module chip', async () => {
    const { k, chip } = await open('module=talent&section=recruitment', facetsWith(undefined))

    assert.deepEqual(control.requests, [{}], 'neither scope nor module was sent, so nothing unfiltered passes for a module')
    assert.ok(chip() === null)
    assert.match(k.bodyText(), /The module view is not available on this server yet\. This is the whole log\./)
  })

  it('keeps that line, and still sends no scope, when another filter changes', async () => {
    const { k, typeSearch } = await open('module=talent', facetsWith(undefined))

    await typeSearch('asha')

    assert.deepEqual(control.requests.at(-1), { q: 'asha' })
    assert.match(k.bodyText(), /not available on this server yet/)
  })

  it('a server that lists other modules but not this one is the same: the whole log and the line', async () => {
    const { k } = await open('module=crm', facetsWith(SCOPES))

    assert.deepEqual(control.requests, [{}])
    assert.match(k.bodyText(), /not available on this server yet/)
  })

  it('facets that could not be read are not trusted either', async () => {
    const { k, chip } = await open('module=talent', { facets: null, failed: true, loading: false })

    assert.deepEqual(control.requests, [{}])
    assert.ok(chip() === null)
    assert.match(k.bodyText(), /The module view could not be loaded\. This is the whole log\./)
  })

  it('a section the server does not list inside the module means the whole module', async () => {
    const { chip } = await open('module=talent&section=payroll', facetsWith(SCOPES))

    assert.deepEqual(control.requests, [{ scope: 'talent' }])
    assert.ok(chip())
  })

  it('with no module in the address, or one that is not a platform module, the screen is the central log exactly as before', async () => {
    const plain = await open('', facetsWith(SCOPES))

    assert.deepEqual(control.requests, [{}])
    assert.ok(plain.chip() === null)
    assert.ok(plain.field('Module'))
    assert.match(plain.k.bodyText(), /Everything recorded for this organisation that you may read/)
    await disposeAll()

    await open('module=bogus&section=recruitment', facetsWith(SCOPES))
    assert.deepEqual(control.requests, [{}])
  })
})
