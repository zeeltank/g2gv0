import assert from 'node:assert/strict'
import { afterEach, describe, it } from 'node:test'
import { disposeAll } from '../scaffolds/dom-test-kit'
import { absent, says } from '../agent/assertions'
import { axeViolations } from '../agent/a11y'
import { item, ticket, ticketOption } from './fixtures'
import { fakeParts } from './parts-kit'
import { helpers, LOOK_ONLY, ok, projectsServer, refusal, said, screenKit, type World } from './screen-kit'

/**
 * The Tickets tab of a Support Project: the linked tickets, "Link ticket" (the customer's own first), "New ticket" (the product's own form), unlinking, and what is said when there is nothing, nothing
 * allowed, or something wrong. The real page, tab and popover over a fake server; the ticket form and the task panel are stand-ins that record what they were given.
 */

const TICKETS = () => [
  ticket({ id: '41', ticket_no: 'TKT-0041', title: 'Branch switch says the delegate record is inconsistent', status: 'Open', owner: { id: '31', name: 'Amit Rao' }, has_task: true, task_id: '501' }),
  ticket({ id: '42', ticket_no: 'TKT-0042', title: 'Placeholder e-mails need real values', status: 'Open', owner: null, has_task: false, task_id: null }),
]

const opened: Array<Awaited<ReturnType<typeof screenKit>>> = []

async function openTickets(world: World = {}, kitOptions: Parameters<typeof screenKit>[0] = {}) {
  await disposeAll()
  for (const earlier of opened.splice(0)) earlier.restore()
  const screen = await screenKit({
    respond: projectsServer({ projects: [item({ id: '21' })], tickets: { '21': TICKETS() }, ticketOptions: [], ...world }),
    pathname: '/module/crm/support/projects/21',
    search: 'tab=tickets',
    ...kitOptions,
  })
  opened.push(screen)
  const { parts, seen } = fakeParts()
  const { SupportProjectDetailView } = await import('../../components/domain/support-projects/support-project-detail-view')
  await screen.mount(screen.k.h(SupportProjectDetailView, { projectId: '21', parts }), 100)
  return { ...screen, ...helpers(screen.k), seen }
}

type Tab = Awaited<ReturnType<typeof openTickets>>

afterEach(async () => {
  await disposeAll()
  for (const screen of opened.splice(0)) screen.restore()
})

const ticketReads = (t: Tab) => t.to('GET', '/support-projects/21/tickets')
const table = (t: Tab) => t.k.one('table[aria-label="Linked tickets"]')!
const rows = (t: Tab) => t.k.all('table[aria-label="Linked tickets"] tbody tr')
const cells = (row: Element) => Array.from(row.querySelectorAll('td')).map((td) => said(td))
const searchBox = (t: Tab) => t.k.one('input[aria-label="Search tickets by number or title"]') as HTMLInputElement | null

