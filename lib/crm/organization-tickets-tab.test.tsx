import assert from 'node:assert/strict'
import { afterEach, describe, it } from 'node:test'
import { disposeAll } from '../scaffolds/dom-test-kit'
import { screenKit, type Call } from '../facts/screen-kit'
import { crmApi, organization } from '../people-tab/kit'
import { ticketRightsFrom, filterSentence } from '../../components/domain/crm/organization-tickets-tab'

/**
 * The Tickets tab of an organization, and the chip of a bought product that opens it (chain effort W6). The REAL tab, organization page, products tab, sidebar hook and service clients in the
 * fake browser; only the network is replaced.
 *
 * What must hold: the tab lists the tickets of THIS organization (the list's own organization filter, the first 100) with the SLA badges and opens a ticket on a click; it is there only for a person
 * who holds the Support Tickets menu row, and a link to it opens Details for anyone else; the "Open tickets: N" chip of a product opens it on that product's open tickets, with a way back to all of
 * them; and a product's chip stays a plain label for a person who may not see tickets.
 */

const TICKETS_LINK = '/module/crm/support/tickets'

const ticket = (id: number, over: Record<string, unknown> = {}) => ({
  id: String(id), legacyId: null, ticketNo: `TT-${id}`, title: `Ticket number ${id}`, organizationId: '135', organizationName: 'Hillcrest Academy', contactId: null, contactName: null, productId: null,
  productName: null, assetId: null, assetName: null, serviceContractId: null, serviceContractNo: null, status: 'Open', priority: 'High', severity: null, category: null, description: null,
  solution: null, hours: null, days: null, firstResponseAt: null, slaDueAt: '2026-12-30 10:00:00', slaStatus: 'within_sla', slaResponseHours: 4, slaEscalatedAt: null,
  assignedTo: '2', assignedToName: 'Asha Rao', createdAt: '2026-12-25 09:00:00', updatedAt: '2026-12-25 09:00:00', ...over,
})

const listBody = (items: unknown[], total = items.length) => ({ status: 1, message: 'Tickets.', data: { items, pagination: { current_page: 1, last_page: 1, per_page: 100, total } } })

/** The menu of a person; `tickets: null` is no Tickets row at all (revoked). */
function menu(options: { tickets: { view?: boolean } | null; edit?: boolean }) {
  const leaf = (id: number, label: string, access_link: string, extra: Record<string, unknown> = {}) => ({ id, label, icon: null, access_link, page_type: 'page', sort_order: id, parent_id: 199, children: [], ...extra })
  return [{
    id: 199, label: 'Sales & Marketing', icon: null, access_link: '/module/crm', page_type: null, sort_order: 1, parent_id: null,
    children: [
      leaf(452, 'Organizations', '/module/crm/marketing/organizations', { can_view: 1, can_add: 0, can_edit: options.edit ? 1 : 0, can_delete: 0 }),
      ...(options.tickets ? [leaf(465, 'Tickets', TICKETS_LINK, { can_view: options.tickets.view === false ? 0 : 1, can_add: 0, can_edit: 0, can_delete: 0 })] : []),
    ],
  }]
}

interface Fake {
  tickets?: (call: Call) => unknown
  products?: unknown[]
}

const productRow = (over: Record<string, unknown> = {}) => ({
  id: '5', organizationId: '135', organizationName: 'Hillcrest Academy', productId: '3', productName: 'Attendance Suite', status: 'in_progress', statusLabel: 'Being set up', ownerId: null, ownerName: null,
  purchasedOn: '2026-12-01', startDate: null, promisedDate: null, targetDate: null, delayReason: null, wentLiveOn: null, projectId: null, projectName: null, projectCode: null, opportunityId: null,
  opportunityName: null, progress: { done: 0, total: 0, percent: 0 }, work: { done: 0, total: 0, percent: 0 }, openTickets: 2, waitingOnCustomer: 0, overdue: false, portalVisible: true, notes: null,
  createdAt: null, ...over,
})

