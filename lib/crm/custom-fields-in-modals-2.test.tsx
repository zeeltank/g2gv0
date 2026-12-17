import assert from 'node:assert/strict'
import { afterEach, describe, it } from 'node:test'
import { disposeAll } from '../scaffolds/dom-test-kit'
import { textOf, typeInto } from '../fields/dom-helpers'
import type { ResolvedField } from '../fields/types'
import { screenKit, type Call } from '../leads/screen-kit'

/**
 * Custom fields (Platform Services > Field settings) in the Ticket, Quote, Sales order and Invoice modals: the real dialogs, the real service client and the real
 * hook, with only the network replaced by a small server (lib/leads/screen-kit.ts). The organisation has ONE required text field, "Source of enquiry" (id 11).
 *
 * What is proved, for each of the four:
 *   a. the field is drawn, in the scrolling form, after the modal's own fields and before the footer;
 *   b. Create with the answer empty is stopped on the client: the sentence is beside the field and NO create request is sent;
 *   c. Create with it filled sends ONE request whose body holds `custom_fields: { "11": "..." }` next to the modal's own fields;
 *   d. a 422 puts the server's sentence beside the field, keeps the modal open and the typed answer in place, and a second try can succeed.
 * And: an organisation with no custom field gets the modal it always had (nothing drawn, no `custom_fields` in the body); an edit asks for the `edit` form of
 * THAT record, shows what is stored, and sends only an answer that was changed; a second "New ..." starts with an empty answer; and the two "made from another
 * document" modes (a sales order from a quote, an invoice from a sales order) ask for required fields before the guarded conversion request is sent.
 */

afterEach(async () => { await disposeAll() })

type Screen = Awaited<ReturnType<typeof screenKit>>
type Kit = Screen['k']

const SOURCE: ResolvedField = {
  id: 11, key: 'source_of_enquiry', label: 'Source of enquiry', type: 'text', required: true, editable: true, masked: false,
  help_text: null, section: 'details', options: [], number_min: null, number_max: null, preset: null, reason: 'Yours: made by this organisation.',
}

const REQUIRED_SENTENCE = 'This field is required.'
const SERVER_SENTENCE = 'Source of enquiry must be one of the sources this organisation uses.'

const page = (items: unknown[]) => ({ status: 1, message: 'ok', data: { items, pagination: { current_page: 1, last_page: 1, per_page: 100, total: items.length } } })

interface Saved { method: string; path: string; body: Record<string, unknown> }

interface World {
  /** The fields the server resolves for the form. Default: the one required field. */
  fields?: ResolvedField[]
  /** What the server answers to a save. Default: success. */
  answer?: (call: Call, attempt: number) => unknown
}

interface Subject {
  name: string
  entity: string
  /** The route a create goes to; an edit goes to it with the record's id added. */
  route: string
  pathname: string
  load: () => Promise<unknown>
  /** The prop that holds the record being edited. */
  record: string
  /** The other props the modal needs. */
  props: Record<string, unknown>
  /** An existing record, as small as the modal allows. */
  existing: Record<string, unknown>
  create: string
  /** Fills what a person must fill before Create does anything. */
  fill: (k: Kit) => Promise<void>
  /** One of the modal's own fields that the request carries: where in the body, and what was typed. */
  own: { key: string; value: string }
}

async function typeById(k: Kit, id: string, text: string) {
  const element = k.one(`#${id}`)
  assert.ok(element, `#${id} is drawn`)
  await typeInto(k, element, text)
  await k.tick(20)
}

async function chooseFrom(k: Kit, box: RegExp, option: RegExp) {
  const trigger = k.all('[role="dialog"] button[role="combobox"]').find((b) => box.test(b.textContent ?? ''))
  assert.ok(trigger, `the ${box} box is drawn`)
  await k.click(trigger)
  await k.tick(40)
  const row = k.all('[role="option"]').find((o) => option.test(o.textContent ?? ''))
  assert.ok(row, `${option} is offered`)
  await k.click(row)
  await k.tick(40)
}

const chooseOwner = (k: Kit) => chooseFrom(k, /Choose an employee/, /Anil/)

async function press(k: Kit, label: string) {
  const button = k.all('[role="dialog"] button').find((b) => b.textContent?.trim() === label)
  assert.ok(button, `${label} is drawn`)
  await k.click(button)
  await k.tick(80)
}

