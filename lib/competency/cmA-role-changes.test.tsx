import assert from 'node:assert/strict'
import { afterEach, describe, it, mock } from 'node:test'
import { disposeAll, kit } from '../scaffolds/dom-test-kit'
import { routerHarness } from '../signals/router-harness'
import { ALL_ROLES } from '../../types/role'
import { frameworkRights } from './framework-rights'
import { MENU, RECORD_OWNERS, RECORD_READERS, approvalWorld, PENDING_MAPPING } from './approval-queue-fixtures'
import { installRoleChangeWorld } from './cmA-mapping-world'

/**
 * ROLE REQUIREMENT CHANGES ARE DECIDED IN APPROVALS & AUDIT TRAIL (Track A, 15 Dec 2026).
 *
 * The Framework screen's "Workflow & review" tab and the Approvals tab were two views of ONE table (`s_competency_mapping_reviews`): the queue read the rows (GET /competency/approvals unions them
 * in), the tab decided them (/competency/mapping-reviews). The tab is gone, so the queue decides them, through the same service functions. What this pins:
 *  - every card says which kind of request it is, in plain words, and the three states are "Waiting for approval", "Approved" and "Sent back" (never `pending` or `rejected`);
 *  - a role requirement change can be approved and sent back from its card, to ITS endpoint (not the competency/framework one), with the server's own sentence shown, a refusal included;
 *  - the people who may decide are EXACTLY the people who could on the Framework screen (`frameworkRights(role).write`), and everybody else is drawn no button and no request is made for them;
 *  - the department and the approval chain the old tab showed ("Waiting for HR review (step 1 of 2)") are on the card;
 *  - the Framework screen's old `?tab=workflow` address opens the queue on "Role requirement changes" (`?tab=approvals&subject=role-mapping`).
 */

afterEach(async () => {
  mock.restoreAll()
  await disposeAll()
})

type Kit = Awaited<ReturnType<typeof kit>>

async function mountQueue(role: string | null, options: { initialSubject?: string; chain?: boolean; stepOnly?: boolean; prepare?: (world: ReturnType<typeof approvalWorld>) => void } = {}) {
  const k = await kit()
  const router = await routerHarness('', '/module/capability-intelligence/audit')
  /* eslint-disable @typescript-eslint/no-require-imports */
  const { QueryClient, QueryClientProvider } = require('@tanstack/react-query') as typeof import('@tanstack/react-query')
  const { AuthContext } = require('../../components/auth/gtg-auth') as typeof import('../../components/auth/gtg-auth')
  /* eslint-enable @typescript-eslint/no-require-imports */
  k.w.localStorage.setItem('userData', JSON.stringify({ token: 'test', sub_institute_id: 6, user_id: 28, syear: 2026 }))
  const { competencyApprovalService } = await import('../../services/competency')
  const { sidebarService } = await import('../../services/navigation/sidebar')
  const { ApprovalQueue } = await import('../../components/domain/competency/audit/approval-queue')

  const world = approvalWorld()
  options.prepare?.(world)
  mock.method(competencyApprovalService, 'list', world.list as never)
  mock.method(competencyApprovalService, 'decide', world.decide as never)
  mock.method(competencyApprovalService, 'bulkApprove', world.bulkApprove as never)
  mock.method(competencyApprovalService, 'settings', world.settings as never)
  mock.method(sidebarService, 'getMenu', (async () => ({ status_code: 1, message: 'ok', data: MENU })) as never)
  const roleChanges = await installRoleChangeWorld(world, { chain: options.chain, stepOnly: options.stepOnly })

  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } })
  await k.render(router.wrap(k.h(
    QueryClientProvider, { client },
    k.h(AuthContext.Provider, { value: { user: role ? { id: '28', email: 'a@b.c', name: 'Person', role } : null } as never }, k.h(ApprovalQueue, options.initialSubject ? { initialSubject: options.initialSubject } as never : {})),
  )))
  await k.tick(200)
  return { k, world, roleChanges, router }
}

