/**
 * THE SMALL LEFTOVERS OF MOBILITY, ONBOARDING AND PERFORMANCE (24 Dec 2026, closure track FE-1: T-B27, T-B7, T-B21, T-B28).
 *
 * Pinned:
 *   - Mobility: no label that looks like a drop-down and does nothing ("This Quarter", "All Critical Roles"), and a button that prints is called Print, not Export;
 *   - the New journey sheet: Position is chosen from the organisation's job roles (a value the journey already holds that is not one of them stays visible, a
 *     tenant with no roles types it), and a journey that came from an offer keeps the fields the offer owns locked, while the ones onboarding owns stay open;
 *   - Performance: locking a calibration session, with or without force, asks first and says what locking does;
 *   - Onboarding: the trail at the top of the screen is plain text, and the button beside the employee opens the Employee Directory and says so.
 */
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { afterEach, describe, it } from 'node:test'
import { disposeAll } from '../scaffolds/dom-test-kit'
import { settle, textOf, typeInto } from '../fields/dom-helpers'
import type { kit as makeKit } from '../scaffolds/dom-test-kit'

type Kit = Awaited<ReturnType<typeof makeKit>>

const ROOT = join(__dirname, '..', '..')

/** A source file without its comments (a comment may name what the rule forbids). */
function code(path: string): string {
  return readFileSync(join(ROOT, path), 'utf8')
    .replace(/\r\n/g, '\n')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/(^|[^:'"`\\])\/\/[^\n]*/g, '$1')
}

/** A source file as it is, line endings made plain. */
function raw(path: string): string {
  return readFileSync(join(ROOT, path), 'utf8').replace(/\r\n/g, '\n')
}

const MOBILITY = 'components/domain/talent/mobility-succession/mobility-center.tsx'
const ONBOARDING_CENTER = 'components/domain/talent/onboarding/onboarding-center.tsx'
const ONBOARDING_SIDEBAR = 'components/domain/talent/onboarding/onboarding-sidebar.tsx'
const PERFORMANCE_CENTER = 'components/domain/talent/performance/performance-center.tsx'

describe('Mobility: nothing that looks like a control and does nothing', () => {
  it('has no "This Quarter" or "All Critical Roles" label', () => {
    const source = code(MOBILITY)
    // The three cards the labels sat on are still there, so the scan is reading the part of the file that matters.
    for (const card of ['Talent Movement Summary', 'Succession Coverage', 'Top Departments by Mobility']) assert.ok(source.includes(card), `${card} is scanned`)
    assert.ok(!source.includes('This Quarter'), '"This Quarter" is back')
    assert.ok(!source.includes('All Critical Roles'), '"All Critical Roles" is back')
  })

  it('calls the button that prints the page "Print", and nothing in the file is called "Export"', () => {
    const source = code(MOBILITY)
    const button = /<Button[^>]*onClick=\{\(\) => window\.print\(\)\}[^>]*>([\s\S]*?)<\/Button>/.exec(source)
    assert.ok(button, 'the print button is there')
    assert.equal(button[1].replace(/<[^>]*>/g, '').trim(), 'Print')
    assert.ok(!/>\s*Export\b/.test(source), 'a button called Export that only prints is back')
  })
})

describe('the New journey sheet: Position', () => {
  afterEach(disposeAll)

  const OPTIONS = {
    journeys: [], departments: [{ value: '3', label: 'Science' }], owners: [],
    employees: [{ value: '9', label: 'Meera Shah', employee_no: 'E-9', department_id: '3' }, { value: '10', label: 'Dev Patel', employee_no: 'E-10', department_id: '3' }],
    offers: [], document_types: [], categories: [], task_statuses: [], journey_statuses: [], stages: [], document_statuses: [], confirmation_statuses: [],
  }
  const ROLES = [
    { value: '41', label: 'Mathematics Teacher', department_id: '3' },
    { value: '42', label: 'Science Teacher', department_id: '3' },
    { value: '43', label: 'Mathematics Teacher', department_id: '4' },
  ]
  const reference = (over: Record<string, unknown> = {}) => ({ departments: [], locations: [{ value: '7', label: 'Surat Campus' }], jobRoles: ROLES, managers: [], loaded: true, loading: false, error: null, ...over })

  async function openSheet(props: Record<string, unknown> = {}) {
    const { kit } = await import('../scaffolds/dom-test-kit')
    const k = await kit()
    const sheets = await import('../../components/domain/talent/onboarding/onboarding-sheets')
    const submitted: Array<Record<string, unknown>> = []
    const sheet = (open: boolean) => k.h(sheets.JourneySheet, {
      open, journey: null, options: OPTIONS, orgReference: reference(), saving: false, onClose: () => undefined,
      onSubmit: (payload: Record<string, unknown>) => { submitted.push(payload) },
      ...props,
    })
    // The screen keeps the sheet mounted and opens it, which is when it fills its form from the journey.
    await k.render(sheet(false))
    await settle(k, 2)
    await k.render(sheet(true))
    await settle(k, 4)
    return { k, submitted }
  }

  /** The first control in the field whose label reads `label`. */
  const controlOf = (k: Kit, label: string, selector = 'input, button') => {
    const found = k.all('label').find((node) => textOf(node).replace(/\s*\*$/, '') === label)
    assert.ok(found, `the field "${label}" is drawn`)
    const control = found.parentElement?.querySelector(selector)
    assert.ok(control, `the field "${label}" has a control`)
    return control as HTMLInputElement | HTMLButtonElement
  }
  const choose = async (k: Kit, trigger: Element, option: string) => {
    await k.click(trigger)
    await settle(k, 4)
    const found = k.all('[role="option"]').find((node) => textOf(node) === option)
    assert.ok(found, `${option} is offered: ${k.all('[role="option"]').map((node) => textOf(node)).join(' | ')}`)
    await k.act(async () => { found.dispatchEvent(new k.w.MouseEvent('pointerdown', { bubbles: true, cancelable: true })) })
    await settle(k, 6, 40)
  }
  const optionsOf = async (k: Kit, trigger: Element) => {
    await k.click(trigger)
    await settle(k, 4)
    const labels = k.all('[role="option"]').map((node) => textOf(node))
    await k.click(trigger)
    await settle(k, 6, 40)
    return labels
  }

  it('is chosen from the organisation\'s job roles, one entry per name, and what is chosen is what the journey keeps', async () => {
    const { k, submitted } = await openSheet()
    const position = controlOf(k, 'Position', 'button[role="combobox"]')

    assert.deepEqual(await optionsOf(k, position), ['Not set', 'Mathematics Teacher', 'Science Teacher'])
    await choose(k, position, 'Science Teacher')
    await typeInto(k, controlOf(k, 'Hire name', 'input'), 'Asha Rao')
    await k.click(k.all('button').find((node) => textOf(node) === 'Create journey')!)

    assert.equal(submitted.length, 1)
    assert.equal(submitted[0].position, 'Science Teacher')
  })

  it('keeps a position the journey already holds visible when it is not one of the roles', async () => {
    const { k } = await openSheet({ journey: { id: 5, candidate_name: 'Asha Rao', position: 'Lecturer', offer_id: null } })
    const position = controlOf(k, 'Position', 'button[role="combobox"]')

    assert.match(textOf(position), /Lecturer \(not on the list\)/)
    assert.ok((await optionsOf(k, position)).includes('Lecturer (not on the list)'))
  })

  it('is typed when the organisation has no job roles, and says why', async () => {
    const { k, submitted } = await openSheet({ orgReference: reference({ jobRoles: [] }) })
    const position = controlOf(k, 'Position', 'input') as HTMLInputElement

    assert.equal(position.disabled, false)
    assert.match(textOf(position.parentElement), /job roles are not available/i)
    await typeInto(k, position, 'Librarian')
    await typeInto(k, controlOf(k, 'Hire name', 'input'), 'Asha Rao')
    await k.click(k.all('button').find((node) => textOf(node) === 'Create journey')!)
    assert.equal(submitted[0].position, 'Librarian')
  })

  it('the fields an accepted offer owns are locked on a journey that came from it, and the fields onboarding owns are not', async () => {
    const journey = {
      id: 5, offer_id: 12, candidate_name: 'Asha Rao', candidate_email: 'asha@example.invalid', candidate_phone: '9000000001', position: 'Mathematics Teacher',
      location: 'Surat Campus', department_id: 3, manager_id: 9, buddy_id: 10, joining_date: '2027-01-04',
    }
    const { k } = await openSheet({ journey })
    const locked = (label: string, selector?: string) => (controlOf(k, label, selector) as HTMLButtonElement | HTMLInputElement).disabled

    assert.match(k.bodyText(), /started from an accepted offer/)
    for (const label of ['Hire name', 'Email', 'Phone', 'Position']) assert.equal(locked(label, 'input'), true, `${label} is locked`)
    for (const label of ['Hire name', 'Email', 'Phone', 'Position']) assert.equal((controlOf(k, label, 'input') as HTMLInputElement).readOnly, true, `${label} cannot be typed in`)
    for (const label of ['Department', 'Reporting manager', 'Date of joining']) assert.equal(locked(label, 'button'), true, `${label} is locked`)
    for (const label of ['Work location', 'Onboarding buddy', 'Probation start', 'Probation end']) assert.equal(locked(label, 'button'), false, `${label} stays open`)
  })

  it('and a journey that did not come from an offer has every field open', async () => {
    const { k } = await openSheet({ journey: { id: 6, offer_id: null, candidate_name: 'Asha Rao', position: 'Mathematics Teacher', department_id: 3, manager_id: 9 } })

    assert.doesNotMatch(k.bodyText(), /started from an accepted offer/)
    for (const label of ['Hire name', 'Email', 'Phone']) assert.equal((controlOf(k, label, 'input') as HTMLInputElement).disabled, false, `${label} is open`)
    for (const label of ['Position', 'Department', 'Reporting manager', 'Date of joining']) assert.equal((controlOf(k, label, 'button') as HTMLButtonElement).disabled, false, `${label} is open`)
  })
})

describe('Performance: locking a calibration session asks first', () => {
  it('says what locking does, and what forcing it does, before either runs', async () => {
    const { calibrationLockPrompt } = await import('../../components/domain/talent/performance/performance-center')

    const plain = calibrationLockPrompt(false, 'Q4 engineering')
    assert.equal(plain.title, 'Lock this calibration session?')
    assert.equal(plain.confirmLabel, 'Lock session')
    assert.match(plain.description, /Q4 engineering/)
    assert.match(plain.description, /can no longer be changed/)
    assert.match(plain.description, /Final Review/)

    const forced = calibrationLockPrompt(true, 'Q4 engineering')
    assert.equal(forced.title, 'Force-lock this calibration session?')
    assert.equal(forced.confirmLabel, 'Force lock session')
    assert.match(forced.description, /no calibrated rating/)
    assert.match(forced.description, /can no longer be changed/)

    assert.doesNotMatch(calibrationLockPrompt(false, null).description, /null|undefined/)
  })

  it('has no way to lock that skips the question: every lock goes through confirmThen, with the prompt', () => {
    const source = code(PERFORMANCE_CENTER)
    const wiring = /onLock=\{([\s\S]*?)\n\s*onDelete=/.exec(source)
    assert.ok(wiring, 'the calibration tab is wired')
    assert.ok(wiring[1].includes('confirmThen('), 'the lock asks')
    assert.ok(wiring[1].includes('calibrationLockPrompt('), 'with the words of the prompt')
    // The write is inside the closure the question runs, not before it.
    assert.ok(/confirmThen\([\s\S]*\(\) => report\(mutations\.lockCalibrationSession\(/.test(wiring[1]), 'the write waits for the answer')
    assert.equal((wiring[1].match(/lockCalibrationSession/g) ?? []).length, 1, 'nothing else locks')
  })
})

describe('Onboarding: the trail and the Employee Directory button', () => {
  it('is plain text from Home to the journey code: no crumb is a button', () => {
    const source = raw(ONBOARDING_CENTER)
    const start = source.indexOf('<span>Home</span>')
    const end = source.indexOf('{journey?.journey_code', start)
    assert.ok(start > 0 && end > start, 'the trail is found')
    const trail = source.slice(start, end)

    assert.ok(!/<button/.test(trail), 'a crumb is a button')
    assert.ok(/<span>New Hire Journey<\/span>/.test(trail), '"New Hire Journey" is plain text like the others')
    assert.ok(/<span>Onboarding &amp; Lifecycle<\/span>|<span>Onboarding & Lifecycle<\/span>/.test(trail))
  })

  it('says "Open Employee Directory" on the button that opens the directory, and promises no profile', () => {
    const sidebar = raw(ONBOARDING_SIDEBAR)
    assert.ok(sidebar.includes('Open Employee Directory'), 'the button says what it does')
    assert.ok(!/View Employee Profile/.test(sidebar), 'the old promise is back')
    // And the centre still sends it to the directory's list, which is what the label now says.
    assert.ok(/onViewEmployee=\{\(\) => router\.push\(resolveAccessLink\(EMPLOYEE_DIRECTORY_ACCESS_LINK\)\)\}/.test(raw(ONBOARDING_CENTER)))
  })
})