async function waitFor(k: Kit, ok: () => boolean, what: string, ms = 4000) {
  const stop = Date.now() + ms
  while (!ok()) {
    if (Date.now() > stop) assert.fail(`timed out waiting for ${what}`)
    await k.tick(20)
  }
}

/** The input of the organisation's field, found the way a person finds it: by its label. */
function customInput(k: Kit): HTMLInputElement | null {
  const label = k.all('[role="dialog"] label').find((l) => (l.textContent ?? '').startsWith(SOURCE.label))
  const id = label?.getAttribute('for')
  return id ? (k.w.document.getElementById(id) as HTMLInputElement | null) : null
}

async function theField(k: Kit): Promise<HTMLInputElement> {
  await waitFor(k, () => customInput(k) !== null, 'the custom field to be drawn')
  return customInput(k) as HTMLInputElement
}

/** What the field's own message says: the elements its `aria-describedby` points to. */
function besideField(k: Kit, input: Element): string {
  return (input.getAttribute('aria-describedby') ?? '').split(/\s+/).filter(Boolean).map((id) => textOf(k.w.document.getElementById(id))).join(' ')
}

const SUBJECTS: Subject[] = [
  {
    name: 'Ticket', entity: 'crm_tickets', route: '/crm/tickets', pathname: '/module/crm/support/tickets',
    load: async () => (await import('../../components/domain/crm/create-ticket-modal')).CreateTicketModal,
    record: 'ticket', props: { ticketStatuses: [], ticketPriorities: [] },
    existing: { id: '41', title: 'Printer on fire', organizationId: null, contactId: null, productId: null, assetId: null, serviceContractId: null, status: 'Open', assignedTo: '2' },
    create: 'Create Ticket',
    fill: async (k) => { await typeById(k, 'ticket-title', 'Printer on fire') },
    own: { key: 'title', value: 'Printer on fire' },
  },
  {
    name: 'Quote', entity: 'crm_quotes', route: '/crm/quotes', pathname: '/module/crm/sales/quotes',
    load: async () => (await import('../../components/domain/crm/create-quote-modal')).CreateQuoteModal,
    record: 'quote', props: { quoteStages: [] },
    existing: { id: '41', subject: 'Annual plan', organizationId: null, contactId: null, opportunityId: null, assignedTo: '2' },
    create: 'Create Quote',
    fill: async (k) => { await typeById(k, 'quote-subject', 'Annual plan'); await chooseOwner(k) },
    own: { key: 'subject', value: 'Annual plan' },
  },
  {
    name: 'Sales order', entity: 'crm_sales_orders', route: '/crm/sales-orders', pathname: '/module/crm/sales/sales-orders',
    load: async () => (await import('../../components/domain/crm/create-sales-order-modal')).CreateSalesOrderModal,
    record: 'salesOrder', props: { soStages: [] },
    existing: { id: '41', subject: 'Greenfield order', organizationId: '135', contactId: null, opportunityId: null, quoteId: null, assignedTo: '2' },
    create: 'Create Sales Order',
    fill: async (k) => { await typeById(k, 'so-subject', 'Greenfield order'); await chooseFrom(k, /Choose an organization/, /Greenfield/); await chooseOwner(k) },
    own: { key: 'subject', value: 'Greenfield order' },
  },
  {
    name: 'Invoice', entity: 'crm_invoices', route: '/crm/invoices', pathname: '/module/crm/sales/invoices',
    load: async () => (await import('../../components/domain/crm/create-invoice-modal')).CreateInvoiceModal,
    record: 'invoice', props: { invoiceStages: [] },
    existing: { id: '41', subject: 'March invoice', organizationId: null, contactId: null, salesOrderId: null, assignedTo: '2' },
    create: 'Create Invoice',
    fill: async (k) => { await typeById(k, 'invoice-subject', 'March invoice'); await chooseOwner(k) },
    own: { key: 'subject', value: 'March invoice' },
  },
]

