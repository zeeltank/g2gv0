import assert from 'node:assert/strict'
import { afterEach, describe, it } from 'node:test'
import { disposeAll } from '../scaffolds/dom-test-kit'
import { screenKit, type Call } from '../leads/screen-kit'
import { settle, textOf, typeInto } from '../fields/dom-helpers'
import type { Kit } from '../fields/dom-helpers'
import type { Lists } from '../../components/domain/organization/edit-employee/profile/lists-model'
import type { DrawerEmployee } from '../../components/domain/organization/edit-employee/profile/employee-model'
import { answering, DIRECTORY_PATH, GRADES, LISTS, LISTS_WITH_GRADES, openPart, PERSON, press, profileHarness, savesOf } from './employee-drawer-kit'

/**
 * A GRADE ON THE EMPLOYEE, in the two places HR meets it (S1, 30 Dec 2026, item D): the Work part of the Edit drawer and the Employment step of the Add sheet.
 *
 * The real screens in a fake browser, only the network replaced (the method of employee-profile-draft.test.ts and lib/talent/closure-fe1-add-employee-gender.test.tsx). Pinned: no ladder, no box;
 * a ladder draws one box that says "No grade" for a person with none; a save sends the CODE of the step and nothing else, "No grade" sends an empty one, and a text on the record that names no step
 * is shown and only replaced when a grade is chosen; the server's refusal lands beside the box; the Add sheet carries the code in the request and says so on the review.
 */

let active: { restore: () => void } | null = null

afterEach(async () => {
  active?.restore()
  active = null
  await disposeAll()
})

const combo = (k: Kit, label: string) => k.all('button[role="combobox"]').find((candidate) => candidate.getAttribute('aria-label') === label) as HTMLElement | undefined

/** Opens a Select and chooses the option with exactly this text. */
async function pickFrom(k: Kit, box: HTMLElement | undefined, option: string) {
  assert.ok(box, 'the box is drawn')
  await k.click(box)
  await settle(k, 4)
  const choice = k.all('[role="option"]').find((candidate) => textOf(candidate) === option)
  assert.ok(choice, `${option} is offered`)
  await k.act(async () => { choice.dispatchEvent(new k.w.MouseEvent('pointerdown', { bubbles: true, cancelable: true })) })
  await settle(k, 4)
}

describe('the Grade in the drawer: the form', async () => {
  const { formOf, payloadOf, changedKeys, SECTION_OF_FIELD } = await import('../../components/domain/organization/edit-employee/profile/profile-model')
  const { listsOf } = await import('../../components/domain/organization/edit-employee/profile/lists-model')

  it('reads the step the person holds from the record, and nothing when the record has none or says words that are on no step', () => {
    assert.equal(formOf({ ...PERSON, grade_code: 'g2' }).grade, 'g2')
    assert.equal(formOf(PERSON).grade, '')
    assert.equal(formOf({ ...PERSON, grade_code: null, grade_text: 'Senior' }).grade, '', 'a text that names no step is not a step')
  })

  it('sends the grade only when it was changed, and an empty one to clear it', () => {
    const held = formOf({ ...PERSON, grade_code: 'g2' })
    assert.deepEqual(changedKeys(held, { ...held }), [])
    assert.deepEqual(payloadOf(held, { ...held, grade: 'g3' }), { grade: 'g3' })
    assert.deepEqual(payloadOf(held, { ...held, grade: '' }), { grade: '' })
    assert.equal('grade' in payloadOf(held, { ...held, mobile: '9000000001' }), false, 'a save about something else says nothing about the grade')
    assert.equal(SECTION_OF_FIELD.grade, 'work')
  })

  it('takes the ladder from the directory\'s reference data, in order, and has none without it', () => {
    const reference = { departments: [], job_roles: [], user_profiles: [], managers: [], locations: [], grades: GRADES } as never
    assert.deepEqual(listsOf(reference, null).grades, GRADES)
    assert.deepEqual(listsOf({ ...(reference as object), grades: undefined } as never, null).grades, [])
    assert.deepEqual(listsOf(null, null).grades, [])
  })
})

