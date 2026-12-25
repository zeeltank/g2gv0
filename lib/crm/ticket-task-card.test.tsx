import assert from 'node:assert/strict'
import { afterEach, describe, it } from 'node:test'
import { disposeAll } from '../scaffolds/dom-test-kit'
import { screenKit, type Call } from '../leads/screen-kit'

/**
 * The task card of a support ticket's page (chain effort W6): the task that stands for the ticket in My Tasks, a way to open it, and the pick-up of a ticket nobody holds. The REAL card, the real
 * service clients and the real ticket page in the fake browser; only the network is replaced.
 *
 * What must hold: a task is shown with its status, priority, due date and who has it, and "Open task" goes to My Tasks opened on it (`?task=<id>`); a task this person may not open is shown as
 * text and has no link; a ticket nobody holds offers "Pick up this ticket", which is the existing claim and nothing else; a refused pick-up says why and reads the card again; and the card draws NOTHING
 * while linked tasks are off, on any error, on the default answer of a test server, and for a ticket with neither a task nor a pick-up.
 */

const MY_TASKS = '/module/task-management/my-tasks'

const task = (over: Record<string, unknown> = {}) => ({ id: 31, title: '[TT-9] Cannot log in', status: 'IN-PROGRESS', priority: 'High', due: '2026-12-29', assignee: 'Asha Rao', canOpen: true, ...over })
const answer = (over: Record<string, unknown> = {}) => ({ status: 1, message: 'Ticket task.', data: { enabled: true, task: task(), canPickUp: false, ...over } })

interface Options {
  /** What `GET /crm/tickets/9/task` answers: a body, or a function of the call (to answer the 2nd read differently). */
  card?: object | ((call: Call, nth: number) => unknown)
  claim?: unknown
  props?: Record<string, unknown>
}

async function open(options: Options = {}) {
  let reads = 0
  const screen = await screenKit({
    pathname: '/module/crm/support/tickets/9',
    respond: (call) => {
      if (call.method === 'GET' && call.path.endsWith('/crm/tickets/9/task')) {
        reads += 1
        return typeof options.card === 'function' ? (options.card as (c: Call, n: number) => unknown)(call, reads) : options.card ?? answer()
      }
      if (call.method === 'POST' && call.path.endsWith('/task-management/support-queue/9/claim')) return options.claim ?? { status: 1, message: 'Ticket picked up. It is now in your tasks.', data: { task_id: '31', ticket_id: '9' } }
      return undefined
    },
  })
  const { getLaravelContext } = await import('../../lib/laravel-context')
  const { TicketTaskCard } = await import('../../components/domain/crm/ticket-task-card')
  const picked: string[] = []
  const element = (extra: Record<string, unknown> = {}) => screen.k.h(TicketTaskCard, { context: getLaravelContext(), ticketId: '9', myTasksBase: MY_TASKS, onPickedUp: (m: string) => picked.push(m), ...options.props, ...extra } as never)
  await screen.mount(element(), 60)
  const card = () => screen.k.one('[data-ticket-task-card]')
  const link = () => screen.k.one('a[data-task-open]') as HTMLAnchorElement | null
  const pickUp = () => screen.k.all('button').find((b) => b.textContent?.trim() === 'Pick up this ticket') as HTMLButtonElement | undefined
  const reads_ = () => screen.calls.filter((c) => c.method === 'GET' && c.path.endsWith('/crm/tickets/9/task'))
  return { ...screen, card, link, pickUp, picked, reads: reads_, remount: async (extra: Record<string, unknown>) => { await screen.mount(element(extra), 60) } }
}

describe('the task card of a ticket', () => {
  afterEach(async () => { await disposeAll() })

  it('shows the ticket\'s task with its status in words, priority, due date and who has it, and opens it in My Tasks on that task', async () => {
    const s = await open()
    const text = s.card()!.textContent!
    assert.ok(text.includes('[TT-9] Cannot log in'))
    assert.ok(text.includes('Status: In progress'), 'IN-PROGRESS is said as words')
    assert.ok(text.includes('Priority: High'))
    assert.ok(/Due \d{1,2} Dec 2026/.test(text), `the due date is a date: ${text}`)
    assert.ok(text.includes('With Asha Rao'))
    assert.equal(s.link()!.textContent, 'Open task')
    assert.equal(s.link()!.getAttribute('href'), `${MY_TASKS}?task=31`)
    assert.equal(s.pickUp(), undefined, 'a ticket somebody holds is not offered for pick-up')
    assert.equal(s.k.one('[data-task-readonly]'), null)
    s.restore()
  })

  it('shows a task this person may not open as text, with no link and no way to open it', async () => {
    const s = await open({ card: answer({ task: task({ canOpen: false }) }) })
    assert.equal(s.link(), null)
    assert.ok(s.k.one('[data-task-readonly]')!.textContent!.includes('You cannot open this task: it is in Asha Rao’s My Tasks.'))
    assert.ok(s.card()!.textContent!.includes('[TT-9] Cannot log in'), 'but the ticket still tells that the task exists')
    s.restore()
  })

  it('says it is in My Tasks, without a link, for a person who has no My Tasks screen (the sidebar answers the dashboard)', async () => {
    const s = await open({ props: { myTasksBase: '/dashboard' } })
    assert.equal(s.link(), null)
    assert.ok(s.card()!.textContent!.includes('It is in My Tasks.'))
    s.restore()
  })

  it('leaves out what the task has not got: no priority, no date, nobody', async () => {
    const s = await open({ card: answer({ task: task({ priority: null, due: null, assignee: null, status: 'PENDING' }) }) })
    assert.ok(s.card()!.textContent!.includes('Status: Pending · Nobody holds it'))
    assert.ok(!s.card()!.textContent!.includes('Priority'))
    assert.ok(!s.card()!.textContent!.includes('Due'))
    s.restore()
  })
})

