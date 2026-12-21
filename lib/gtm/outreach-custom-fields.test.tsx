import assert from 'node:assert/strict'
import { afterEach, describe, it } from 'node:test'
import { disposeAll } from '../scaffolds/dom-test-kit'
import { choose, textOf, typeInto } from '../fields/dom-helpers'
import { screenKit } from '../leads/screen-kit'
import type { ResolvedField } from '../fields/types'

const NOTE: ResolvedField = {
  id: 81,
  key: 'message_owner_note',
  label: 'Message owner note',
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

const account = { id: 7, name: 'A school', company_id: null, domain: null, website: null, industry: null, employee_range: null, location: null, stage: 'target', owner_user_id: null, icp_fit_score: null, icp_fit_basis: null, icp_scored_at: null, source: 'manual', notes: null, created_at: '', contacts_count: 1, signals_count: 0, last_activity_at: null }
const contact = { id: 8, account_id: 7, full_name: 'A recipient', title: null, email: 'recipient@example.test', phone: null, linkedin_url: null, role_in_deal: null, status: 'active' }
const emptyFacets = { products: [], subProducts: [], icps: [], regions: [], notRecorded: { products: 0, subProducts: 0, icps: 0, regions: 0 }, active: { product: null, subProduct: null, icp: null, region: null } }

async function waitFor(k: Awaited<ReturnType<typeof screenKit>>['k'], ok: () => boolean, what: string) {
  const stop = Date.now() + 4000
  while (!ok()) {
    if (Date.now() > stop) assert.fail(`timed out waiting for ${what}`)
    await k.tick(20)
  }
}

describe('Outreach message custom fields', () => {
  afterEach(async () => { await disposeAll() })

  it('renders the shared custom section in the existing message dialog and sends its answer with the draft', async () => {
    const screen = await screenKit({
      pathname: '/gtm/outreach',
      respond: (call) => {
        if (call.path.endsWith('/gtm/outreach') && call.method === 'GET') return { status: 1, message: 'ok', data: { items: [], counts: {}, facets: emptyFacets } }
        if (call.path.endsWith('/gtm/outreach/readiness')) return { status: 1, message: 'ok', data: { mailer: 'capture', host: null, from: 'sender@example.test', from_name: 'Sender', platform_gate_allows: true, gtm_sending_enabled: false, scheduler_enabled: false, unsubscribe_link_ok: true, daily_cap: 10, sent_today: 0, require_second_approver: false, can_send: false, blockers: [], smtp: null } }
        if (call.path.endsWith('/gtm/accounts') && call.method === 'GET') return { status: 1, message: 'ok', data: { items: [account] } }
        if (call.path.endsWith('/gtm/accounts/7')) return { status: 1, message: 'ok', data: { ...account, contacts: [contact] } }
        if (call.path.includes('/field-settings/resolve/gtm_outreach_messages/create')) return { success: true, message: 'ok', data: { entity: 'gtm_outreach_messages', surface: 'create', can_manage: true, fields: [NOTE] } }
        if (call.path.endsWith('/gtm/outreach') && call.method === 'POST') return { status: 1, message: 'created', data: { message: { id: 81 } } }
        return { status: 1, message: 'ok', data: [] }
      },
    })
    const { AuthContext } = await import('../../components/auth/gtg-auth')
    const { MessagesPanel } = await import('../../components/domain/signals/outreach/messages-panel')
    const user = { id: '2', email: 'admin@example.test', name: 'Admin', role: 'administrator' as const, subInstituteId: '1' }

    await screen.mount(screen.k.h(AuthContext.Provider, { value: { user } as never }, screen.k.h(MessagesPanel)), 100)
    const newMessage = screen.k.all('button').find((button) => textOf(button) === 'New message')
    assert.ok(newMessage, 'the existing New message action is drawn')
    await screen.k.click(newMessage)

    await waitFor(screen.k, () => screen.k.all('label').some((label) => textOf(label).startsWith(NOTE.label)), 'the outreach custom field')

    const selects = screen.k.all('select').map((select) => select as HTMLSelectElement)
    await choose(screen.k, selects.find((select) => Array.from(select.options).some((option) => option.value === '7'))!, '7')
    await waitFor(screen.k, () => screen.k.all('select').map((select) => select as HTMLSelectElement).some((select) => Array.from(select.options).some((option) => option.value === '8')), 'the contact options')
    await choose(screen.k, screen.k.all('select').map((select) => select as HTMLSelectElement).find((select) => Array.from(select.options).some((option) => option.value === '8'))!, '8')
    const noteLabel = screen.k.all('label').map((label) => label as HTMLLabelElement).find((label) => textOf(label).startsWith(NOTE.label))
    await typeInto(screen.k, screen.k.all('input').map((input) => input as HTMLInputElement).find((input) => input.id === noteLabel?.htmlFor)!, 'Owner note')
    await typeInto(screen.k, screen.k.all('input').map((input) => input as HTMLInputElement).find((input) => input.placeholder === 'Subject *')!, 'A useful question')
    await typeInto(screen.k, screen.k.all('textarea').map((textarea) => textarea as HTMLTextAreaElement).find((textarea) => textarea.placeholder?.startsWith('Message'))!, 'Hello, we help schools run admissions without paperwork.')

    const save = screen.k.all('button').find((button) => textOf(button) === 'Save draft')
    assert.ok(save)
    await screen.k.click(save)
    await waitFor(screen.k, () => screen.to('/gtm/outreach').some((call) => call.method === 'POST'), 'the outreach draft save')
    const request = screen.to('/gtm/outreach').find((call) => call.method === 'POST')
    assert.ok(request)
    assert.deepEqual((request.body as { custom_fields?: unknown }).custom_fields, { '81': 'Owner note' })
  })
})
