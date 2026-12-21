import assert from 'node:assert/strict'
import { afterEach, describe, it } from 'node:test'
import { disposeAll } from '../scaffolds/dom-test-kit'
import { textOf, typeInto } from '../fields/dom-helpers'
import { screenKit } from '../leads/screen-kit'
import type { ResolvedField } from '../fields/types'

const NOTE: ResolvedField = {
  id: 91,
  key: 'campaign_owner_note',
  label: 'Campaign owner note',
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

async function waitFor(k: Awaited<ReturnType<typeof screenKit>>['k'], ok: () => boolean, what: string) {
  const stop = Date.now() + 4000
  while (!ok()) {
    if (Date.now() > stop) assert.fail(`timed out waiting for ${what}`)
    await k.tick(20)
  }
}

describe('GTM campaign custom fields', () => {
  afterEach(async () => { await disposeAll() })

  it('renders the shared custom section in the existing campaign dialog and sends its answer with create', async () => {
    const screen = await screenKit({
      pathname: '/gtm/campaigns',
      respond: (call) => {
        if (call.path.endsWith('/gtm/campaigns') && call.method === 'GET') return { status: 1, message: 'ok', data: { items: [], kinds: ['abm', 'outbound'], packs: [] } }
        if (call.path.endsWith('/gtm/segments')) return { status: 1, message: 'ok', data: { items: [], filters: { account: { stages: [], sources: [], priorities: [] }, contact: { roles: [], statuses: [], account_stages: [] } } } }
        if (call.path.endsWith('/gtm/directory')) return { status: 1, message: 'ok', data: { users: [], departments: [] } }
        if (call.path.includes('/field-settings/resolve/gtm_campaigns/create')) return { success: true, message: 'ok', data: { entity: 'gtm_campaigns', surface: 'create', can_manage: true, fields: [NOTE] } }
        if (call.path.endsWith('/gtm/campaigns') && call.method === 'POST') return { status: 1, message: 'created', data: { campaign: { id: 21, name: 'Admissions campaign' } } }
        if (call.path.endsWith('/gtm/campaigns/21') && call.method === 'GET') return {
          status: 1,
          message: 'ok',
          data: {
            campaign: { id: 21, name: 'Admissions campaign', kind: 'abm', goal: null, industry_pack_slug: null, segment_id: null, owner_user_id: null, starts_on: null, ends_on: null, status: 'draft', created_at: '2026-12-18T00:00:00Z' },
            members: [],
            metrics: { targets: { accounts: 0, contacts: 0 }, outreach: { messages: 0, draft: 0, pending_approval: 0, approved: 0, sent: 0, failed: 0, cancelled: 0, contacts_reached: 0 }, engagement: { contacts_replied: 0, accounts_engaged: 0, bounced_contacts: 0, unsubscribed_contacts: 0, reply_rate_pct: null, account_engagement_pct: null }, conversion: { accounts_with_new_deal: 0, deals_created: 0, deals_won: 0, pipeline_value_by_currency: {}, won_value_by_currency: {}, account_conversion_pct: null, note: '' } },
            industry_pack: null,
            transitions: [],
          },
        }
        return { status: 1, message: 'ok', data: [] }
      },
    })
    const { AuthContext } = await import('../../components/auth/gtg-auth')
    const { CampaignsView } = await import('../../components/domain/gtm/campaigns-view')
    const user = { id: '2', email: 'admin@example.test', name: 'Admin', role: 'administrator' as const, subInstituteId: '1' }

    await screen.mount(screen.k.h(AuthContext.Provider, { value: { user } as never }, screen.k.h(CampaignsView)), 100)
    const newCampaign = screen.k.all('button').find((button) => textOf(button) === 'New campaign')
    assert.ok(newCampaign, 'the existing New campaign action is drawn')
    await screen.k.click(newCampaign)

    await waitFor(screen.k, () => screen.k.all('label').some((label) => textOf(label).startsWith(NOTE.label)), 'the campaign custom field')
    const noteLabel = screen.k.all('label').map((label) => label as HTMLLabelElement).find((label) => textOf(label).startsWith(NOTE.label))
    await typeInto(screen.k, screen.k.all('input').map((input) => input as HTMLInputElement).find((input) => input.id === noteLabel?.htmlFor)!, 'Owner note')
    await typeInto(screen.k, screen.k.all('input').map((input) => input as HTMLInputElement).find((input) => input.value === '')!, 'Admissions campaign')

    const save = screen.k.all('button').find((button) => textOf(button) === 'Create campaign')
    assert.ok(save)
    await screen.k.click(save)
    await waitFor(screen.k, () => screen.to('/gtm/campaigns').some((call) => call.method === 'POST'), 'the campaign save')
    const request = screen.to('/gtm/campaigns').find((call) => call.method === 'POST')
    assert.ok(request)
    assert.deepEqual((request.body as { custom_fields?: unknown }).custom_fields, { '91': 'Owner note' })
  })
})