describe('the linked tickets', () => {
  it('lists each ticket with its number, its title as a link to the ticket, its status, its owner, and whether it has a task', async () => {
    const t = await openTickets()
    assert.deepEqual(t.k.all('thead th').map((th) => th.textContent), ['Ticket', 'Status', 'Owner', 'Task', 'Unlink'])
    const [first, second] = rows(t).map(cells)
    assert.deepEqual(first, ['TKT-0041 Branch switch says the delegate record is inconsistent', 'Open', 'Amit Rao', 'Has a task', ''])
    assert.deepEqual(second, ['TKT-0042 Placeholder e-mails need real values', 'Open', 'No owner yet', 'No task yet', ''])
    assert.equal(t.k.all('tbody a')[0].getAttribute('href'), '/module/crm/support/tickets/41')
    says(t.text(), 'Linked tickets')
    says(t.text(), '2 tickets')
  })

  it('opens the product\'s task panel for a ticket that has a task', async () => {
    const t = await openTickets()
    const open = t.button('Has a task')!
    assert.equal(open.getAttribute('data-task-open'), '501')
    await t.press(open, 20)
    assert.equal(t.k.one('[data-task-drawer]')!.getAttribute('data-task-drawer'), '501')
  })

  it('shows a ticket the viewer may not read as "Support ticket", with no number and no link, but still its state', async () => {
    const t = await openTickets({ tickets: { '21': [ticket({ id: '43', ticket_no: null, title: null, redacted: true, organization: null, status: 'Open' })] } })
    assert.deepEqual(cells(rows(t)[0]).slice(0, 2), ['— Support ticket', 'Open'])
    assert.equal(rows(t)[0].querySelectorAll('a').length, 0, 'nothing to open')
  })

  it('says once, plainly, when linked tasks are off, that a ticket gets a bar when someone owns it and they are turned on, and says nothing when they are on', async () => {
    const off = await openTickets({ answers: { 'GET /support-projects/21/tickets': () => ok({ tickets: TICKETS(), viewer: { can_read_ticket_text: true }, task_links_enabled: false }) } })
    const note = 'A ticket appears here as a row. It gets a bar on the timeline once someone owns it and linked tasks are turned on for your organisation.'
    says(off.text(), note)
    assert.equal(off.text().split(note).length - 1, 1, 'said once')
    const on = await openTickets()
    assert.ok(!/linked tasks are turned on/.test(on.text()))
  })

  it('says one ticket in the singular', async () => {
    const t = await openTickets({ tickets: { '21': [TICKETS()[0]] } })
    says(t.text(), '1 ticket')
    assert.ok(!/1 tickets/.test(t.text()))
  })

  it('stands in no accessibility rule that markup alone can decide', async () => {
    const t = await openTickets()
    assert.deepEqual(await axeViolations(t.k.w.document.body), [])
  })
})

describe('nothing linked, slow, and broken', () => {
  it('teaches the next step when no ticket is linked, naming the customer, with the two buttons that do it', async () => {
    const t = await openTickets({ tickets: { '21': [] } })
    says(t.text(), 'No tickets linked yet')
    says(t.text(), 'Link a ticket that belongs to Organisation A, or raise a new one from here. Linked tickets show on the timeline.')
    assert.equal(t.buttons('Link ticket').length, 1)
    assert.equal(t.buttons('New ticket').length, 1)
    assert.equal(t.k.all('table').length, 0)
  })

  it('shows a skeleton while loading', async () => {
    let release: () => void = () => undefined
    const t = await openTickets({ answers: { 'GET /support-projects/21/tickets': () => new Promise((resolve) => { release = () => resolve(ok({ tickets: TICKETS(), task_links_enabled: true })) }) } })
    says(t.k.all('[role="status"]').map((s) => s.textContent).join(' '), 'Loading the tickets')
    assert.ok(t.k.all('.animate-pulse').length >= 3)
    await t.k.act(async () => { release() })
    await t.k.tick(60)
    assert.equal(rows(t).length, 2)
  })

  it('says what went wrong in the server\'s words, and Retry asks again', async () => {
    let calls = 0
    const t = await openTickets({ answers: { 'GET /support-projects/21/tickets': () => { calls += 1; return calls === 1 ? refusal(500, 'The tickets are being rebuilt.') : ok({ tickets: TICKETS(), task_links_enabled: true }) } } })
    says(t.alertText(), 'The tickets are being rebuilt.')
    await t.press(t.button('Retry'), 80)
    assert.equal(rows(t).length, 2)
  })

  it('says to check the connection when the server cannot be reached', async () => {
    const t = await openTickets({ answers: { 'GET /support-projects/21/tickets': () => { throw new TypeError('Failed to fetch') } } })
    says(t.alertText(), 'We could not reach the server. Check your connection, then try again.')
  })
})

