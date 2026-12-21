import assert from 'node:assert/strict'
import { afterEach, beforeEach, describe, it, mock } from 'node:test'
import { disposeAll } from '../scaffolds/dom-test-kit'
import { failure, mountWorld, type World } from '../automation/screen-kit'
import type { ApprovalItem } from './approvals'

/**
 * "My approvals": what a workflow has asked the signed-in person to decide. The server answers in the real shapes of `ApprovalInbox` (hp_erp, tests/Feature/Automation/
 * ApprovalInboxApiTest.php writes the same fields), so these tests only prove what the SCREEN does with them: it lists exactly what it is sent, sends the person's answer and
 * reason, takes an answered question off the page, and says in the server's own sentence why an answer did not go through.
 */

beforeEach(() => { mock.timers.enable({ apis: ['Date'], now: Date.parse('2026-12-19T06:00:00Z') }) })

const item = (over: Partial<ApprovalItem> = {}): ApprovalItem => ({
  key: 'wf:5',
  kind: 'workflow',
  id: 5,
  title: 'Approve the purchase',
  body: 'Hello Meena Iyer',
  workflow: { id: 20, name: 'Purchase approval' },
  run_id: 77,
  asked_at: { utc: '2026-12-19T05:30:00Z', label: 'Sat 19 Dec 2026, 11:00 AM (Asia/Kolkata)' },
  reminded: false,
  escalated: false,
  require_comment: false,
  about: 'Meena Iyer',
  can_answer: true,
  open_url: null,
  ...over,
})

const inbox = (items: ApprovalItem[], older_unavailable = false) => ({ items, total: items.length, zone: 'Asia/Kolkata', now: '2026-12-19T06:00:00Z', older_unavailable })

async function open(world: World) {
  const m = await mountWorld(world, '', '/platform-services/my-approvals')
  const { default: MyApprovalsPage } = await import('../../app/platform-services/my-approvals/page')
  await m.k.render(m.k.h(MyApprovalsPage, {}))
  for (let i = 0; i < 3; i += 1) await m.k.tick(30)

  return m
}

const cards = (m: Awaited<ReturnType<typeof open>>) => m.k.all('li[data-approval]')
const posts = (m: Awaited<ReturnType<typeof open>>) => m.calls.filter((c) => c.method === 'POST')
const gets = (m: Awaited<ReturnType<typeof open>>) => m.calls.filter((c) => c.method === 'GET' && c.path === '/automations/inbox')

/** Typing into a textarea: the kit's `setValue` is for inputs and selects only. */
async function type(m: Awaited<ReturnType<typeof open>>, el: Element, value: string) {
  Object.getOwnPropertyDescriptor(m.k.w.HTMLTextAreaElement.prototype, 'value')!.set!.call(el, value)
  await m.k.act(async () => { el.dispatchEvent(new m.k.w.Event('input', { bubbles: true })) })
}

