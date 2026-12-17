import assert from 'node:assert/strict'
import { afterEach, describe, it } from 'node:test'
import { disposeAll } from '../scaffolds/dom-test-kit'
import { textOf, typeInto } from '../fields/dom-helpers'
import { screenKit } from '../leads/screen-kit'

afterEach(async () => { await disposeAll() })

const FIELD = {
  id: 41,
  key: 'leave_type_note',
  label: 'Leave type note',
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
} as const

async function waitFor(k: Awaited<ReturnType<typeof screenKit>>['k'], ok: () => boolean, what: string) {
  const stop = Date.now() + 4000
  while (!ok()) {
    if (Date.now() > stop) assert.fail(`timed out waiting for ${what}`)
    await k.tick(20)
  }
}

describe('leave type custom fields', () => {
  it('blocks an empty required answer and sends a filled answer with the leave type', async () => {
    const saves: Record<string, unknown>[] = []
    const screen = await screenKit({
      pathname: '/module/hrit-solutions/leave-management/leave-configuration',
      respond: (call) => {
        if (call.path.endsWith('/leave/leave-types')) {
          if (call.method === 'POST') {
            saves.push(call.body as Record<string, unknown>)
            return { status: 1, message: 'Leave type added.', data: { id: 77 } }
          }
          return { status: 1, message: 'ok', data: [{ id: 1, leave_type_id: 'LTY001', leave_type: 'Casual Leave', sort_order: 1, carry_forward: false, status: 1, annual_quota: null, annual_quota_varies: false, allocations: [] }] }
        }
        if (call.path.endsWith('/field-settings/resolve/hrms_leave_types/create')) {
          return { success: true, message: 'ok', data: { entity: 'hrms_leave_types', surface: 'create', can_manage: false, fields: [FIELD] } }
        }
        return { status: 1, message: 'ok', data: [] }
      },
    })
    const { default: LeaveTypesTab } = await import('../../components/domain/hrms/hrit/leave-management/leave-configuration/components/LeaveTypesTab')

    await screen.mount(screen.k.h(LeaveTypesTab, { isLoading: false }))
    await waitFor(screen.k, () => screen.k.all('button').some((button) => textOf(button) === 'Add Leave Type'), 'Add Leave Type')
    await screen.k.click(screen.k.all('button').find((button) => textOf(button) === 'Add Leave Type')!)
    await waitFor(screen.k, () => screen.k.bodyText().includes(FIELD.label), 'the custom field')

    const name = screen.k.all('input').find((input) => input.getAttribute('id') === 'leaveTypeName')
    assert.ok(name, 'the leave type name is drawn')
    await typeInto(screen.k, name!, 'Planned Leave')

    const saveButton = () => screen.k.all('button').find((button) => textOf(button) === 'Save')
    assert.ok(saveButton(), 'Save is drawn')
    await screen.k.click(saveButton()!)
    await screen.k.tick(40)
    assert.equal(saves.length, 0, 'an empty required answer blocks the host request')
    assert.match(screen.k.bodyText(), /This field is required\./)

    const customLabel = screen.k.all('label').find((label) => textOf(label).replace(/\s*\*\s*$/, '').trim() === FIELD.label)
    const customId = customLabel?.getAttribute('for')
    const custom = customId ? screen.k.w.document.getElementById(customId) : null
    assert.ok(custom, 'the custom answer input is drawn')
    await typeInto(screen.k, custom!, 'Only planned absence')
    await screen.k.click(saveButton()!)
    await waitFor(screen.k, () => saves.length === 1, 'the leave type request')

    assert.deepEqual((saves[0] as { custom_fields?: unknown }).custom_fields, { '41': 'Only planned absence' })
  })
})