describe('Link ticket: the customer\'s own tickets first', () => {
  const OPTIONS = () => [
    ticketOption({ id: '50', ticket_no: 'TKT-0050', title: 'Other customer, newest', organization: { id: '15', name: 'Organisation B' }, same_customer: false }),
    ticketOption({ id: '43', ticket_no: 'TKT-0043', title: 'Reporting lines do not show after import', status: 'Open', same_customer: true }),
    ticketOption({ id: '44', ticket_no: 'TKT-0044', title: 'Already with another project', same_customer: true, linked_project: { id: '30', name: 'Payroll set-up' } }),
  ]

  async function openPicker(world: World = {}) {
    const t = await openTickets({ ticketOptions: OPTIONS(), ...world })
    await t.press(t.button('Link ticket'), 80)
    return t
  }
  const entries = (t: Tab) => t.k.all('[role="dialog"] li button').map((b) => said(b))

  it('opens under the button, asks for the tickets this project may take, and lists the customer\'s own under its name, then the others', async () => {
    const t = await openPicker()
    const asked = t.to('GET', '/support-projects/ticket-options')
    assert.equal(asked.length, 1)
    assert.equal(asked[0].query.get('project_id'), '21')
    const dialog = t.k.all('[role="dialog"]').find((d) => d.querySelector('li'))!
    assert.deepEqual(Array.from(dialog.querySelectorAll('h3')).map((h) => h.textContent), ['Organisation A\'s tickets', 'Other tickets'])
    assert.deepEqual(entries(t), [
      'TKT-0043 Reporting lines do not show after import Open · Organisation A',
      'TKT-0044 Already with another project Already in Payroll set-up',
      'TKT-0050 Other customer, newest Open · Organisation B',
    ])
  })

  it('draws a ticket that is already in another project disabled, and says where it is', async () => {
    const t = await openPicker()
    const taken = t.k.all('[role="dialog"] li button').find((b) => b.textContent!.includes('TKT-0044'))!
    assert.ok(taken.hasAttribute('disabled'))
    assert.ok(!t.k.all('[role="dialog"] li button').find((b) => b.textContent!.includes('TKT-0043'))!.hasAttribute('disabled'))
  })

  it('narrows by what is typed, after a pause, by asking the server', async () => {
    const t = await openPicker()
    await t.setValue(searchBox(t)!, 'Rep')
    await t.setValue(searchBox(t)!, 'Reporting')
    assert.equal(t.to('GET', '/support-projects/ticket-options').length, 1, 'nothing asked while typing')
    await t.k.tick(450)
    const asked = t.to('GET', '/support-projects/ticket-options')
    assert.equal(asked.length, 2)
    assert.equal(asked[1].query.get('search'), 'Reporting')
    assert.deepEqual(entries(t).length, 1)
  })

  it('links the chosen ticket with one press: sends its id, closes, says so by number, and reads the tickets and the header again', async () => {
    const t = await openPicker()
    const choose = t.k.all('[role="dialog"] li button').find((b) => b.textContent!.includes('TKT-0043'))!
    await t.press(choose, 80)
    const posts = t.to('POST', '/support-projects/21/tickets')
    assert.equal(posts.length, 1)
    assert.equal(posts[0].body!.ticket_id, '43')
    absent(searchBox(t), 'the panel closed')
    says(t.k.one('[role="status"]')!.textContent, 'Ticket TKT-0043 is linked to this project.')
    assert.equal(ticketReads(t).length, 2)
    assert.equal(t.to('GET', '/support-projects/21').length, 2)
  })

  it('says the server\'s own sentence inside the panel when the ticket cannot be linked, and leaves the panel open to choose another', async () => {
    const t = await openPicker({ answers: { 'POST /support-projects/21/tickets': () => refusal(422, 'That ticket belongs to a different organisation than this project.') } })
    await t.press(t.k.all('[role="dialog"] li button').find((b) => b.textContent!.includes('TKT-0043'))!, 80)
    const panel = t.k.all('[role="dialog"]').find((d) => d.querySelector('li'))!
    says(panel.querySelector('[role="alert"]')!.textContent, 'That ticket belongs to a different organisation than this project.')
    assert.ok(searchBox(t), 'still open')
    assert.ok(!t.k.all('[role="dialog"] li button').some((b) => b.hasAttribute('disabled') && b.textContent!.includes('TKT-0043')), 'and the ticket can be pressed again')
  })

  it('says what to do when there is no ticket to link, differently for a search that found nothing', async () => {
    const t = await openPicker({ ticketOptions: [] })
    says(t.text(), 'No ticket is free to link. Raise one with New ticket and it will be here.')
    await t.setValue(searchBox(t)!, 'zzz')
    await t.k.tick(450)
    says(t.text(), 'No ticket matches that.')
  })

  it('says what went wrong while loading the list, with Retry', async () => {
    let calls = 0
    const t = await openPicker({ answers: { 'GET /support-projects/ticket-options': () => { calls += 1; return calls === 1 ? refusal(500, 'The ticket list is not available.') : ok({ tickets: OPTIONS(), capped: false }) } } })
    const panel = t.k.all('[role="dialog"]').find((d) => d.querySelector('input'))!
    says(panel.textContent, 'The ticket list is not available.')
    await t.press(t.button('Retry', panel), 80)
    assert.equal(entries(t).length, 3)
  })

  it('says when the list was cut at fifty, so a short list never reads as all the tickets there are', async () => {
    const t = await openPicker({ answers: { 'GET /support-projects/ticket-options': () => ok({ tickets: OPTIONS(), capped: true }) } })
    says(t.text(), 'Showing the first 3. Type a number or a word to narrow it down.')
  })

  it('labels the search box, and gives each group a name a screen reader can use', async () => {
    const t = await openPicker()
    assert.ok(searchBox(t))
    assert.ok(t.k.all('[role="dialog"] section[aria-label]').length >= 2)
  })
})

