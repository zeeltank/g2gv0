/**
 * A JOURNEY LINKED TO AN EMPLOYEE (24 Dec 2026, closure track FE-2, T-B1; contract C4 with the back end).
 *
 * `POST /onboarding/journeys` and `PUT /onboarding/journeys/{id}` accept `employee_id`; nothing on the screen sent it. Pinned, with the real sheet and dialog mounted in the fake
 * browser (the screen's own callbacks are stand-ins that record what they are given):
 *   - the New journey sheet has an optional "Employee" choice: the people of the organisation by name and number, "Not linked" first, and one sentence for a person who is not in the
 *     list; it sends `employee_id` as a number when somebody is chosen and nothing when nobody is;
 *   - a journey that came from an accepted offer has no such choice (the server links it) and sends no `employee_id`;
 *   - editing a linked journey shows the person, sends nothing while the choice is untouched, the new person when it changes, and null when it is cleared;
 *   - a refusal (422) is shown IN the sheet, which stays open;
 *   - a journey that has no employee is offered a "Link employee" action, and a journey that has one (or came from an offer) is not;
 *   - the small dialog behind that action asks for a person, sends the id, and shows a refusal in itself.
 */
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { afterEach, describe, it } from 'node:test'
import { disposeAll } from '../scaffolds/dom-test-kit'
import { settle, textOf, typeInto } from '../fields/dom-helpers'
import type { kit as makeKit } from '../scaffolds/dom-test-kit'

type Kit = Awaited<ReturnType<typeof makeKit>>
type Outcome = { ok: boolean; message: string } | void

const ROOT = join(__dirname, '..', '..')
const SENTENCE = 'Not in the list? Add them in the Employee Directory first, then link them here.'

const OPTIONS = {
  journeys: [], departments: [{ value: '3', label: 'Science' }], owners: [],
  employees: [
    { value: '9', label: 'Meera Shah', employee_no: 'E-9', department_id: '3' },
    { value: '10', label: 'Dev Patel', employee_no: 'E-10', department_id: '3' },
    { value: '11', label: 'Dev Patel', employee_no: 'E-11', department_id: '3' },
  ],
  offers: [], document_types: [], categories: [], task_statuses: [], journey_statuses: [], stages: [], document_statuses: [], confirmation_statuses: [],
}
const REFERENCE = { departments: [], locations: [], jobRoles: [], managers: [], loaded: true, loading: false, error: null }

afterEach(disposeAll)

const controlOf = (k: Kit, label: string, selector = 'input, button') => {
  const found = k.all('label').find((node) => textOf(node).replace(/\s*\*$/, '') === label)
  assert.ok(found, `the field "${label}" is drawn`)
  const control = found.parentElement?.querySelector(selector)
  assert.ok(control, `the field "${label}" has a control`)
  return control as HTMLInputElement | HTMLButtonElement
}
const hasField = (k: Kit, label: string) => k.all('label').some((node) => textOf(node).replace(/\s*\*$/, '') === label)

async function choose(k: Kit, trigger: Element, option: string) {
  await k.click(trigger)
  await settle(k, 4)
  const found = k.all('[role="option"]').find((node) => textOf(node) === option)
  assert.ok(found, `${option} is offered: ${k.all('[role="option"]').map((node) => textOf(node)).join(' | ')}`)
  await k.act(async () => { found.dispatchEvent(new k.w.MouseEvent('pointerdown', { bubbles: true, cancelable: true })) })
  await settle(k, 6, 40)
}

async function optionsOf(k: Kit, trigger: Element) {
  await k.click(trigger)
  await settle(k, 4)
  const labels = k.all('[role="option"]').map((node) => textOf(node))
  await k.click(trigger)
  await settle(k, 6, 40)
  return labels
}

async function openSheet(props: Record<string, unknown> = {}, answer: () => Outcome | Promise<Outcome> = () => ({ ok: true, message: 'ok' })) {
  const { kit } = await import('../scaffolds/dom-test-kit')
  const k = await kit()
  const sheets = await import('../../components/domain/talent/onboarding/onboarding-sheets')
  const submitted: Array<Record<string, unknown>> = []
  let closed = 0
  const sheet = (open: boolean) => k.h(sheets.JourneySheet, {
    open, journey: null, options: OPTIONS, orgReference: REFERENCE, saving: false, onClose: () => { closed += 1 },
    onSubmit: async (payload: Record<string, unknown>) => { submitted.push(payload); return answer() },
    ...props,
  } as never)
  // The screen keeps the sheet mounted and opens it, which is when it fills its form from the journey.
  await k.render(sheet(false))
  await settle(k, 2)
  await k.render(sheet(true))
  await settle(k, 4)
  const create = async () => {
    await typeInto(k, controlOf(k, 'Hire name', 'input'), 'Asha Rao')
    await k.click(k.all('button').find((node) => ['Create journey', 'Save changes'].includes(textOf(node)))!)
    await settle(k, 6)
  }
  return { k, submitted, closed: () => closed, create }
}