describe('the Grade in the drawer: the screen', () => {
  async function open(over: { employee?: DrawerEmployee; lists?: Lists; respond?: (call: Call) => unknown } = {}) {
    const screen = await screenKit({ pathname: DIRECTORY_PATH, respond: answering([], false, over.respond) })
    active = screen
    const Harness = await profileHarness()
    await screen.mount(screen.k.h(Harness, { employee: over.employee ?? PERSON, lists: over.lists ?? LISTS_WITH_GRADES, canEdit: true }), 80)
    await openPart(screen.k, 'Work')
    return { ...screen, saves: () => savesOf(screen.calls), grade: () => combo(screen.k, 'Grade') }
  }

  it('draws no box when the organisation has no ladder', async () => {
    const s = await open({ lists: LISTS })
    assert.equal(s.grade(), undefined)
    assert.doesNotMatch(s.k.bodyText(), /Grade/)
  })

  it('draws one box saying "No grade" for a person with none, and offers every step in order', async () => {
    const s = await open()
    assert.ok(s.grade(), 'the box is drawn')
    assert.match(textOf(s.grade()), /No grade/)

    await s.k.click(s.grade() as HTMLElement)
    await settle(s.k, 4)
    assert.deepEqual(s.k.all('[role="option"]').map((o) => textOf(o)), ['No grade', 'G1 · Trainee', 'G2 · Executive', 'G3 · Manager'])
  })

  it('sends only the code of the step that was chosen', async () => {
    const s = await open()
    await pickFrom(s.k, s.grade(), 'G2 · Executive')
    await press(s.k, 'Save')

    assert.equal(s.saves().length, 1)
    assert.deepEqual(s.saves()[0].body, { grade: 'g2' }, 'one key: the code, never the words')
    assert.match(s.k.bodyText(), /Saved/)
  })

  it('shows the grade a person holds, and "No grade" clears it with an empty one', async () => {
    const s = await open({ employee: { ...PERSON, grade_code: 'g3' } })
    assert.match(textOf(s.grade()), /G3 · Manager/)

    await press(s.k, 'Save')
    assert.equal(s.saves().length, 0, 'nothing was changed: nothing is sent')

    await pickFrom(s.k, s.grade(), 'No grade')
    await press(s.k, 'Save')
    assert.deepEqual(s.saves()[0].body, { grade: '' })
  })

  it('shows words that are on no step, leaves them alone until a grade is chosen, and says so', async () => {
    const s = await open({ employee: { ...PERSON, grade_code: null, grade_text: 'Senior' } })
    assert.match(textOf(s.grade()), /Not on your list: Senior/)
    assert.match(s.k.bodyText(), /Choosing a grade replaces this text\./)

    await press(s.k, 'Save')
    assert.equal(s.saves().length, 0, 'saving without touching the box sends nothing')

    await pickFrom(s.k, s.grade(), 'G1 · Trainee')
    await press(s.k, 'Save')
    assert.deepEqual(s.saves()[0].body, { grade: 'g1' })
  })

  it('puts the server\'s refusal beside the box', async () => {
    const s = await open({
      respond: (call) => (call.method === 'PUT' ? { status: 0, message: 'That grade is not on your list.', errors: { grade: ['That grade is not on your list.'] }, __status: 422 } : undefined),
    })
    await pickFrom(s.k, s.grade(), 'G2 · Executive')
    await press(s.k, 'Save')

    assert.match(s.k.bodyText(), /That grade is not on your list\./)
    assert.ok(s.grade(), 'and the part that holds the box is the one that stays open')
  })
})

