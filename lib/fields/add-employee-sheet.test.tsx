import assert from 'node:assert/strict'
import { afterEach, describe, it } from 'node:test'
import { disposeAll } from '../scaffolds/dom-test-kit'
import { screenKit, type Call } from '../leads/screen-kit'
import { settle, textOf, typeInto, type Kit } from './dom-helpers'
import type { ResolvedField } from './types'

/**
 * Add Employee, the owner's own example: the organisation asks one more question of every new person, and the sheet has to ask it, wait for it, refuse a missing or wrong
 * answer beside the question, and send the answer WITH the request that makes the person. The real sheet, the real hook and section, the real service clients; only the
 * network is replaced. What the server itself checks is not run here (the PHP tests do that): what is proved is what the sheet asks for, draws, refuses before sending,
 * sends, and shows when the server refuses.
 */

const EMERGENCY: ResolvedField = {
  id: 21, key: 'emergency_contact_number', label: 'Emergency contact number', type: 'phone', required: true, editable: true, masked: false,
  help_text: null, section: 'personal', options: [], number_min: null, number_max: null, preset: null, reason: 'Yours: made by this organisation.',
}

const REFERENCE = {
  shifts: [], departments: [], job_roles: [], user_profiles: [{ id: 3, name: 'HR Manager' }], levels_of_responsibility: [], managers: [], next_employee_no: 'E-100', default_schedule: [],
}

const CONTEXT = { token: 'test-token', subInstituteId: '1', syear: '2026', userId: '2', organizationId: '1', orgType: 'school', profileId: '16' }

/** The platform's envelope for the fields of the Add Employee screen. */
const resolved = (fields: ResolvedField[], canManage = false) => ({ success: true, message: 'ok', data: { entity: 'tbluser', surface: 'create', can_manage: canManage, fields } })

let active: { restore: () => void } | null = null

afterEach(async () => {
  active?.restore()
  active = null
  await disposeAll()
})

interface OpenOptions {
  fields?: ResolvedField[]
  canManage?: boolean
  /** Keeps the answer to "which fields" waiting until the returned `release` is called: a slow network. */
  hold?: boolean
  /** What the server answers a request to make the employee with. */
  onCreate?: (call: Call) => unknown
}

async function openSheet(opts: OpenOptions = {}) {
  let release: () => void = () => {}
  const gate = opts.hold ? new Promise<void>((resolve) => { release = resolve }) : null

  const screen = await screenKit({
    pathname: '/module/organizational-management/user-management/employee-directory',
    respond: async (call: Call) => {
      if (call.path.endsWith('/field-settings/resolve/tbluser/create')) {
        if (gate) await gate
        return resolved(opts.fields ?? [], opts.canManage)
      }
      if (call.method === 'POST' && call.path.endsWith('/employees-management')) {
        return opts.onCreate?.(call) ?? { status: 1, message: 'Employee created.', data: { id: 501, invite: 'link', invite_link: 'https://example.test/set-password/abc', invite_expires_hours: 24 } }
      }
      return undefined
    },
  })
  active = screen

  const { AddEmployeeSheet } = await import('../../components/domain/organization/employee-directory-parts/add-employee-sheet')
  const created: string[] = []
  const openChanges: boolean[] = []
  await screen.mount(
    screen.k.h(AddEmployeeSheet, {
      open: true,
      onOpenChange: (open: boolean) => { openChanges.push(open) },
      context: CONTEXT,
      referenceData: REFERENCE,
      onCreated: (message: string) => { created.push(message) },
    }),
    60,
  )

  const { k } = screen
  const dialog = () => k.one('[role="dialog"]') as HTMLElement
  const button = (name: string) => k.all('[role="dialog"] button').find((candidate) => textOf(candidate) === name) as HTMLButtonElement | undefined
  const press = async (name: string) => {
    const found = button(name)
    assert.ok(found, `the button "${name}" is drawn`)
    await k.click(found)
    await settle(k, 6)
  }
  const sent = () => screen.calls.filter((call) => call.method === 'POST' && call.path.endsWith('/employees-management'))
  const resolveCalls = () => screen.calls.filter((call) => call.path.includes('/field-settings/resolve/'))

  return { ...screen, dialog, button, press, sent, resolveCalls, created, openChanges, release }
}

type Sheet = Awaited<ReturnType<typeof openSheet>>

/** The control the visible label of the sheet's own boxes is tied to (the built-in boxes carry ids like `add-first_name`). */
const box = (k: Kit, id: string) => k.one(`#${id}`) as HTMLInputElement

async function fillPersonalDetails(s: Sheet) {
  await typeInto(s.k, box(s.k, 'add-first_name'), 'Meera')
  await typeInto(s.k, box(s.k, 'add-last_name'), 'Shah')
  await typeInto(s.k, box(s.k, 'add-email'), 'meera.shah@example.test')
  await settle(s.k, 2)
}

