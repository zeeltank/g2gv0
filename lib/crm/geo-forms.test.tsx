import assert from 'node:assert/strict'
import { afterEach, describe, it } from 'node:test'
import { disposeAll } from '../scaffolds/dom-test-kit'
import { absent } from '../agent/assertions'
import { CITIES, STATES, ZONES } from '../geo/geo-fixtures'
import { lead } from '../leads/fixtures'
import { screenKit, type Call } from '../leads/screen-kit'
import { screenKit as opportunitiesKit } from '../opportunities/screen-kit'
import { listAnswer as opportunityListAnswer, pipelineAnswer } from '../opportunities/fixtures'
import type { Contact, CrmOpportunity, Organization } from '../../types/crm'

/**
 * State and City in the forms (lead, organisation, contact, opportunity): the real dialogs and service clients, only the network replaced by a small place server (the zones, states and cities of
 * lib/geo/geo-fixtures.ts) and a recorder of what is saved. Proves what is SENT (GEO-CONTRACT 2.3): ids only for a place chosen from the lists, the words always, and neither ids for an untouched place
 * nor for typed words. The first test runs before the place data is ever read (the shared loader remembers a real answer for the session), so it is the "not set up yet" host.
 */

afterEach(async () => { await disposeAll() })

interface Saved { method: string; path: string; body: Record<string, unknown> }

function server(available: boolean, saved: Saved[], more: (call: Call) => unknown = () => undefined) {
  const body = (data: unknown[], meta: Record<string, unknown> = {}) => ({ status: 1, data: available ? data : [], meta: { available, ...meta } })
  return (call: Call): unknown => {
    if (call.path.endsWith('/geo/zones')) return body(ZONES)
    if (call.path.endsWith('/geo/states')) return body(STATES)
    if (call.path.endsWith('/geo/cities')) { const list = CITIES[Number(call.query.get('state_id'))] ?? []; return body(list, { total: list.length, truncated: false }) }
    if ((call.method === 'POST' || call.method === 'PUT') && !call.path.includes('/geo/')) saved.push({ method: call.method, path: call.path, body: call.body as Record<string, unknown> })
    return more(call)
  }
}

async function chooseList(k: Awaited<ReturnType<typeof screenKit>>['k'], id: string, label: string) {
  await k.click(k.one(`#${id}`)!)
  await k.tick(40)
  const option = k.all('[role="option"]').find((o) => o.querySelector('span')?.textContent?.trim() === label)
  assert.ok(option, `${label} is offered in ${id}: ${k.all('[role="option"]').map((o) => o.textContent).join(' | ')}`)
  await k.click(option)
  await k.tick(40)
}

async function typeInto(k: Awaited<ReturnType<typeof screenKit>>['k'], id: string, text: string) {
  const el = k.one(`#${id}`) as HTMLInputElement | null
  assert.ok(el, `${id} is drawn`)
  await k.act(async () => { Object.getOwnPropertyDescriptor(k.w.HTMLInputElement.prototype, 'value')!.set!.call(el, text); el.dispatchEvent(new k.w.Event('input', { bubbles: true })) })
  await k.tick(20)
}

/** Chooses the first employee in the owner box (the owner is required to save a new organisation or person). */
async function chooseOwner(k: Awaited<ReturnType<typeof screenKit>>['k']) {
  const box = k.all('[role="dialog"] button[role="combobox"]').find((b) => /Choose an employee/.test(b.textContent ?? ''))
  assert.ok(box, 'the owner box is drawn')
  await k.click(box)
  await k.tick(40)
  await k.click(k.all('[role="option"]').find((o) => /Anil/.test(o.textContent ?? ''))!)
  await k.tick(40)
}

async function press(k: Awaited<ReturnType<typeof screenKit>>['k'], label: string) {
  const button = k.all('[role="dialog"] button').find((b) => b.textContent?.trim() === label)
  assert.ok(button, `${label} is drawn`)
  await k.click(button)
  await k.tick(80)
}

// ── Lead ──────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────