/** The modal in a fake page, the server behind it, and what the test needs to look at afterwards. */
async function open(subject: Subject, world: World = {}, props: Record<string, unknown> = {}) {
  const saved: Saved[] = []
  const asked: Call[] = []
  const messages: string[] = []
  const closes = { count: 0 }
  let attempt = 0

  const screen = await screenKit({
    pathname: subject.pathname,
    respond: (call): unknown => {
      const resolve = /\/field-settings\/resolve\/([^/]+)\/([^/]+)$/.exec(call.path)
      if (resolve) {
        asked.push(call)
        return { success: true, message: 'ok', data: { entity: resolve[1], surface: resolve[2], can_manage: false, fields: world.fields ?? [SOURCE] } }
      }
      if (call.path.endsWith('/table_data')) return [{ id: 2, first_name: 'Anil', last_name: 'Shah' }]
      if (call.method === 'GET' && /\/crm\/(organizations|contacts|opportunities|assets|service-contracts)$/.test(call.path)) {
        return page(call.path.endsWith('/organizations') ? [{ id: '135', name: 'Greenfield Public School' }] : [])
      }
      if ((call.method === 'POST' || call.method === 'PUT') && call.path.includes('/crm/')) {
        saved.push({ method: call.method, path: call.path, body: call.body as Record<string, unknown> })
        attempt += 1
        return world.answer ? world.answer(call, attempt) : { status: 1, message: 'Saved.', data: { id: '77' } }
      }
      return undefined
    },
  })

  const Modal = await subject.load()
  const modal = (isOpen: boolean) => screen.k.h(Modal, {
    isOpen,
    onClose: () => { closes.count += 1 },
    onSaved: (message: string) => { messages.push(message) },
    [subject.record]: null,
    ...subject.props,
    ...props,
  })
  const show = (isOpen: boolean) => screen.mount(modal(isOpen), 100)
  await show(true)

  return { ...screen, saved, asked, messages, closes, show }
}

