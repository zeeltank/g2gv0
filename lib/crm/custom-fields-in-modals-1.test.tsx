import assert from 'node:assert/strict'
import { afterEach, describe, it } from 'node:test'
import { disposeAll } from '../scaffolds/dom-test-kit'
import { textOf, typeInto, type Kit } from '../fields/dom-helpers'
import type { ResolvedField } from '../fields/types'
import type { Campaign, CrmOpportunity, Lead, Organization } from '../../types/crm'
import { campaign } from '../campaigns/fixtures'
import { withCampaignExtras } from '../campaigns/model'
import { screenKit as campaignsKit } from '../campaigns/screen-kit'
import { lead } from '../leads/fixtures'
import { screenKit, type Call } from '../leads/screen-kit'
import { listAnswer, pipelineAnswer } from '../opportunities/fixtures'
import { screenKit as opportunitiesKit } from '../opportunities/screen-kit'

/**
 * The organisation's own questions (Platform Services > Field settings) inside the Sales and Marketing Add / Edit dialogs, driven as a person meets them: the
 * real dialogs, the real hook and section, the real service clients, only the network replaced. The server's own checks are not run here; what is proved is
 * what each dialog asks for, draws, refuses before sending, sends, and shows when the server refuses.
 *
 * The Lead dialog is covered in full (registry key `crm_leads`, screens `create` and `edit`). The Organization, Opportunity and Campaign dialogs (`crm_organizations`,
 * `crm_opportunities`, `crm_campaigns`) are the same wiring in three more files, so each gets one whole create flow and one edit check.
 */

const SOURCE: ResolvedField = {
  id: 11, key: 'source_of_enquiry', label: 'Source of enquiry', type: 'text', required: true, editable: true, masked: false,
  help_text: null, section: 'details', options: [], number_min: null, number_max: null, preset: null, reason: 'Yours: made by this organisation.',
}

const SENTENCE = 'Source of enquiry is not one of the sources this organisation uses.'

/** The platform's envelope for the fields of one screen of one kind of record (what `GET /api/platform/field-settings/resolve/{entity}/{surface}` answers). */
const resolved = (entity: string, surface: 'create' | 'edit', fields: ResolvedField[]) => ({ success: true, message: 'ok', data: { entity, surface, can_manage: false, fields } })

/** What the server answers a refused save with: a 422 that names the field it is about. */
const refusal = (sentence: string) => ({ status: 0, message: 'The given data was invalid.', errors: { 'custom_fields.11': [sentence] }, __status: 422 })

/** Whatever the current test mounted: put back the real `fetch` after it. */
let active: { restore: () => void } | null = null

afterEach(async () => {
  active?.restore()
  active = null
  await disposeAll()
})

// ── What a person does in the page ─────────────────────────────────────────────────────────────────────────────────────────────────────────

/** The control of the question with this label, found the way a person does: the label points at it. */
function control(k: Kit, label: string) {
  const tag = k.all('[role="dialog"] label').find((candidate) => textOf(candidate).replace(/\*$/, '') === label)
  const id = tag?.getAttribute('for')
  return id ? (k.one(`[id="${id}"]`) as HTMLInputElement | null) : null
}

/** The same, for a test that needs the question to be there: it says so plainly when it is not. */
function question(k: Kit, label = 'Source of enquiry') {
  const found = control(k, label)
  assert.ok(found, `the question "${label}" is drawn`)
  return found
}

/** The sentence the page gives beside a control (the text its `aria-describedby` points at). */
function sentenceBeside(k: Kit, element: HTMLElement | null) {
  const id = element?.getAttribute('aria-describedby')
  return id ? textOf(k.one(`[id="${id}"]`)) : ''
}

async function press(k: Kit, label: string) {
  const button = k.all('[role="dialog"] button').find((candidate) => candidate.textContent?.trim() === label)
  assert.ok(button, `${label} is drawn`)
  await k.click(button)
  await k.tick(80)
}

