import assert from 'node:assert/strict'
import { afterEach, describe, it } from 'node:test'
import { disposeAll, kit } from '../scaffolds/dom-test-kit'
import { screenKit, type Call } from '../leads/screen-kit'

/**
 * Master Setup B9, the screens of the "finish time" of a ticket (owner's answer of 24 Dec 2026): besides the time to give a first reply, a ticket has a time to be FINISHED, different for each
 * priority. A ticket past it shows "Late to finish"; only a badge and a "Finish by" line, nobody is told. A priority with no finish hours - and a back end that is not updated yet and sends
 * none of the new keys - must show exactly what the screens showed before. The REAL badge, list and ticket page, only the network replaced.
 */

type H = (type: unknown, props?: unknown, ...children: unknown[]) => unknown

/** The ticket as the back end sends it (hp_erp_ms `CrmTicketController::resource`), without the three finish keys: `over` adds them, or not. */
const ticket = (over: Record<string, unknown> = {}) => ({
  id: '1', legacyId: null, ticketNo: 'TT-1', title: 'Cannot log in', organizationId: null, organizationName: 'Hillcrest School', contactId: null, contactName: null,
  productId: null, productName: null, assetId: null, assetName: null, serviceContractId: null, serviceContractNo: null, status: 'Open', priority: 'High',
  severity: null, category: null, description: null, solution: null, hours: null, days: null, firstResponseAt: null,
  slaDueAt: '2027-01-05 13:00:00', slaStatus: 'within_sla', slaResponseHours: 4, slaEscalatedAt: null,
  assignedTo: null, assignedToName: null, createdAt: '2027-01-05 09:00:00', updatedAt: '2027-01-05 09:00:00', ...over,
})

/** The three finish keys of a ticket whose priority has finish hours. */
const finish = (status: 'within' | 'met' | 'breached', over: Record<string, unknown> = {}) => ({
  slaResolutionDueAt: '2027-01-06 17:00:00', slaResolutionStatus: status, slaResolutionHours: 24, ...over,
})

/** Draws one element alone (no providers) and hands back what it drew. */
async function paint(element: (h: H) => unknown) {
  const k = await kit()
  const container = k.w.document.body.lastElementChild as HTMLElement
  await k.render(element(k.h as H))
  return { k, container, html: () => container.innerHTML, text: () => container.textContent ?? '', badge: () => container.firstElementChild as HTMLElement | null }
}

async function badges() {
  return import('../../components/domain/crm/ticket-sla-badge')
}