/** The question of the organisation with this label, found the way a person does: the label points at it. */
function question(k: Kit, label: string) {
  const tag = k.all('[role="dialog"] label').find((candidate) => textOf(candidate).replace(/\*$/, '').trim() === label)
  const id = tag?.getAttribute('for')
  return id ? (k.one(`[id="${id}"]`) as HTMLInputElement | null) : null
}

/** The sentence the page gives beside a control (the text its `aria-describedby` points at). */
function sentenceBeside(k: Kit, element: HTMLElement | null) {
  return (element?.getAttribute('aria-describedby') ?? '').split(' ').map((id) => textOf(k.one(`[id="${id}"]`))).join(' ').trim()
}

/** Chooses a profile in the House Select on step 2. */
async function chooseProfile(s: Sheet, name: string) {
  const combo = s.k.all('[role="dialog"] button[role="combobox"]').find((candidate) => /Select profile/.test(candidate.textContent ?? ''))
  assert.ok(combo, 'the user-profile box is drawn')
  await s.k.click(combo)
  await settle(s.k, 4)
  const option = s.k.all('[role="option"]').find((candidate) => textOf(candidate) === name)
  assert.ok(option, `${name} is among the profiles`)
  // The house Select takes the choice on pointerdown, not on click.
  await s.k.act(async () => { option.dispatchEvent(new s.k.w.MouseEvent('pointerdown', { bubbles: true, cancelable: true })) })
  await settle(s.k, 4)
}