describe('the pick-up of a ticket nobody holds', () => {
  afterEach(async () => { await disposeAll() })

  it('offers "Pick up this ticket" for a ticket that can be picked up, and the press is the existing claim (no person is named), then reads the card again and tells the page', async () => {
    const s = await open({ card: (_call, nth) => (nth === 1 ? answer({ task: null, canPickUp: true }) : answer({ canPickUp: false })) })
    assert.ok(s.pickUp(), 'the button is there')
    assert.ok(s.card()!.textContent!.includes('Nobody has this ticket yet.'))
    assert.equal(s.link(), null, 'no task yet')

    await s.k.click(s.pickUp()!)
    await s.k.tick(60)

    const claims = s.calls.filter((c) => c.method === 'POST' && c.path.endsWith('/task-management/support-queue/9/claim'))
    assert.equal(claims.length, 1)
    assert.ok(!JSON.stringify(claims[0].body).includes('assign'), 'the claim names nobody: the server makes the caller the assignee')
    assert.ok(s.card()!.textContent!.includes('Ticket picked up. It is now in your tasks.'), 'the server\'s own sentence is shown')
    assert.deepEqual(s.picked, ['Ticket picked up. It is now in your tasks.'], 'the page is told, so it reads the ticket again')
    assert.equal(s.reads().length, 2, 'the card read the task again')
    assert.equal(s.pickUp(), undefined, 'no longer offered')
    assert.equal(s.link()!.getAttribute('href'), `${MY_TASKS}?task=31`, 'and the new task can be opened')
    s.restore()
  })

  it('says why a pick-up was refused (somebody was first, the ticket is gone, the switch is off) and reads the card again when the ticket changed', async () => {
    const cases: Array<[number, string, boolean]> = [
      [409, 'This ticket has already been picked up by someone else, or it is closed.', true],
      [404, 'This ticket is no longer available.', true],
      [503, 'Picking up tickets is not switched on yet.', false],
      [403, 'You are not allowed to pick up tickets.', false],
    ]
    for (const [status, words, rereads] of cases) {
      const s = await open({ card: answer({ task: null, canPickUp: true }), claim: { __status: status, status: 0, message: 'server words' } })
      await s.k.click(s.pickUp()!)
      await s.k.tick(60)
      const alert = s.k.one('[role="alert"]')
      assert.ok(alert, `${status}: the refusal is announced`)
      assert.equal(alert!.textContent, words)
      assert.equal(s.picked.length, 0, `${status}: the page is not told of a pick-up that did not happen`)
      assert.equal(s.reads().length, rereads ? 2 : 1, `${status}: ${rereads ? 'the card is read again' : 'nothing changed, so it is not'}`)
      s.restore()
      await disposeAll()
    }
  })

  it('does not send two claims for a double press', async () => {
    const s = await open({ card: answer({ task: null, canPickUp: true }) })
    const button = s.pickUp()!
    await s.k.act(async () => { button.click(); button.click() })
    await s.k.tick(60)
    assert.equal(s.calls.filter((c) => c.method === 'POST' && c.path.endsWith('/claim')).length, 1)
    s.restore()
  })
})

