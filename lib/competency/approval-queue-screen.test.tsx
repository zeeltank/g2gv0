import assert from 'node:assert/strict'
import { afterEach, describe, it, mock } from 'node:test'
import { disposeAll, kit } from '../scaffolds/dom-test-kit'
import { routerHarness } from '../signals/router-harness'
import { ALL_ROLES } from '../../types/role'
import { FRAMEWORK_PATH, LIBRARY_PATH, MENU, RECORD_OWNERS, RECORD_READERS, approvalWorld } from './approval-queue-fixtures'
import { installRoleChangeWorld } from './cmA-mapping-world'

/**
 * THE APPROVALS QUEUE, REAL, FOR EACH ROLE (10 Dec 2026; the owner asked how a competency that is "Not submitted" goes through verification and approval, and whether the screen has everything).
 *
 * The real `ApprovalQueue` is rendered with only the service calls replaced by fakes in the shape the back end sends (a pending competency, a pending framework, a pending role-mapping review, an
 * approved competency and a rejected one with the reviewer's reason). Pinned:
 *  - a reviewer can LOOK at what they are about to approve: the link to the Competency Library (for a competency) and to Frameworks (for a framework) is on the PENDING card, and it carries the id the Library reads;
 *  - "Approve all" asks first and says how many: Cancel and Escape send nothing, the confirm button sends the ids on screen, once, and focus goes back to the button that asked;
 *  - Approve, Reject and Approve all are drawn for the three roles the server lets decide (administrator, HR manager, HR executive) and for nobody else; the other roles that may READ the queue read one quiet
 *    sentence and keep the links; the roles that may not read it at all (employee, recruiter) are asked nothing and are told, calmly, who the queue is for;
 *  - after a yes the focus goes to the announced result, and a failure is announced as an alert;
 *  - a rejected request's note is on the card, in full, labelled "Note" (the row cannot say whose words it is);
 *  - the number of requests waiting is handed to the screen around the queue (the Approvals tab shows it), and follows a decision.
 */

afterEach(async () => {
  mock.restoreAll()
  await disposeAll()
})

type Kit = Awaited<ReturnType<typeof kit>>

async function mountQueue(role: string | null, options: { menu?: unknown[] } = {}) {
  const k = await kit()
  const router = await routerHarness('', '/module/capability-intelligence/audit-and-activity')
  // `require`, not `import()`: the screen's hooks load the CommonJS builds of react-query and the auth context, and a second copy would be a second context.
  /* eslint-disable @typescript-eslint/no-require-imports */
  const { QueryClient, QueryClientProvider } = require('@tanstack/react-query') as typeof import('@tanstack/react-query')
  const { AuthContext } = require('../../components/auth/gtg-auth') as typeof import('../../components/auth/gtg-auth')
  /* eslint-enable @typescript-eslint/no-require-imports */
  k.w.localStorage.setItem('userData', JSON.stringify({ token: 'test', sub_institute_id: 6, user_id: 28, syear: 2026 }))
  const { competencyApprovalService } = await import('../../services/competency')
  const { sidebarService } = await import('../../services/navigation/sidebar')
  const { ApprovalQueue } = await import('../../components/domain/competency/audit/approval-queue')

  const world = approvalWorld()
  mock.method(competencyApprovalService, 'list', world.list as never)
  mock.method(competencyApprovalService, 'decide', world.decide as never)
  mock.method(competencyApprovalService, 'bulkApprove', world.bulkApprove as never)
  mock.method(competencyApprovalService, 'settings', world.settings as never)
  mock.method(sidebarService, 'getMenu', (async () => ({ status_code: 1, message: 'ok', data: options.menu ?? MENU })) as never)
  // The role requirement changes are decided here too since 15 Dec 2026: their own three calls are faked beside the queue's (see cmA-mapping-world.ts).
  const roleChanges = await installRoleChangeWorld(world)

  const reported: number[] = []
  // gcTime 0: a cached query keeps a five-minute timer alive, and the test process would wait for it.
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } })
  await k.render(router.wrap(k.h(
    QueryClientProvider, { client },
    k.h(AuthContext.Provider, { value: { user: role ? { id: '28', email: 'a@b.c', name: 'Person', role } : null } as never }, k.h(ApprovalQueue, { onPendingCount: (n: number) => reported.push(n) })),
  )))
  await k.tick(150)
  return { k, world, router, reported, roleChanges }
}