/** Chooses the first person in the owner box (a new organization, opportunity or campaign needs one to be saved). */
async function chooseOwner(k: Kit) {
  const box = k.all('[role="dialog"] button[role="combobox"]').find((candidate) => /Choose an employee/.test(candidate.textContent ?? ''))
  assert.ok(box, 'the owner box is drawn')
  await k.click(box)
  await k.tick(40)
  const option = k.all('[role="option"]').find((candidate) => /Anil/.test(candidate.textContent ?? ''))
  assert.ok(option, 'Anil is among the people')
  await k.click(option)
  await k.tick(40)
}

/** True when `after` comes later on the page than `before`, by the browser's own document order (`Node.DOCUMENT_POSITION_FOLLOWING` is bit 4). */
const follows = (before: Element, after: Element) => Boolean(before.compareDocumentPosition(after) & 4)

// ── The Lead dialog ────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────

const leadPicklists = { leadStatus: [], leadSource: [], industry: [], rating: [] }

interface OpenOpts {
  /** The lead being edited; leave out for a new one. */
  existing?: Lead | null
  /** The fields the organisation has for this screen (default: one required question). */
  fields?: ResolvedField[]
  /** The stored answers of the lead being edited, by field id. */
  stored?: Record<number, string | null>
  /** What the server answers each attempt to create a lead with (default: it accepts). */
  onPost?: (call: Call, attempt: number) => unknown
  /** Starts with the dialog closed. */
  closed?: boolean
}

async function openLead(opts: OpenOpts = {}) {
  const fields = opts.fields ?? [SOURCE]
  let attempts = 0
  const screen = await screenKit({
    pathname: '/module/crm/marketing/leads',
    respond: (call: Call) => {
      if (call.path.endsWith('/field-settings/resolve/crm_leads/create')) return resolved('crm_leads', 'create', fields)
      if (call.path.endsWith('/field-settings/resolve/crm_leads/edit')) return resolved('crm_leads', 'edit', fields.map((field) => ({ ...field, value: opts.stored?.[field.id] ?? null })))
      if (call.path.endsWith('/table_data')) return [{ id: 2, first_name: 'Anil', last_name: 'Shah' }, { id: 9, first_name: 'Ravi', last_name: 'Iyer' }]
      if (call.path.endsWith('/product-master/lines')) return { status: 1, data: [] }
      if (call.method === 'POST' && call.path.endsWith('/crm/leads')) {
        attempts += 1
        return opts.onPost?.(call, attempts) ?? { status: 1, message: 'Lead created.', data: lead({ id: '60' }) }
      }
      if (call.method === 'PUT' && call.path.includes('/crm/leads/')) return { status: 1, message: 'Lead updated.', data: lead() }
      return undefined
    },
  })
  active = screen

  const { CreateLeadModal } = await import('../../components/domain/crm/create-lead-modal')
  const saved: string[] = []
  const closed: string[] = []
  const props = (over: Record<string, unknown> = {}) => ({
    isOpen: true, onClose: () => { closed.push('closed') }, onSaved: (message: string) => { saved.push(message) }, lead: opts.existing ?? null, picklists: leadPicklists, ...over,
  })
  const show = (over: Record<string, unknown> = {}, settle = 60) => screen.mount(screen.k.h(CreateLeadModal, props(over)), settle)
  await show({ isOpen: !opts.closed })

  const { k } = screen
  const sent = (method: string) => screen.calls.filter((call) => call.method === method && call.path.includes('/crm/leads'))
  const resolveCalls = () => screen.calls.filter((call) => call.path.includes('/field-settings/resolve/'))

  return { ...screen, saved, closed, show, sent, resolveCalls, type: (id: string, text: string) => typeInto(k, k.one(`#${id}`) as Element, text) }
}