async function openPage(options: { menu: ReturnType<typeof menu>; search?: string; fake?: Fake }) {
  const people = crmApi({ people: [] })
  const fake = options.fake ?? {}
  const screen = await screenKit({
    pathname: '/module/crm/marketing/organizations/135',
    search: options.search,
    respond: (call) => {
      const path = call.path.replace(/^.*?\/(?=crm\/)/, '/')
      if (call.method === 'GET' && path === '/crm/tickets') return fake.tickets ? fake.tickets(call) : listBody([ticket(1), ticket(2)])
      if (call.method === 'GET' && path === '/crm/customer-products') return { status: 1, message: 'ok', data: { items: fake.products ?? [productRow()], pagination: { current_page: 1, last_page: 1, per_page: 100, total: (fake.products ?? [productRow()]).length } } }
      const one = /^\/crm\/customer-products\/(\d+)$/.exec(path)
      if (call.method === 'GET' && one) return { status: 1, message: 'ok', data: { ...productRow({ id: one[1] }), items: [], updates: [] } }
      if (call.method === 'GET' && /^\/crm\/customer-(updates|products\/\d+\/updates)/.test(path)) return { status: 1, message: 'ok', data: { items: [], pagination: { current_page: 1, last_page: 1, per_page: 20, total: 0 } } }
      return people(call)
    },
  })
  screen.k.w.sessionStorage.setItem('gtg-sidebar-cache-v3:1:16', JSON.stringify({ status_code: 200, message: 'ok', data: options.menu }))
  if (options.search) screen.k.w.history.replaceState({}, '', `/module/crm/marketing/organizations/135${options.search}`)
  const { OrganizationDetailPage } = await import('../../components/domain/crm/organization-detail-page')
  await screen.mount(screen.k.h(OrganizationDetailPage, { organization: organization({ id: '135', name: 'Hillcrest Academy' }), onSaved: () => undefined, onBack: () => undefined, picklists: { accountType: [], industry: [], rating: [] } }), 100)
  const tabs = () => screen.k.all('[data-tab]').map((t) => t.getAttribute('data-tab'))
  const ticketCalls = () => screen.calls.filter((c) => c.method === 'GET' && c.path.endsWith('/crm/tickets'))
  const rows = () => screen.k.all('[data-ticket-row]').map((r) => r.getAttribute('data-ticket-row'))
  return { ...screen, tabs, ticketCalls, rows }
}

describe('who gets the Tickets tab', () => {
  it('reads the Support Tickets menu row: view needs the row, and a row that names no flag is a row the server already filtered to viewable', () => {
    assert.equal(ticketRightsFrom(undefined).view, false)
    assert.equal(ticketRightsFrom(menu({ tickets: null })).view, false, 'no row: revoked')
    assert.equal(ticketRightsFrom(menu({ tickets: { view: false } })).view, false, 'a row without can_view')
    assert.equal(ticketRightsFrom(menu({ tickets: {} })).view, true)
    const bare = [{ id: 1, label: 'Tickets', icon: null, access_link: `${TICKETS_LINK}/`, page_type: 'page', sort_order: 1, parent_id: null, children: [] }]
    assert.equal(ticketRightsFrom(bare).view, true, 'an older server sends no flags: view only, trailing slash forgiven')
  })

  it('says which tickets the list is when it was opened from a product', () => {
    assert.equal(filterSentence(null), null)
    assert.equal(filterSentence({ customerProductId: '5', productName: 'Attendance Suite', open: true }), 'Open tickets about Attendance Suite.')
    assert.equal(filterSentence({ customerProductId: '5', productName: null, open: false }), 'Tickets about this product.')
  })
})

describe('the Tickets tab of an organization', () => {
  afterEach(async () => { await disposeAll() })

  it('is a tab for a person who holds the Tickets row, right after Quotes, and not for a person who does not', async () => {
    const withRow = await openPage({ menu: menu({ tickets: {} }) })
    const names = withRow.tabs()
    assert.equal(names[names.indexOf('quotes') + 1], 'tickets', 'right after Quotes')
    withRow.restore()
    await disposeAll()

    const without = await openPage({ menu: menu({ tickets: null }) })
    assert.ok(!without.tabs().includes('tickets'), 'no Tickets row: no tab')
    assert.ok(without.tabs().includes('quotes'), 'the other tabs are as they were')
    without.restore()
    await disposeAll()

    const noView = await openPage({ menu: menu({ tickets: { view: false } }) })
    assert.ok(!noView.tabs().includes('tickets'), 'a row without can_view: no tab')
    noView.restore()
  })

  it('lists the tickets of THIS organization with their SLA badge, asks for the first 100, and opens a ticket on a click', async () => {
    const s = await openPage({ menu: menu({ tickets: {} }), fake: { tickets: () => listBody([ticket(1), ticket(2, { slaStatus: 'breached', status: 'Closed', assignedToName: null })]) } })
    await s.k.click(s.k.one('[data-tab="tickets"]')!)
    await s.k.tick(60)

    assert.deepEqual(s.rows(), ['1', '2'])
    const asked = s.ticketCalls().at(-1)!
    assert.equal(asked.query.get('organization_id'), '135', 'the list\'s own organization filter')
    assert.equal(asked.query.get('per_page'), '100')
    assert.equal(asked.query.get('customer_product_id'), null)
    assert.equal(asked.query.get('open'), null)
    const first = s.k.one('[data-ticket-row="1"]')!.textContent!
    assert.ok(first.includes('Ticket number 1') && first.includes('TT-1') && first.includes('Open') && first.includes('High') && first.includes('Asha Rao'))
    assert.ok(first.includes('On Track'), 'the SLA badge')
    const second = s.k.one('[data-ticket-row="2"]')!.textContent!
    assert.ok(second.includes('SLA Breached') && second.includes('Unassigned'))

    await s.k.click(s.k.one('[data-ticket-row="2"]')!)
    assert.ok(s.router.written.some((url) => /\/module\/crm\/support\/tickets\/2$/.test(url)), `the row opens the ticket's own page (${s.router.written.join(', ')})`)
    s.restore()
  })

  it('opens on ?tab=tickets for a person who holds the row, and on Details for anyone else', async () => {
    const yes = await openPage({ menu: menu({ tickets: {} }), search: '?tab=tickets' })
    assert.equal(yes.ticketCalls().length, 1, 'the tab opened and read the list')
    assert.ok(yes.k.one('[data-organization-tickets]'))
    yes.restore()
    await disposeAll()

    const no = await openPage({ menu: menu({ tickets: null }), search: '?tab=tickets' })
    assert.equal(no.ticketCalls().length, 0, 'no ticket is read for a person who may not see tickets')
    assert.equal(no.k.one('[data-organization-tickets]'), null)
    assert.ok(no.k.bodyText().includes('Organization Details'), 'Details is what opens')
    no.restore()
  })

  it('says so for an organization with no tickets, a failed read (with Retry) and a role that may not read them', async () => {
    const empty = await openPage({ menu: menu({ tickets: {} }), search: '?tab=tickets', fake: { tickets: () => listBody([]) } })
    assert.ok(empty.k.bodyText().includes('No tickets yet'))
    empty.restore()
    await disposeAll()

    let attempts = 0
    const failing = await openPage({ menu: menu({ tickets: {} }), search: '?tab=tickets', fake: { tickets: () => { attempts += 1; return attempts === 1 ? { __status: 500, status: 0, message: 'The server is busy.' } : listBody([ticket(1)]) } } })
    assert.ok(failing.k.bodyText().includes('The server is busy.'))
    await failing.k.click(failing.k.all('button').find((b) => /retry|try again/i.test(b.textContent ?? ''))!)
    await failing.k.tick(60)
    assert.deepEqual(failing.rows(), ['1'], 'Retry reads again')
    failing.restore()
    await disposeAll()

    const forbidden = await openPage({ menu: menu({ tickets: {} }), search: '?tab=tickets', fake: { tickets: () => ({ __status: 403, status: 0, message: 'Your role does not have access to this screen.' }) } })
    assert.ok(forbidden.k.bodyText().includes('You cannot see tickets'))
    forbidden.restore()
  })

  it('says when the list is only the first 100 of more', async () => {
    const s = await openPage({ menu: menu({ tickets: {} }), search: '?tab=tickets', fake: { tickets: () => listBody([ticket(1)], 230) } })
    assert.ok(s.k.one('[data-tickets-more]')!.textContent!.includes('Showing the first 1 of 230 tickets'))
    s.restore()
  })
})