const buttons = (k: Kit) => k.all('button').map((b) => (b.getAttribute('aria-label') ?? b.textContent ?? '').replace(/\s+/g, ' ').trim())
const count = (k: Kit, name: string) => buttons(k).filter((n) => n === name).length
const alertDialog = (k: Kit) => k.one('[role="alertdialog"]')
const statusButton = (k: Kit, starts: string) => k.all('button').find((b) => (b.textContent ?? '').trim().toLowerCase().startsWith(starts))!
async function showStatus(k: Kit, status: 'approved' | 'rejected') {
  // The tabs say "Approved" and "Sent back" (the server's word for the second is rejected).
  await k.click(statusButton(k, status === 'approved' ? 'approved' : 'sent back'))
  await k.tick(120)
}

describe('a reviewer can look at what they are approving', () => {
  it('draws the link to the Competency Library on a pending competency, to Frameworks on a pending framework, beside Approve and Send back', async () => {
    const { k } = await mountQueue('hr_manager')

    assert.equal(count(k, 'Open in Competency Library'), 1, 'the pending competency has its link')
    assert.equal(count(k, 'Open in Frameworks'), 1, 'and so does the pending framework')
    assert.equal(count(k, 'Open role requirements'), 1, 'the role requirement change opens the requirements (its old "Review in Role Mapping" led to a tab that is gone)')
    assert.equal(count(k, 'Review in Role Mapping'), 0)
    assert.equal(count(k, 'Approve'), 3, 'Approve is on all three: the role requirement change is decided here now, not read-only')
    assert.equal(count(k, 'Send back'), 3)
    assert.equal(count(k, 'Reject'), 0, 'the plain word is Send back')
  })

  it('opens the Library on the competency under review (the id and the name ride in the address the Library reads), and the framework on its structure tab', async () => {
    const { k, router } = await mountQueue('hr_manager')

    await k.click(k.withText('Open in Competency Library')!)
    assert.deepEqual(router.written, [`${LIBRARY_PATH}?competency_id=12&competency=Secure+Software+Engineering`])

    await k.click(k.withText('Open in Frameworks')!)
    assert.equal(router.written[1], `${FRAMEWORK_PATH}?tab=framework`)
  })

  it('draws no link where this profile cannot see the screen, and still draws the decision buttons', async () => {
    const { k } = await mountQueue('hr_manager', { menu: [] })

    assert.equal(count(k, 'Open in Competency Library'), 0)
    assert.equal(count(k, 'Open in Frameworks'), 0)
    assert.equal(count(k, 'Open role requirements'), 0)
    assert.equal(count(k, 'Approve'), 3)
  })

  it('still draws the link on a decided card', async () => {
    const { k } = await mountQueue('hr_manager')
    await showStatus(k, 'approved')
    assert.equal(count(k, 'Open in Competency Library'), 1)
    assert.equal(count(k, 'Approve'), 0, 'nothing to decide there')
  })
})