describe('Unlink', () => {
  const confirmButton = (t: Tab, name: string) => t.k.all('[role="alertdialog"] button').find((b) => b.textContent?.trim() === name)!

  it('asks first, in words that say the ticket stays where it is, and does nothing when the answer is no', async () => {
    const t = await openTickets()
    await t.press(t.button('Unlink TKT-0041'), 40)
    const ask = t.k.one('[role="alertdialog"]')!
    says(ask.textContent, 'Unlink TKT-0041?')
    says(ask.textContent, 'The ticket stays where it is. It only leaves this project')
    await t.press(confirmButton(t, 'Cancel'), 40)
    assert.equal(t.to('DELETE', '/support-projects/21/tickets/41').length, 0)
    assert.equal(rows(t).length, 2)
  })

  it('unlinks on yes, says so by number, and reads the tickets and the header again', async () => {
    const t = await openTickets()
    await t.press(t.button('Unlink TKT-0041'), 40)
    await t.press(confirmButton(t, 'Unlink ticket'), 80)
    assert.equal(t.to('DELETE', '/support-projects/21/tickets/41').length, 1)
    says(t.k.one('[role="status"]')!.textContent, 'TKT-0041 is no longer linked to this project.')
    assert.equal(ticketReads(t).length, 2)
    assert.equal(t.to('GET', '/support-projects/21').length, 2)
  })

  it('says the server\'s sentence when it cannot be unlinked', async () => {
    const t = await openTickets({ answers: { 'DELETE /support-projects/21/tickets/41': () => refusal(403, 'You cannot unlink tickets from this project.') } })
    await t.press(t.button('Unlink TKT-0041'), 40)
    await t.press(confirmButton(t, 'Unlink ticket'), 80)
    says(t.alertText(), 'You cannot unlink tickets from this project.')
  })

  it('names each unlink button after its ticket, and keeps it at least 32 px square', async () => {
    const t = await openTickets()
    assert.ok(t.button('Unlink TKT-0041') && t.button('Unlink TKT-0042'))
    assert.match(t.button('Unlink TKT-0041')!.className, /\bsize-8\b/)
  })
})