describe('the "Open tickets: N" chip of a bought product', () => {
  afterEach(async () => { await disposeAll() })

  const chip = (s: Awaited<ReturnType<typeof openPage>>) => s.k.one('[data-open-tickets]')

  it('opens the Tickets tab on that product\'s open tickets, says so, and "Show all tickets" goes back to every ticket of the organization', async () => {
    const s = await openPage({ menu: menu({ tickets: {} }), search: '?tab=products', fake: { tickets: (call) => (call.query.get('customer_product_id') ? listBody([ticket(7)]) : listBody([ticket(7), ticket(8)])) } })
    assert.ok(chip(s), 'the chip is a button for a person who may see tickets')
    assert.ok(chip(s)!.textContent!.includes('Open tickets: 2'))

    await s.k.click(chip(s)!)
    await s.k.tick(80)

    const filtered = s.ticketCalls().at(-1)!
    assert.equal(filtered.query.get('customer_product_id'), '5')
    assert.equal(filtered.query.get('open'), '1')
    assert.equal(filtered.query.get('organization_id'), '135')
    assert.ok(s.k.one('[data-tickets-filter]')!.textContent!.includes('Open tickets about Attendance Suite.'))
    assert.deepEqual(s.rows(), ['7'])

    await s.k.click(s.k.all('button').find((b) => b.textContent?.includes('Show all tickets'))!)
    await s.k.tick(80)
    const all = s.ticketCalls().at(-1)!
    assert.equal(all.query.get('customer_product_id'), null)
    assert.equal(all.query.get('open'), null)
    assert.equal(s.k.one('[data-tickets-filter]'), null)
    assert.deepEqual(s.rows(), ['7', '8'])
    s.restore()
  })

  it('opens the tab on every ticket, not on a product\'s, when the person clicks the tab itself', async () => {
    const s = await openPage({ menu: menu({ tickets: {} }), search: '?tab=products' })
    await s.k.click(chip(s)!)
    await s.k.tick(80)
    assert.ok(s.k.one('[data-tickets-filter]'))
    await s.k.click(s.k.one('[data-tab="products"]')!)
    await s.k.tick(40)
    await s.k.click(s.k.one('[data-tab="tickets"]')!)
    await s.k.tick(80)
    assert.equal(s.k.one('[data-tickets-filter]'), null, 'a stale product filter is not carried back in')
    assert.equal(s.ticketCalls().at(-1)!.query.get('customer_product_id'), null)
    s.restore()
  })

  it('stays the plain label it was for a person who may not see tickets', async () => {
    const s = await openPage({ menu: menu({ tickets: null }), search: '?tab=products' })
    assert.equal(chip(s), null)
    assert.ok(s.k.bodyText().includes('Open tickets: 2'), 'the count is still said')
    s.restore()
  })
})
