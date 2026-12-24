import assert from 'node:assert/strict'
import { afterEach, describe, it } from 'node:test'
import { disposeAll } from '../scaffolds/dom-test-kit'
import { screenKit } from '../leads/screen-kit'
import { textOf, typeInto } from '../fields/dom-helpers'
import type { ResolvedField } from '../fields/types'

const NOTE: ResolvedField = {
  id: 51,
  key: 'organisation_note',
  label: 'Organisation note',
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

const DATA = {
  organizationName: 'Org A',
  organizationCode: 'ORG-A',
  organizationType: '',
  businessType: '',
  industryType: '',
  establishedDate: '',
  registrationNo: 'CIN-A',
  gstNo: '',
  panNo: '',
  udyamNumber: '',
  website: '',
  companyDescription: '',
  email: '',
  phone: '',
  alternatePhone: '',
  addressLine1: '',
  addressLine2: '',
  country: '',
  state: '',
  city: '',
  postalCode: '',
  brandName: 'Org A',
  tagline: '',
  brandDescription: '',
  timeZone: '',
  currency: '',
  financialYear: '',
  dateFormat: '',
  language: '',
  numberFormat: '',
  workingDays: [],
  status: 'Active' as const,
  totalEmployees: null,
}

async function waitFor(k: Awaited<ReturnType<typeof screenKit>>['k'], ok: () => boolean, what: string) {
  const stop = Date.now() + 4000
  while (!ok()) {
    if (Date.now() > stop) assert.fail(`timed out waiting for ${what}`)
    await k.tick(20)
  }
}

describe('Organization Information custom fields', () => {
  afterEach(async () => { await disposeAll() })

  it('blocks an empty required answer and sends a filled answer through the existing profile save', async () => {
    const screen = await screenKit({
      pathname: '/module/organization/setup/organization-profile',
      respond: (call) => {
        if (call.path.includes('/field-settings/resolve/org_details/create')) {
          return { success: true, message: 'ok', data: { entity: 'org_details', surface: 'create', can_manage: true, fields: [NOTE] } }
        }
        return { status: 1, message: 'ok', data: [] }
      },
    })
    const { OrganizationInformationEditPanel } = await import('../../components/domain/organization/organization-information-edit-panel')
    const saved: Array<Record<string, unknown>> = []

    await screen.mount(screen.k.h(OrganizationInformationEditPanel, {
      data: DATA,
      onCancel: () => undefined,
      onSave: (value: Record<string, unknown>) => saved.push(value),
    }), 80)

    await waitFor(screen.k, () => screen.k.all('label').some((label) => textOf(label).startsWith(NOTE.label)), 'the organisation custom field')

    // The panel has one Save. It had two ("Save Draft" and "Save & Publish") that ran the same function; nothing was ever kept as a draft.
    const save = screen.k.all('button').find((button) => textOf(button) === 'Save')
    assert.ok(save, 'Save is drawn')
    assert.equal(screen.k.all('button').filter((button) => /^Save\b/.test(textOf(button))).length, 1, 'and it is the only Save')
    await screen.k.click(save)
    assert.equal(saved.length, 0, 'an empty required answer blocks the profile host save')
    assert.match(screen.k.bodyText(), /This field is required\./)

    const field = screen.k.all('input').find((input) => input.getAttribute('aria-required') === 'true')
    assert.ok(field, 'the custom input is drawn')
    await typeInto(screen.k, field, 'Statutory note')
    await screen.k.click(save)
    await waitFor(screen.k, () => saved.length === 1, 'the profile save callback')
    assert.deepEqual(saved[0]?.customFields, { '51': 'Statutory note' })
  })
})