describe('custom fields in the Add / Edit Lead dialog', () => {
  it('(a) asks for the fields of a NEW lead only once the dialog is open, and draws them under "Additional details", after the last built-in box and before the buttons', async () => {
    const s = await openLead({ closed: true })
    assert.deepEqual(s.resolveCalls(), [], 'a closed dialog loads nothing')
    assert.equal(s.k.all('[role="dialog"]').length, 0)

    await s.show()
    const asked = s.resolveCalls()
    assert.equal(asked.length, 1, 'one request for the fields')
    assert.ok(asked[0].path.endsWith('/field-settings/resolve/crm_leads/create'), 'the registry key of a lead, on the create screen')
    assert.equal(asked[0].query.has('record'), false, 'a new lead has no record to ask about')

    const box = control(s.k, 'Source of enquiry')
    assert.ok(box, 'the question is drawn, its label pointing at its box')
    assert.equal(box.getAttribute('aria-required'), 'true', 'and it says it is required')
    const heading = s.k.all('[role="dialog"] h3').find((candidate) => textOf(candidate) === 'Additional details')
    assert.ok(heading, 'under the section\'s own heading')
    assert.ok(heading.closest('.overflow-y-auto'), 'inside the scrolling form area')

    const text = s.k.bodyText()
    assert.ok(text.indexOf('Email Opt Out') < text.indexOf('Additional details'), 'after the last built-in field')
    assert.ok(text.indexOf('Additional details') < text.indexOf('Create Lead'), 'before the footer')
  })

  it('with no custom field the dialog is the one it always was: nothing drawn and no `custom_fields` in the request', async () => {
    const s = await openLead({ fields: [] })
    assert.equal(s.k.all('[role="dialog"] h3').length, 0, 'no heading over an empty section')
    assert.equal(s.k.bodyText().includes('Additional details'), false)

    await s.type('lead-last-name', 'Menon')
    await press(s.k, 'Create Lead')
    const posts = s.sent('POST')
    assert.equal(posts.length, 1)
    assert.equal('custom_fields' in (posts[0].body as object), false)
    assert.deepEqual(s.saved, ['Lead created.'])
  })

  it('(b) a required question left empty is stopped on the client, with the sentence beside it, and NO create request is sent', async () => {
    const s = await openLead()
    await s.type('lead-last-name', 'Menon')
    await press(s.k, 'Create Lead')

    assert.equal(s.sent('POST').length, 0, 'nothing was sent')
    assert.deepEqual(s.saved, [], 'and nothing was saved')
    const box = question(s.k)
    assert.equal(box.getAttribute('aria-invalid'), 'true')
    assert.equal(sentenceBeside(s.k, box), 'This field is required.', 'the sentence is beside the question')
    assert.ok(s.k.bodyText().includes('Some custom fields need attention.'), 'and the dialog says why it did not save')
    assert.ok(s.k.one('[role="dialog"]'), 'the dialog stays open')
  })

  it('(c) a filled question goes in the SAME request: ONE create call whose body has `custom_fields` next to the lead\'s own fields', async () => {
    const s = await openLead()
    await s.type('lead-last-name', 'Menon')
    await typeInto(s.k, question(s.k), 'Trade fair')
    await press(s.k, 'Create Lead')

    const posts = s.sent('POST')
    assert.equal(posts.length, 1, 'one create request, not a second one for the answers')
    const body = posts[0].body as Record<string, unknown>
    assert.deepEqual(body.custom_fields, { '11': 'Trade fair' })
    assert.equal(body.lastName, 'Menon', 'next to the lead\'s own fields')
    assert.equal(body.assignedTo, '2', 'whose owner is still the signed-in person')
    assert.equal(s.sent('PUT').length, 0)
    assert.deepEqual(s.saved, ['Lead created.'])
    assert.equal(s.closed.length, 1, 'and the dialog closes')
  })

  it('(d) a 422 about the question puts the server\'s sentence beside it and keeps the dialog open, and the answer can be corrected and sent again', async () => {
    const s = await openLead({ onPost: (_call, attempt) => (attempt === 1 ? refusal(SENTENCE) : undefined) })
    await s.type('lead-last-name', 'Menon')
    await typeInto(s.k, question(s.k), 'Carrier pigeon')
    await press(s.k, 'Create Lead')

    assert.equal(s.sent('POST').length, 1, 'the client let it through, the server refused it')
    const box = question(s.k)
    assert.equal(box.getAttribute('aria-invalid'), 'true')
    assert.equal(sentenceBeside(s.k, box), SENTENCE, 'the server\'s own sentence, beside the question')
    assert.equal(box.value, 'Carrier pigeon', 'what was typed is still there')
    assert.deepEqual(s.saved, [], 'not saved')
    assert.deepEqual(s.closed, [], 'not closed')
    assert.ok(s.k.one('[role="dialog"]'), 'the dialog is still open')
    assert.ok(s.k.bodyText().includes('The given data was invalid.'), 'with the server\'s message in the banner as before')

    await typeInto(s.k, box, 'Referral')
    await press(s.k, 'Create Lead')
    const posts = s.sent('POST')
    assert.equal(posts.length, 2, 'the corrected answer is sent again')
    assert.deepEqual((posts[1].body as { custom_fields?: unknown }).custom_fields, { '11': 'Referral' })
    assert.deepEqual(s.saved, ['Lead created.'])
    assert.equal(sentenceBeside(s.k, question(s.k)), '', 'and the old sentence is gone')
  })

  it('(d2) when the lead was made but its answers could not be stored, what the page is told says so in the server\'s own words, and says nothing extra when they were stored', async () => {
    const sentence = 'The save worked, but the custom fields could not be saved. Send them again from the record\'s page.'
    const s = await openLead({ onPost: () => ({ status: 1, message: 'Lead created.', data: lead({ id: '60' }), custom_fields: { error: sentence } }) })
    await s.type('lead-last-name', 'Menon')
    await typeInto(s.k, question(s.k), 'Trade fair')
    await press(s.k, 'Create Lead')
    assert.deepEqual(s.saved, [`Lead created. Its custom fields were NOT saved: ${sentence}`])
    await disposeAll()
    active?.restore()

    const fine = await openLead({ onPost: () => ({ status: 1, message: 'Lead created.', data: lead({ id: '61' }), custom_fields: { saved: 1, ignored: [], invalid: {} } }) })
    active = fine
    await fine.type('lead-last-name', 'Menon')
    await typeInto(fine.k, question(fine.k), 'Trade fair')
    await press(fine.k, 'Create Lead')
    assert.deepEqual(fine.saved, ['Lead created.'])
  })

  it('a second "New Lead" starts empty: closing the dialog does not keep what was typed in the question', async () => {
    const s = await openLead()
    await typeInto(s.k, question(s.k), 'Left over')
    assert.equal(question(s.k).value, 'Left over')

    await s.show({ isOpen: false })
    assert.equal(s.k.all('[role="dialog"]').length, 0, 'closed')
    await s.show({ isOpen: true })
    assert.equal(question(s.k).value, '', 'opened again: empty')

    await s.type('lead-last-name', 'Menon')
    await press(s.k, 'Create Lead')
    assert.equal(s.sent('POST').length, 0, 'and the empty required question stops the save again')
  })

  it('EDIT: asks for the fields of THIS lead, shows what is stored, sends nothing for an untouched answer, and only the changed one otherwise', async () => {
    const existing = lead({ id: '41', assignedTo: '9' })
    const s = await openLead({ existing, stored: { 11: 'Trade fair' } })

    const asked = s.resolveCalls()
    assert.equal(asked.length, 1)
    assert.ok(asked[0].path.endsWith('/field-settings/resolve/crm_leads/edit'), 'the edit screen')
    assert.equal(asked[0].query.get('record'), '41', 'of lead 41')
    assert.equal(question(s.k).value, 'Trade fair', 'the stored answer is in the box')

    await press(s.k, 'Save Changes')
    const first = s.sent('PUT')
    assert.equal(first.length, 1)
    assert.equal('custom_fields' in (first[0].body as object), false, 'untouched: the answer is not sent back')
    assert.equal((first[0].body as { assignedTo?: string }).assignedTo, '9', 'the lead\'s own fields are saved as before')

    await typeInto(s.k, question(s.k), 'Referral')
    await press(s.k, 'Save Changes')
    const second = s.sent('PUT')
    assert.equal(second.length, 2)
    assert.deepEqual((second[1].body as { custom_fields?: unknown }).custom_fields, { '11': 'Referral' }, 'changed: only that answer, under its field id')
    assert.equal(s.sent('POST').length, 0, 'an edit is never a create')
  })

  it('EDIT: clearing a required answer is stopped on the client and nothing is sent', async () => {
    const existing = lead({ id: '41', assignedTo: '9' })
    const s = await openLead({ existing, stored: { 11: 'Trade fair' } })

    await typeInto(s.k, question(s.k), '')
    await press(s.k, 'Save Changes')
    assert.equal(s.sent('PUT').length, 0)
    assert.equal(sentenceBeside(s.k, question(s.k)), 'This field is required.')
    assert.ok(s.k.bodyText().includes('Some custom fields need attention.'))
  })
})