describe('when the card says nothing', () => {
  afterEach(async () => { await disposeAll() })

  it('draws nothing while linked tasks are off, on a failed read, on the default answer of a server that knows nothing, and for a ticket with neither a task nor a pick-up', async () => {
    const answers: Array<[string, unknown]> = [
      ['linked tasks off', { status: 1, message: 'Ticket task.', data: { enabled: false, task: null, canPickUp: false } }],
      ['off, even with a stale task in the answer', { status: 1, message: 'Ticket task.', data: { enabled: false, task: task(), canPickUp: true } }],
      ['a server error', { __status: 500, status: 0, message: 'The server is busy.' }],
      ['not found', { __status: 404, status: 0, message: 'Ticket not found.' }],
      ['no right', { __status: 403, status: 0, message: 'Your role does not have access to this screen.' }],
      ['the default answer', { status: 1, message: 'ok', data: [] }],
      ['no data at all', { status: 1, message: 'ok' }],
      ['an answer of the wrong shape', { status: 1, message: 'ok', data: 'yes' }],
      ['nothing to show or to do', { status: 1, message: 'Ticket task.', data: { enabled: true, task: null, canPickUp: false } }],
      ['a task with no id', { status: 1, message: 'Ticket task.', data: { enabled: true, task: { title: 'x' }, canPickUp: false } }],
    ]
    for (const [name, body] of answers) {
      const s = await open({ card: body as object })
      assert.equal(s.card(), null, `${name}: no card`)
      assert.equal(s.k.bodyText().includes('Task'), false, `${name}: not a word of it`)
      s.restore()
      await disposeAll()
    }
  })

  it('hides a card that was showing when the next read fails: an error is nothing to show, not the last answer kept', async () => {
    const s = await open({ card: (_call, nth) => (nth === 1 ? answer() : { __status: 500, status: 0, message: 'The server is busy.' }), props: { refreshKey: 'a' } })
    assert.ok(s.card(), 'the first read drew the card')
    await s.remount({ refreshKey: 'b' })
    assert.equal(s.card(), null, 'the second read failed: no card')
    s.restore()
  })

  it('reads again when the ticket changed under it (a new key), and not otherwise', async () => {
    const s = await open({ props: { refreshKey: '|Open' } })
    assert.equal(s.reads().length, 1)
    await s.remount({ refreshKey: '|Open' })
    assert.equal(s.reads().length, 1, 'the same key: no new read')
    await s.remount({ refreshKey: '9|Open' })
    assert.equal(s.reads().length, 2, 'the ticket was assigned: the card reads again')
    s.restore()
  })
})

describe('the ticket page', () => {
  afterEach(async () => { await disposeAll() })

  async function page(card: unknown) {
    const screen = await screenKit({
      pathname: '/module/crm/support/tickets/9',
      respond: (call) => (call.method === 'GET' && call.path.endsWith('/crm/tickets/9/task') ? card : undefined),
    })
    // The sidebar of a person who has Support and My Tasks: the card links to the route the sidebar resolves.
    const leaf = (id: number, label: string, access_link: string, parent_id: number) => ({ id, label, icon: null, access_link, page_type: 'page', sort_order: id, parent_id, children: [] })
    screen.k.w.sessionStorage.setItem('gtg-sidebar-cache-v3:1:16', JSON.stringify({
      status_code: 200, message: 'ok',
      data: [
        { id: 199, label: 'Sales & Marketing', icon: null, access_link: '/module/crm', page_type: null, sort_order: 1, parent_id: null, children: [leaf(465, 'Tickets', '/module/crm/support/tickets', 199)] },
        { id: 210, label: 'Task Management', icon: null, access_link: '/module/task-management', page_type: null, sort_order: 2, parent_id: null, children: [leaf(211, 'My Tasks', MY_TASKS, 210)] },
      ],
    }))
    const { TicketDetailPage } = await import('../../components/domain/crm/ticket-detail-page')
    const ticket = {
      id: '9', ticketNo: 'TT-9', title: 'Cannot log in', organizationId: null, organizationName: null, contactId: null, contactName: null, productId: null, productName: null, assetId: null, assetName: null,
      serviceContractId: null, serviceContractNo: null, status: 'Open', priority: 'High', severity: null, category: null, description: null, solution: null, hours: null, days: null, assignedTo: '2', createdAt: null, updatedAt: null,
      firstResponseAt: null, slaDueAt: null, slaStatus: 'no_policy', slaResponseHours: null, slaEscalatedAt: null,
    }
    await screen.mount(screen.k.h(TicketDetailPage, { ticket, onSaved: () => undefined, onBack: () => undefined, ticketStatuses: [], ticketPriorities: [] } as never), 80)
    return screen
  }

  it('draws the card in the Details tab with the link the sidebar resolves, and in no other tab', async () => {
    const s = await page(answer())
    const card = () => s.k.one('[data-ticket-task-card]')
    assert.ok(card(), 'the card is on the Details tab')
    assert.equal((s.k.one('a[data-task-open]') as HTMLAnchorElement).getAttribute('href'), `${MY_TASKS}?task=31`)
    const comments = s.k.all('button').find((b) => b.textContent?.trim() === 'Comments') as HTMLButtonElement
    await s.k.click(comments)
    await s.k.tick(30)
    assert.equal(card(), null, 'not on the Comments tab')
    s.restore()
  })

  it('reads the task of THIS ticket once when the page opens', async () => {
    const s = await page(answer())
    assert.equal(s.calls.filter((c) => c.path.endsWith('/crm/tickets/9/task')).length, 1)
    s.restore()
  })

  it('is the page it was when the server has no card to show', async () => {
    const s = await page({ status: 1, message: 'Ticket task.', data: { enabled: false, task: null, canPickUp: false } })
    assert.equal(s.k.one('[data-ticket-task-card]'), null)
    assert.ok(s.k.bodyText().includes('Ticket Details'))
    s.restore()
  })
})