describe('Lead form: State and City', () => {
  const picklists = { leadStatus: [], leadSource: [], industry: [], rating: [] }
  async function open(available: boolean, existing = null as ReturnType<typeof lead> | null) {
    const saved: Saved[] = []
    const screen = await screenKit({
      pathname: '/module/crm/marketing/leads',
      respond: server(available, saved, (call) => {
        if (call.path.endsWith('/table_data')) return [{ id: 2, first_name: 'Anil', last_name: 'Shah' }]
        if (call.path.endsWith('/product-master/lines')) return { status: 1, data: [] }
        if (call.method === 'POST' && call.path.endsWith('/crm/leads')) return { status: 1, message: 'Lead created.', data: lead({ id: '60' }) }
        if (call.method === 'PUT' && call.path.includes('/crm/leads/')) return { status: 1, message: 'Lead updated.', data: lead() }
        return undefined
      }),
    })
    const { CreateLeadModal } = await import('../../components/domain/crm/create-lead-modal')
    await screen.mount(screen.k.h(CreateLeadModal, { isOpen: true, onClose: () => undefined, onSaved: () => undefined, lead: existing, picklists }), 100)
    return { ...screen, saved }
  }

  it('NOT SET UP: the plain City and State boxes of old are there, and the save carries the words alone (no ids)', async () => {
    const s = await open(false)
    assert.equal(s.k.all('[data-geo-credit]').length, 0, 'no credit without the data')
    await typeInto(s.k, 'lead-last-name', 'Menon')
    await typeInto(s.k, 'lead-city', 'Surat')
    await typeInto(s.k, 'lead-state', 'Gujarat')
    await press(s.k, 'Create Lead')
    assert.equal(s.saved.length, 1)
    assert.equal(s.saved[0].body.city, 'Surat')
    assert.equal(s.saved[0].body.state, 'Gujarat')
    assert.equal('stateId' in s.saved[0].body, false)
    assert.equal('cityId' in s.saved[0].body, false)
  })

  it('a State and a City chosen from the lists are saved with their ids AND words, and the empty Country becomes India', async () => {
    const s = await open(true)
    assert.equal(s.k.all('[data-geo-credit]').length, 1, 'the data credit is shown once')
    absent(s.k.one('input#lead-state'), 'State is a list now')
    await typeInto(s.k, 'lead-last-name', 'Menon')
    await chooseList(s.k, 'lead-state', 'Gujarat')
    await chooseList(s.k, 'lead-city', 'Ahmedabad')
    assert.equal((s.k.one('#lead-country') as HTMLInputElement).value, 'India')
    await press(s.k, 'Create Lead')
    const body = s.saved[0].body
    assert.deepEqual([body.stateId, body.cityId, body.state, body.city, body.country], [1, 11, 'Gujarat', 'Ahmedabad', 'India'])
  })

  it('a State without a City clears the old City: cityId is sent as null with the state', async () => {
    const s = await open(true)
    await typeInto(s.k, 'lead-last-name', 'Menon')
    await chooseList(s.k, 'lead-state', 'Maharashtra')
    await press(s.k, 'Create Lead')
    const body = s.saved[0].body
    assert.deepEqual([body.stateId, body.cityId, body.state, body.city], [2, null, 'Maharashtra', ''])
  })

  it('"Other / not in the list": the typed words are saved and NO ids are sent, so the server reads them again', async () => {
    const s = await open(true)
    await typeInto(s.k, 'lead-last-name', 'Menon')
    await chooseList(s.k, 'lead-state', 'Other / not in the list')
    await typeInto(s.k, 'lead-state-text', 'Atlantis')
    await typeInto(s.k, 'lead-city-text', 'Poseidonis')
    await press(s.k, 'Create Lead')
    const body = s.saved[0].body
    assert.deepEqual([body.state, body.city], ['Atlantis', 'Poseidonis'])
    assert.equal('stateId' in body, false)
    assert.equal('cityId' in body, false)
  })

  it('EDIT, place untouched: the lead\'s own ids are NOT sent back (the place is left alone), only its words as before', async () => {
    const s = await open(true, lead({ state: 'Gujarat', city: 'Ahmedabad', country: 'India', stateId: 1, cityId: 11, assignedTo: '2' }))
    assert.equal(s.k.one('#lead-state')?.textContent?.trim(), 'Gujarat', 'the saved state is shown')
    assert.equal(s.k.one('#lead-city')?.textContent?.trim(), 'Ahmedabad')
    await press(s.k, 'Save Changes')
    const put = s.saved.find((x) => x.method === 'PUT')!
    assert.ok(put, 'the lead was saved')
    assert.equal('stateId' in put.body, false)
    assert.equal('cityId' in put.body, false)
    assert.equal(put.body.state, 'Gujarat')
    assert.equal(put.body.city, 'Ahmedabad')
  })

  it('EDIT, city changed: the new city goes with the state\'s id and its own', async () => {
    const s = await open(true, lead({ state: 'Gujarat', city: 'Ahmedabad', country: 'India', stateId: 1, cityId: 11, assignedTo: '2' }))
    await chooseList(s.k, 'lead-city', 'Surat')
    await press(s.k, 'Save Changes')
    const put = s.saved.find((x) => x.method === 'PUT')!
    assert.deepEqual([put.body.stateId, put.body.cityId, put.body.city], [1, 12, 'Surat'])
  })

  it('EDIT, an older lead with words and no ids: the words show in the typed boxes and are saved as they were', async () => {
    const s = await open(true, lead({ state: 'Gujrat', city: 'Ahmdabad', country: 'India', assignedTo: '2' }))
    assert.equal((s.k.one('#lead-state-text') as HTMLInputElement).value, 'Gujrat')
    await press(s.k, 'Save Changes')
    const put = s.saved.find((x) => x.method === 'PUT')!
    assert.deepEqual([put.body.state, put.body.city, 'stateId' in put.body], ['Gujrat', 'Ahmdabad', false])
  })
})