describe('the finish badge', () => {
  afterEach(async () => { await disposeAll() })

  it('prints nothing for a priority with no finish hours, for a missing status (a back end that is not updated yet) and for a word it does not know', async () => {
    const { TicketFinishBadge } = await badges()
    for (const props of [
      { status: 'no_target', dueAt: null }, { status: 'no_target', dueAt: '2027-01-06 17:00:00' }, { status: undefined, dueAt: undefined }, {}, { status: null, dueAt: null }, { status: 'paused', dueAt: '2027-01-06 17:00:00' },
    ]) {
      const p = await paint((h) => h(TicketFinishBadge, props))
      assert.ok(p.html() === '', `nothing is drawn for ${JSON.stringify(props)}, not an empty badge (drew: ${p.html()})`)
    }
  })

  it('says "On track to finish" and "Finished on time" in green and "Late to finish" in red, with "Finish by ..." as the help text', async () => {
    const { TicketFinishBadge } = await badges()
    const cases = [
      { status: 'within', words: 'On track to finish', colour: 'bg-success/10' },
      { status: 'met', words: 'Finished on time', colour: 'bg-success/10' },
      { status: 'breached', words: 'Late to finish', colour: 'bg-destructive/10' },
    ]
    for (const c of cases) {
      const p = await paint((h) => h(TicketFinishBadge, { status: c.status, dueAt: '2027-01-06 17:00:00' }))
      assert.equal(p.text(), c.words)
      assert.equal(p.badge()!.getAttribute('title'), 'Finish by 2027-01-06 17:00:00')
      assert.ok(p.badge()!.className.includes(c.colour), `${c.status} is drawn with ${c.colour}`)
    }
  })

  it('has no help text when there is no due time, and still draws the words', async () => {
    const { TicketFinishBadge } = await badges()
    for (const dueAt of [null, undefined, '']) {
      const p = await paint((h) => h(TicketFinishBadge, { status: 'breached', dueAt }))
      assert.equal(p.text(), 'Late to finish')
      assert.ok(!p.badge()!.hasAttribute('title'), `no title for ${JSON.stringify(dueAt)}`)
    }
  })

  it('knows a finish time exists only for the three real states, and words the hours in the singular for 1', async () => {
    const { hasFinishTarget, finishHoursText } = await badges()
    assert.deepEqual(['within', 'met', 'breached'].map((s) => hasFinishTarget(s as never)), [true, true, true])
    assert.deepEqual(['no_target', undefined, null, '', 'paused'].map((s) => hasFinishTarget(s as never)), [false, false, false, false, false])
    assert.equal(finishHoursText(24), '24 hours to finish')
    assert.equal(finishHoursText(1), '1 hour to finish')
    assert.equal(finishHoursText(0.25), '0.25 hours to finish')
    assert.equal(finishHoursText(1.5), '1.5 hours to finish')
  })

  it('leaves the reply badge exactly as it was: the same words, colours and help text for every state', async () => {
    const { TicketSlaBadge } = await badges()
    const cases = [
      { props: { status: 'no_policy', dueAt: null }, words: 'No SLA', title: undefined, colour: 'bg-background' },
      { props: { status: 'within_sla', dueAt: '2027-01-05 13:00:00' }, words: 'On Track', title: 'Due 2027-01-05 13:00:00', colour: 'bg-success/10' },
      { props: { status: 'met', dueAt: '2027-01-05 13:00:00' }, words: 'SLA Met', title: 'Due 2027-01-05 13:00:00', colour: 'bg-success/10' },
      { props: { status: 'breached', dueAt: '2027-01-05 13:00:00' }, words: 'SLA Breached', title: 'Due 2027-01-05 13:00:00', colour: 'bg-destructive/10' },
      { props: { status: 'breached', dueAt: '2027-01-05 13:00:00', escalatedAt: '2027-01-05 14:00:00' }, words: 'SLA Breached · Escalated', title: 'Due 2027-01-05 13:00:00 · Escalated 2027-01-05 14:00:00', colour: 'bg-destructive/10' },
    ]
    for (const c of cases) {
      const p = await paint((h) => h(TicketSlaBadge, c.props))
      assert.equal(p.text(), c.words)
      assert.equal(p.badge()!.getAttribute('title') ?? undefined, c.title)
      assert.ok(p.badge()!.className.includes(c.colour), `${c.words} keeps ${c.colour}`)
    }
  })
})

// ── The Tickets list ─────────────────────────────────────────────────────────────────────────────────────────────────────────────────────

const TICKETS = [
  ticket({ id: '1', title: 'Late one', ...finish('breached') }),
  ticket({ id: '2', title: 'Fine one', ...finish('within') }),
  ticket({ id: '3', title: 'Done one', status: 'Closed', slaStatus: 'met', ...finish('met') }),
  ticket({ id: '4', title: 'No target one', priority: 'Low', slaResolutionDueAt: null, slaResolutionStatus: 'no_target', slaResolutionHours: null }),
  ticket({ id: '5', title: 'Old back end one', priority: 'Low' }),
  ticket({ id: '6', title: 'No policy one', priority: null, slaDueAt: null, slaStatus: 'no_policy', slaResponseHours: null, slaResolutionDueAt: null, slaResolutionStatus: 'no_target', slaResolutionHours: null }),
]

async function openList(items: unknown[] = TICKETS) {
  const screen = await screenKit({
    pathname: '/module/crm/support/tickets',
    respond: (call: Call) => {
      if (call.method === 'GET' && call.path.endsWith('/crm/tickets')) return { status: 1, message: '', data: { items, pagination: { current_page: 1, last_page: 1, per_page: 20, total: items.length } } }
      return undefined
    },
  })
  const { TicketListView } = await import('../../components/domain/crm/ticket-list-view')
  await screen.mount(screen.k.h(TicketListView), 60)
  const rows = () => screen.k.all('tbody tr')
  /** The cells of the row of the ticket with this title. */
  const cellsOf = (title: string) => {
    const row = rows().find((r) => r.querySelectorAll('td')[1]?.textContent === title)
    assert.ok(row, `the row of "${title}" is on the screen`)
    return Array.from(row.querySelectorAll('td')) as HTMLElement[]
  }
  return { ...screen, rows, cellsOf }
}