const names = (k: Kit) => k.all('button').map((b) => (b.getAttribute('aria-label') ?? b.textContent ?? '').replace(/\s+/g, ' ').trim())
const card = (k: Kit, id: number) => k.one(`[data-testid="request-mapping-review-${id}"]`) as HTMLElement | null
const inCard = (k: Kit, id: number, label: string) => Array.from(card(k, id)?.querySelectorAll('button') ?? []).find((b) => (b.textContent ?? '').trim() === label) as HTMLButtonElement | undefined
const alertDialog = (k: Kit) => k.one('[role="alertdialog"], [role="dialog"]')

describe('the words on the Approvals tab', () => {
  it('says which kind each request is, and calls the three states Waiting for approval, Approved and Sent back', async () => {
    const { k } = await mountQueue('hr_manager')
    const kinds = k.all('[data-testid="request-kind"]').map((e) => e.textContent?.trim())
    assert.deepEqual(kinds.slice().sort(), ['Competency', 'Framework', 'Role requirement change · Engineering'].sort())

    assert.deepEqual(k.all('[role="group"][aria-label="Status"] button').map((b) => b.textContent?.trim()), ['Waiting for approval (3)', 'Approved (1)', 'Sent back (1)'])
    assert.deepEqual(k.all('[role="group"][aria-label="Kind of request"] button').map((b) => b.textContent?.trim()), ['Everything', 'Competencies', 'Frameworks', 'Role requirement changes'])
    assert.ok(!/\bpending\b|\brejected\b|Role Mapping/i.test(k.bodyText()), 'no status code and no "Role Mapping" on the page')
    assert.match(k.one('[data-testid="queue-intro"]')?.textContent ?? '', /wait here until someone approves them or sends them back/)
  })

  it('says what approving does, on each waiting card (so the kind of approval is clear)', async () => {
    const { k } = await mountQueue('hr_manager')
    const text = card(k, 9)?.textContent ?? ''
    assert.match(text, /records this change to what a job role requires as approved/)
    assert.match(text, /Waiting for approval/)
  })
})

describe('a role requirement change is decided from its card', () => {
  it('approves to the mapping-reviews endpoint, not to the competency approvals one, shows the server\'s sentence, and the card moves', async () => {
    const { k, world, roleChanges } = await mountQueue('hr_manager')
    await k.click(inCard(k, 9, 'Approve')!)
    await k.tick(200)

    assert.deepEqual(roleChanges.calls.decided, ['approve:9'])
    assert.deepEqual(world.calls.decided, [], 'the competency approvals endpoint was not asked to decide a review')
    assert.match(k.one('[data-testid="queue-result"]')?.textContent ?? '', /Review approved successfully/)
    assert.equal(card(k, 9), null, 'it left the Waiting list')
    assert.equal(world.state.approved.some((item) => item.id === 9), true)
  })

  it('sends it back only with a reason, to the mapping-reviews endpoint, and the dialog says what that does to a role requirement change', async () => {
    const { k, world, roleChanges } = await mountQueue('hr_manager')
    await k.click(inCard(k, 9, 'Send back')!)
    await k.tick(60)

    assert.match(alertDialog(k)?.textContent ?? '', /Send back “Full Stack Developer”\?/)
    assert.match(alertDialog(k)?.textContent ?? '', /marked as sent back and moves to the Sent back list/, 'the sentence for this kind, not the competency one')
    assert.doesNotMatch(alertDialog(k)?.textContent ?? '', /stays unpublished/)
    const send = k.withText('Send back', '[role="dialog"] button') as HTMLButtonElement
    assert.equal(send.disabled, true, 'a reason is required')
    assert.deepEqual(roleChanges.calls.decided, [], 'asking is not sending back')

    const box = k.one('input[aria-label="Reason for sending it back"]') as HTMLInputElement
    const set = Object.getOwnPropertyDescriptor(k.w.HTMLInputElement.prototype, 'value')!.set!
    await k.act(async () => { set.call(box, 'Check the levels'); box.dispatchEvent(new k.w.Event('input', { bubbles: true })) })
    await k.tick(20)
    await k.click(k.withText('Send back', '[role="dialog"] button')!)
    await k.tick(200)

    assert.deepEqual(roleChanges.calls.decided, ['reject:9:Check the levels'])
    assert.deepEqual(world.calls.decided, [])
    assert.equal(world.state.rejected.some((item) => item.id === 9 && item.note === 'Check the levels'), true)
  })

  it('Cancel sends nothing', async () => {
    const { k, roleChanges } = await mountQueue('hr_manager')
    await k.click(inCard(k, 9, 'Send back')!)
    await k.tick(60)
    await k.click(k.withText('Cancel', '[role="dialog"] button')!)
    await k.tick(60)
    assert.deepEqual(roleChanges.calls.decided, [])
    assert.ok(card(k, 9), 'still waiting')
  })

  it('a refusal (the approval chain: "You are not the approver for this step") is announced as an alert in the server\'s own words and the card stays', async () => {
    const { k, roleChanges, world } = await mountQueue('hr_manager')
    roleChanges.failure.decide = 'You are not the approver for this step.'
    await k.click(inCard(k, 9, 'Approve')!)
    await k.tick(200)

    const result = k.one('[data-testid="queue-result"]')
    assert.equal(result?.getAttribute('role'), 'alert')
    assert.match(result?.textContent ?? '', /You are not the approver for this step\./)
    assert.ok(card(k, 9), 'nothing moved')
    assert.equal(world.state.pending.some((item) => item.id === 9), true)
  })

  it('shows the department and the chain the old tab showed: "Waiting for HR review (step 1 of 2)"', async () => {
    const { k } = await mountQueue('hr_manager', { chain: true })
    assert.match(card(k, 9)?.textContent ?? '', /Engineering/)
    assert.match(k.one('[data-testid="request-chain"]')?.textContent ?? '', /Waiting for HR review \(step 1 of 2\)/)
  })

  it('the extra read is silent when it fails: the card is complete without the department', async () => {
    const { k } = await mountQueue('hr_manager', { prepare: () => undefined })
    const { competencyStudioService } = await import('../../services/competency')
    mock.method(competencyStudioService, 'listReviews', (async () => { throw new Error('boom') }) as never)
    await k.click(k.withText('Approved (1)')!)
    await k.tick(200)
    await k.click(k.withText('Waiting for approval (3)')!)
    await k.tick(200)
    assert.ok(card(k, 9), 'the card is there')
    assert.ok(!/boom|couldn.?t load/i.test(k.bodyText()), 'and no error is shown for it')
  })
})