describe('the New journey sheet: the Employee choice', () => {
  it('offers the people of the organisation by name and number, "Not linked" first, and says what to do for someone who is not in the list', async () => {
    const { k } = await openSheet()

    assert.deepEqual(await optionsOf(k, controlOf(k, 'Employee', 'button[role="combobox"]')), ['Not linked', 'Meera Shah (E-9)', 'Dev Patel (E-10)', 'Dev Patel (E-11)'])
    assert.ok(textOf(k.one('[role="dialog"]')).includes(SENTENCE), 'the sentence is under the choice')
    assert.match(textOf(controlOf(k, 'Employee', 'button[role="combobox"]')), /Not linked/, 'it starts on nobody')
  })

  it('sends the person chosen as employee_id, a number, and the rest of the form as it was', async () => {
    const { k, submitted, create } = await openSheet()
    await choose(k, controlOf(k, 'Employee', 'button[role="combobox"]'), 'Dev Patel (E-11)')
    await create()

    assert.equal(submitted.length, 1)
    assert.equal(submitted[0].employee_id, 11)
    assert.equal(submitted[0].candidate_name, 'Asha Rao')
  })

  it('sends no employee_id at all when nobody is chosen', async () => {
    const { submitted, create } = await openSheet()
    await create()

    assert.equal(submitted.length, 1)
    assert.ok(!('employee_id' in submitted[0]), `the payload leaves it out: ${JSON.stringify(submitted[0])}`)
  })

  it('shows the server\'s sentence in the sheet when it refuses, and does not close', async () => {
    const refusal = 'That employee already has an onboarding journey.'
    const { k, submitted, closed, create } = await openSheet({}, () => ({ ok: false, message: refusal }))
    await choose(k, controlOf(k, 'Employee', 'button[role="combobox"]'), 'Meera Shah (E-9)')
    await create()

    assert.equal(submitted.length, 1)
    assert.equal(closed(), 0, 'the sheet is still open')
    assert.equal(textOf(k.one('[role="dialog"] [role="alert"]')), refusal)
  })

  it('leaves no sentence behind when a save that follows a refusal works', async () => {
    const refusal = 'That employee already has an onboarding journey.'
    let answer: Outcome = { ok: false, message: refusal }
    const { k, submitted, create } = await openSheet({}, () => answer)
    await choose(k, controlOf(k, 'Employee', 'button[role="combobox"]'), 'Meera Shah (E-9)')
    await create()
    assert.equal(textOf(k.one('[role="dialog"] [role="alert"]')), refusal)

    answer = { ok: true, message: 'ok' }
    await k.click(k.all('button').find((node) => textOf(node) === 'Create journey')!)
    await settle(k, 6)
    assert.equal(submitted.length, 2)
    assert.equal(k.one('[role="dialog"] [role="alert"]'), null, 'a save that worked leaves no sentence behind')
  })
})

describe('the journey sheet: a journey that came from an accepted offer, and a journey that is edited', () => {
  const FROM_OFFER = { id: 5, offer_id: 12, employee_id: 9, candidate_name: 'Asha Rao', candidate_email: 'asha@example.invalid', position: 'Teacher', location: null, department_id: 3, manager_id: 9, joining_date: '2027-01-04' }

  it('has no Employee choice and no sentence about one, and sends no employee_id: the server linked the person', async () => {
    const { k, submitted, create } = await openSheet({ journey: FROM_OFFER })

    assert.ok(!hasField(k, 'Employee'), 'the field is not drawn')
    assert.ok(!textOf(k.one('[role="dialog"]')).includes(SENTENCE), 'nor the sentence')
    await create()
    assert.equal(submitted.length, 1)
    assert.ok(!('employee_id' in submitted[0]), `the payload leaves it out: ${JSON.stringify(submitted[0])}`)
  })

  const LINKED = { id: 6, offer_id: null, employee_id: 10, name: 'Dev Patel', employee_no: 'E-10', candidate_name: 'Dev Patel', position: 'Teacher' }

  it('shows the person of a linked journey, and sends nothing for the employee while the choice is untouched', async () => {
    const { k, submitted, create } = await openSheet({ journey: LINKED })

    assert.match(textOf(controlOf(k, 'Employee', 'button[role="combobox"]')), /Dev Patel \(E-10\)/)
    await create()
    assert.ok(!('employee_id' in submitted[0]), `an unchanged choice is not sent again: ${JSON.stringify(submitted[0])}`)
  })

  it('sends the new person when the choice changes, and null when it is cleared', async () => {
    const first = await openSheet({ journey: LINKED })
    await choose(first.k, controlOf(first.k, 'Employee', 'button[role="combobox"]'), 'Meera Shah (E-9)')
    await first.create()
    assert.equal(first.submitted[0].employee_id, 9)
    await disposeAll()

    const second = await openSheet({ journey: LINKED })
    await choose(second.k, controlOf(second.k, 'Employee', 'button[role="combobox"]'), 'Not linked')
    await second.create()
    assert.ok('employee_id' in second.submitted[0] && second.submitted[0].employee_id === null, `cleared is sent as null: ${JSON.stringify(second.submitted[0])}`)
  })

  it('keeps a person the list does not hold visible by the journey\'s own name, marked "not in the list", and not by an id', async () => {
    const { k } = await openSheet({ journey: { ...LINKED, employee_id: 99, name: 'Asha Rao', employee_no: null } })
    const shown = textOf(controlOf(k, 'Employee', 'button[role="combobox"]'))

    assert.match(shown, /Asha Rao \(not in the list\)/)
    assert.doesNotMatch(shown, /\b99\b/)
  })
})

