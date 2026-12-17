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
  id: 61,
  key: 'policy_note',
  label: 'Policy note',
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

describe('Department policy custom fields', () => {
  it('renders the required field, blocks an empty create, and sends the answer with the policy', async () => {
    const screen = await screenKit({
      pathname: '/module/organization/setup/department-management',
      respond: (call) => {
        if (call.path.includes('/field-settings/resolve/department_policies/create')) {
          return { success: true, message: 'ok', data: { entity: 'department_policies', surface: 'create', can_manage: true, fields: [NOTE] } }
        }
        if (call.path.endsWith('/department-policies') && call.method === 'GET') return { status: 1, message: 'ok', data: [] }
        if (call.path.endsWith('/department-policies') && call.method === 'POST') return { status: 1, message: 'created', data: { id: 17 } }
        return { status: 1, message: 'ok', data: [] }
      },
    })
    const { PoliciesTab } = await import('../../components/domain/organization/department-management/policies-tab')

    await screen.mount(screen.k.h(PoliciesTab, { department: DEPARTMENT, context: CONTEXT, canManage: true }), 80)
    await waitFor(screen.k, () => screen.k.all('button').some((button) => textOf(button) === 'Add Policy'), 'the policy list')
    await screen.k.click(screen.k.all('button').find((button) => textOf(button) === 'Add Policy')!)
    await waitFor(screen.k, () => screen.k.all('label').some((label) => textOf(label).startsWith(NOTE.label)), 'the policy custom field')

    const name = screen.k.one('#policy-name') as HTMLInputElement | null
    assert.ok(name, 'the policy name is drawn')
    await typeInto(screen.k, name, 'Information security')
    const create = screen.k.all('button').find((button) => textOf(button) === 'Create Policy')
    assert.ok(create, 'Create Policy is drawn')
    await screen.k.click(create)
    await screen.k.tick(30)
    assert.equal(screen.to('/department-policies').filter((call) => call.method === 'POST').length, 0, 'an empty required answer blocks the host request')
    assert.match(screen.k.bodyText(), /This field is required\./)

    const field = screen.k.all('input').find((input) => input.getAttribute('aria-required') === 'true')
    assert.ok(field, 'the custom input is drawn')
    await typeInto(screen.k, field, 'Policy owner')
    await screen.k.click(create)
    await waitFor(screen.k, () => screen.to('/department-policies').some((call) => call.method === 'POST'), 'the policy create')
    const request = screen.to('/department-policies').find((call) => call.method === 'POST')
    assert.ok(request)
    assert.deepEqual((request.body as { custom_fields?: unknown }).custom_fields, { '61': 'Policy owner' })
  })

  it('renders the edit field and sends a changed answer with the policy update', async () => {
    const screen = await screenKit({
      pathname: '/module/organization/setup/department-management',
      respond: (call) => {
        if (call.path.includes('/field-settings/resolve/department_policies/edit')) {
          return { success: true, message: 'ok', data: { entity: 'department_policies', surface: 'edit', can_manage: true, fields: [{ ...NOTE, value: 'Old note' }] } }
        }
        if (call.path.endsWith('/department-policies') && call.method === 'GET') return {
          status: 1,
          message: 'ok',
          data: [{ id: 17, department_id: 7, title: 'Information security', code: 'SEC-1', status: 'Active', description: 'Controls', created_at: '2026-12-17T00:00:00.000Z', updated_at: '2026-12-17T00:00:00.000Z' }],
        }
        if (call.path.endsWith('/department-policies/17') && call.method === 'PUT') return { status: 1, message: 'updated' }
        return { status: 1, message: 'ok', data: [] }
      },
    })
    const { PoliciesTab } = await import('../../components/domain/organization/department-management/policies-tab')

    await screen.mount(screen.k.h(PoliciesTab, { department: DEPARTMENT, context: CONTEXT, canManage: true }), 80)
    await waitFor(screen.k, () => screen.k.all('button').some((button) => textOf(button) === 'Edit'), 'the policy edit button')
    await screen.k.click(screen.k.all('button').find((button) => textOf(button) === 'Edit')!)
    await waitFor(screen.k, () => screen.k.all('label').some((label) => textOf(label).startsWith(NOTE.label)), 'the policy edit custom field')

    const field = screen.k.all('input').find((input) => input.getAttribute('aria-required') === 'true')
    assert.ok(field, 'the custom edit input is drawn')
    await typeInto(screen.k, field, 'Updated policy note')
    const save = screen.k.all('button').find((button) => textOf(button) === 'Save Changes')
    assert.ok(save, 'Save Changes is drawn')
    await screen.k.click(save)
    await waitFor(screen.k, () => screen.to('/department-policies/17').some((call) => call.method === 'PUT'), 'the policy update')
    const request = screen.to('/department-policies/17').find((call) => call.method === 'PUT')
    assert.ok(request)
    assert.deepEqual((request.body as { custom_fields?: unknown }).custom_fields, { '61': 'Updated policy note' })
  })
})