describe('who may decide a role requirement change: the same people as on the Framework screen', () => {
  it('draws Approve and Send back on the card for exactly the roles frameworkRights().write names, the server\'s record owners, and for nobody else', async () => {
    for (const role of ALL_ROLES) {
      const { k, roleChanges } = await mountQueue(role)
      const reads = RECORD_READERS.includes(role)
      const mayDecide = frameworkRights(role).write
      assert.equal(mayDecide, RECORD_OWNERS.includes(role), `${role}: the front-end right and the server's record owners agree`)

      if (reads) {
        assert.equal(Boolean(inCard(k, 9, 'Approve')), mayDecide, `${role}: Approve on the role requirement change`)
        assert.equal(Boolean(inCard(k, 9, 'Send back')), mayDecide, `${role}: Send back on the role requirement change`)
        assert.ok(card(k, 9), `${role}: the card itself is read by every reader`)
      } else {
        assert.equal(card(k, 9), null, `${role}: not shown the queue at all`)
        assert.deepEqual(roleChanges.calls.list, [], `${role}: no request for the department and chain either`)
      }
      assert.deepEqual([...roleChanges.calls.decided, ...roleChanges.calls.bulk.map(String)], [], `${role}: nothing sent by looking`)
      await k.unmount()
    }
  })
})

describe('"Role requirement changes" as a filter, and an address that opens on it', () => {
  it('opens on that filter when it is given (the Framework screen\'s old ?tab=workflow sends people here), asks the server for that kind only, and shows only its cards', async () => {
    const { k, world } = await mountQueue('hr_manager', { initialSubject: 'role-mapping' })
    const pressed = k.all('[role="group"][aria-label="Kind of request"] button').filter((b) => b.getAttribute('aria-pressed') === 'true').map((b) => b.textContent?.trim())
    assert.deepEqual(pressed, ['Role requirement changes'])
    assert.deepEqual(world.calls.list[0], { status: 'pending', subject_type: 'role-mapping' })
    assert.deepEqual(k.all('[data-testid="request-kind"]').map((e) => e.textContent?.trim()), ['Role requirement change · Engineering'])
  })

  it('"Approve all" counts the role requirement change with the rest, and only the filtered kind when one is chosen', async () => {
    const { k, roleChanges } = await mountQueue('hr_manager', { initialSubject: 'role-mapping' })
    assert.ok(k.withText('Approve all (1)'), 'one request, the role requirement change')
    await k.click(k.withText('Approve all (1)')!)
    await k.tick(60)
    await k.click(k.withText('Approve request', '[role="alertdialog"] button')!)
    await k.tick(200)
    assert.deepEqual(roleChanges.calls.bulk, [[9]], 'by id: the old tab approved every pending review, this approves the ones on screen')
  })
})