// ── The Organization, Opportunity and Campaign dialogs ─────────────────────────────────────────────────────────────────────────────────────

/** What differs between the three dialogs: the registry key, the words and boxes a person meets, and where the create request goes. */
interface Shape {
  entity: string
  /** The words on the create button, and the end of the path the request goes to. */
  create: string
  endpoint: string
  /** The id of the name box (the one built-in box a new record cannot do without), and of the last built-in box (the section comes after it). */
  nameBox: string
  lastBox: string
}

const ORGANIZATION: Shape = { entity: 'crm_organizations', create: 'Create Organization', endpoint: '/crm/organizations', nameBox: 'org-name', lastBox: 'org-description' }
const OPPORTUNITY: Shape = { entity: 'crm_opportunities', create: 'Create Opportunity', endpoint: '/crm/opportunities', nameBox: 'opp-name', lastBox: 'opp-description' }
const CAMPAIGN: Shape = { entity: 'crm_campaigns', create: 'Create Campaign', endpoint: '/crm/campaigns', nameBox: 'campaign-name', lastBox: 'campaign-description' }

/** What the server says to one of these dialogs: the questions of its record kind, the people to choose from, and a create endpoint that refuses the FIRST save with a 422. */
function serverFor(shape: Shape, extra: (call: Call) => unknown = () => undefined) {
  let attempts = 0
  return (call: Call): unknown => {
    if (call.path.endsWith(`/field-settings/resolve/${shape.entity}/create`)) return resolved(shape.entity, 'create', [SOURCE])
    if (call.path.endsWith(`/field-settings/resolve/${shape.entity}/edit`)) return resolved(shape.entity, 'edit', [{ ...SOURCE, value: 'Trade fair' }])
    if (call.path.endsWith('/table_data')) return [{ id: 2, first_name: 'Anil', last_name: 'Shah' }]
    if (call.path.endsWith('/product-master/lines')) return { status: 1, data: [] }
    if (call.method === 'POST' && call.path.endsWith(shape.endpoint)) {
      attempts += 1
      return attempts === 1 ? refusal(SENTENCE) : { status: 1, message: 'Saved.', data: { id: '31', name: 'Saved' } }
    }
    if (call.method === 'PUT' && call.path.includes(`${shape.endpoint}/`)) return { status: 1, message: 'Saved.', data: { id: '31', name: 'Saved' } }
    return extra(call)
  }
}

