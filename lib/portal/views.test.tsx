/*
 * Every portal screen, drawn on the server from answers shaped as the API contract says (hp_erp
 * docs/customer-portal/CONTRACT.md), and its loading, empty, error and not-allowed states. The names are made up.
 */
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type { ReactElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { PortalShell } from '../../components/portal/shell'
import { AccountView } from '../../components/portal/views/account-view'
import { ActivateView } from '../../components/portal/views/activate-view'
import { BillingView } from '../../components/portal/views/billing-view'
import { DocumentView } from '../../components/portal/views/document-view'
import { HelpView } from '../../components/portal/views/help-view'
import { HomeView } from '../../components/portal/views/home-view'
import { LoginView } from '../../components/portal/views/login-view'
import { NewRequestView } from '../../components/portal/views/new-request-view'
import { NotFoundView } from '../../components/portal/views/not-found-view'
import { ProductView } from '../../components/portal/views/product-view'
import { ProductsView } from '../../components/portal/views/products-view'
import { SupportView } from '../../components/portal/views/support-view'
import { TicketView } from '../../components/portal/views/ticket-view'
import { UpdatesView } from '../../components/portal/views/updates-view'
import { routerHarness } from '../signals/router-harness'
import { PortalError } from './client'
import type { Dashboard, Faq, InvoiceDetail, Me, ProductDetail, QuoteDetail, TicketDetail } from './types'

type Seed = [readonly unknown[], unknown]

async function draw(element: ReactElement, { data = [] as Seed[], errors = [] as Seed[], pathname = '/portal' } = {}) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, retryOnMount: false, staleTime: Infinity } } })
  for (const [key, value] of data) client.setQueryData(key, value)
  for (const [key, error] of errors) {
    client.getQueryCache().build(client, { queryKey: key }).setState({ status: 'error', error: error as Error, fetchStatus: 'idle' })
  }
  const router = await routerHarness('', pathname)
  const html = renderToStaticMarkup(router.wrap(<QueryClientProvider client={client}>{element}</QueryClientProvider>))
  const text = html
    .replace(/<[^>]+>/g, ' ')
    .replace(/&#x27;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, '&')
    .replace(/\s+/g, ' ')
  // Nothing half-filled, and none of the trade words the contract keeps away from customers.
  assert.doesNotMatch(text, /undefined|\bNaN\b|\[object|\bnull\b|Invalid Date/)
  assert.doesNotMatch(text, /opportunit|workstream|\bSLA\b|work order/i)
  return { html, text }
}

const before = (text: string, first: string, second: string) => {
  assert.ok(text.includes(first), `missing "${first}" in: ${text}`)
  assert.ok(text.includes(second), `missing "${second}" in: ${text}`)
  assert.ok(text.indexOf(first) < text.indexOf(second), `"${first}" should come before "${second}"`)
}

const me: Me = {
  contact: { name: 'Test Person', email: 'person@example.test', mobile: null },
  organization: { id: 1, name: 'Sample Organisation' },
  supplier: { name: 'Example Supplier' },
  permissions: { billing: 1, tickets: true },
}
const ME: Seed = [['portal', 'me'], me]
const NO_EXTRAS: Seed = [['portal', 'me'], { ...me, permissions: { billing: 0, tickets: 0 } }]

const product: ProductDetail = {
  id: 4,
  productName: 'Sample Payroll',
  status: 'in_progress',
  statusLabel: 'Being set up',
  purchasedOn: '2026-11-02',
  startDate: '2026-11-09',
  promisedDate: '2027-02-01',
  targetDate: '2027-02-15',
  wentLiveOn: null,
  delayReason: 'The employee list arrived later than planned.',
  progress: { done: 1, total: 3, percent: 33 },
  nextStep: { title: 'Send your holiday list', dueDate: '2027-01-10' },
  waitingOnYou: 1,
  latestUpdate: { title: 'Training is booked', date: '2026-12-20' },
  steps: [
    { id: 1, title: 'Kick-off call', note: null, state: 'done', dueDate: null, doneOn: '2026-11-10', needsYou: 0 },
    { id: 2, title: 'Set up pay rules', note: 'We are adding your pay rules.', state: 'in_progress', startDate: '2027-01-11', dueDate: '2027-01-20', doneOn: null, needsYou: 0 },
    { id: 3, title: 'Send your holiday list', note: 'An Excel file is fine.', state: 'upcoming', dueDate: '2027-01-10', doneOn: null, needsYou: 1 },
  ],
  updates: [
    { id: 8, kind: 'date_change', title: 'New ready date', body: 'We now expect 15 Feb.', date: '2026-12-18', productName: 'Sample Payroll' },
  ],
}

const dashboard: Dashboard = {
  products: [product],
  actions: [
    { type: 'step', title: 'Send your holiday list', detail: 'Sample Payroll', productId: 4, dueDate: '2027-01-10' },
    { type: 'ticket', title: 'Reply about the login problem', detail: null, ticketId: 7 },
    { type: 'invoice', title: 'Invoice INV-12 is overdue', detail: null, invoiceId: 12, dueDate: '2026-12-01' },
  ],
  openTickets: 2,
  unpaid: { count: 1, totals: [{ currency: 'INR', amount: 118000 }] },
  updates: product.updates,
}

const ticket: TicketDetail = {
  id: 7,
  number: 1043,
  subject: 'I cannot sign in',
  status: 'Wait For Response',
  statusLabel: 'Waiting for your reply',
  priority: 'High',
  productName: 'Sample Payroll',
  createdAt: '2026-12-21 10:15:00',
  updatedAt: '2026-12-22 09:00:00',
  lastReplyAt: '2026-12-22 09:00:00',
  needsYou: 1,
  description: 'The password page shows an error.',
  files: [{ id: 31, name: 'screenshot.png', size: 20480 }],
  messages: [
    { id: 1, from: 'support', authorName: 'Support Agent', body: 'Which browser do you use?', createdAt: '2026-12-22 09:00:00', files: [] },
    { id: 2, from: 'colleague', authorName: 'Other Person', body: 'It happens to me too.', createdAt: '2026-12-22 09:30:00', files: [] },
  ],
}

const lines = {
  items: [{ description: 'Sample Payroll, one year', quantity: 1, unitPrice: 100000, discountPercent: 0, taxName: 'GST', taxPercent: 18, total: 118000 }],
  subtotal: 100000,
  discountAmount: 0,
  taxTotal: 18000,
  shipping: 0,
  adjustment: 0,
  terms: 'Payment within 15 days.',
}
const invoice: InvoiceDetail = {
  id: 12, number: 'INV-12', subject: 'Sample Payroll', stage: 'Sent', date: '2026-11-16', dueDate: '2026-12-01', currency: 'INR',
  total: 118000, amountPaid: 0, balanceDue: 118000, paymentStatus: 'Unpaid', overdue: 1, ...lines,
}
const quote: QuoteDetail = {
  id: 3, number: 'QT-3', subject: null, stage: 'Accepted', date: '2026-10-30', validTill: '2026-11-30', currency: 'INR', total: 118000, ...lines,
}
const faqs: Faq[] = [
  { id: 1, question: 'How do I add a person?', answer: 'Open People, then Add.', category: 'People', productName: 'Sample Payroll' },
  { id: 2, question: 'Who do I call?', answer: 'Send us a request.', category: null, productName: null },
  { id: 3, question: 'A question about something else', answer: 'No.', category: null, productName: 'Other Product' },
]

const notFound = new PortalError('We could not find that.', 404)
const serverDown = new PortalError('Something went wrong on our side. Please try again in a few minutes.', 500)

describe('Home', () => {
  it('puts what is waiting on the customer before everything else', async () => {
    const { html, text } = await draw(<HomeView />, { data: [ME, [['portal', 'dashboard'], dashboard]] })
    assert.match(text, /Hello, Test/)
    before(text, 'Waiting on you', 'Your products')
    assert.match(text, /Now expected 15 Feb 2027 \(promised 1 Feb 2027\)/)
    assert.match(text, /was due 1 Dec 2026/)
    assert.match(text, /1 invoice to pay: ₹1,18,000\.00/)
    assert.match(html, /href="\/portal\/products\/4"/)
    assert.match(html, /href="\/portal\/support\/7"/)
    assert.match(html, /href="\/portal\/billing\/invoices\/12"/)
  })

  it('says so when there is nothing yet, and hides billing and support the account does not have', async () => {
    const empty: Dashboard = { products: [], actions: [], openTickets: 0, unpaid: null, updates: [] }
    const { text } = await draw(<HomeView />, { data: [NO_EXTRAS, [['portal', 'dashboard'], empty]] })
    assert.match(text, /Nothing is waiting on you/)
    assert.match(text, /Nothing to show yet/)
    assert.doesNotMatch(text, /Help and billing/)
  })

  it('has a loading state and an error state with a way to try again', async () => {
    assert.match((await draw(<HomeView />)).html, /role="status"/)
    const failed = await draw(<HomeView />, { errors: [[['portal', 'dashboard'], serverDown]] })
    assert.match(failed.text, /We could not load this .*Try again/)
  })
})

describe('Products', () => {
  it('lists them with their progress', async () => {
    const { text } = await draw(<ProductsView />, { data: [ME, [['portal', 'products'], [product]]] })
    assert.match(text, /Sample Payroll .*1 of 3 steps done/)
    assert.match(text, /Next: Send your holiday list/)
  })

  it('counts the steps that wait, and still names a product whose catalogue entry is gone', async () => {
    const unnamed = { ...product, productName: null, waitingOnYou: 2 }
    const { text } = await draw(<ProductsView />, { data: [ME, [['portal', 'products'], [unnamed]]] })
    assert.match(text, /Your product .*Waiting on you: 2 steps/)
  })

  it('answers done, happening now, needed from you, and when', async () => {
    const { html, text } = await draw(<ProductView id="4" />, { data: [ME, [['portal', 'product', '4'], product]] })
    before(text, 'Waiting on you', 'When will it be ready?')
    before(text, 'When will it be ready?', 'What is happening now')
    before(text, 'What is happening now', 'Timeline')
    before(text, 'Timeline', 'All steps')
    // The Gantt: a bar for the step with a window, one mark for the step with only a date, and the go-live beside the promise.
    assert.match(html, /data-step-mark="bar" aria-label="Set up pay rules, Happening now, Planned 11\sJan\s2027 to 20\sJan\s2027"/)
    assert.match(html, /data-step-mark="date" aria-label="Send your holiday list, Coming up, Due 10\sJan\s2027(, \d+ days? late)?, Needs you"/)
    assert.match(text, /Go live 15\sFeb\s2027, Promised 1\sFeb\s2027/)
    assert.match(text, /Promised 1 Feb 2027 Now expected 15 Feb 2027 14 days later/)
    assert.match(text, /Why the date moved: +The employee list arrived later/)
    assert.match(text, /Done on 10 Nov 2026/)
    assert.match(html, /\/portal\/support\/new\?productId=4&amp;subject=About%3A\+Send\+your\+holiday\+list/)
  })

  it('shows one date when it has not moved, and the live date once it is live', async () => {
    const onTime = { ...product, targetDate: '2027-02-01', delayReason: null }
    const first = await draw(<ProductView id="4" />, { data: [ME, [['portal', 'product', '4'], onTime]] })
    assert.match(first.text, /Ready by 1 Feb 2027/)
    assert.doesNotMatch(first.text, /Now expected/)

    const live = { ...product, status: 'live' as const, statusLabel: 'Live', wentLiveOn: '2027-01-30', waitingOnYou: 0, steps: [] }
    const second = await draw(<ProductView id="4" />, { data: [ME, [['portal', 'product', '4'], live]] })
    assert.match(second.text, /Live since 30 Jan 2027/)
    assert.doesNotMatch(second.text, /Waiting on you|Why/)
  })

  it('says plainly when a product is not there', async () => {
    const { html, text } = await draw(<ProductView id="99" />, { errors: [[['portal', 'product', '99'], notFound]] })
    assert.match(text, /Not found/)
    assert.doesNotMatch(text, /Try again/)
    assert.match(html, /href="\/portal\/products"/)
  })
})

describe('Support', () => {
  it('puts requests that need a reply first', async () => {
    const other = { ...ticket, id: 8, number: 1044, subject: 'A new report', status: 'Open', statusLabel: 'Open', needsYou: 0 }
    const { text } = await draw(<SupportView show="open" />, { data: [ME, [['portal', 'tickets', 'open'], [other, ticket]]] })
    before(text, 'Waiting on you', 'Your other requests')
    before(text, 'I cannot sign in', 'A new report')
  })

  it('has an empty state, and says when support is not part of the account', async () => {
    const empty = await draw(<SupportView show="closed" />, { data: [ME, [['portal', 'tickets', 'closed'], []]] })
    assert.match(empty.text, /No closed requests/)
    const off = await draw(<SupportView show="open" />, { data: [NO_EXTRAS] })
    assert.match(off.text, /Support requests are not part of your account/)
    assert.doesNotMatch(off.text, /New request/)
  })

  it('does not name the supplier twice when the API sends the team name', async () => {
    const team = { ...ticket, messages: [{ ...ticket.messages[0], authorName: 'Example Supplier support' }] }
    const { text } = await draw(<TicketView id="7" sent={false} downloadFailed={false} />, { data: [ME, [['portal', 'ticket', '7'], team]] })
    assert.match(text, /Example Supplier support/)
    assert.doesNotMatch(text, /support, Example Supplier/)
  })

  it('shows the conversation, its files and a reply box', async () => {
    const { html, text } = await draw(<TicketView id="7" sent downloadFailed={false} />, { data: [ME, [['portal', 'ticket', '7'], ticket]] })
    assert.match(text, /Your request is sent/)
    assert.match(text, /We are waiting for your reply/)
    assert.match(text, /Support Agent, Example Supplier/)
    assert.match(text, /Other Person \(your organisation\)/)
    assert.match(html, /href="\/api\/portal\/tickets\/7\/files\/31"/)
    assert.match(html, /<label[^>]*for="reply"/)
  })

  it('draws the new request form with a label for every field', async () => {
    const { html, text } = await draw(<NewRequestView productId="4" subject="About your list" />, {
      data: [ME, [['portal', 'products'], [product]]],
    })
    for (const id of ['subject', 'description', 'productId']) assert.match(html, new RegExp(`<label[^>]*for="${id}"`))
    assert.match(html, /value="About your list"/)
    assert.match(text, /How urgent is it\?.*Send request/)
  })
})

describe('Billing', () => {
  const lists: Seed[] = [
    [['portal', 'invoices'], [invoice, { ...invoice, id: 13, number: 'INV-13', paymentStatus: 'Partially Paid', balanceDue: 1000, overdue: 0 },
      { ...invoice, id: 14, number: 'CR-1', stage: 'Credit Invoice' }]],
    [['portal', 'quotes'], [quote]],
  ]

  it('adds up what is left to pay, leaving credit notes out', async () => {
    const { text } = await draw(<BillingView />, { data: [ME, ...lists] })
    assert.match(text, /To pay, across 2 invoices ₹1,19,000\.00 1 invoice is overdue/)
    assert.match(text, /Credit note/)
    assert.match(text, /Quotation QT-3/)
  })

  it('takes the invoice stage at its word', async () => {
    const settled = { ...invoice, stage: 'Paid', overdue: false }
    const list = await draw(<BillingView />, { data: [ME, [['portal', 'invoices'], [settled]], [['portal', 'quotes'], []]] })
    assert.match(list.text, /No invoices are waiting to be paid/)
    const one = await draw(<DocumentView kind="invoice" id="12" downloadFailed={false} />, { data: [ME, [['portal', 'invoice', '12'], settled]] })
    assert.match(one.text, /Invoice INV-12 Paid/)
    assert.doesNotMatch(one.text, /Left to pay|Not paid yet/)
  })

  it('says when billing is not part of the account', async () => {
    const { text } = await draw(<BillingView />, { data: [NO_EXTRAS] })
    assert.match(text, /Billing is not part of your account/)
    assert.doesNotMatch(text, /₹/)
  })

  it('shows one invoice and one quotation with their PDF', async () => {
    const first = await draw(<DocumentView kind="invoice" id="12" downloadFailed />, { data: [ME, [['portal', 'invoice', '12'], invoice]] })
    assert.match(first.html, /href="\/api\/portal\/invoices\/12\/pdf"/)
    assert.match(first.text, /could not be downloaded/)
    assert.match(first.text, /Left to pay ₹1,18,000\.00/)
    const second = await draw(<DocumentView kind="quote" id="3" downloadFailed={false} />, { data: [ME, [['portal', 'quote', '3'], quote]] })
    assert.match(second.html, /href="\/api\/portal\/quotes\/3\/pdf"/)
    assert.match(second.text, /Quotation QT-3 .*Accepted .*Valid until 30 Nov 2026/)
  })
})

describe('Help, news and account', () => {
  it('groups the answers and keeps to the product asked about', async () => {
    const { text } = await draw(<HelpView product="Sample Payroll" />, { data: [ME, [['portal', 'faqs', ''], faqs]] })
    assert.match(text, /People .*How do I add a person\?/)
    assert.match(text, /General .*Who do I call\?/)
    assert.doesNotMatch(text, /something else/)
  })

  it('has empty states', async () => {
    assert.match((await draw(<HelpView product="" />, { data: [ME, [['portal', 'faqs', ''], []]] })).text, /No answers here yet/)
    assert.match((await draw(<UpdatesView />, { data: [ME, [['portal', 'updates'], []]] })).text, /No news yet/)
  })

  it('shows news, the account and a missing page', async () => {
    assert.match((await draw(<UpdatesView />, { data: [[['portal', 'updates'], product.updates]] })).text, /New ready date Date change\. 18 Dec 2026, Sample Payroll/)
    const account = await draw(<AccountView />, { data: [ME] })
    assert.match(account.text, /person@example\.test .*Change your password .*Sign out/)
    assert.match((await draw(<NotFoundView />)).text, /could not find|not found/i)
  })
})

describe('Signing in', () => {
  it('has labelled fields and says why the visitor is here', async () => {
    const { html, text } = await draw(<LoginView next="" reason="ended" />, { pathname: '/portal/login' })
    assert.match(html, /<label[^>]*for="login"/)
    assert.match(html, /<label[^>]*for="password"/)
    assert.match(html, /autoComplete="current-password"|autocomplete="current-password"/)
    assert.match(text, /You have been signed out/)
    assert.doesNotMatch((await draw(<LoginView next="" reason="toString" />)).html, /role="status"/)
  })

  it('welcomes an invited person, and explains a link that no longer works', async () => {
    const link = { valid: true, kind: 'invite', firstName: 'Test', supplierName: 'Example Supplier', loginHint: 'p•••@example.test' }
    const invited = await draw(<ActivateView token="t1" />, { data: [[['portal', 'activation', 't1'], link]] })
    assert.match(invited.text, /Welcome, Test .*You will sign in with p•••@example\.test/)
    const used = await draw(<ActivateView token="t2" />, { data: [[['portal', 'activation', 't2'], { ...link, valid: false }]] })
    assert.match(used.text, /This link does not work .*Ask Example Supplier/)
    assert.match((await draw(<ActivateView token="" />)).text, /This link does not work/)
  })
})

describe('The frame around every page', () => {
  it('names the supplier, marks the current page and offers only what the account has', async () => {
    const full = await draw(<PortalShell>page</PortalShell>, { data: [ME], pathname: '/portal/support/7' })
    assert.match(full.text, /Skip to the page Example Supplier Sample Organisation/)
    assert.match(full.html, /aria-current="page"[^>]*href="\/portal\/support"/)
    assert.match(full.html, /href="\/portal\/billing"/)
    const limited = await draw(<PortalShell>page</PortalShell>, { data: [NO_EXTRAS] })
    assert.doesNotMatch(limited.html, /href="\/portal\/(billing|support)"/)
  })
})