describe('Add Employee with the organisation’s own questions', () => {
  it('waits for the questions before it lets a person go on, and says so to a screen reader', async () => {
    const s = await openSheet({ fields: [EMERGENCY], hold: true })

    const next = s.button('Next Step')
    assert.ok(next, 'Next Step is drawn')
    assert.equal(next.disabled, true, 'a person cannot go on while the sheet does not yet know what it must ask')
    assert.equal(s.dialog().querySelector('[aria-busy="true"]') !== null, true, 'the form says it is busy')
    assert.equal(textOf(s.dialog().querySelector('[role="status"]')), 'Loading this organisation’s own fields')
    assert.equal(question(s.k, 'Emergency contact number'), null, 'and the question is not drawn yet')

    s.release()
    await settle(s.k, 8)

    assert.equal(s.button('Next Step')?.disabled, false, 'the way on opens once the questions are here')
    assert.equal(s.dialog().querySelector('[aria-busy="true"]'), null, 'no longer busy')
    assert.equal(textOf(s.dialog().querySelector('[role="status"]')), '', 'and nothing is announced any more')
    assert.ok(question(s.k, 'Emergency contact number'), 'the question is drawn on the step its section names')
  })

  it('asks a required question on its step, refuses an empty or a wrong answer beside it, and goes on once it is right', async () => {
    const s = await openSheet({ fields: [EMERGENCY] })
    await fillPersonalDetails(s)

    await s.press('Next Step')
    const empty = question(s.k, 'Emergency contact number')
    assert.ok(empty, 'the question is on step 1')
    assert.equal(empty.getAttribute('aria-invalid'), 'true')
    assert.equal(sentenceBeside(s.k, empty), 'This field is required.')
    assert.match(textOf(s.dialog()), /Step|1\. Personal Details/, 'still on the first step')
    assert.equal(s.k.all('[role="dialog"] label').some((label) => textOf(label).startsWith('Employee Number')), false, 'it did not go on to the second step')

    await typeInto(s.k, empty, 'not a number')
    await s.press('Next Step')
    assert.equal(sentenceBeside(s.k, question(s.k, 'Emergency contact number')), 'Enter a phone number such as +91 98765 43210.')

    await typeInto(s.k, question(s.k, 'Emergency contact number') as Element, '+91 98200 11111')
    await s.press('Next Step')
    assert.ok(s.k.all('[role="dialog"] label').some((label) => textOf(label).startsWith('Employee Number')), 'now it is on the second step')
  })

  it('sends the answer in the same request that makes the employee, and nothing else about custom fields', async () => {
    const s = await openSheet({ fields: [EMERGENCY] })
    await fillPersonalDetails(s)
    await typeInto(s.k, question(s.k, 'Emergency contact number') as Element, '+91 98200 11111')
    await s.press('Next Step')
    await chooseProfile(s, 'HR Manager')
    for (let step = 2; step <= 5; step += 1) await s.press('Next Step')
    assert.match(textOf(s.dialog()), /Review/)
    assert.ok(textOf(s.dialog()).includes('Emergency contact number'), 'the review lists the answer')
    assert.ok(textOf(s.dialog()).includes('+91 98200 11111'))

    await s.press('Create Employee')

    const posts = s.sent()
    assert.equal(posts.length, 1, 'one request makes the person')
    const body = posts[0].body as Record<string, unknown>
    assert.deepEqual(body.custom_fields, { '21': '+91 98200 11111' }, 'with the answer in it, keyed by the field')
    assert.equal(body.first_name, 'Meera')
    assert.equal(s.created.length, 1, 'and the screen was told the person was made')
    assert.deepEqual(s.openChanges.slice(-1), [false], 'the sheet closes')
  })

  it('puts the server’s sentence beside the question and goes back to its step when the server refuses the answer', async () => {
    const s = await openSheet({
      fields: [EMERGENCY],
      onCreate: () => ({ status: 0, message: 'The given data was invalid.', errors: { 'custom_fields.21': ['This number is already used by another employee.'] }, __status: 422 }),
    })
    await fillPersonalDetails(s)
    await typeInto(s.k, question(s.k, 'Emergency contact number') as Element, '+91 98200 11111')
    await s.press('Next Step')
    await chooseProfile(s, 'HR Manager')
    for (let step = 2; step <= 5; step += 1) await s.press('Next Step')
    await s.press('Create Employee')

    assert.equal(s.sent().length, 1)
    assert.equal(s.created.length, 0, 'nobody was made')
    const again = question(s.k, 'Emergency contact number')
    assert.ok(again, 'the sheet went back to the step the question is on')
    assert.equal(sentenceBeside(s.k, again), 'This number is already used by another employee.')
    assert.equal(again.value, '+91 98200 11111', 'and what was typed is still there')
  })

  it('tells the person, in what the screen says after Create, when the employee was made but their answers could not be stored', async () => {
    const sentence = 'The save worked, but the custom fields could not be saved. Send them again from the record’s page.'
    const s = await openSheet({
      fields: [EMERGENCY],
      onCreate: () => ({ status: 1, message: 'Employee created.', data: { id: 501, invite: 'link', invite_link: 'https://example.test/set-password/abc', invite_expires_hours: 24 }, custom_fields: { error: sentence } }),
    })
    await fillPersonalDetails(s)
    await typeInto(s.k, question(s.k, 'Emergency contact number') as Element, '+91 98200 11111')
    await s.press('Next Step')
    await chooseProfile(s, 'HR Manager')
    for (let step = 2; step <= 5; step += 1) await s.press('Next Step')
    await s.press('Create Employee')

    assert.equal(s.created.length, 1)
    assert.ok(s.created[0].includes('Meera Shah created.'), s.created[0])
    assert.ok(s.created[0].includes(`Its custom fields were NOT saved: ${sentence}`), s.created[0])
  })

  it('says nothing extra after Create when the answers were stored', async () => {
    const s = await openSheet({
      fields: [EMERGENCY],
      onCreate: () => ({ status: 1, message: 'Employee created.', data: { id: 501, invite: 'link', invite_link: 'https://example.test/set-password/abc', invite_expires_hours: 24 }, custom_fields: { saved: 1, ignored: [], invalid: {} } }),
    })
    await fillPersonalDetails(s)
    await typeInto(s.k, question(s.k, 'Emergency contact number') as Element, '+91 98200 11111')
    await s.press('Next Step')
    await chooseProfile(s, 'HR Manager')
    for (let step = 2; step <= 5; step += 1) await s.press('Next Step')
    await s.press('Create Employee')

    assert.equal(s.created.length, 1)
    assert.equal(s.created[0].includes('NOT saved'), false)
  })

  it('is the sheet it always was when the organisation has no questions of its own: nothing extra drawn, nothing extra sent', async () => {
    const s = await openSheet({ fields: [] })
    assert.equal(s.dialog().querySelector('[aria-busy="true"]'), null)
    assert.equal(s.button('Next Step')?.disabled, false)
    assert.equal(s.resolveCalls().length, 1, 'it asked once')

    await fillPersonalDetails(s)
    await s.press('Next Step')
    await chooseProfile(s, 'HR Manager')
    for (let step = 2; step <= 5; step += 1) await s.press('Next Step')
    await s.press('Create Employee')

    const body = s.sent()[0].body as Record<string, unknown>
    assert.equal('custom_fields' in body, false, 'no custom_fields key')
    assert.equal(s.created.length, 1)
  })

  it('offers “Add or change custom fields” only to a person who may change them', async () => {
    const who = await openSheet({ fields: [], canManage: true })
    assert.ok(who.k.all('[role="dialog"] a').some((link) => textOf(link) === 'Add or change custom fields'))
    assert.ok(who.k.all('[role="dialog"] a').some((link) => (link.getAttribute('href') ?? '').includes('/platform-services/fields-configuration?entity=tbluser&surface=create')))
    await disposeAll()
    active?.restore()

    const other = await openSheet({ fields: [], canManage: false })
    assert.equal(other.k.all('[role="dialog"] a').some((link) => textOf(link) === 'Add or change custom fields'), false)
  })
})