interface Mounted {
  k: Kit
  calls: Call[]
  saved: string[]
  /** Opens or closes the dialog (the same one, still mounted, as a list screen keeps it). */
  show: (isOpen: boolean) => Promise<void>
  /** How many times it asked for fields while it was still closed. */
  whileClosed: number
}

/** Mounts a dialog closed, as a list or a detail screen keeps it, notes what it asked for meanwhile, and then opens it. */
async function openAfterClosed(calls: Call[], show: (isOpen: boolean) => Promise<void>) {
  await show(false)
  const whileClosed = calls.filter((call) => call.path.includes('/field-settings/resolve/')).length
  await show(true)
  return whileClosed
}

async function mountOrganization(existing: Organization | null): Promise<Mounted> {
  const screen = await screenKit({ pathname: '/module/crm/marketing/organizations', respond: serverFor(ORGANIZATION) })
  active = screen
  const { CreateOrganizationModal } = await import('../../components/domain/crm/create-organization-modal')
  const saved: string[] = []
  const picklists = { accountType: [], industry: [], rating: [] }
  const show = (isOpen: boolean) => screen.mount(screen.k.h(CreateOrganizationModal, { isOpen, onClose: () => undefined, onSaved: (message: string) => { saved.push(message) }, organization: existing, picklists }), 80)
  const whileClosed = await openAfterClosed(screen.calls, show)
  return { k: screen.k, calls: screen.calls, saved, show, whileClosed }
}