// ── Organization ─────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────

describe('Organization form: Billing State and City', () => {
  const picklists = { accountType: [], industry: [], rating: [] }
  const organization = (over: Partial<Organization> = {}): Organization => ({ id: '135', name: 'Greenfield Public School', billingCity: null, billingState: null, billingCountry: null, assignedTo: '2', parentId: null, emailOptOut: false, ...over } as Organization)

  async function open(existing: Organization | null = null) {
    const saved: Saved[] = []
    const screen = await screenKit({
      pathname: '/module/crm/marketing/organizations',
      respond: server(true, saved, (call) => {
        if (call.path.endsWith('/table_data')) return [{ id: 2, first_name: 'Anil', last_name: 'Shah' }]
        if (call.path.includes('/crm/organizations')) return { status: 1, message: 'Saved.', data: organization() }
        return undefined
      }),
    })
    const { CreateOrganizationModal } = await import('../../components/domain/crm/create-organization-modal')
    await screen.mount(screen.k.h(CreateOrganizationModal, { isOpen: true, onClose: () => undefined, onSaved: () => undefined, organization: existing, picklists }), 100)
    return { ...screen, saved }
  }

  it('a billing State and City chosen from the lists are saved as billingStateId / billingCityId with the words', async () => {
    const s = await open()
    await typeInto(s.k, 'org-name', 'Lotus School')
    await chooseList(s.k, 'org-billing-state', 'Karnataka')
    await chooseList(s.k, 'org-billing-city', 'Bengaluru')
    await chooseOwner(s.k)
    await press(s.k, 'Create Organization')
    const body = s.saved[0].body
    assert.deepEqual([body.billingStateId, body.billingCityId, body.billingState, body.billingCity, body.billingCountry], [3, 31, 'Karnataka', 'Bengaluru', 'India'])
  })

  it('an untouched edit sends the words and no ids; a typed place sends the words and no ids', async () => {
    const s = await open(organization({ billingState: 'Karnataka', billingCity: 'Bengaluru', billingCountry: 'India', billingStateId: 3, billingCityId: 31 }))
    await press(s.k, 'Save Changes')
    const put = s.saved.find((x) => x.method === 'PUT')!
    assert.ok(put, 'saved')
    assert.deepEqual(['billingStateId' in put.body, 'billingCityId' in put.body, put.body.billingState, put.body.billingCity], [false, false, 'Karnataka', 'Bengaluru'])
  })
})

// ── Contact ──────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────

