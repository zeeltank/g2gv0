import assert from 'node:assert/strict'
import { afterEach, describe, it } from 'node:test'
import { disposeAll } from '../scaffolds/dom-test-kit'
import { choose, textOf, typeInto } from '../fields/dom-helpers'
import { screenKit } from '../leads/screen-kit'
import type { ResolvedField } from '../fields/types'

const NOTE: ResolvedField = {
  id: 93,
  key: 'renewal_owner_note',
  label: 'Renewal owner note',
  type: 'text',
  required: true,
  editable: true,
  masked: false,
  help_text: null,
  section: 'details',
  options: [],
  number_min: null,
  number_max: null,
  preset: null,
  reason: 'Yours: made by this organisation.',
}

const bucket = { count: 0, value_by_currency: {}, without_amount: 0 }
const pipeline = { overdue: bucket, due_30: bucket, due_60: bucket, due_90: bucket, later: bucket, open_total: bucket }
const customer = {
  account_id: 7, name: 'A school', industry: null, owner_user_id: null, renewal: null, trend: null,
  health: { score: null, band: 'unknown', components: {}, risks: [], missing: [] },
}
const renewal = {
  id: 5, account_id: 7, account_name: 'A school', deal_id: null, name: 'Annual licence 2027', amount: null, currency: null,
  renewal_date: '2027-06-30', status: 'upcoming', owner_user_id: null, closed_at: null, outcome_note: null,
}

async function waitFor(k: Awaited<ReturnType<typeof screenKit>>['k'], ok: () => boolean, what: string) {
  const stop = Date.now() + 4000
  while (!ok()) {
    if (Date.now() > stop) assert.fail(`timed out waiting for ${what}`)
    await k.tick(20)
  }
}

async function openRenewals(opts: { post?: unknown; patch?: unknown; canManage?: boolean } = {}) {
  const screen = await screenKit({
    pathname: '/gtm/customers',
    respond: (call) => {
      if (call.path.includes('/intelligence/insights')) return { __status: 403, status: 0, message: 'Not available in this test' }
      if (call.path.endsWith('/gtm/customers') && call.method === 'GET') return { status: 1, message: 'ok', data: { items: [customer], summary: { customers: 1, healthy: 0, watch: 0, at_risk: 0, unknown: 1 }, method: '', weights: {} } }
      if (call.path.endsWith('/gtm/customers/alerts')) return { status: 1, message: 'ok', data: { renewals: [], at_risk: [] } }
      if (call.path.endsWith('/gtm/directory')) return { status: 1, message: 'ok', data: { users: [], departments: [] } }
      if (call.path.endsWith('/gtm/renewals') && call.method === 'GET') return { status: 1, message: 'ok', data: { items: [renewal], pipeline } }
      if (call.path.includes('/field-settings/resolve/gtm_renewals/create')) return { success: true, message: 'ok', data: { entity: 'gtm_renewals', surface: 'create', can_manage: opts.canManage !== false, fields: [NOTE] } }
      if (call.path.includes('/field-settings/resolve/gtm_renewals/edit')) return { success: true, message: 'ok', data: { entity: 'gtm_renewals', surface: 'edit', can_manage: opts.canManage !== false, fields: [{ ...NOTE, value: 'Old note' }] } }
      if (call.path.endsWith('/gtm/renewals') && call.method === 'POST') return opts.post ?? { status: 1, message: 'created', data: { renewal: { ...renewal, id: 6 } } }
      if (call.path.endsWith('/gtm/renewals/5') && call.method === 'PATCH') return opts.patch ?? { status: 1, message: 'updated', data: { renewal } }
      return { status: 1, message: 'ok', data: [] }
    },
  })
  const { AuthContext } = await import('../../components/auth/gtg-auth')
  const { CustomersView } = await import('../../components/domain/gtm/customers-view')
  const user = { id: '2', email: 'admin@example.test', name: 'Admin', role: 'administrator' as const, subInstituteId: '1' }

  await screen.mount(screen.k.h(AuthContext.Provider, { value: { user } as never }, screen.k.h(CustomersView)), 100)
  const tab = screen.k.all('button').find((button) => textOf(button) === 'Renewals')
  assert.ok(tab, 'the existing Renewals tab is drawn')
  await screen.k.click(tab)
  await waitFor(screen.k, () => screen.k.all('button').some((button) => textOf(button) === 'Record renewal'), 'the Record renewal action')

  return screen
}

type Screen = Awaited<ReturnType<typeof openRenewals>>