for (const subject of SUBJECTS) {
  describe(`${subject.name} modal: custom fields`, () => {
    it('a. draws the organisation\'s field under "Additional details", after the modal\'s own fields and before the footer', async () => {
      const s = await open(subject)
      const input = await theField(s.k)
      const heading = s.k.all('[role="dialog"] h3').find((h) => textOf(h) === 'Additional details')
      assert.ok(heading, 'the section has its own heading')
      assert.equal(input.getAttribute('aria-required'), 'true', 'it is marked required')
      assert.ok(input.closest('.overflow-y-auto'), 'it sits in the scrolling form area')
      const footerButton = s.k.all('[role="dialog"] button').find((b) => b.textContent?.trim() === subject.create)!
      assert.ok(input.compareDocumentPosition(footerButton) & s.k.w.Node.DOCUMENT_POSITION_FOLLOWING, 'the footer comes after it')
      const ownField = s.k.all('[role="dialog"] input, [role="dialog"] textarea').filter((e) => /^(ticket|quote|so|invoice)-(description|solution)$/.test(e.id)).pop()
      assert.ok(ownField, 'the last of the modal\'s own fields is there')
      assert.ok(ownField.compareDocumentPosition(input) & s.k.w.Node.DOCUMENT_POSITION_FOLLOWING, 'and the custom field comes after it')
      assert.equal(s.asked.length, 1, 'the form was asked for once')
      assert.ok(s.asked[0].path.endsWith(`/resolve/${subject.entity}/create`), s.asked[0].path)
    })

    it('b. stops an empty required answer on the client: the sentence is beside the field and NO create request is sent', async () => {
      const s = await open(subject)
      const input = await theField(s.k)
      await subject.fill(s.k)
      await press(s.k, subject.create)

      assert.equal(s.saved.length, 0, 'nothing was sent')
      assert.equal(input.getAttribute('aria-invalid'), 'true')
      assert.equal(besideField(s.k, input), REQUIRED_SENTENCE)
      assert.match(s.k.bodyText(), /Some custom fields need attention\./, 'the banner says so too')
      assert.equal(s.k.all('[role="dialog"]').length, 1, 'the modal is still open')
      assert.equal(s.closes.count, 0)

      // Fixing it and trying again sends the one request.
      await typeInto(s.k, input, 'Walk-in')
      await press(s.k, subject.create)
      await waitFor(s.k, () => s.saved.length >= 1, 'the create request once the answer was typed')
      assert.equal(s.saved.length, 1)
      assert.deepEqual(s.saved[0].body.custom_fields, { '11': 'Walk-in' })
      assert.equal(besideField(s.k, input), '', 'and the sentence is gone')
    })

    it('c. sends the answer in the SAME create request, next to the modal\'s own fields', async () => {
      const s = await open(subject)
      const input = await theField(s.k)
      await subject.fill(s.k)
      await typeInto(s.k, input, 'Walk-in')
      await press(s.k, subject.create)
      await waitFor(s.k, () => s.saved.length >= 1, 'the create request')

      assert.equal(s.saved.length, 1, 'one request, not a second one for the answers')
      const request = s.saved[0]
      assert.equal(request.method, 'POST')
      assert.ok(request.path.endsWith(subject.route), request.path)
      assert.deepEqual(request.body.custom_fields, { '11': 'Walk-in' })
      assert.equal(request.body[subject.own.key], subject.own.value, 'the modal\'s own field travels in the same body')
      assert.deepEqual(s.messages, ['Saved.'])
      assert.equal(s.closes.count, 1, 'and the modal was closed')
    })

    it('d. puts a 422 sentence beside the field, keeps the modal open and the typed answer, and a second try can succeed', async () => {
      const s = await open(subject, {
        answer: (_call, attempt) => attempt === 1
          ? { __status: 422, status: 0, message: 'The given data was invalid.', errors: { 'custom_fields.11': [SERVER_SENTENCE] } }
          : { status: 1, message: 'Saved.', data: { id: '77' } },
      })
      const input = await theField(s.k)
      await subject.fill(s.k)
      await typeInto(s.k, input, 'Carrier pigeon')
      await press(s.k, subject.create)
      await waitFor(s.k, () => besideField(s.k, input) !== '', 'the server\'s sentence')

      assert.equal(s.saved.length, 1, 'the request went out once')
      assert.deepEqual(s.saved[0].body.custom_fields, { '11': 'Carrier pigeon' })
      assert.equal(besideField(s.k, input), SERVER_SENTENCE)
      assert.equal(input.getAttribute('aria-invalid'), 'true')
      assert.match(s.k.bodyText(), /The given data was invalid\./, 'the banner carries the server\'s message')
      assert.equal(s.k.all('[role="dialog"]').length, 1, 'the modal is still open')
      assert.equal(s.closes.count, 0)
      assert.deepEqual(s.messages, [])
      assert.equal(input.value, 'Carrier pigeon', 'what was typed is still there')

      await typeInto(s.k, input, 'Referral')
      await press(s.k, subject.create)
      await waitFor(s.k, () => s.saved.length >= 2, 'the second request')
      assert.deepEqual(s.saved[1].body.custom_fields, { '11': 'Referral' })
      assert.equal(s.closes.count, 1)
      assert.deepEqual(s.messages, ['Saved.'])
    })

    it('an organisation with no custom field gets the modal it always had: nothing drawn, no custom_fields in the body', async () => {
      const s = await open(subject, { fields: [] })
      await waitFor(s.k, () => s.asked.length >= 1, 'the form to be asked for')
      await s.k.tick(60)
      assert.equal(customInput(s.k), null)
      assert.ok(!s.k.all('[role="dialog"] h3').some((h) => textOf(h) === 'Additional details'), 'no heading over an empty panel')

      await subject.fill(s.k)
      await press(s.k, subject.create)
      await waitFor(s.k, () => s.saved.length >= 1, 'the create request')
      assert.equal(s.saved.length, 1)
      assert.equal('custom_fields' in s.saved[0].body, false)
      assert.equal(s.saved[0].body[subject.own.key], subject.own.value)
    })

    it('an edit asks for the edit form of THAT record, shows what is stored, and sends only an answer that was changed', async () => {
      const stored: ResolvedField = { ...SOURCE, value: 'Referral' }
      const s = await open(subject, { fields: [stored] }, { [subject.record]: subject.existing })
      const input = await theField(s.k)

      assert.equal(s.asked.length, 1)
      assert.ok(s.asked[0].path.endsWith(`/resolve/${subject.entity}/edit`), s.asked[0].path)
      assert.equal(s.asked[0].query.get('record'), '41')
      assert.equal(input.value, 'Referral', 'the stored answer is shown')

      await press(s.k, 'Save Changes')
      await waitFor(s.k, () => s.saved.length >= 1, 'the first save')
      assert.equal(s.saved[0].method, 'PUT')
      assert.ok(s.saved[0].path.endsWith(`${subject.route}/41`), s.saved[0].path)
      assert.equal('custom_fields' in s.saved[0].body, false, 'an untouched answer is never rewritten')

      await typeInto(s.k, input, 'Web')
      await press(s.k, 'Save Changes')
      await waitFor(s.k, () => s.saved.length >= 2, 'the second save')
      assert.deepEqual(s.saved[1].body.custom_fields, { '11': 'Web' }, 'a changed answer is sent')
    })

    it('a second "New" starts with the answer empty, not with what was typed the time before', async () => {
      const s = await open(subject)
      const input = await theField(s.k)
      await typeInto(s.k, input, 'Walk-in')
      assert.equal(input.value, 'Walk-in')

      await s.show(false)
      assert.equal(s.k.all('[role="dialog"]').length, 0, 'closed')
      await s.show(true)
      const again = await theField(s.k)
      assert.equal(again.value, '', 'a new one starts empty')
    })
  })
}