describe('a role requirement change waiting on an approval chain is decided one by one', () => {
  it('is left out of "Approve all" (the server\'s bulk route does not check the chain step, the single decision does) and keeps its own buttons', async () => {
    const { k, roleChanges, world } = await mountQueue('hr_manager', { chain: true })
    assert.ok(k.withText('Approve all (2)'), 'the competency and the framework, not the change waiting on step 1 of 2')
    assert.ok(inCard(k, 9, 'Approve'), 'the change can still be approved on its card, where the server asks who may decide it')

    await k.click(k.withText('Approve all (2)')!)
    await k.tick(60)
    await k.click(k.withText('Approve 2 requests', '[role="alertdialog"] button')!)
    await k.tick(200)
    assert.deepEqual(world.calls.bulk, [[101, 102]])
    assert.deepEqual(roleChanges.calls.bulk, [], 'the change waiting on a chain was not sent to the bulk route')
    assert.ok(card(k, 9), 'it is still waiting')
  })

  it('reads the chain again after a decision, so a card that moved to the next step says so', async () => {
    const { k, roleChanges } = await mountQueue('hr_manager', { chain: true, stepOnly: true })
    const before = roleChanges.calls.list.length
    await k.click(inCard(k, 9, 'Approve')!)
    await k.tick(250)
    assert.match(k.one('[data-testid="queue-result"]')?.textContent ?? '', /Step 1 of 2 decided\. Now awaiting HR manager\./, 'the sentence the server gives for a decided step')
    assert.ok(card(k, 9), 'the change is still waiting: only a step was decided')
    assert.ok(roleChanges.calls.list.length > before, 'and the chain it shows was read again')
  })
})

describe('a long queue is not drawn all at once', () => {
  it('shows 48 cards, says how many there are, and "Show 12 more" shows the rest', async () => {
    const many = Array.from({ length: 60 }, (_, i) => ({ ...PENDING_MAPPING, id: 1000 + i, subject_id: 1000 + i, subject_name: `Role ${i}` }))
    const { k } = await mountQueue('hr_manager', { prepare: (world) => { world.state.pending = many } })
    assert.equal(k.all('[data-testid^="request-mapping-review-"]').length, 48)
    assert.equal(k.one('[data-testid="queue-count"]')?.textContent?.trim(), 'Showing 48 of 60')
    await k.click(k.withText('Show 12 more')!)
    await k.tick(40)
    assert.equal(k.all('[data-testid^="request-mapping-review-"]').length, 60)
    assert.equal(k.one('[data-testid="queue-count"]'), null)
  })
})

