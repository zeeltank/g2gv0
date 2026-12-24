/**
 * ADD EMPLOYEE, THE GENDER OF THE NEW PERSON (24 Dec 2026, closure track FE-1: T-B12).
 *
 * The real sheet in a fake browser with only the network replaced (the method of lib/hrms/add-employee-schedule.test.tsx). The sheet used to start with Male chosen
 * and to print "Male" on the review for anything it did not recognise, so a person who was never asked was recorded as male. Pinned: it starts with nothing chosen,
 * the review says "Not stated" for none (and the right word for a choice), the request carries no gender for none and the letter for a choice, and nothing in the
 * checks asks for one.
 */
import assert from 'node:assert/strict'
import { afterEach, describe, it } from 'node:test'
import { disposeAll } from '../scaffolds/dom-test-kit'
import { screenKit, type Call } from '../leads/screen-kit'
import { settle, textOf, typeInto } from '../fields/dom-helpers'

const CONTEXT = { token: 'test-token', subInstituteId: '1', syear: '2026', userId: '2', organizationId: '1', orgType: 'school', profileId: '16' }

const REFERENCE = {
  shifts: [], departments: [{ id: 5, name: 'Operations', parent_id: null }], job_roles: [], user_profiles: [{ id: 3, name: 'HR Manager' }],
  levels_of_responsibility: [], managers: [], next_employee_no: 'E-100', default_schedule: [],
}

let active: { restore: () => void } | null = null
afterEach(async () => { active?.restore(); active = null; await disposeAll() })

async function openSheet() {
  const screen = await screenKit({
    pathname: '/module/organizational-management/user-management/employee-directory',
    respond: (call: Call) => {
      if (call.path.includes('/field-settings/resolve/tbluser/create')) return { success: true, message: 'ok', data: { entity: 'tbluser', surface: 'create', can_manage: false, fields: [] } }
      if (call.method === 'POST' && call.path.endsWith('/employees-management')) return { status: 1, message: 'Employee created.', data: { id: 501, invite: 'link', invite_link: 'https://example.test/x', invite_expires_hours: 24 } }
      return undefined
    },
  })
  active = screen
  const { AddEmployeeSheet } = await import('../../components/domain/organization/employee-directory-parts/add-employee-sheet')
  await screen.mount(
    screen.k.h(AddEmployeeSheet, { open: true, onOpenChange: () => undefined, context: CONTEXT, referenceData: REFERENCE, onCreated: () => undefined } as never),
    60,
  )
  const { k } = screen
  const press = async (name: string) => {
    const found = k.all('[role="dialog"] button').find((candidate) => textOf(candidate) === name)
    assert.ok(found, `the button "${name}" is drawn`)
    await k.click(found)
    await settle(k, 6)
  }
  const pick = async (placeholder: RegExp, option: string) => {
    const combo = k.all('[role="dialog"] button[role="combobox"]').find((candidate) => placeholder.test(candidate.textContent ?? ''))
    assert.ok(combo, `the box ${placeholder} is drawn`)
    await k.click(combo)
    await settle(k, 4)
    const choice = k.all('[role="option"]').find((candidate) => textOf(candidate) === option)
    assert.ok(choice, `${option} is offered`)
    await k.act(async () => { choice.dispatchEvent(new k.w.MouseEvent('pointerdown', { bubbles: true, cancelable: true })) })
    await settle(k, 4)
  }
  const box = (id: string) => k.one(`#${id}`) as HTMLInputElement
  const radios = () => k.all('[role="dialog"] [role="radiogroup"] input[type="radio"]') as HTMLInputElement[]
  const labelOf = (radio: HTMLInputElement) => textOf(k.one(`label[for="${radio.id}"]`))
  const fillPersonalStep = async () => {
    await typeInto(k, box('add-first_name'), 'Meera')
    await typeInto(k, box('add-last_name'), 'Shah')
    await typeInto(k, box('add-email'), 'meera.shah@example.test')
  }
  const toReview = async () => {
    await press('Next Step')
    await pick(/Select profile/, 'HR Manager')
    for (let step = 2; step <= 5; step += 1) await press('Next Step')
    assert.match(k.bodyText(), /Review/)
  }
  const posted = () => screen.calls.filter((call) => call.method === 'POST' && call.path.endsWith('/employees-management')).map((call) => call.body as Record<string, unknown>)
  return {
    k, press, fillPersonalStep, toReview, posted,
    offered: () => radios().map(labelOf),
    chosen: () => radios().filter((radio) => radio.checked).map(labelOf),
    choose: async (label: string) => {
      const radio = radios().find((candidate) => labelOf(candidate) === label)
      assert.ok(radio, `${label} is offered`)
      await k.click(radio)
      await settle(k, 4)
    },
  }
}

describe('Add Employee, gender', () => {
  it('starts with nothing chosen: Male, Female and Other are offered and none is ticked', async () => {
    const s = await openSheet()

    assert.deepEqual(s.offered(), ['Male', 'Female', 'Other'])
    assert.deepEqual(s.chosen(), [])
  })

  it('goes through to the review with none chosen (nothing asks for one), which says "Not stated", and sends no gender at all', async () => {
    const s = await openSheet()
    await s.fillPersonalStep()
    await s.toReview()

    assert.match(s.k.bodyText().replace(/\s+/g, ' '), /Gender\s*Not stated/)
    assert.doesNotMatch(s.k.bodyText(), /Male/)

    await s.press('Create Employee')
    const [body] = s.posted()
    assert.ok(body, 'the request was sent')
    assert.equal('gender' in body, false, 'no gender is sent for a person nobody stated one for')
  })

  it('shows and sends what was chosen', async () => {
    const s = await openSheet()
    await s.fillPersonalStep()
    await s.choose('Female')
    assert.deepEqual(s.chosen(), ['Female'])
    await s.toReview()

    assert.match(s.k.bodyText().replace(/\s+/g, ' '), /Gender\s*Female/)
    await s.press('Create Employee')
    assert.equal(s.posted()[0].gender, 'F')
  })
})
