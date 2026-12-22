import assert from 'node:assert/strict'
import { afterEach, describe, it } from 'node:test'
import { disposeAll } from '../scaffolds/dom-test-kit'
import { screenKit } from '../leads/screen-kit'
import { textOf, typeInto } from '../fields/dom-helpers'
import type { ResolvedField } from '../fields/types'

const NOTE: ResolvedField = {
  id: 61,
  key: 'shift_note',
  label: 'Shift note',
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

const ADMIN = { id: '2', email: 'hr@example.test', name: 'HR Admin', role: 'administrator' }

async function waitFor(k: Awaited<ReturnType<typeof screenKit>>['k'], ok: () => boolean, what: string) {
  const stop = Date.now() + 4000
  while (!ok()) {
    if (Date.now() > stop) assert.fail(`timed out waiting for ${what}`)
    await k.tick(20)
  }
}

/**
 * Shift Master moved into the Shifts tab of Manage Employee Attendance (shift/schedule merge). Its custom fields
 * moved with it: a required answer still blocks the save, and a filled one still travels with the shift.
 */
describe('Shift custom fields, in the Shifts tab', () => {
  afterEach(async () => { await disposeAll() })

  it('blocks an empty required answer and sends a filled answer with the new shift, with its seven days', async () => {
    const screen = await screenKit({
      pathname: '/module/hrit-solutions/attendance-management/manage-employee-attendance',
      search: 'tab=shifts',
      respond: (call) => {
        if (call.path.endsWith('/shifts') && call.method === 'GET') return { status: 1, message: 'ok', data: [] }
        if (call.path.endsWith('/shifts/check')) return { status: 1, message: 'ok', data: { warnings: [] } }
        if (call.path.includes('/field-settings/resolve/hrms_shifts/create')) {
          return { success: true, message: 'ok', data: { entity: 'hrms_shifts', surface: 'create', can_manage: true, fields: [NOTE] } }
        }
        if (call.path.endsWith('/shifts') && call.method === 'POST') return { status: 1, message: 'created', data: { id: 12 } }
        return { status: 1, message: 'ok', data: [] }
      },
    })
    // `require`, not `import()`: the screens read the same copy of the auth context.
    /* eslint-disable @typescript-eslint/no-require-imports */
    const { AuthContext } = require('../../components/auth/gtg-auth') as typeof import('../../components/auth/gtg-auth')
    /* eslint-enable @typescript-eslint/no-require-imports */
    const { ShiftsTab } = await import('../../components/domain/hrms/hrit/attendance-management/manage-employee-attendance/shifts-tab')

    await screen.mount(screen.k.h(AuthContext.Provider, { value: { user: ADMIN } as never }, screen.k.h(ShiftsTab, null)), 80)

    const add = screen.k.all('button').find((button) => textOf(button) === 'Add shift')
    assert.ok(add, 'Add shift is drawn')
    await screen.k.click(add)

    await waitFor(screen.k, () => screen.k.all('[role="dialog"] label').some((label) => textOf(label).startsWith(NOTE.label)), 'the shift custom field')

    const save = screen.k.all('[role="dialog"] button').find((button) => textOf(button) === 'Add shift')
    assert.ok(save, 'dialog Add shift is drawn')
    const name = screen.k.one('[role="dialog"] #shift-name')
    assert.ok(name, 'the shift name input is drawn')
    await typeInto(screen.k, name, 'Night shift')
    await screen.k.click(save)
    await screen.k.tick(30)
    assert.equal(screen.to('/shifts').filter((call) => call.method === 'POST').length, 0, 'an empty required answer blocks the shift host request')
    assert.match(screen.k.bodyText(), /This field is required\./)

    const field = screen.k.all('input').find((input) => input.getAttribute('aria-required') === 'true')
    assert.ok(field, 'the custom input is drawn')
    await typeInto(screen.k, field, 'Night shift note')
    await screen.k.click(save)
    await waitFor(screen.k, () => screen.to('/shifts').some((call) => call.method === 'POST'), 'the shift save')
    const request = screen.to('/shifts').find((call) => call.method === 'POST')
    assert.ok(request)
    const body = request.body as { custom_fields?: unknown; days?: Array<{ weekday: string; is_working: boolean }>; category?: string; start_time?: string; end_time?: string; schedule?: unknown; shift_id?: unknown }
    assert.deepEqual(body.custom_fields, { '61': 'Night shift note' })
    assert.equal(body.days?.length, 7, 'the whole week goes with the shift')
    assert.deepEqual(body.days?.filter((day) => day.is_working).map((day) => day.weekday), ['monday', 'tuesday', 'wednesday', 'thursday', 'friday'])
    assert.equal(body.category, 'general')
    assert.equal(body.start_time, '09:00', 'the headline hours come from the first working day')
    assert.equal(body.end_time, '18:00')
    assert.equal('schedule' in body || 'shift_id' in body, false, 'a shift save carries no roster of a person')
  })
})
