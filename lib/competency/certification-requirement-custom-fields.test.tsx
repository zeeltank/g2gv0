import assert from 'node:assert/strict'
import { afterEach, describe, it } from 'node:test'
import { disposeAll } from '../scaffolds/dom-test-kit'
import { textOf, typeInto } from '../fields/dom-helpers'
import type { ResolvedField } from '../fields/types'
import { screenKit } from '../leads/screen-kit'

afterEach(async () => { await disposeAll() })

const SOURCE: ResolvedField = {
  id: 11,
  key: 'requirement_owner_note',
  label: 'Requirement owner note',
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

describe('certification requirement custom fields', () => {
  it('renders the required field, blocks an empty create, and sends the answer with the requirement', async () => {
    const screen = await screenKit({
      pathname: '/module/talent-management/certifications',
      respond: (call) => {
        if (/\/field-settings\/resolve\/s_competency_certification_requirements\/create$/.test(call.path)) {
          return { success: true, message: 'ok', data: { entity: 's_competency_certification_requirements', surface: 'create', can_manage: false, fields: [SOURCE] } }
        }
        if (call.method === 'POST' && call.path.endsWith('/competency/certification-requirements')) {
          return { status: 1, message: 'Created', data: { id: 7 } }
        }
        return { status: 1, message: 'ok', data: [] }
      },
    })
    const { RequirementDialog } = await import('../../components/domain/competency/cm-certifications')

    await screen.mount(screen.k.h(RequirementDialog, {
      open: true,
      onOpenChange: () => undefined,
      departments: [],
    } as never))

    await waitFor(screen.k, () => screen.k.all('label').some((label) => textOf(label).startsWith(SOURCE.label)), 'the custom field')
    const name = screen.k.all('input')[0]
    assert.ok(name, 'the requirement name is drawn')
    await typeInto(screen.k, name, 'ISO 27001 Lead Auditor')

    const create = screen.k.all('button').find((button) => textOf(button).includes('Add requirement'))
    assert.ok(create, 'Add requirement is drawn')
    await screen.k.click(create)
    await screen.k.tick(30)
    assert.equal(screen.to('/competency/certification-requirements').filter((call) => call.method === 'POST').length, 0, 'an empty required answer blocks the host request')
    assert.match(screen.k.bodyText(), /This field is required\./)

    const field = screen.k.all('input').at(-1)
    assert.ok(field, 'the custom input is drawn')
    await typeInto(screen.k, field!, 'Annual audit owner')
    await screen.k.click(create)
    await waitFor(screen.k, () => screen.to('/competency/certification-requirements').some((call) => call.method === 'POST'), 'the submitted requirement')
    const submitted = screen.to('/competency/certification-requirements').find((call) => call.method === 'POST')
    assert.deepEqual((submitted?.body as { custom_fields?: unknown }).custom_fields, { '11': 'Annual audit owner' })
  })
})