/** What the SLA cell held before B9: the reply badge, alone. */
async function replyBadgeAlone(props: Record<string, unknown>) {
  const { TicketSlaBadge } = await badges()
  return (await paint((h) => h(TicketSlaBadge, props))).html()
}

describe('the Tickets list: the finish badge under the reply badge', () => {
  afterEach(async () => { await disposeAll() })

  it('shows both badges for a ticket with a finish time: the reply badge first, the finish badge under it, with "Finish by ..." as its help text', async () => {
    const s = await openList()
    const late = s.cellsOf('Late one')[5]
    assert.equal(late.children.length, 2, 'the reply badge and the finish badge')
    assert.equal(late.children[0].textContent, 'On Track', 'the reply badge is first and unchanged')
    assert.equal(late.children[1].textContent, 'Late to finish')
    assert.equal(late.children[1].firstElementChild!.getAttribute('title'), 'Finish by 2027-01-06 17:00:00')
    assert.ok(late.children[1].firstElementChild!.className.includes('bg-destructive/10'), 'late is red')

    assert.equal(s.cellsOf('Fine one')[5].textContent, 'On TrackOn track to finish')
    const done = s.cellsOf('Done one')[5]
    assert.equal(done.textContent, 'SLA MetFinished on time')
    assert.ok(done.children[1].firstElementChild!.className.includes('bg-success/10'), 'finished on time is green')
    s.restore()
  })

  it('shows only the reply badge, byte for byte what it was, for a priority with no finish hours, for a ticket with no priority and for a back end that sends none of the new keys', async () => {
    const s = await openList()
    const expected = {
      'No target one': await replyBadgeAlone({ status: 'within_sla', dueAt: '2027-01-05 13:00:00', escalatedAt: null }),
      'Old back end one': await replyBadgeAlone({ status: 'within_sla', dueAt: '2027-01-05 13:00:00', escalatedAt: null }),
      'No policy one': await replyBadgeAlone({ status: 'no_policy', dueAt: null, escalatedAt: null }),
    }
    for (const [title, html] of Object.entries(expected)) {
      const cell = s.cellsOf(title)[5]
      assert.ok(cell.innerHTML === html, `"${title}": the cell holds the reply badge alone\n  cell:     ${cell.innerHTML}\n  expected: ${html}`)
      assert.equal(cell.children.length, 1)
    }
    assert.equal(s.cellsOf('Old back end one')[5].textContent, 'On Track')
    s.restore()
  })

  it('adds no column and changes no header', async () => {
    const s = await openList()
    assert.deepEqual(s.k.all('thead th').map((th) => th.textContent), ['', 'Title', 'Organization', 'Status', 'Priority', 'SLA', 'Assigned To'])
    for (const row of s.rows()) assert.equal(row.querySelectorAll('td').length, 7, 'seven cells in every row')
    s.restore()
  })

  it('draws the list of a back end that is not updated yet (no finish keys on any ticket) with no finish words at all', async () => {
    const s = await openList([ticket({ id: '1', title: 'One' }), ticket({ id: '2', title: 'Two', slaStatus: 'breached', slaEscalatedAt: '2027-01-05 15:00:00' })])
    assert.ok(!s.k.bodyText().includes('finish'), 'the word "finish" is nowhere on the screen')
    assert.ok(!s.k.bodyText().includes('Finish'), 'nor "Finish"')
    assert.equal(s.cellsOf('Two')[5].textContent, 'SLA Breached · Escalated')
    s.restore()
  })
})

// ── The ticket page ──────────────────────────────────────────────────────────────────────────────────────────────────────────────────────

async function openDetail(over: Record<string, unknown> = {}, strip: string[] = []) {
  const screen = await screenKit({ pathname: '/module/crm/support/tickets/9' })
  const { TicketDetailPage } = await import('../../components/domain/crm/ticket-detail-page')
  const t: Record<string, unknown> = { ...ticket({ id: '9', ticketNo: 'TT-9' }), ...over }
  for (const key of strip) delete t[key]
  await screen.mount(screen.k.h(TicketDetailPage, { ticket: t, onSaved: () => undefined, onBack: () => undefined, ticketStatuses: [], ticketPriorities: [] }), 60)
  const labels = () => screen.k.all('dt').map((dt) => dt.textContent)
  /** The value (`dd`) of the field with this label, or null when the field is not there. */
  const valueOf = (label: string) => screen.k.all('dt').find((dt) => dt.textContent === label)?.nextElementSibling as HTMLElement | null | undefined
  const details = () => screen.k.one('dl')!.innerHTML
  return { ...screen, labels, valueOf, details }
}