describe('the My approvals page', () => {
  afterEach(async () => { await disposeAll(); mock.timers.reset() })

  it('names itself and lists each question with what it asks, where it came from, when and about whom, and the two answers', async () => {
    const m = await open({ answers: { 'GET /automations/inbox': inbox([item(), item({ key: 'wf:6', id: 6, title: 'Sign the offer', body: '', about: null })]) } })

    assert.deepEqual(m.k.all('h1').map((h) => h.textContent), ['My approvals'])
    assert.equal(gets(m).length, 1, 'one read of the inbox, nothing else is asked for')
    assert.equal(cards(m).length, 2)
    const first = cards(m)[0].textContent ?? ''
    assert.ok(first.includes('Approve the purchase') && first.includes('Hello Meena Iyer'))
    assert.ok(first.includes('From “Purchase approval”') && first.includes('asked Sat 19 Dec 2026, 11:00 AM (Asia/Kolkata)') && first.includes('about Meena Iyer'), 'the time is the server\'s label, in the organisation\'s zone')
    const second = cards(m)[1].textContent ?? ''
    assert.ok(second.includes('Sign the offer') && !second.includes('about '), 'no "about" when the run is not about a person')
    assert.ok(m.text().includes('2 requests are waiting for you'))
    assert.ok(m.button('Approve: Approve the purchase') && m.button('Reject: Approve the purchase'))
  })

  it('uses a short description that explains the two destinations without a wall of text', async () => {
    const m = await open({ answers: { 'GET /automations/inbox': inbox([]) } })

    assert.equal(m.k.one('header p')?.textContent, 'Workflow questions are answered here; older requests open in their own screens')
  })

  it('says plainly that nothing is waiting, and does not offer buttons that have nothing to act on', async () => {
    const m = await open({ answers: { 'GET /automations/inbox': inbox([]) } })

    assert.ok(m.text().includes('Nothing is waiting for you.'))
    assert.ok(!m.text().includes('0 requests are waiting for you'), 'the empty state should not repeat its count')
    assert.equal(cards(m).length, 0)
    assert.equal(m.buttonStarting('Approve'), null)
  })

  it('approving sends the answer, takes the question off the page and says what the server said', async () => {
    const m = await open({ answers: {
      'GET /automations/inbox': inbox([item(), item({ key: 'wf:6', id: 6, title: 'Sign the offer' })]),
      'POST /automations/approvals/5/decide': { id: 5, decision: 'approved', run_id: 77, message: 'Approved. The workflow carries on.' },
    } })

    await m.press(m.button('Approve: Approve the purchase'))

    assert.deepEqual(posts(m).map((c) => [c.path, c.body]), [['/automations/approvals/5/decide', { decision: 'approved' }]], 'no reason typed means no comment sent')
    assert.deepEqual(cards(m).map((c) => c.getAttribute('data-approval')), ['wf:6'], 'the answered question is gone, the other stays')
    assert.ok(m.text().includes('Approve the purchase: Approved. The workflow carries on.'))
    assert.ok(m.text().includes('1 request is waiting for you'))
  })

  it('rejecting sends the reason the person wrote, trimmed', async () => {
    const m = await open({ answers: {
      'GET /automations/inbox': inbox([item()]),
      'POST /automations/approvals/5/decide': { id: 5, decision: 'rejected', run_id: 77, message: 'Rejected. The workflow stops there.' },
    } })

    await type(m, m.k.one('textarea')!, '  The budget is closed.  ')
    await m.press(m.button('Reject: Approve the purchase'))

    assert.deepEqual(posts(m).map((c) => c.body), [{ decision: 'rejected', comment: 'The budget is closed.' }])
    assert.ok(m.text().includes('Rejected. The workflow stops there.'))
  })

  it('a rejection the workflow wants a reason for is not sent without one, and goes through once there is one', async () => {
    const m = await open({ answers: {
      'GET /automations/inbox': inbox([item({ require_comment: true })]),
      'POST /automations/approvals/5/decide': { id: 5, decision: 'rejected', run_id: 77, message: 'Rejected. The workflow stops there.' },
    } })
    assert.ok(m.text().includes('Reason (needed to reject)'), 'the label says so before the person tries')

    await m.press(m.button('Reject: Approve the purchase'))
    assert.equal(posts(m).length, 0, 'nothing is sent without the reason')
    assert.ok(m.text().includes('Say why, so the person who started this knows.'))

    await type(m, m.k.one('textarea')!, '    ')
    await m.press(m.button('Reject: Approve the purchase'))
    assert.equal(posts(m).length, 0, 'a reason made only of spaces is no reason')

    await type(m, m.k.one('textarea')!, 'Not this quarter.')
    await m.press(m.button('Reject: Approve the purchase'))
    assert.equal(posts(m).length, 1)
  })

  it('approving needs no reason even when rejecting would', async () => {
    const m = await open({ answers: {
      'GET /automations/inbox': inbox([item({ require_comment: true })]),
      'POST /automations/approvals/5/decide': { id: 5, decision: 'approved', run_id: 77, message: 'Approved. The workflow carries on.' },
    } })

    await m.press(m.button('Approve: Approve the purchase'))

    assert.equal(posts(m).length, 1)
  })

  it('a double press makes one answer: both buttons are disabled while the call is out', async () => {
    let release!: () => void
    const gate = new Promise<void>((resolve) => { release = resolve })
    const m = await open({ answers: {
      'GET /automations/inbox': inbox([item()]),
      'POST /automations/approvals/5/decide': async () => { await gate; return { id: 5, decision: 'approved', run_id: 77, message: 'Approved. The workflow carries on.' } },
    } })

    await m.press(m.button('Approve: Approve the purchase'), 5)
    assert.equal((m.button('Approve: Approve the purchase') as HTMLButtonElement).disabled, true)
    assert.equal((m.button('Reject: Approve the purchase') as HTMLButtonElement).disabled, true)
    await m.press(m.button('Approve: Approve the purchase'), 5)
    assert.equal(posts(m).length, 1, 'the second press reaches nothing')

    release()
    await m.k.tick(30)
    assert.equal(cards(m).length, 0)
  })

  it('somebody else answered first: the server\'s sentence is shown on the page and the list is read again', async () => {
    const m = await open({ answers: {
      'GET /automations/inbox': inbox([item()]),
      'POST /automations/approvals/5/decide': failure(409, 'Somebody has already decided this.'),
    } })

    await m.press(m.button('Approve: Approve the purchase'))

    assert.ok(m.text().includes('Approve the purchase: Somebody has already decided this.'))
    assert.equal(gets(m).length, 2, 'the inbox is read again, so a question that is not there stops being shown')
  })

  it('a question that is no longer the person\'s is "not found": said in the server\'s words, and the list is read again', async () => {
    const m = await open({ answers: {
      'GET /automations/inbox': inbox([item()]),
      'POST /automations/approvals/5/decide': failure(404, 'That request was not found.'),
    } })

    await m.press(m.button('Reject: Approve the purchase'))

    assert.ok(m.text().includes('That request was not found.'))
    assert.equal(gets(m).length, 2)
  })

  it('a refusal that says nothing about the question stays on that question and does not re-read the list', async () => {
    const m = await open({ answers: {
      'GET /automations/inbox': inbox([item()]),
      'POST /automations/approvals/5/decide': failure(403, 'Your role does not have access to this screen.'),
    } })

    await m.press(m.button('Approve: Approve the purchase'))

    assert.ok(cards(m)[0].textContent!.includes('Your role does not have access to this screen.'), 'the sentence is on the question it is about')
    assert.equal(cards(m).length, 1, 'the question stays: nothing was answered')
    assert.equal(gets(m).length, 1)
  })

  it('a person without the right to open the page is told so in the server\'s words, not shown "nothing is waiting"', async () => {
    const m = await open({ answers: { 'GET /automations/inbox': failure(403, 'Your role does not have access to this screen.') } })

    assert.ok(m.text().includes('Your role does not have access to this screen.'))
    assert.ok(!m.text().includes('Nothing is waiting for you.'), 'a refusal is not an empty list')
  })

  it('a dropped connection says what to do, not the browser\'s words', async () => {
    const m = await open({ answers: { 'GET /automations/inbox': () => { throw new TypeError('Failed to fetch') } } })

    assert.ok(m.text().includes('Your approvals could not be loaded. Check your connection and try again.'))
    assert.ok(!m.text().includes('Failed to fetch'))
  })

  it('an item that belongs to an older part of the product is LISTED with a link to where it is decided, and has no answer buttons', async () => {
    const leave = item({ key: 'leave:12', kind: 'leave', id: 12, title: 'Leave request: Meena Iyer, 22 to 24 Dec 2026 (casual leave)', body: '', workflow: { id: null, name: 'Leave approval' }, run_id: null, can_answer: false, open_url: '/module/hrms/leave-management/leave-requests' })
    const m = await open({ answers: { 'GET /automations/inbox': inbox([item(), leave]) } })

    assert.equal(cards(m).length, 2)
    const card = cards(m)[1]
    assert.ok((card.textContent ?? '').includes('Leave request: Meena Iyer, 22 to 24 Dec 2026 (casual leave)'))
    assert.equal(card.querySelector('textarea'), null, 'no reason box: it is not decided here')
    assert.equal(m.button('Approve: Leave request: Meena Iyer, 22 to 24 Dec 2026 (casual leave)'), null, 'no Approve')
    assert.equal(m.button('Reject: Leave request: Meena Iyer, 22 to 24 Dec 2026 (casual leave)'), null, 'no Reject')
    const link = card.querySelector('a[href]') as HTMLAnchorElement | null
    assert.ok(link, 'a link to where it is decided')
    assert.equal(link!.getAttribute('href'), '/module/hrms/leave-management/leave-requests')
    assert.equal(link!.textContent, 'Open to decide')
    assert.ok((card.textContent ?? '').includes('Leave approval') && !(card.textContent ?? '').includes('From “Leave approval”'), 'the kind of request is named; "From" is for a workflow, which is what it would name')
    assert.ok(m.button('Approve: Approve the purchase'), 'the workflow question next to it still has its buttons')
    assert.equal(posts(m).length, 0)
  })

  it('an item with no screen to send the person to says so instead of drawing a dead link', async () => {
    const m = await open({ answers: { 'GET /automations/inbox': inbox([item({ key: 'point:33', kind: 'approval', id: 33, title: 'Transfer #9', can_answer: false, open_url: null })]) } })

    const card = cards(m)[0]
    assert.equal(card.querySelector('a[href]'), null, 'no link when there is nowhere to go')
    assert.ok((card.textContent ?? '').includes('This is decided on the screen where it was raised.'))
    assert.equal(card.querySelector('button'), null)
  })

  it('two items of different kinds with the same number are two items, and answering one leaves the other', async () => {
    const same = item({ key: 'point:5', kind: 'approval', id: 5, title: 'Offer for Ravi Shah', can_answer: false, open_url: '/module/talent-management/offers' })
    const m = await open({ answers: {
      'GET /automations/inbox': inbox([item(), same]),
      'POST /automations/approvals/5/decide': { id: 5, decision: 'approved', run_id: 77, message: 'Approved. The workflow carries on.' },
    } })

    await m.press(m.button('Approve: Approve the purchase'))

    assert.deepEqual(cards(m).map((c) => c.getAttribute('data-approval')), ['point:5'], 'only the workflow question left; the older item with the same number stays')
  })

  it('says so when the older requests could not be listed, so a partial list never looks complete, and says nothing when they could', async () => {
    const partial = await open({ answers: { 'GET /automations/inbox': inbox([item()], true) } })
    assert.ok(partial.text().includes('Older requests (leave, offers and similar) could not be listed just now'), 'the person is told the list may be missing some')
    assert.equal(cards(partial).length, 1, 'what could be read is still shown')
    assert.ok(partial.button('Approve: Approve the purchase'), 'and can still be answered')
    await disposeAll()

    const whole = await open({ answers: { 'GET /automations/inbox': inbox([item()], false) } })
    assert.ok(!whole.text().includes('could not be listed just now'))
  })

  it('does not say "Nothing is waiting for you" when the older requests are the part that failed: it says only what is known', async () => {
    const m = await open({ answers: { 'GET /automations/inbox': inbox([], true) } })

    assert.ok(m.text().includes('No workflow question is waiting for you.'))
    assert.ok(!m.text().includes('Nothing is waiting for you.'), '"nothing" would be a claim about the part that could not be read')
    assert.ok(m.text().includes('could not be listed just now'))
  })

  it('shows that a reminder was sent or that the question was passed up, in words', async () => {
    const m = await open({ answers: { 'GET /automations/inbox': inbox([item({ reminded: true, escalated: true })]) } })

    assert.ok(m.text().includes('Reminder sent') && m.text().includes('Passed up'))
  })
})