function noteInput(screen: Screen) {
  const label = screen.k.all('label').map((l) => l as HTMLLabelElement).find((l) => textOf(l).startsWith(NOTE.label))
  return screen.k.all('input').map((input) => input as HTMLInputElement).find((input) => input.id === label?.htmlFor)
}

async function fillTheRenewal(screen: Screen) {
  const select = screen.k.all('select').map((s) => s as HTMLSelectElement).find((s) => Array.from(s.options).some((option) => option.value === '7'))
  assert.ok(select, 'the customer account list is drawn')
  await choose(screen.k, select, '7')
  await typeInto(screen.k, screen.k.all('input').map((input) => input as HTMLInputElement).find((input) => input.placeholder === 'Renewal name *')!, 'Annual licence 2028')
  await typeInto(screen.k, screen.k.all('input').map((input) => input as HTMLInputElement).find((input) => input.type === 'date')!, '2028-06-30')
}

const saveButton = (screen: Screen) => screen.k.all('button').find((button) => textOf(button) === 'Save')

describe('GTM renewal custom fields', () => {
  afterEach(async () => { await disposeAll() })

  it('renders the shared custom section in the existing renewal dialog and sends its answer with create', async () => {
    const screen = await openRenewals()
    await screen.k.click(screen.k.all('button').find((button) => textOf(button) === 'Record renewal')!)

    await waitFor(screen.k, () => noteInput(screen) !== undefined, 'the renewal custom field')
    assert.ok(screen.k.all('a').some((a) => textOf(a) === 'Add or change custom fields'), 'a person who may manage fields is shown the link to Field settings')
    await fillTheRenewal(screen)
    await typeInto(screen.k, noteInput(screen)!, 'Owner note')

    await screen.k.click(saveButton(screen)!)
    await waitFor(screen.k, () => screen.to('/gtm/renewals').some((call) => call.method === 'POST'), 'the renewal save')
    const request = screen.to('/gtm/renewals').find((call) => call.method === 'POST')
    assert.ok(request)
    assert.deepEqual((request.body as { custom_fields?: unknown }).custom_fields, { '93': 'Owner note' })
    assert.equal((request.body as { account_id?: unknown }).account_id, 7)
    assert.equal((request.body as { name?: unknown }).name, 'Annual licence 2028')
  })

  it('does not send a renewal while a required custom answer is empty', async () => {
    const screen = await openRenewals()
    await screen.k.click(screen.k.all('button').find((button) => textOf(button) === 'Record renewal')!)

    await waitFor(screen.k, () => noteInput(screen) !== undefined, 'the renewal custom field')
    await fillTheRenewal(screen)

    await screen.k.click(saveButton(screen)!)
    await screen.k.tick(100)

    assert.equal(screen.to('/gtm/renewals').some((call) => call.method === 'POST'), false, 'the request was not sent')
    assert.ok(textOf(screen.k.all('[role="dialog"]')[0]).includes('This field is required.'), 'the missing answer is named beside its field')
  })

  it('sends a changed answer with the edit and says so when the answers could not be saved', async () => {
    const screen = await openRenewals({ patch: { status: 1, message: 'updated', data: { renewal }, custom_fields: { error: 'The write failed.' } } })
    await screen.k.click(screen.k.all('button').find((button) => button.getAttribute('aria-label') === 'Edit renewal')!)

    await waitFor(screen.k, () => noteInput(screen)?.value === 'Old note', 'the stored answer')
    await typeInto(screen.k, noteInput(screen)!, 'New note')
    await screen.k.click(saveButton(screen)!)
    await waitFor(screen.k, () => screen.to('/gtm/renewals/5').some((call) => call.method === 'PATCH'), 'the renewal edit')

    const request = screen.to('/gtm/renewals/5').find((call) => call.method === 'PATCH')
    assert.ok(request)
    assert.deepEqual((request.body as { custom_fields?: unknown }).custom_fields, { '93': 'New note' })
    await waitFor(screen.k, () => textOf(screen.k.all('body')[0]).includes('Its custom fields were NOT saved: The write failed.'), 'the notice about the unsaved answers')
  })

  it('hides the Field settings link from a person who may not manage fields', async () => {
    const screen = await openRenewals({ canManage: false })
    await screen.k.click(screen.k.all('button').find((button) => textOf(button) === 'Record renewal')!)

    await waitFor(screen.k, () => noteInput(screen) !== undefined, 'the renewal custom field')
    assert.equal(screen.k.all('a').some((a) => textOf(a) === 'Add or change custom fields'), false)
  })
})
