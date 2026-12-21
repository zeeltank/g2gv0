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

async function waitFor(k: Awaited<ReturnType<typeof screenKit>>['k'], ok: () => boolean, what: string) {
  const stop = Date.now() + 4000
  while (!ok()) {
    if (Date.now() > stop) assert.fail(`timed out waiting for ${what}`)
    await k.tick(20)
  }
}

describe('Shift Master custom fields', () => {
  afterEach(async () => { await disposeAll() })

  it('blocks an empty required answer and sends a filled answer with the new shift', async () => {
    const screen = await screenKit({
      pathname: '/module/organizational-management/organization-setup/shift-master',
      respond: (call) => {
        if (call.path.endsWith('/shifts') && call.method === 'GET') return { status: 1, message: 'ok', data: [] }
        if (call.path.includes('/field-settings/resolve/hrms_shifts/create')) {
          return { success: true, message: 'ok', data: { entity: 'hrms_shifts', surface: 'create', can_manage: true, fields: [NOTE] } }
        }
        if (call.path.endsWith('/shifts') && call.method === 'POST') return { status: 1, message: 'created', data: { id: 12 } }
        return { status: 1, message: 'ok', data: [] }
      },
    })
    const { ShiftMaster } = await import('../../components/domain/organization/shift-master')

    await screen.mount(screen.k.h(ShiftMaster), 80)
    const add = screen.k.all('button').find((button) => textOf(button) === 'Add Shift')
    assert.ok(add, 'Add Shift is drawn')
    await screen.k.click(add)

    await waitFor(screen.k, () => screen.k.all('[role="dialog"] label').some((label) => textOf(label).startsWith(NOTE.label)), 'the shift custom field')

    const save = screen.k.all('[role="dialog"] button').find((button) => textOf(button) === 'Add Shift')
    assert.ok(save, 'dialog Add Shift is drawn')
    const name = screen.k.all('[role="dialog"] input')[0]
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
    assert.deepEqual((request.body as { custom_fields?: unknown }).custom_fields, { '61': 'Night shift note' })
  })
})
