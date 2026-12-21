import assert from 'node:assert/strict'
import { afterEach, describe, it } from 'node:test'
import { disposeAll } from '../scaffolds/dom-test-kit'
import { textOf, typeInto } from '../fields/dom-helpers'
import { screenKit } from '../leads/screen-kit'
import type { ResolvedField } from '../fields/types'

const NOTE: ResolvedField = {
  id: 92,
  key: 'segment_owner_note',
  label: 'Segment owner note',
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

describe('GTM segment custom fields', () => {
  afterEach(async () => { await disposeAll() })

  it('renders the shared custom section in the existing segment dialog and sends its answer with create', async () => {
    const screen = await screenKit({
      pathname: '/gtm/campaigns',
      respond: (call) => {
        if (call.path.endsWith('/gtm/campaigns') && call.method === 'GET') return { status: 1, message: 'ok', data: { items: [], kinds: ['abm'], packs: [] } }
        if (call.path.endsWith('/gtm/segments') && call.method === 'GET') return { status: 1, message: 'ok', data: { items: [], filters: { account: { stages: [], sources: [], priorities: [] }, contact: { roles: [], statuses: [], account_stages: [] } } } }
        if (call.path.endsWith('/gtm/directory')) return { status: 1, message: 'ok', data: { users: [], departments: [] } }
        if (call.path.includes('/field-settings/resolve/gtm_segments/create')) return { success: true, message: 'ok', data: { entity: 'gtm_segments', surface: 'create', can_manage: true, fields: [NOTE] } }
        if (call.path.endsWith('/gtm/segments') && call.method === 'POST') return { status: 1, message: 'created', data: { segment: { id: 22, name: 'Admissions accounts', kind: 'account', description: null, criteria: {}, match_count: 0, created_at: '2026-12-18T00:00:00Z' } } }
        if (call.path.endsWith('/gtm/segments/22/preview')) return { status: 1, message: 'ok', data: { segment: { id: 22, name: 'Admissions accounts', kind: 'account', description: null, criteria: {}, match_count: 0, created_at: '2026-12-18T00:00:00Z' }, total: 0, sample: [] } }
        return { status: 1, message: 'ok', data: [] }
      },
    })
    const { AuthContext } = await import('../../components/auth/gtg-auth')
    const { CampaignsView } = await import('../../components/domain/gtm/campaigns-view')
    const user = { id: '2', email: 'admin@example.test', name: 'Admin', role: 'administrator' as const, subInstituteId: '1' }

    await screen.mount(screen.k.h(AuthContext.Provider, { value: { user } as never }, screen.k.h(CampaignsView)), 100)
    const segmentsTab = screen.k.all('button').find((button) => textOf(button) === 'segments')
    assert.ok(segmentsTab, 'the existing Segments tab is drawn')
    await screen.k.click(segmentsTab)
    const newSegment = screen.k.all('button').find((button) => textOf(button) === 'New segment')
    assert.ok(newSegment, 'the existing New segment action is drawn')
    await screen.k.click(newSegment)

    await waitFor(screen.k, () => screen.k.all('label').some((label) => textOf(label).startsWith(NOTE.label)), 'the segment custom field')
    const noteLabel = screen.k.all('label').map((label) => label as HTMLLabelElement).find((label) => textOf(label).startsWith(NOTE.label))
    await typeInto(screen.k, screen.k.all('input').map((input) => input as HTMLInputElement).find((input) => input.id === noteLabel?.htmlFor)!, 'Owner note')
    await typeInto(screen.k, screen.k.all('input').map((input) => input as HTMLInputElement).find((input) => input.value === '')!, 'Admissions accounts')

    const save = screen.k.all('button').find((button) => textOf(button) === 'Save and preview')
    assert.ok(save)
    await screen.k.click(save)
    await waitFor(screen.k, () => screen.to('/gtm/segments').some((call) => call.method === 'POST'), 'the segment save')
    const request = screen.to('/gtm/segments').find((call) => call.method === 'POST')
    assert.ok(request)
    assert.deepEqual((request.body as { custom_fields?: unknown }).custom_fields, { '92': 'Owner note' })
  })
})