async function mountOpportunity(existing: CrmOpportunity | null): Promise<Mounted> {
  const respond = serverFor(OPPORTUNITY, (call) => {
    if (call.path.endsWith('/crm/opportunities/pipeline')) return pipelineAnswer()
    if (call.path.endsWith('/crm/organizations')) return listAnswer([])
    return undefined
  })
  const screen = await opportunitiesKit({ respond })
  active = screen
  const { CreateOpportunityModal } = await import('../../components/domain/crm/create-opportunity-modal')
  const saved: string[] = []
  const picklists = { salesStage: [], leadSource: [], potentialType: [], forecastCategory: [] }
  const show = (isOpen: boolean) => screen.mount(screen.k.h(CreateOpportunityModal, { isOpen, onClose: () => undefined, onSaved: (message: string) => { saved.push(message) }, opportunity: existing, picklists }), 80)
  const whileClosed = await openAfterClosed(screen.calls, show)
  return { k: screen.k, calls: screen.calls, saved, show, whileClosed }
}

async function mountCampaign(existing: Campaign | null): Promise<Mounted> {
  const screen = await campaignsKit({ respond: serverFor(CAMPAIGN) })
  active = screen
  const { CreateCampaignModal } = await import('../../components/domain/crm/create-campaign-modal')
  const saved: string[] = []
  const picklists = { campaignType: [], campaignStatus: [], expectedResponse: [] }
  const show = (isOpen: boolean) => screen.mount(screen.k.h(CreateCampaignModal, { isOpen, onClose: () => undefined, onSaved: (message: string) => { saved.push(message) }, campaign: existing, picklists }), 80)
  const whileClosed = await openAfterClosed(screen.calls, show)
  return { k: screen.k, calls: screen.calls, saved, show, whileClosed }
}

/**
 * One whole create flow, the same in each dialog: the question is drawn in its place; an empty required answer is stopped before anything is sent; the filled
 * answer goes in the ONE create request; the server's first refusal puts its sentence beside the question and keeps the dialog open; the corrected answer is saved.
 */
async function createFlow({ k, calls, saved, show, whileClosed }: Mounted, shape: Shape) {
  const posts = () => calls.filter((call) => call.method === 'POST' && call.path.endsWith(shape.endpoint))
  assert.equal(whileClosed, 0, 'a closed dialog loads nothing')
  const asked = calls.filter((call) => call.path.includes('/field-settings/resolve/'))
  assert.equal(asked.length, 1, 'one request for the fields, once it opened')
  assert.ok(asked[0].path.endsWith(`/field-settings/resolve/${shape.entity}/create`), `the registry key ${shape.entity}, on the create screen`)

  const heading = k.all('[role="dialog"] h3').find((candidate) => textOf(candidate) === 'Additional details')
  assert.ok(heading, 'the section is drawn under its heading')
  assert.ok(heading.closest('.overflow-y-auto'), 'inside the scrolling form area')
  assert.ok(follows(k.one(`#${shape.lastBox}`)!, heading), 'after the last built-in box')
  const button = k.all('[role="dialog"] button').find((candidate) => candidate.textContent?.trim() === shape.create)
  assert.ok(button, `${shape.create} is drawn`)
  assert.ok(follows(heading, button), 'and before the footer')

  await typeInto(k, k.one(`#${shape.nameBox}`) as Element, 'Lotus')
  await chooseOwner(k)

  await press(k, shape.create)
  assert.equal(posts().length, 0, 'an empty required answer is stopped on the client: nothing is sent')
  assert.equal(sentenceBeside(k, question(k)), 'This field is required.')
  assert.ok(k.bodyText().includes('Some custom fields need attention.'))

  await typeInto(k, question(k), 'Carrier pigeon')
  await press(k, shape.create)
  assert.equal(posts().length, 1, 'ONE create request')
  const body = posts()[0].body as Record<string, unknown>
  assert.deepEqual(body.custom_fields, { '11': 'Carrier pigeon' }, 'carrying the answer')
  assert.equal(body.name, 'Lotus', 'next to the record\'s own fields')
  assert.equal(sentenceBeside(k, question(k)), SENTENCE, 'the server\'s refusal is beside the question')
  assert.deepEqual(saved, [], 'not saved')
  assert.ok(k.one('[role="dialog"]'), 'and the dialog stays open')

  await typeInto(k, question(k), 'Referral')
  await press(k, shape.create)
  assert.equal(posts().length, 2)
  assert.deepEqual((posts()[1].body as { custom_fields?: unknown }).custom_fields, { '11': 'Referral' })
  assert.deepEqual(saved, ['Saved.'])

  await show(false)
  await show(true)
  assert.equal(question(k).value, '', 'a second new record starts empty: closing the dialog does not keep what was typed in the question')
}