describe('"Approve all" asks first', () => {
  it('opens a question that says how many, sends nothing by asking, and Cancel sends nothing and gives the focus back to the button', async () => {
    const { k, world } = await mountQueue('hr_manager')
    const opener = k.withText('Approve all (3)')!
    assert.ok(opener, 'the button counts every request that can be approved here, the role requirement change included')
    opener.focus()

    await k.click(opener)
    await k.tick(60)
    assert.ok(alertDialog(k), 'the question is on the page')
    assert.match(alertDialog(k)!.textContent ?? '', /Approve 3 requests\?/)
    assert.match(alertDialog(k)!.textContent ?? '', /marked approved, with your name as the reviewer/)
    assert.match(alertDialog(k)!.textContent ?? '', /Where your organisation requires approval, a competency can be used once it is approved/, 'true with the approval switch off as well: it says when approval matters')
    assert.ok(!/published/.test(alertDialog(k)!.textContent ?? ''), 'no claim that approving makes a competency usable for everybody')
    assert.deepEqual(world.calls.bulk, [], 'asking is not approving')
    assert.equal((k.w.document.activeElement as HTMLElement | null)?.textContent?.trim(), 'Cancel', 'Cancel holds the focus, not the confirm button')

    await k.click(k.withText('Cancel', '[role="alertdialog"] button')!)
    await k.tick(80)
    assert.deepEqual(world.calls.bulk, [], 'Cancel sends nothing')
    assert.ok(!alertDialog(k), 'and the question closes')
    assert.ok(k.w.document.activeElement === opener, 'the focus is back on the button that asked')
    assert.equal(world.state.pending.length, 3, 'nothing was approved')
  })

  it('Escape answers no and sends nothing', async () => {
    const { k, world } = await mountQueue('administrator')
    const opener = k.withText('Approve all (3)')!
    opener.focus()
    await k.click(opener)
    await k.tick(60)
    await k.press('Escape', alertDialog(k)!)
    await k.tick(80)
    assert.deepEqual(world.calls.bulk, [])
    assert.ok(!alertDialog(k))
    assert.ok(k.w.document.activeElement === opener, 'the focus is back on the button that asked')
  })

  it('the confirm button approves exactly the requests on screen, once: each kind to its own endpoint', async () => {
    const { k, world, roleChanges } = await mountQueue('hr_executive')
    await k.click(k.withText('Approve all (3)')!)
    await k.tick(60)
    await k.click(k.withText('Approve 3 requests', '[role="alertdialog"] button')!)
    await k.tick(150)

    assert.deepEqual(world.calls.bulk, [[101, 102]], 'the two approval-table requests go to /competency/approvals/bulk-approve')
    assert.deepEqual(roleChanges.calls.bulk, [[9]], 'and the role requirement change goes to /competency/mapping-reviews/bulk-approve, by id (the old tab approved every pending one)')
    assert.ok(!alertDialog(k))
    assert.match(k.bodyText(), /Approved 2\./, 'the answer is shown')
    assert.match(k.bodyText(), /1 review\(s\) approved/, 'and so is the answer for the role requirement change')
    assert.equal(world.state.pending.length, 0, 'nothing is left waiting')
  })

  it('after a yes the focus goes to the result, which is announced politely and stays on screen (the button is disabled by then)', async () => {
    const { k, world } = await mountQueue('hr_manager')
    await k.click(k.withText('Approve all (3)')!)
    await k.tick(60)
    await k.click(k.withText('Approve 3 requests', '[role="alertdialog"] button')!)
    await k.tick(200)

    const result = k.one('[data-testid="queue-result"]')
    assert.ok(result, 'the result is on the page')
    assert.equal(result!.getAttribute('role'), 'status', 'announced politely')
    assert.equal(result!.getAttribute('tabindex'), '-1', 'and able to take the focus without being a stop in the tab order')
    assert.match(result!.textContent ?? '', /Approved 2\./)
    assert.ok(k.w.document.activeElement === result, 'the focus is on the result, not lost to the page')
    assert.equal((k.withText('Approve all (0)') as HTMLButtonElement | null)?.disabled, true, 'while the button it came from is disabled: nothing is left to approve here')
    assert.equal(world.calls.bulk.length, 1)
  })

  it('a refusal after a yes is announced as an alert, with the server\'s own sentence, and takes the focus too; the role requirement change is not sent behind it', async () => {
    const { k, world, roleChanges } = await mountQueue('hr_manager')
    world.failure.bulk = 'You may not approve your own requests.'
    await k.click(k.withText('Approve all (3)')!)
    await k.tick(60)
    await k.click(k.withText('Approve 3 requests', '[role="alertdialog"] button')!)
    await k.tick(200)

    const result = k.one('[data-testid="queue-result"]')
    assert.equal(result?.getAttribute('role'), 'alert')
    assert.match(result?.textContent ?? '', /You may not approve your own requests\./)
    assert.ok(k.w.document.activeElement === result, 'the focus is on the alert')
    assert.equal(world.state.pending.length, 3, 'nothing moved')
    assert.deepEqual(roleChanges.calls.bulk, [], 'nothing half-done behind a refusal the person is reading')
  })

  it('says "request" when there is one, and the number follows the subject filter', async () => {
    const { k, world } = await mountQueue('hr_manager')
    await k.click(k.withText('Competencies')!)
    await k.tick(120)
    await k.click(k.withText('Approve all (1)')!)
    await k.tick(60)
    assert.match(alertDialog(k)?.textContent ?? '', /Approve 1 request\?/)
    await k.click(k.withText('Approve request', '[role="alertdialog"] button')!)
    await k.tick(150)
    assert.deepEqual(world.calls.bulk, [[101]])
  })
})

