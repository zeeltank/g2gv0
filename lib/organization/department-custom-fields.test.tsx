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
  id: 51,
  key: 'department_note',
  label: 'Department note',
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
  id: '9',
  name: 'Finance',
  code: 'FIN',
  description: 'Accounts',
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

describe('Department custom fields', () => {
  it('renders the required field, blocks an empty create, and sends the answer with the department', async () => {
    const screen = await screenKit({
      pathname: '/module/organization/setup/department-management',
      respond: (call) => {
        if (call.path.includes('/field-settings/resolve/hrms_departments/create')) {
          return { success: true, message: 'ok', data: { entity: 'hrms_departments', surface: 'create', can_manage: true, fields: [NOTE] } }
        }
        if (call.path.endsWith('/org-locations') && call.method === 'GET') return { status: 1, message: 'ok', data: [] }
        if (call.path.endsWith('/departments-management') && call.method === 'POST') return { status: 1, message: 'created', data: { id: 9 } }
        if (call.path.includes('/departments-management/9') && call.method === 'PUT') return { status: 1, message: 'updated' }
        return { status: 1, message: 'ok', data: [] }
      },
    })
    const { DepartmentCreateWizard } = await import('../../components/domain/organization/department-management/department-create-wizard')

    await screen.mount(screen.k.h(DepartmentCreateWizard, {
      open: true,
      context: CONTEXT,
      departments: [],
      onCancel: () => undefined,
      onCreated: () => undefined,
      onFinished: () => undefined,
    }), 80)

    await waitFor(screen.k, () => screen.k.all('[role="dialog"] label').some((label) => textOf(label).startsWith(NOTE.label)), 'the department custom field')
    const name = screen.k.one('#wizard-name') as HTMLInputElement | null
    assert.ok(name, 'the department name is drawn')
    await typeInto(screen.k, name, 'Finance')

    const save = screen.k.all('[role="dialog"] button').find((button) => textOf(button) === 'Save & continue')
    assert.ok(save, 'Save & continue is drawn')
    await screen.k.click(save)
    await screen.k.tick(30)
    assert.equal(screen.to('/departments-management').filter((call) => call.method === 'POST').length, 0, 'an empty required answer blocks the host request')
    assert.match(screen.k.bodyText(), /This field is required\./)

    const field = screen.k.all('input').find((input) => input.getAttribute('aria-required') === 'true')
    assert.ok(field, 'the custom input is drawn')
    await typeInto(screen.k, field, 'Finance owner')
    await screen.k.click(save)
    await waitFor(screen.k, () => screen.to('/departments-management').some((call) => call.method === 'POST'), 'the department save')
    const request = screen.to('/departments-management').find((call) => call.method === 'POST')
    assert.ok(request)
    assert.deepEqual((request.body as { custom_fields?: unknown }).custom_fields, { '51': 'Finance owner' })
  })

  it('renders the edit field and sends a changed answer with the department update', async () => {
    const screen = await screenKit({
      pathname: '/module/organization/setup/department-management',
      respond: (call) => {
        if (call.path.includes('/field-settings/resolve/hrms_departments/edit')) {
          return { success: true, message: 'ok', data: { entity: 'hrms_departments', surface: 'edit', can_manage: true, fields: [{ ...NOTE, value: 'Old note' }] } }
        }
        if (call.path.endsWith('/org-locations') && call.method === 'GET') return { status: 1, message: 'ok', data: [] }
        if (call.path.endsWith('/departments-management/employees')) return { status: 1, message: 'ok', data: [] }
        if (call.path.includes('/departments-management/9') && call.method === 'PUT') return { status: 1, message: 'updated' }
        return { status: 1, message: 'ok', data: [] }
      },
    })
    const { EditDepartmentDialog } = await import('../../components/domain/organization/department-management/edit-department-dialog')

    await screen.mount(screen.k.h(EditDepartmentDialog, {
      department: DEPARTMENT,
      departments: [DEPARTMENT],
      context: CONTEXT,
      onCancel: () => undefined,
      onSaved: () => undefined,
    }), 80)

    await waitFor(screen.k, () => screen.k.all('[role="dialog"] label').some((label) => textOf(label).startsWith(NOTE.label)), 'the department edit custom field')
    const field = screen.k.all('input').find((input) => input.getAttribute('aria-required') === 'true')
    assert.ok(field, 'the custom edit input is drawn')
    await typeInto(screen.k, field, 'New note')

    const save = screen.k.all('[role="dialog"] button').find((button) => textOf(button) === 'Update')
    assert.ok(save, 'Update is drawn')
    await screen.k.click(save)
    await waitFor(screen.k, () => screen.to('/departments-management/9').some((call) => call.method === 'PUT'), 'the department update')
    const request = screen.to('/departments-management/9').find((call) => call.method === 'PUT')
    assert.ok(request)
    assert.deepEqual((request.body as { custom_fields?: unknown }).custom_fields, { '51': 'New note' })
  })
})