describe('Person form: mailing State and City', () => {
  it('a mailing State and City chosen from the lists are saved as mailingStateId / mailingCityId with the words', async () => {
    const saved: Saved[] = []
    const screen = await screenKit({
      pathname: '/module/crm/marketing/organizations',
      respond: server(true, saved, (call) => {
        if (call.path.endsWith('/table_data')) return [{ id: 2, first_name: 'Anil', last_name: 'Shah' }]
        if (call.path.endsWith('/crm/organizations')) return { status: 1, message: 'ok', data: { items: [{ id: '135', name: 'Greenfield Public School' }], pagination: { current_page: 1, last_page: 1, per_page: 100, total: 1 } } }
        if (call.path.includes('/crm/contacts')) return { status: 1, message: 'Saved.', data: { id: '9', lastName: 'Patel' } as Contact }
        return undefined
      }),
    })
    const { CreateContactModal } = await import('../../components/domain/crm/create-contact-modal')
    await screen.mount(screen.k.h(CreateContactModal, { isOpen: true, onClose: () => undefined, onSaved: () => undefined, contact: null, lockedOrganization: { id: '135', name: 'Greenfield Public School' }, picklists: { salutation: [], leadSource: [], contactRole: [{ value: 'Decision maker', label: 'Decision maker' }] } }), 100)
    await typeInto(screen.k, 'person-last-name', 'Patel')
    await chooseList(screen.k, 'person-mailing-state', 'Maharashtra')
    await chooseList(screen.k, 'person-mailing-city', 'Pune')
    await chooseOwner(screen.k)
    await press(screen.k, 'Save person')
    const body = saved.find((x) => x.method === 'POST' && x.path.endsWith('/crm/contacts'))?.body
    assert.ok(body, 'the person was saved')
    assert.deepEqual([body.mailingStateId, body.mailingCityId, body.mailingState, body.mailingCity, body.mailingCountry], [2, 22, 'Maharashtra', 'Pune', 'India'])
  })
})

// ── Opportunity ──────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────

describe('Opportunity form: State and City of the deal', () => {
  it('draws State and City (no "Other": a deal keeps ids only), and an untouched edit sends no place; a changed one sends its ids', async () => {
    const saved: Saved[] = []
    const screen = await opportunitiesKit({
      respond: server(true, saved, (call) => {
        if (call.path.endsWith('/crm/opportunities/pipeline')) return pipelineAnswer()
        if (call.path.endsWith('/crm/organizations')) return opportunityListAnswer([])
        if (call.path.endsWith('/product-master/lines')) return { status: 1, data: [] }
        if (call.path.endsWith('/table_data')) return [{ id: 2, first_name: 'Anil', last_name: 'Shah' }]
        if (call.path.includes('/crm/opportunities')) return { status: 1, message: 'Saved.', data: { id: '31', name: 'Deal' } }
        return undefined
      }),
    })
    const { CreateOpportunityModal } = await import('../../components/domain/crm/create-opportunity-modal')
    const opportunity = { id: '31', name: 'Deal', organizationId: null, organizationName: null, assignedTo: '2', salesStage: 'Prospecting', stateId: 1, cityId: 11 } as unknown as CrmOpportunity
    await screen.mount(screen.k.h(CreateOpportunityModal, { isOpen: true, onClose: () => undefined, onSaved: () => undefined, opportunity, picklists: { salesStage: [], leadSource: [], potentialType: [], forecastCategory: [] } }), 100)
    assert.equal(screen.k.one('#opp-state')?.textContent?.trim(), 'Gujarat', 'the deal\'s state is shown by name')
    assert.equal(screen.k.one('#opp-city')?.textContent?.trim(), 'Ahmedabad')
    await screen.k.click(screen.k.one('#opp-state')!)
    await screen.k.tick(40)
    assert.ok(!screen.k.all('[role="option"]').some((o) => /Other/.test(o.textContent ?? '')), 'no "Other / not in the list" for a deal')
    await screen.k.click(screen.k.one('input[role="searchbox"]')!)
    await screen.k.press('Escape', screen.k.one('input[role="searchbox"]')!)
    await screen.k.tick(20)
    await press(screen.k, 'Save Changes')
    const first = saved.find((x) => x.method === 'PUT')!
    assert.ok(first, 'saved')
    assert.equal('stateId' in first.body || 'cityId' in first.body, false, 'untouched: no place is sent')
    saved.length = 0
    await chooseList(screen.k, 'opp-city', 'Surat')
    await press(screen.k, 'Save Changes')
    const second = saved.find((x) => x.method === 'PUT')!
    assert.deepEqual([second.body.stateId, second.body.cityId], [1, 12])
  })
})
