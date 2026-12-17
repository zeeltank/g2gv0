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
  id: 71,
  key: 'rule_note',
  label: 'Rule note',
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

describe('Department rule custom fields', () => {
  it('renders the required field, blocks an empty create, and sends the answer with the rule', async () => {
    const screen = await screenKit({
      pathname: '/module/organization/setup/department-management',
      respond: (call) => {
        if (call.path.includes('/field-settings/resolve/department_rules/create')) {
          return { success: true, message: 'ok', data: { entity: 'department_rules', surface: 'create', can_manage: true, fields: [NOTE] } }
        }
        if (call.path.endsWith('/department-rules/categories') && call.method === 'GET') return { status: 1, message: 'ok', data: ['Approval'] }
        if (call.path.endsWith('/department-rules') && call.method === 'GET') return { status: 1, message: 'ok', data: [] }
        if (call.path.endsWith('/department-rules') && call.method === 'POST') return { status: 1, message: 'created', data: { id: 18 } }
        return { status: 1, message: 'ok', data: [] }
      },
    })
    const { RulesTab } = await import('../../components/domain/organization/department-management/rules-tab')

    await screen.mount(screen.k.h(RulesTab, { department: DEPARTMENT, context: CONTEXT, canManage: true }), 80)
    await waitFor(screen.k, () => screen.k.all('button').some((button) => textOf(button) === 'Create Rule'), 'the rule list')
    await screen.k.click(screen.k.all('button').find((button) => textOf(button) === 'Create Rule')!)
    await waitFor(screen.k, () => screen.k.all('label').some((label) => textOf(label).startsWith(NOTE.label)), 'the rule custom field')

    const name = screen.k.one('#rule-name') as HTMLInputElement | null
    assert.ok(name, 'the rule name is drawn')
    await typeInto(screen.k, name, 'Approval threshold')
    const create = screen.k.all('button').find((button) => textOf(button) === 'Create Rule')
    assert.ok(create, 'Create Rule is drawn')
    await screen.k.click(create)
    await screen.k.tick(30)
    assert.equal(screen.to('/department-rules').filter((call) => call.method === 'POST').length, 0, 'an empty required answer blocks the host request')
    assert.match(screen.k.bodyText(), /This field is required\./)

    const field = screen.k.all('input').find((input) => input.getAttribute('aria-required') === 'true')
    assert.ok(field, 'the custom input is drawn')
    await typeInto(screen.k, field, 'Rule owner')
    await screen.k.click(create)
    await waitFor(screen.k, () => screen.to('/department-rules').some((call) => call.method === 'POST'), 'the rule create')
    const request = screen.to('/department-rules').find((call) => call.method === 'POST')
    assert.ok(request)
    assert.deepEqual((request.body as { custom_fields?: unknown }).custom_fields, { '71': 'Rule owner' })
  })

  it('renders the edit field and sends a changed answer with the rule update', async () => {
    const screen = await screenKit({
      pathname: '/module/organization/setup/department-management',
      respond: (call) => {
        if (call.path.includes('/field-settings/resolve/department_rules/edit')) {
          return { success: true, message: 'ok', data: { entity: 'department_rules', surface: 'edit', can_manage: true, fields: [{ ...NOTE, value: 'Old note' }] } }
        }
        if (call.path.endsWith('/department-rules/categories') && call.method === 'GET') return { status: 1, message: 'ok', data: ['Approval'] }
        if (call.path.endsWith('/department-rules') && call.method === 'GET') return {
          status: 1,
          message: 'ok',
          data: [{ id: 18, department_id: 7, title: 'Approval threshold', code: 'RUL-1', category: 'Approval', status: 'Active', description: 'Controls', created_at: '2026-12-17T00:00:00.000Z', updated_at: '2026-12-17T00:00:00.000Z' }],
        }
        if (call.path.endsWith('/department-rules/18') && call.method === 'PUT') return { status: 1, message: 'updated' }
        return { status: 1, message: 'ok', data: [] }
      },
    })
    const { RulesTab } = await import('../../components/domain/organization/department-management/rules-tab')

    await screen.mount(screen.k.h(RulesTab, { department: DEPARTMENT, context: CONTEXT, canManage: true }), 80)
    await waitFor(screen.k, () => screen.k.all('button').some((button) => textOf(button) === 'Edit'), 'the rule edit button')
    await screen.k.click(screen.k.all('button').find((button) => textOf(button) === 'Edit')!)
    await waitFor(screen.k, () => screen.k.all('label').some((label) => textOf(label).startsWith(NOTE.label)), 'the rule edit custom field')

    const field = screen.k.all('input').find((input) => input.getAttribute('aria-required') === 'true')
    assert.ok(field, 'the custom edit input is drawn')
    await typeInto(screen.k, field, 'Updated rule note')
    const save = screen.k.all('button').find((button) => textOf(button) === 'Save Changes')
    assert.ok(save, 'Save Changes is drawn')
    await screen.k.click(save)
    await waitFor(screen.k, () => screen.to('/department-rules/18').some((call) => call.method === 'PUT'), 'the rule update')
    const request = screen.to('/department-rules/18').find((call) => call.method === 'PUT')
    assert.ok(request)
    assert.deepEqual((request.body as { custom_fields?: unknown }).custom_fields, { '71': 'Updated rule note' })
  })
})