/**
 * KNOWN GAP in the shared hook, not in the modals (lib/fields/use-custom-fields.ts was out of bounds for this change): when a modal is opened again its answers ARE
 * cleared (test "a second New starts with the answer empty"), but the hook still holds the SENTENCES it showed. They are tagged with the same `entity|surface|record`
 * key as before, so they come back: a stopped Create, a Cancel and a new "New ..." shows "This field is required." under an empty, untouched field until the next Create.
 * Marked `todo`: it is reported here, it does not fail the run, and it turns green once the hook forgets its sentences while the form is switched off.
 */
describe('custom fields in a modal that is opened again', () => {
  it('a second "New" after a stopped Create shows no sentence left over from the time before', async () => {
    const subject = SUBJECTS[0]
    const s = await open(subject)
    const input = await theField(s.k)
    await subject.fill(s.k)
    await press(s.k, subject.create)
    assert.equal(besideField(s.k, input), REQUIRED_SENTENCE, 'the sentence is shown after the stopped Create')

    await s.show(false)
    await s.show(true)
    const again = await theField(s.k)
    assert.equal(again.value, '')
    assert.equal(besideField(s.k, again), '', 'no sentence from the time before')
  })
})

describe('the two "made from another document" modes ask for required custom fields', () => {
  it('a sales order made from a quote: required fields are asked, an empty answer is stopped, and the conversion request carries the answer', async () => {
    const subject = SUBJECTS.find((x) => x.name === 'Sales order')!
    const s = await open(subject, {}, { prefillFromQuoteId: '9' })
    const input = await theField(s.k)
    await press(s.k, 'Create Sales Order')
    assert.equal(s.saved.length, 0, 'a missing required answer stops the conversion')
    assert.equal(besideField(s.k, input), REQUIRED_SENTENCE)

    await typeInto(s.k, input, 'PO-9')
    await press(s.k, 'Create Sales Order')
    await waitFor(s.k, () => s.saved.length >= 1, 'the from-quote request after the required answer')
    assert.equal(s.saved.length, 1)
    assert.ok(s.saved[0].path.endsWith('/crm/sales-orders/from-quote/9'), s.saved[0].path)
    assert.deepEqual(s.saved[0].body.custom_fields, { '11': 'PO-9' })
    assert.equal(s.closes.count, 1)
  })

  it('an invoice made from a sales order: required fields are asked, an empty answer is stopped, and the conversion request carries the answer', async () => {
    const subject = SUBJECTS.find((x) => x.name === 'Invoice')!
    const s = await open(subject, {}, { prefillFromSalesOrderId: '5' })
    const input = await theField(s.k)
    await press(s.k, 'Create Invoice')
    assert.equal(s.saved.length, 0, 'a missing required answer stops the conversion')
    assert.equal(besideField(s.k, input), REQUIRED_SENTENCE)

    await typeInto(s.k, input, 'INV-5')
    await press(s.k, 'Create Invoice')
    await waitFor(s.k, () => s.saved.length >= 1, 'the from-sales-order request after the required answer')
    assert.equal(s.saved.length, 1)
    assert.ok(s.saved[0].path.endsWith('/crm/invoices/from-sales-order/5'), s.saved[0].path)
    assert.deepEqual(s.saved[0].body.custom_fields, { '11': 'INV-5' })
    assert.equal(s.closes.count, 1)
  })
})