describe('what a journey\'s payload says about its employee', () => {
  it('says nothing for a journey that came from an offer, whatever the form holds: the server owns that link', async () => {
    const { journeyEmployeePart } = await import('../../components/domain/talent/onboarding/onboarding-sheets')
    assert.deepEqual(journeyEmployeePart(true, null, '9'), {})
    assert.deepEqual(journeyEmployeePart(true, 10, 'all'), {})
  })

  it('says nothing when the choice is as it was, so a save never sends the same person again', async () => {
    const { journeyEmployeePart } = await import('../../components/domain/talent/onboarding/onboarding-sheets')
    assert.deepEqual(journeyEmployeePart(false, 10, '10'), {})
    assert.deepEqual(journeyEmployeePart(false, null, 'all'), {})
    assert.deepEqual(journeyEmployeePart(false, undefined, ''), {})
  })

  it('says the person as a number when one is chosen, new or changed', async () => {
    const { journeyEmployeePart } = await import('../../components/domain/talent/onboarding/onboarding-sheets')
    assert.deepEqual(journeyEmployeePart(false, null, '9'), { employee_id: 9 })
    assert.deepEqual(journeyEmployeePart(false, 10, '9'), { employee_id: 9 })
  })

  it('says null when the choice is cleared', async () => {
    const { journeyEmployeePart } = await import('../../components/domain/talent/onboarding/onboarding-sheets')
    assert.deepEqual(journeyEmployeePart(false, 10, 'all'), { employee_id: null })
    assert.deepEqual(journeyEmployeePart(false, 10, ''), { employee_id: null })
  })
})

describe('Link employee: offered to a journey that has no employee, and to no other', () => {
  async function strip(journey: unknown) {
    const { kit } = await import('../scaffolds/dom-test-kit')
    const k = await kit()
    const sheets = await import('../../components/domain/talent/onboarding/onboarding-sheets')
    let clicks = 0
    await k.render(k.h(sheets.LinkEmployeeStrip, { journey, onLink: () => { clicks += 1 } } as never))
    await settle(k, 3)
    const button = k.all('button').find((node) => textOf(node) === 'Link employee') ?? null
    return { k, button, clicks: () => clicks, text: () => k.bodyText() }
  }

  it('says the journey is not linked and offers the action, for a journey that was made by hand without an employee', async () => {
    const s = await strip({ id: 6, name: 'Asha Rao', employee_id: null, offer_id: null })

    assert.ok(s.button, 'the action is there')
    assert.match(s.text(), /Asha Rao is not linked to an employee record yet\./)
    await s.k.click(s.button)
    assert.equal(s.clicks(), 1)
  })

  it('offers nothing for a journey that already has an employee', async () => {
    const s = await strip({ id: 6, name: 'Dev Patel', employee_id: 10, offer_id: null })
    assert.equal(s.button, null)
    assert.equal(s.text().trim(), '')
  })

  it('offers nothing for a journey that came from an offer (the server owns the link), or when there is no journey', async () => {
    assert.equal((await strip({ id: 5, name: 'Asha Rao', employee_id: null, offer_id: 12 })).button, null)
    await disposeAll()
    assert.equal((await strip(null)).button, null)
  })
})

