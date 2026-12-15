import assert from 'node:assert/strict'
import { afterEach, describe, it, mock } from 'node:test'
import { disposeAll, kit } from '../scaffolds/dom-test-kit'
import { routerHarness } from '../signals/router-harness'
import { approvalsTabLabel } from './approval-queue-copy'
import { ALL_ROLES } from '../../types/role'
import { MENU, RECORD_READERS, approvalWorld } from './approval-queue-fixtures'
import { installRoleChangeWorld } from './cmA-mapping-world'

/**
 * THE NUMBER ON THE APPROVALS TAB (10 Dec 2026): nobody was told that something waited for them.
 *
 * The real Audit & Activity Center (`CmAudit`) is rendered with only the service calls replaced. Pinned:
 *  - the tab reads "Approvals (3)" and a screen reader hears "Approvals, 3 waiting"; no other tab carries a number; no number at zero;
 *  - the number comes from ONE small read, made only for the people who may read the queue (the server answers anybody else with a 403, so they are not asked), and it is not polled;
 *  - when that read fails the tab simply has no number: no banner, no error;
 *  - deciding a request in the open queue moves the number on the tab;
 *  - the screen opens on the tab its address names (`?tab=approvals`, the link the Competency Library's "Open approvals" sends), on the Activity timeline with no tab or an unknown one, and writes nothing to the address.
 */

afterEach(async () => {
  mock.restoreAll()
  await disposeAll()
})

type Kit = Awaited<ReturnType<typeof kit>>

async function mountAudit(role: string, options: { prepare?: (world: ReturnType<typeof approvalWorld>) => void; failCount?: boolean; search?: string } = {}) {
  const k = await kit()
  const router = await routerHarness(options.search ?? '', '/module/capability-intelligence/audit')
  /* eslint-disable @typescript-eslint/no-require-imports */
  const { QueryClient, QueryClientProvider } = require('@tanstack/react-query') as typeof import('@tanstack/react-query')
  const { AuthContext } = require('../../components/auth/gtg-auth') as typeof import('../../components/auth/gtg-auth')
  /* eslint-enable @typescript-eslint/no-require-imports */
  k.w.localStorage.setItem('userData', JSON.stringify({ token: 'test', sub_institute_id: 6, user_id: 28, syear: 2026 }))
  const { competencyApprovalService, competencyAuditService } = await import('../../services/competency')
  const { sidebarService } = await import('../../services/navigation/sidebar')
  const { CmAudit } = await import('../../components/domain/competency/cm-audit')

  const world = approvalWorld()
  options.prepare?.(world)
  mock.method(competencyApprovalService, 'list', (options.failCount ? (async () => { throw new Error('Server error') }) : world.list) as never)
  mock.method(competencyApprovalService, 'decide', world.decide as never)
  mock.method(competencyApprovalService, 'bulkApprove', world.bulkApprove as never)
  mock.method(competencyApprovalService, 'settings', world.settings as never)
  mock.method(sidebarService, 'getMenu', (async () => ({ status_code: 1, message: 'ok', data: MENU })) as never)
  await installRoleChangeWorld(world)
  mock.method(competencyAuditService, 'list', (async () => ({ status: 1, message: 'ok', data: [], pagination: { page: 1, per_page: 25, total: 0, last_page: 1 } })) as never)
  mock.method(competencyAuditService, 'metrics', (async () => ({ status: 1, message: 'ok', data: { total: 0, approvals: 0, updates: 0, comments: 0, imports_exports: 0, range_label: 'All time' } })) as never)
  mock.method(competencyAuditService, 'filterOptions', (async () => ({ status: 1, message: 'ok', data: { date_ranges: [], record_types: [], modules: [], users: [], action_classes: [] } })) as never)
  mock.method(competencyAuditService, 'userActions', (async () => ({ status: 1, message: 'ok', data: [] })) as never)

  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } })
  await k.render(router.wrap(k.h(
    QueryClientProvider, { client },
    k.h(AuthContext.Provider, { value: { user: { id: '28', email: 'a@b.c', name: 'Person', role } } as never }, k.h(CmAudit, null)),
  )))
  await k.tick(200)
  return { k, world, router }
}

const TAB_NAMES = ['Activity timeline', 'Approvals', 'Comments', 'Version history', 'Imports and exports', 'Activity by person']
/** The six tabs of Approvals & Audit Trail (a real tab list since 15 Dec 2026), by their visible text. */
const tabs = (k: Kit) => k.all('[role="tab"]').filter((b) => TAB_NAMES.some((name) => (b.textContent ?? '').trim().startsWith(name)))
const approvalsTab = (k: Kit) => tabs(k).find((b) => (b.textContent ?? '').trim().startsWith('Approvals'))!

/** The tab that is the selected one. */
const chosenTabs = (k: Kit) => tabs(k).filter((b) => b.getAttribute('aria-selected') === 'true').map((b) => (b.textContent ?? '').replace(/\s*\(\d+\)$/, '').trim())

describe('the words on the tab', () => {
  it('a number when something waits, none at zero or when it is not known', () => {
    assert.deepEqual(approvalsTabLabel('Approvals', 3), { text: 'Approvals (3)', name: 'Approvals, 3 waiting' })
    assert.deepEqual(approvalsTabLabel('Approvals', 1), { text: 'Approvals (1)', name: 'Approvals, 1 waiting' })
    for (const none of [0, null, undefined, -1]) assert.deepEqual(approvalsTabLabel('Approvals', none), { text: 'Approvals', name: undefined })
  })
})