describe('the Grade on the Add sheet', () => {
  const CONTEXT = { token: 'test-token', subInstituteId: '1', syear: '2026', userId: '2', organizationId: '1', orgType: 'school', profileId: '16' }
  const REFERENCE = {
    shifts: [], departments: [{ id: 5, name: 'Operations', parent_id: null }], job_roles: [], user_profiles: [{ id: 3, name: 'HR Manager' }],
    levels_of_responsibility: [], managers: [], next_employee_no: 'E-100', default_schedule: [],
  }

  async function openSheet(grades?: typeof GRADES, created: Record<string, unknown> = {}) {
    const screen = await screenKit({
      pathname: DIRECTORY_PATH,
      respond: (call: Call) => {
        if (call.path.includes('/field-settings/resolve/tbluser/create')) return { success: true, message: 'ok', data: { entity: 'tbluser', surface: 'create', can_manage: false, fields: [] } }
        if (call.method === 'POST' && call.path.endsWith('/employees-management')) return { status: 1, message: 'Employee created.', data: { id: 501, invite: 'link', invite_link: 'https://example.test/x', invite_expires_hours: 24, invite_error: null, invite_sent: false, ...created } }
        return undefined
      },
    })
    active = screen
    const { AddEmployeeSheet } = await import('../../components/domain/organization/employee-directory-parts/add-employee-sheet')
    const notices: string[] = []
    await screen.mount(
      screen.k.h(AddEmployeeSheet, { open: true, onOpenChange: () => undefined, context: CONTEXT, referenceData: grades ? { ...REFERENCE, grades } : REFERENCE, onCreated: (message: string) => { notices.push(message) } } as never),
      60,
    )
    const { k } = screen
    const pressDialog = async (name: string) => {
      const found = k.all('[role="dialog"] button').find((candidate) => textOf(candidate) === name)
      assert.ok(found, `the button "${name}" is drawn`)
      await k.click(found)
      await settle(k, 6)
    }
    const pick = async (placeholder: RegExp, option: string) => {
      const box = k.all('[role="dialog"] button[role="combobox"]').find((candidate) => placeholder.test(candidate.textContent ?? ''))
      await pickFrom(k, box as HTMLElement | undefined, option)
    }
    const posted = () => screen.calls.filter((call) => call.method === 'POST' && call.path.endsWith('/employees-management')).map((call) => call.body as Record<string, unknown>)
    const toEmployment = async () => {
      await typeInto(k, k.one('#add-first_name') as HTMLInputElement, 'Meera')
      await typeInto(k, k.one('#add-last_name') as HTMLInputElement, 'Shah')
      await typeInto(k, k.one('#add-email') as HTMLInputElement, 'meera.shah@example.test')
      await pressDialog('Next Step')
    }
    return { k, pressDialog, pick, posted, toEmployment, notices }
  }

  it('draws no Grade box when the organisation has no ladder, and sends no grade', async () => {
    const s = await openSheet()
    await s.toEmployment()
    assert.doesNotMatch(s.k.bodyText(), /Grade/)

    await s.pick(/Select profile/, 'HR Manager')
    for (let step = 2; step <= 5; step += 1) await s.pressDialog('Next Step')
    await s.pressDialog('Create Employee')
    assert.equal('grade' in s.posted()[0], false)
  })

  it('draws the box on the Employment step, says the grade on the review, and sends the code', async () => {
    const s = await openSheet(GRADES)
    await s.toEmployment()
    assert.match(s.k.bodyText(), /Grade/)

    await s.pick(/Select profile/, 'HR Manager')
    await s.pick(/No grade/, 'G2 · Executive')
    for (let step = 2; step <= 5; step += 1) await s.pressDialog('Next Step')
    assert.match(s.k.bodyText().replace(/\s+/g, ' '), /Grade\s*G2/)

    await s.pressDialog('Create Employee')
    assert.equal(s.posted()[0].grade, 'g2', 'the code, not the words')
  })

  it('sends no grade when none was chosen, and says "No grade" on the review', async () => {
    const s = await openSheet(GRADES)
    await s.toEmployment()
    await s.pick(/Select profile/, 'HR Manager')
    for (let step = 2; step <= 5; step += 1) await s.pressDialog('Next Step')
    assert.match(s.k.bodyText().replace(/\s+/g, ' '), /Grade\s*No grade/)

    await s.pressDialog('Create Employee')
    assert.equal('grade' in s.posted()[0], false)
  })

  it('tells the person when the employee was made but the grade could not be saved', async () => {
    const s = await openSheet(GRADES, { grade_saved: false })
    await s.toEmployment()
    await s.pick(/Select profile/, 'HR Manager')
    await s.pick(/No grade/, 'G1 · Trainee')
    for (let step = 2; step <= 5; step += 1) await s.pressDialog('Next Step')
    await s.pressDialog('Create Employee')

    assert.equal(s.notices.length, 1)
    assert.match(s.notices[0], /Their grade could not be saved: choose it again from their profile\./)
  })
})