describe('who is drawn the decision buttons, and who is shown the queue at all', () => {
  it('Approve, Send back and Approve all are drawn for the record owners and for nobody else; the other readers read one sentence and keep the links; the rest are asked nothing', async () => {
    for (const role of ALL_ROLES) {
      const { k, world, roleChanges } = await mountQueue(role)
      const owner = RECORD_OWNERS.includes(role)
      const reader = RECORD_READERS.includes(role)

      if (reader) {
        assert.equal(count(k, 'Approve'), owner ? 3 : 0, `${role}: Approve`)
        assert.equal(count(k, 'Send back'), owner ? 3 : 0, `${role}: Send back`)
        assert.equal(buttons(k).some((n) => n.startsWith('Approve all')), owner, `${role}: Approve all`)
        assert.equal(Boolean(k.one('[data-testid="read-only-queue-note"]')), !owner, `${role}: the sentence for a reader who does not decide`)
        assert.equal(count(k, 'Open in Competency Library'), 1, `${role}: still sees the link`)
        assert.equal(world.calls.list.length > 0, true, `${role}: the queue was read`)
        assert.ok(!k.one('[data-testid="queue-not-for-you"]'), `${role}: not told the queue is not for them`)
      } else {
        // The server answers the queue with a 403 for these roles (subject:record_readers): they are asked nothing, see no error and are not told they "can see the queue".
        assert.equal(world.calls.list.length, 0, `${role}: no request for the queue`)
        assert.equal(world.calls.settings, 0, `${role}: no request for the switches`)
        assert.ok(!k.bodyText().includes('You can see the queue'), `${role}: no sentence about seeing the queue`)
        assert.ok(!k.one('[data-testid="read-only-queue-note"]'), `${role}: no read-only note`)
        assert.match(k.one('[data-testid="queue-not-for-you"]')?.textContent ?? '', /The approval queue is for people who review competencies\. Ask an administrator if you need it\./, `${role}: told calmly`)
        assert.ok(!/couldn.?t load|failed|error/i.test(k.bodyText()), `${role}: no error`)
        assert.equal(k.all('[role="alert"]').length, 0, `${role}: nothing alarming`)
        assert.equal(count(k, 'Approve'), 0, `${role}: no decision buttons`)
        assert.equal(k.all('h3').filter((h) => h.textContent === 'Secure Software Engineering').length, 0, `${role}: no cards`)
      }
      assert.equal(world.calls.decided.length + world.calls.bulk.length + roleChanges.calls.decided.length + roleChanges.calls.bulk.length, 0, `${role}: nothing sent by looking`)
      await k.unmount()
    }
  })

  it('shows nothing and asks nothing while the person is not known yet', async () => {
    const { k, world } = await mountQueue(null)
    assert.equal(world.calls.list.length, 0)
    assert.ok(!k.one('[data-testid="queue-not-for-you"]'), 'not told the queue is not for them before it is known who they are')
    assert.ok(!buttons(k).some((n) => n.startsWith('Approve')))
  })

  it('says it in plain words, once, to a person who may read the queue but not decide', async () => {
    const { k } = await mountQueue('executive')
    assert.equal(k.one('[data-testid="read-only-queue-note"]')?.textContent?.trim(), 'You can see the queue; only HR managers, HR executives and administrators decide.')
    assert.equal(k.all('[data-testid="read-only-queue-note"]').length, 1)
  })

  it('an owner who approves one request sends that decision and the number moves', async () => {
    const { k, world, reported } = await mountQueue('hr_manager')
    await k.click(k.withText('Approve')!)
    await k.tick(150)
    assert.deepEqual(world.calls.decided, ['approve:101'])
    assert.equal(reported[reported.length - 1], 2, 'the queue hands the new number of waiting requests on')
  })
})

describe('the note on a rejected request', () => {
  it('is on the sent-back card in full and called "Note": the row cannot say whether it is the reviewer\'s reason or the submitter\'s; a pending card keeps its quotation', async () => {
    const { k } = await mountQueue('hr_manager')
    assert.ok(!k.one('[data-testid="rejected-note"]'), 'no block on a pending card')
    assert.match(k.bodyText(), /“Needed for the Q1 hiring plan”/, 'the submitter\'s note is still shown as a quotation')

    await showStatus(k, 'rejected')
    const note = k.one('[data-testid="rejected-note"]')
    assert.ok(note, 'a rejected competency shows its note')
    assert.match(note!.textContent ?? '', /^Note/)
    assert.match(note!.textContent ?? '', /Level descriptions are missing for levels 4 and 5\./)
    assert.ok(!/Reason for rejection/.test(k.bodyText()), 'it does not claim to be the reviewer\'s reason')
  })

  it('is shown to a person who only reads the queue as well', async () => {
    const { k } = await mountQueue('auditor')
    await showStatus(k, 'rejected')
    assert.match(k.one('[data-testid="rejected-note"]')?.textContent ?? '', /Level descriptions are missing/)
  })
})

describe('the number of requests waiting', () => {
  it('is handed to the screen around the queue once it has loaded (the three waiting requests, the role-mapping review included)', async () => {
    const { reported } = await mountQueue('hr_manager')
    assert.deepEqual(reported, [3])
  })
})