describe('New ticket: the product\'s own form', () => {
  it('opens the form with this customer\'s organisation already chosen, and not before', async () => {
    const t = await openTickets()
    absent(t.k.one('[data-ticket-form]'), 'closed until asked')
    await t.press(t.button('New ticket'), 40)
    assert.equal(t.k.one('[data-ticket-form]')!.getAttribute('data-ticket-form'), '14')
  })

  it('links the new ticket by itself when the form hands it back, and says both things', async () => {
    const t = await openTickets()
    await t.press(t.button('New ticket'), 40)
    await t.press(t.button('Save the ticket'), 80)
    const posts = t.to('POST', '/support-projects/21/tickets')
    assert.equal(posts.length, 1)
    assert.equal(posts[0].body!.ticket_id, '90')
    says(t.k.one('[role="status"]')!.textContent, 'Ticket created successfully. It is linked to this project.')
    assert.equal(ticketReads(t).length, 2)
  })

  it('opens the picker when the form does not say which ticket it made, so the person is one press from done', async () => {
    const t = await openTickets({ ticketOptions: [ticketOption({ id: '91', ticket_no: 'TKT-0091', title: 'Just raised', same_customer: true })] })
    await t.press(t.button('New ticket'), 40)
    await t.press(t.button('Save the ticket, no number handed back'), 100)
    assert.equal(t.to('POST', '/support-projects/21/tickets').length, 0, 'nothing is guessed')
    says(t.k.one('[role="status"]')!.textContent, 'Ticket created successfully. Choose it in Link ticket to add it to this project.')
    assert.ok(searchBox(t), 'the picker is open')
    assert.ok(t.k.all('[role="dialog"] li button').some((b) => b.textContent!.includes('TKT-0091')), 'with the customer\'s own tickets first')
  })

  it('says the ticket was made but not linked, with the reason, and opens the picker, when the link is refused', async () => {
    const t = await openTickets({ answers: { 'POST /support-projects/21/tickets': () => refusal(422, 'That ticket belongs to a different organisation.') }, ticketOptions: [ticketOption()] })
    await t.press(t.button('New ticket'), 40)
    await t.press(t.button('Save the ticket'), 100)
    says(t.alertText(), 'The ticket was created, but could not be linked to this project. That ticket belongs to a different organisation.')
    assert.ok(searchBox(t))
  })
})

describe('who may link', () => {
  const NEEDS = 'Linking a ticket needs the right to edit Support Projects and to read Tickets.'

  it('draws both buttons disabled with the reason for a person who may not edit Support Projects', async () => {
    const t = await openTickets({}, { projects: LOOK_ONLY })
    for (const name of ['Link ticket', 'New ticket']) {
      const button = t.button(name)!
      assert.ok(button.hasAttribute('disabled'), name)
      assert.equal(button.getAttribute('title'), NEEDS)
    }
    assert.ok(t.button('Unlink TKT-0041')!.hasAttribute('disabled'))
    assert.equal(t.to('GET', '/support-projects/ticket-options').length, 0)
  })

  it('draws them disabled for a person who may not read tickets, with the same words', async () => {
    const t = await openTickets({}, { tickets: null })
    assert.ok(t.button('Link ticket')!.hasAttribute('disabled'))
    assert.equal(t.button('New ticket')!.getAttribute('title'), NEEDS)
  })

  it('says the project is archived instead, and offers nothing, on an archived project', async () => {
    const t = await openTickets({ projects: [item({ id: '21', archived_at: '2026-12-01 10:00:00' })] })
    assert.equal(t.button('Link ticket')!.getAttribute('title'), 'This project is archived, so tickets cannot be added to it.')
    assert.ok(t.button('New ticket')!.hasAttribute('disabled'))
  })

  it('says why in the empty state instead of offering buttons that cannot be used', async () => {
    const t = await openTickets({ tickets: { '21': [] } }, { projects: LOOK_ONLY })
    says(t.text(), NEEDS)
    assert.equal(t.buttons('Link ticket').length, 0, 'no button that cannot be used')
    assert.equal(t.buttons('New ticket').length, 0)
  })
})
