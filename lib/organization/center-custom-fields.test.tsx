import assert from 'node:assert/strict'
import { afterEach, describe, it } from 'node:test'
import { disposeAll } from '../scaffolds/dom-test-kit'
import { screenKit } from '../leads/screen-kit'
import { textOf, typeInto } from '../fields/dom-helpers'
import type { ResolvedField } from '../fields/types'

afterEach(async () => { await disposeAll() })

const NOTE: ResolvedField = {
  id: 41,
  key: 'center_note',
  label: 'Center note',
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

describe('Center Master custom fields', () => {
  it('loads the organisation question in Add Center and sends its answer with the center', async () => {
    const screen = await screenKit({
      pathname: '/module/organization/setup/center-master',
      respond: (call) => {
        if (call.path.endsWith('/org-locations') && call.method === 'GET') return { status: 1, message: 'ok', data: [] }
        if (call.path.endsWith('/employees-management/reference-data')) return { status: 1, message: 'ok', data: { managers: [] } }
        if (call.path.endsWith('/field-settings/resolve/org_locations/create')) {
          return { success: true, message: 'ok', data: { entity: 'org_locations', surface: 'create', can_manage: true, fields: [NOTE] } }
        }
        if (call.path.endsWith('/org-locations') && call.method === 'POST') return { status: 1, message: 'created', data: { id: 7 } }
        return { status: 1, message: 'ok', data: [] }
      },
    })
    const { CenterMaster } = await import('../../components/domain/organization/center-master')

    await screen.mount(screen.k.h(CenterMaster), 80)

    const add = screen.k.all('button').find((button) => textOf(button) === 'Add Center')
    assert.ok(add, 'Add Center is drawn')
    await screen.k.click(add)

    await waitFor(screen.k, () => screen.k.all('[role="dialog"] label').some((label) => textOf(label).startsWith(NOTE.label)), 'the center custom field')
    const inputs = () => screen.k.all('[role="dialog"] input') as HTMLInputElement[]
    assert.ok(inputs().length >= 2, 'the built-in and custom inputs are drawn')
    await typeInto(screen.k, inputs()[0], 'Adajan')
    await typeInto(screen.k, inputs().at(-1)!, 'Primary office')

    const save = screen.k.all('[role="dialog"] button').find((button) => textOf(button) === 'Add Center')
    assert.ok(save, 'the dialog save button is drawn')
    await screen.k.click(save)
    await waitFor(screen.k, () => screen.to('/org-locations').some((call) => call.method === 'POST'), 'the center save')

    const request = screen.to('/org-locations').find((call) => call.method === 'POST')
    assert.ok(request)
    assert.deepEqual((request.body as { custom_fields?: unknown }).custom_fields, { '41': 'Primary office' })
    assert.equal(screen.k.one('[role="dialog"]'), null, 'the dialog closes after save')
  })
})