describe('Approvals & Audit Trail, the screen', () => {
  async function mountAudit(search: string) {
    const k = await kit()
    const router = await routerHarness(search, '/module/capability-intelligence/audit')
    /* eslint-disable @typescript-eslint/no-require-imports */
    const { QueryClient, QueryClientProvider } = require('@tanstack/react-query') as typeof import('@tanstack/react-query')
    const { AuthContext } = require('../../components/auth/gtg-auth') as typeof import('../../components/auth/gtg-auth')
    /* eslint-enable @typescript-eslint/no-require-imports */
    k.w.localStorage.setItem('userData', JSON.stringify({ token: 'test', sub_institute_id: 6, user_id: 28, syear: 2026 }))
    const { competencyApprovalService, competencyAuditService } = await import('../../services/competency')
    const { sidebarService } = await import('../../services/navigation/sidebar')
    const { CmAudit } = await import('../../components/domain/competency/cm-audit')
    const world = approvalWorld()
    mock.method(competencyApprovalService, 'list', world.list as never)
    mock.method(competencyApprovalService, 'settings', world.settings as never)
    mock.method(sidebarService, 'getMenu', (async () => ({ status_code: 1, message: 'ok', data: MENU })) as never)
    await installRoleChangeWorld(world)
    const listed: Array<Record<string, unknown>> = []
    mock.method(competencyAuditService, 'list', (async (_c: unknown, params: Record<string, unknown>) => { listed.push(params); return { status: 1, message: 'ok', data: [], pagination: { page: 1, per_page: 25, total: 0, last_page: 1 } } }) as never)
    mock.method(competencyAuditService, 'metrics', (async () => ({ status: 1, message: 'ok', data: { total: 40, approvals: 12, updates: 9, comments: 3, imports_exports: 2, range_label: 'All time' } })) as never)
    mock.method(competencyAuditService, 'filterOptions', (async () => ({ status: 1, message: 'ok', data: { date_ranges: [], record_types: [], modules: [], users: [], action_classes: [{ value: 'approval', label: 'Approvals' }] } })) as never)
    mock.method(competencyAuditService, 'userActions', (async () => ({ status: 1, message: 'ok', data: [] })) as never)
    const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } })
    await k.render(router.wrap(k.h(
      QueryClientProvider, { client },
      k.h(AuthContext.Provider, { value: { user: { id: '28', email: 'a@b.c', name: 'Person', role: 'hr_manager' } } as never }, k.h(CmAudit, null)),
    )))
    await k.tick(250)
    return { k, router, listed }
  }

  it('is titled with the menu name, and says in one plain sentence what a person can do', async () => {
    const { k } = await mountAudit('')
    assert.equal(k.one('h1')?.textContent?.trim(), 'Approvals & Audit Trail')
    assert.match(k.one('h1 + p')?.textContent ?? '', /^[^.]+\.$/, 'one sentence')
    assert.ok(!/Audit & Activity Center/.test(k.bodyText()), 'the old title is gone')
  })

  it('opens the Approvals tab on Role requirement changes for ?tab=approvals&subject=role-mapping, and on the whole queue for anything else', async () => {
    const pressed = (k: Kit) => k.all('[role="group"][aria-label="Kind of request"] button').filter((b) => b.getAttribute('aria-pressed') === 'true').map((b) => b.textContent?.trim())
    const role = await mountAudit('tab=approvals&subject=role-mapping')
    assert.deepEqual(pressed(role.k), ['Role requirement changes'])
    assert.deepEqual(role.router.written, [], 'nothing is written on open')
    await role.k.unmount()

    for (const search of ['tab=approvals', 'tab=approvals&subject=zzz', 'tab=approvals&subject=']) {
      const other = await mountAudit(search)
      assert.deepEqual(pressed(other.k), ['Everything'], search)
      await other.k.unmount()
    }
  })

  it('names its figures for what they count: "Approval steps" is the logged steps and opens the timeline narrowed to them, not the queue', async () => {
    const { k, listed } = await mountAudit('')
    // each figure is a button: its label, its number and what it counts over (the buttons that carry the range label)
    const figures = k.all('button').map((b) => (b.textContent ?? '').trim()).filter((t) => t.endsWith('All time') && t !== 'All time')
    assert.deepEqual(figures, ['All activity40All time', 'Approval steps12All time', 'Updates9All time', 'Comments3All time', 'Imports and exports2All time'])

    await k.click(k.all('button').find((b) => (b.textContent ?? '').trim().startsWith('Approval steps'))!)
    await k.tick(250)
    assert.equal(k.all('[role="tab"]').find((t) => t.getAttribute('aria-selected') === 'true')?.textContent?.trim(), 'Activity timeline', 'the timeline, not the queue')
    assert.equal(listed[listed.length - 1].action_class, 'approval', 'narrowed to approval steps')
    assert.ok(!k.bodyText().includes('Approve all'), 'the queue is not what opened')
  })

  it('has no uppercase tracked micro-labels and no decorative icon tiles on its figures', async () => {
    const { k } = await mountAudit('')
    assert.equal(k.all('[class*="uppercase"]').length, 0, 'no uppercase label')
    assert.equal(k.all('[class*="tracking-wide"]').length, 0, 'no wide tracking')
    assert.equal(k.all('.rounded-full.w-12').length, 0, 'no round icon tile')
  })
})
