import assert from 'node:assert/strict'
import { afterEach, describe, it } from 'node:test'
import { disposeAll } from '../scaffolds/dom-test-kit'
import { textOf, typeInto } from '../fields/dom-helpers'
import type { ResolvedField } from '../fields/types'
import { screenKit } from '../leads/screen-kit'
import { Dialog, DialogContent } from '../../components/ui/dialog'

afterEach(async () => { await disposeAll() })

const SOURCE: ResolvedField = {
  id: 11,
  key: 'path_owner_note',
  label: 'Path owner note',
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

describe('career path custom fields', () => {
  it('renders the required field, blocks an empty create, and sends the answer with the path', async () => {
    const submitted: Record<string, unknown>[] = []
    const screen = await screenKit({
      pathname: '/module/talent-management/development-and-career-paths',
      respond: (call) => {
        if (/\/field-settings\/resolve\/s_competency_career_paths\/create$/.test(call.path)) {
          return { success: true, message: 'ok', data: { entity: 's_competency_career_paths', surface: 'create', can_manage: false, fields: [SOURCE] } }
        }
        if (call.path.endsWith('/competency/career-paths/role-options')) {
          return { status: 1, message: 'ok', data: [{ id: 1, jobrole: 'Engineer I', requirement_count: 0 }, { id: 2, jobrole: 'Engineer II', requirement_count: 0 }] }
        }
        return { status: 1, message: 'ok', data: [] }
      },
    })
    const { CareerPathForm } = await import('../../components/domain/competency/cm-development-career')

    const form = screen.k.h(CareerPathForm, {
      initialId: null,
      saving: false,
      departments: [],
      onSubmit: async (payload: Record<string, unknown>) => {
        submitted.push(payload)
        return { ok: true, message: 'Saved.' }
      },
      onCancel: () => undefined,
      onSaved: () => undefined,
    } as never)
    await screen.mount(screen.k.h(Dialog, { open: true }, screen.k.h(DialogContent, { className: 'p-0' }, form)))

    await waitFor(screen.k, () => screen.k.all('label').some((label) => textOf(label).startsWith(SOURCE.label)), 'the custom field')
    const name = screen.k.all('input')[0]
    assert.ok(name, 'the path name is drawn')
    await typeInto(screen.k, name, 'Engineering path')

    const roleTriggers = () => screen.k.all('button[role="combobox"]').filter((button) => textOf(button) === 'Select role')
    await waitFor(screen.k, () => roleTriggers().length >= 2, 'the role selectors')
    for (const [index, role] of ['Engineer I', 'Engineer II'].entries()) {
      const trigger = roleTriggers()[0]
      await screen.k.press('Enter', trigger)
      await screen.k.tick(20)
      for (let step = 0; step < index + 1; step += 1) await screen.k.press('ArrowDown', trigger)
      await screen.k.press('Enter', trigger)
      await screen.k.tick(20)
      assert.equal(textOf(trigger), role, `${role} is selected`)
    }

    const create = screen.k.all('button').find((button) => textOf(button) === 'Create path')
    assert.ok(create, 'Create path is drawn')
    await screen.k.click(create)
    await screen.k.tick(30)
    assert.equal(submitted.length, 0, 'an empty required answer blocks the host request')
    assert.match(screen.k.bodyText(), /This field is required\./)

    const field = screen.k.all('input').find((input) => input.getAttribute('aria-label') === SOURCE.label) ?? screen.k.all('input').at(-1)
    assert.ok(field, 'the custom input is drawn')
    await typeInto(screen.k, field!, 'Owner note')
    await screen.k.click(create)
    await waitFor(screen.k, () => submitted.length === 1, 'the submitted career path')
    assert.deepEqual((submitted[0] as { custom_fields?: unknown }).custom_fields, { '11': 'Owner note' })
  })
})