describe('the ticket page: the "Finish time" field', () => {
  afterEach(async () => { await disposeAll() })

  it('shows "Finish time" right after "SLA": the badge, the line "Finish by ..." and "24 hours to finish"', async () => {
    const s = await openDetail(finish('within'))
    const labels = s.labels()
    assert.ok(labels.includes('Finish time'), 'the field is there')
    assert.equal(labels.indexOf('Finish time'), labels.indexOf('SLA') + 1, 'right after the SLA field')
    const value = s.valueOf('Finish time')!
    assert.equal(value.firstElementChild!.firstElementChild!.textContent, 'On track to finish', 'the badge is the first thing in the field')
    const lines = Array.from(value.querySelectorAll('p')).map((p) => p.textContent)
    assert.deepEqual(lines, ['Finish by 2027-01-06 17:00:00', '24 hours to finish'])
    assert.ok(value.querySelector('p')!.className.includes('text-xs text-muted-foreground'), 'in the style of the "Due ..." line of the SLA field')
    assert.equal(s.valueOf('SLA')!.querySelector('p')!.textContent, 'Due 2027-01-05 13:00:00', 'the reply time line is as it was')
    s.restore()
  })

  it('reads the same for a closed ticket, with its own words: "Finished on time" and "Late to finish"', async () => {
    const closedOnTime = await openDetail({ status: 'Closed', slaStatus: 'met', ...finish('met') })
    assert.equal(closedOnTime.valueOf('Finish time')!.textContent, 'Finished on timeFinish by 2027-01-06 17:00:0024 hours to finish')
    closedOnTime.restore()
    await disposeAll()
    const closedLate = await openDetail({ status: 'Closed', ...finish('breached', { slaResolutionHours: 1 }) })
    assert.equal(closedLate.valueOf('Finish time')!.textContent, 'Late to finishFinish by 2027-01-06 17:00:001 hour to finish')
    closedLate.restore()
  })

  it('leaves out the lines it has nothing for: no due time, no hours', async () => {
    const s = await openDetail(finish('breached', { slaResolutionDueAt: null, slaResolutionHours: null }))
    assert.equal(s.valueOf('Finish time')!.textContent, 'Late to finish')
    assert.equal(s.valueOf('Finish time')!.querySelectorAll('p').length, 0)
    s.restore()
  })

  it('has no "Finish time" for a priority with no finish hours, and the page is exactly the page of a back end that sends none of the keys', async () => {
    const noTarget = await openDetail({ slaResolutionDueAt: null, slaResolutionStatus: 'no_target', slaResolutionHours: null })
    assert.ok(!noTarget.labels().includes('Finish time'), 'no field')
    assert.ok(!noTarget.k.bodyText().includes('Finish by'), 'no line')
    assert.ok(!noTarget.k.bodyText().includes('to finish'), 'no badge')
    const noTargetHtml = noTarget.details()
    noTarget.restore()
    await disposeAll()

    const older = await openDetail({}, ['slaResolutionDueAt', 'slaResolutionStatus', 'slaResolutionHours'])
    assert.ok(!older.labels().includes('Finish time'), 'no field for a back end that is not updated yet')
    assert.ok(!older.k.bodyText().includes('Finish by'))
    assert.ok(older.details() === noTargetHtml, 'the details of the two are the same, byte for byte')
    assert.deepEqual(older.labels(), ['Status', 'Priority', 'Severity', 'Category', 'Organization', 'Contact', 'Sub-product', 'Asset', 'Service Contract', 'Hours', 'Days', 'Assigned To', 'SLA'], 'the fields of the page as they were')
    older.restore()
  })

  it('draws nothing for a finish status it does not know (a newer back end), and does not break', async () => {
    const s = await openDetail({ slaResolutionStatus: 'paused', slaResolutionDueAt: '2027-01-06 17:00:00', slaResolutionHours: 24 })
    assert.ok(!s.labels().includes('Finish time'))
    assert.ok(s.labels().includes('SLA'), 'the rest of the page is drawn')
    s.restore()
  })
})