describe('the Link employee dialog', () => {
  const JOURNEY = { id: 6, name: 'Asha Rao', employee_id: null, offer_id: null }

  async function openDialog(answer: () => Outcome | Promise<Outcome> = () => ({ ok: true, message: 'ok' })) {
    const { kit } = await import('../scaffolds/dom-test-kit')
    const k = await kit()
    const sheets = await import('../../components/domain/talent/onboarding/onboarding-sheets')
    const sent: number[] = []
    let closed = 0
    const dialog = (open: boolean) => k.h(sheets.LinkEmployeeDialog, {
      open, journey: JOURNEY, options: OPTIONS, saving: false, onClose: () => { closed += 1 }, onCloseAutoFocus: () => undefined,
      onSubmit: async (employeeId: number) => { sent.push(employeeId); return answer() },
    } as never)
    const reopen = async () => {
      await k.render(dialog(false))
      await settle(k, 2)
      await k.render(dialog(true))
      await settle(k, 4)
    }
    await reopen()
    const link = () => k.all('[role="dialog"] button').find((node) => textOf(node) === 'Link employee') as HTMLButtonElement | undefined
    return { k, sent, closed: () => closed, link, reopen }
  }

  it('asks for a person by name and number, and says what to do for someone who is not in the list', async () => {
    const d = await openDialog()
    const text = textOf(d.k.one('[role="dialog"]'))

    assert.match(text, /Link Asha Rao to their employee record\./)
    assert.ok(text.includes(SENTENCE))
    assert.deepEqual(await optionsOf(d.k, controlOf(d.k, 'Employee', 'button[role="combobox"]')), ['Meera Shah (E-9)', 'Dev Patel (E-10)', 'Dev Patel (E-11)'])
  })

  it('cannot be sent until a person is chosen, then sends that person\'s id', async () => {
    const d = await openDialog()
    assert.equal(d.link()?.disabled, true, 'nobody is chosen')
    await choose(d.k, controlOf(d.k, 'Employee', 'button[role="combobox"]'), 'Dev Patel (E-10)')
    assert.equal(d.link()?.disabled, false)
    await d.k.click(d.link()!)
    await settle(d.k, 6)

    assert.deepEqual(d.sent, [10])
  })

  it('shows the server\'s sentence in itself when it refuses, and stays open', async () => {
    const refusal = 'That employee already has an onboarding journey.'
    const d = await openDialog(() => ({ ok: false, message: refusal }))
    await choose(d.k, controlOf(d.k, 'Employee', 'button[role="combobox"]'), 'Meera Shah (E-9)')
    await d.k.click(d.link()!)
    await settle(d.k, 6)

    assert.equal(d.closed(), 0)
    assert.equal(textOf(d.k.one('[role="dialog"] [role="alert"]')), refusal)
  })

  it('starts clean each time it opens: the last choice and the last refusal are gone', async () => {
    const d = await openDialog(() => ({ ok: false, message: 'Refused.' }))
    await choose(d.k, controlOf(d.k, 'Employee', 'button[role="combobox"]'), 'Meera Shah (E-9)')
    await d.k.click(d.link()!)
    await settle(d.k, 6)
    assert.ok(d.k.one('[role="dialog"] [role="alert"]'), 'the refusal is shown')

    await d.reopen()
    assert.equal(d.k.one('[role="dialog"] [role="alert"]'), null, 'the refusal is gone')
    assert.equal(d.link()?.disabled, true, 'and so is the choice')
  })

  it('closes through its own Cancel button', async () => {
    const d = await openDialog()
    await d.k.click(d.k.all('[role="dialog"] button').find((node) => textOf(node) === 'Cancel')!)
    assert.equal(d.closed(), 1)
    assert.equal(d.sent.length, 0, 'nothing was sent')
  })
})

describe('the Onboarding centre\'s wiring of Link employee', () => {
  const source = readFileSync(join(ROOT, 'components/domain/talent/onboarding/onboarding-center.tsx'), 'utf8').replace(/\r\n/g, '\n')

  it('shows the strip for the selected journey, links through the update endpoint with employee_id, and gives focus back to the button', () => {
    assert.ok(/<LinkEmployeeStrip\s+journey=\{journey\}/.test(source), 'the strip is drawn for the selected journey')
    assert.ok(/mutations\.updateJourney\(journey\.id, \{ employee_id: employeeId \}\)/.test(source), 'the link is an update of this journey with the employee id')
    assert.ok(source.includes("from '@/hooks/use-return-focus'") && /onCloseAutoFocus=\{linkFocus\.onCloseAutoFocus\}/.test(source) && /linkFocus\.remember\(/.test(source), 'focus returns to the button that opened the dialog')
  })

  it('hands the sheet its outcome, so a refusal is shown in the sheet and not only in the banner behind it', () => {
    const sheet = source.slice(source.indexOf('<JourneySheet'), source.indexOf('<StartFromOfferDialog'))
    assert.ok(/const outcome = await \(\s*editingJourney/.test(sheet), 'the save is awaited here, not through report()')
    assert.ok(/if \(!outcome\.ok\) return outcome/.test(sheet), 'a refusal is handed back to the sheet')
  })
})