/** Editing asks for the fields of THIS record, shows what is stored, and sends no answer back that was not changed. */
async function editFlow({ k, calls, whileClosed }: Mounted, shape: Shape, id: string) {
  assert.equal(whileClosed, 0, 'a closed dialog loads nothing, even with a record in hand')
  const asked = calls.filter((call) => call.path.includes('/field-settings/resolve/'))
  assert.equal(asked.length, 1, 'one request for the fields, once it opened')
  assert.ok(asked[0].path.endsWith(`/field-settings/resolve/${shape.entity}/edit`), `the registry key ${shape.entity}, on the edit screen`)
  assert.equal(asked[0].query.get('record'), id, `of record ${id}`)
  assert.equal(question(k).value, 'Trade fair', 'the stored answer is in the box')

  await press(k, 'Save Changes')
  const put = calls.filter((call) => call.method === 'PUT' && call.path.includes(`${shape.endpoint}/${id}`))
  assert.equal(put.length, 1, 'the record was saved')
  assert.equal('custom_fields' in (put[0].body as object), false, 'an untouched answer is not sent back')
}

describe('custom fields in the Organization dialog', () => {
  it('create: the question is drawn in its place, checked before sending, sent in the one request, and the server\'s refusal is shown beside it', async () => {
    await createFlow(await mountOrganization(null), ORGANIZATION)
  })

  it('edit: asks for the fields of this organization and sends nothing for an untouched answer', async () => {
    const organization = { id: '135', name: 'Greenfield Public School', billingCity: null, billingState: null, billingCountry: null, assignedTo: '2', parentId: null, emailOptOut: false } as Organization
    await editFlow(await mountOrganization(organization), ORGANIZATION, '135')
  })
})

describe('custom fields in the Opportunity dialog', () => {
  it('create: the question is drawn in its place, checked before sending, sent in the one request, and the server\'s refusal is shown beside it', async () => {
    await createFlow(await mountOpportunity(null), OPPORTUNITY)
  })

  it('edit: asks for the fields of this opportunity and sends nothing for an untouched answer', async () => {
    const opportunity = { id: '31', name: 'Deal', organizationId: null, organizationName: null, assignedTo: '2', salesStage: 'Prospecting' } as unknown as CrmOpportunity
    await editFlow(await mountOpportunity(opportunity), OPPORTUNITY, '31')
  })
})

describe('custom fields in the Campaign dialog', () => {
  it('create: the question is drawn in its place, checked before sending, sent in the one request, and the server\'s refusal is shown beside it', async () => {
    await createFlow(await mountCampaign(null), CAMPAIGN)
  })

  it('edit: asks for the fields of this campaign and sends nothing for an untouched answer', async () => {
    const existing = withCampaignExtras(campaign({ id: '7', assignedTo: '2' }) as unknown as Campaign)
    await editFlow(await mountCampaign(existing), CAMPAIGN, '7')
  })
})
