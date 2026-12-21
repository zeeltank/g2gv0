import assert from 'node:assert/strict'
import { afterEach, describe, it } from 'node:test'
import { disposeAll } from '../scaffolds/dom-test-kit'
import { screenKit } from '../leads/screen-kit'
import { textOf, typeInto } from '../fields/dom-helpers'
import type { ResolvedField } from '../fields/types'
import type { LaravelContext } from '../laravel-context'
import type { Department } from '../gtg-org-data'

afterEach(async () => { await disposeAll() })

const NOTE: ResolvedField = {
  id: 81,
  key: 'sop_note',
  label: 'SOP note',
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

const CONTEXT: LaravelContext = {
  token: 'test-token',
  subInstituteId: '7',
  syear: '2026',
  userId: '12',
  organizationId: '7',
  orgType: 'school',
  profileId: '1',
}

const DEPARTMENT: Department = {
  id: '7',
  name: 'Finance',
  code: 'FIN',
  description: null,
  parentId: null,
  parent: null,
  locationId: null,
  locationName: null,
  hod: null,
  hodId: null,
  employees: 0,
  status: 'Active',
  created: '2026-12-17T00:00:00.000Z',
  updated: '2026-12-17T00:00:00.000Z',
}

async function waitFor(k: Awaited<ReturnType<typeof screenKit>>['k'], ok: () => boolean, what: string) {
  const stop = Date.now() + 4000
  while (!ok()) {
    if (Date.now() > stop) assert.fail(`timed out waiting for ${what}`)
    await k.tick(20)
  }
}

describe('Department SOP custom fields', () => {
  it('renders the required field, blocks an empty upload, and sends the answer with the SOP', async () => {
    const screen = await screenKit({
      pathname: '/module/organization/setup/department-management',
      respond: (call) => {
        if (call.path.includes('/field-settings/resolve/department_sops/create')) {
          return { success: true, message: 'ok', data: { entity: 'department_sops', surface: 'create', can_manage: true, fields: [NOTE] } }
        }
        if (call.path.endsWith('/department-sops') && call.method === 'GET') return { status: 1, message: 'ok', data: [] }
        if (call.path.endsWith('/department-sops') && call.method === 'POST') return { status: 1, message: 'created', data: { id: 19 } }
        return { status: 1, message: 'ok', data: [] }
      },
    })
    const { SopsTab } = await import('../../components/domain/organization/department-management/sops-tab')

    await screen.mount(screen.k.h(SopsTab, { department: DEPARTMENT, context: CONTEXT, canManage: true }), 80)
    await waitFor(screen.k, () => screen.k.all('button').some((button) => textOf(button) === 'Upload SOP'), 'the SOP list')
    await screen.k.click(screen.k.all('button').find((button) => textOf(button) === 'Upload SOP')!)
    await waitFor(screen.k, () => screen.k.all('label').some((label) => textOf(label).startsWith(NOTE.label)), 'the SOP custom field')

    const title = screen.k.one('#sop-title') as HTMLInputElement | null
    assert.ok(title, 'the SOP title is drawn')
    await typeInto(screen.k, title, 'Leave procedure')
    const upload = screen.k.all('button').find((button) => textOf(button) === 'Upload SOP')
    assert.ok(upload, 'Upload SOP is drawn')
    await screen.k.click(upload)
    await screen.k.tick(30)
    assert.equal(screen.to('/department-sops').filter((call) => call.method === 'POST').length, 0, 'an empty required answer blocks the host request')
    assert.match(screen.k.bodyText(), /This field is required\./)

    const field = screen.k.all('input').find((input) => input.getAttribute('aria-required') === 'true')
    assert.ok(field, 'the custom input is drawn')
    await typeInto(screen.k, field, 'SOP owner')
    await screen.k.click(upload)
    await waitFor(screen.k, () => screen.to('/department-sops').some((call) => call.method === 'POST'), 'the SOP create')
    const request = screen.to('/department-sops').find((call) => call.method === 'POST')
    assert.ok(request)
    assert.deepEqual((request.body as { custom_fields?: unknown }).custom_fields, { '81': 'SOP owner' })
  })

  it('renders the edit field and sends a changed answer with the SOP update', async () => {
    const screen = await screenKit({
      pathname: '/module/organization/setup/department-management',
      respond: (call) => {
        if (call.path.includes('/field-settings/resolve/department_sops/edit')) {
          return { success: true, message: 'ok', data: { entity: 'department_sops', surface: 'edit', can_manage: true, fields: [{ ...NOTE, value: 'Old note' }] } }
        }
        if (call.path.endsWith('/department-sops') && call.method === 'GET') return {
          status: 1,
          message: 'ok',
          data: [{ id: 19, department_id: 7, title: 'Leave procedure', code: 'SOP-1', version: 'v1.0', status: 'Active', file_name: null, created_at: '2026-12-17T00:00:00.000Z', updated_at: '2026-12-17T00:00:00.000Z' }],
        }
        if (call.path.endsWith('/department-sops/19') && call.method === 'POST') return { status: 1, message: 'updated' }
        return { status: 1, message: 'ok', data: [] }
      },
    })
    const { SopsTab } = await import('../../components/domain/organization/department-management/sops-tab')

    await screen.mount(screen.k.h(SopsTab, { department: DEPARTMENT, context: CONTEXT, canManage: true }), 80)
    await waitFor(screen.k, () => screen.k.all('button').some((button) => (button.getAttribute('aria-label') ?? '').startsWith('More options for')), 'the SOP menu')
    await screen.k.click(screen.k.all('button').find((button) => (button.getAttribute('aria-label') ?? '').startsWith('More options for'))!)
    await waitFor(screen.k, () => screen.k.all('button').some((button) => textOf(button) === 'Edit details'), 'the SOP edit action')
    await screen.k.click(screen.k.all('button').find((button) => textOf(button) === 'Edit details')!)
    await waitFor(screen.k, () => screen.k.all('label').some((label) => textOf(label).startsWith(NOTE.label)), 'the SOP edit custom field')

    const field = screen.k.all('input').find((input) => input.getAttribute('aria-required') === 'true')
    assert.ok(field, 'the custom edit input is drawn')
    await typeInto(screen.k, field, 'Updated SOP note')
    const save = screen.k.all('button').find((button) => textOf(button) === 'Save Changes')
    assert.ok(save, 'Save Changes is drawn')
    await screen.k.click(save)
    await waitFor(screen.k, () => screen.to('/department-sops/19').some((call) => call.method === 'POST'), 'the SOP update')
    const request = screen.to('/department-sops/19').find((call) => call.method === 'POST')
    assert.ok(request)
    assert.deepEqual((request.body as { custom_fields?: unknown }).custom_fields, { '81': 'Updated SOP note' })
  })
})