describe('the Approvals tab of the Audit & Activity Center', () => {
  it('shows how many are waiting, says so to a screen reader, and puts a number on no other tab', async () => {
    const { k, world } = await mountAudit('hr_manager')

    assert.equal(tabs(k).length, 6, 'the six tabs')
    assert.equal((approvalsTab(k).textContent ?? '').trim(), 'Approvals (3)')
    assert.equal(approvalsTab(k).getAttribute('aria-label'), 'Approvals, 3 waiting')
    for (const other of tabs(k).filter((b) => b !== approvalsTab(k))) {
      assert.ok(!/\d/.test(other.textContent ?? ''), `"${other.textContent}" has no number`)
      assert.equal(other.getAttribute('aria-label'), null)
    }
    assert.equal(world.calls.list.length, 1, 'ONE read of the queue was made for the number')
    assert.deepEqual(world.calls.list[0], { status: 'pending', subject_type: undefined })
  })

  it('does not ask again on its own: there is no polling', async () => {
    const { k, world } = await mountAudit('hr_manager')
    await k.tick(700)
    assert.equal(world.calls.list.length, 1)
  })

  it('shows no badge at zero', async () => {
    const { k } = await mountAudit('hr_manager', { prepare: (world) => { world.state.pending = [] } })
    assert.equal((approvalsTab(k).textContent ?? '').trim(), 'Approvals')
    assert.equal(approvalsTab(k).getAttribute('aria-label'), null)
    assert.ok(!k.bodyText().includes('(0)'))
  })

  it('asks only the people who may read the queue, and shows the number to every one of them (decision or not)', async () => {
    for (const role of ALL_ROLES) {
      const { k, world } = await mountAudit(role)
      const reads = RECORD_READERS.includes(role)
      assert.equal(world.calls.list.length, reads ? 1 : 0, `${role}: ${reads ? 'one read' : 'no read at all'}`)
      assert.equal((approvalsTab(k).textContent ?? '').trim(), reads ? 'Approvals (3)' : 'Approvals', `${role}: the label`)
      await k.unmount()
    }
  })

  it('has no number, and says nothing wrong, when the read fails', async () => {
    const { k } = await mountAudit('hr_manager', { failCount: true })
    assert.equal((approvalsTab(k).textContent ?? '').trim(), 'Approvals')
    assert.equal(approvalsTab(k).getAttribute('aria-label'), null)
    assert.ok(!/couldn.?t load|could not load|failed|server error/i.test(k.bodyText()), 'no banner')
    assert.equal(k.all('[role="alert"]').length, 0)
  })

  it('follows a decision made in the open queue', async () => {
    const { k, world } = await mountAudit('hr_manager')
    await k.click(approvalsTab(k))
    await k.tick(200)
    assert.match(k.bodyText(), /Approve all \(3\)/, 'the queue is open')

    await k.click(k.withText('Approve')!)
    await k.tick(200)
    assert.deepEqual(world.calls.decided, ['approve:101'])
    assert.equal((approvalsTab(k).textContent ?? '').trim(), 'Approvals (2)')
    assert.equal(approvalsTab(k).getAttribute('aria-label'), 'Approvals, 2 waiting')
  })
})

describe('the tab the address names', () => {
  it('opens the Approvals tab (and its queue) for ?tab=approvals, and writes nothing to the address', async () => {
    const { k, router } = await mountAudit('hr_manager', { search: 'tab=approvals' })
    assert.deepEqual(chosenTabs(k), ['Approvals'])
    assert.match(k.bodyText(), /Approve all \(3\)/, 'the queue is what is on the page')
    assert.deepEqual(router.written, [], 'nothing is written on open')
  })

  it('opens the Activity timeline on the bare address', async () => {
    const { k, router } = await mountAudit('hr_manager')
    assert.deepEqual(chosenTabs(k), ['Activity timeline'])
    assert.ok(!/Approve all/.test(k.bodyText()), 'the queue is not open')
    assert.deepEqual(router.written, [])
  })

  it('falls back to the Activity timeline for a tab it does not know', async () => {
    const { k } = await mountAudit('hr_manager', { search: 'tab=zzz' })
    assert.deepEqual(chosenTabs(k), ['Activity timeline'])
  })

  it('opens each of the six tabs by its id', async () => {
    const ids: Array<[string, string]> = [
      ['timeline', 'Activity timeline'], ['approvals', 'Approvals'], ['comments', 'Comments'], ['history', 'Version history'], ['io', 'Imports and exports'], ['actions', 'Activity by person'],
    ]
    for (const [id, label] of ids) {
      const { k } = await mountAudit('hr_manager', { search: `tab=${id}` })
      assert.deepEqual(chosenTabs(k), [label], `?tab=${id}`)
      await k.unmount()
    }
  })

  it('a person who may not read the queue is sent to Approvals by the link and is told calmly, with nothing asked of the server', async () => {
    const { k, world } = await mountAudit('employee', { search: 'tab=approvals' })
    assert.deepEqual(chosenTabs(k), ['Approvals'])
    assert.match(k.one('[data-testid="queue-not-for-you"]')?.textContent ?? '', /Ask an administrator if you need it\./)
    assert.equal(world.calls.list.length, 0)
    assert.equal(world.calls.settings, 0)
  })
})
