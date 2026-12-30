import assert from 'node:assert/strict'
import { afterEach, describe, it } from 'node:test'
import { disposeAll } from '../scaffolds/dom-test-kit'
import { screenKit, type Call } from '../leads/screen-kit'
import { settle, textOf, typeInto } from '../fields/dom-helpers'

/**
 * The Employee Directory and people who have left (exit closes the doors), on the real screen: a "Show" choice of three, the list asked for with `former` only when it is not the default,
 * and a small badge with "Left on <day>" under the name of a person who has left. The real screen, hooks and service; the network is a small server that answers as the real one does.
 */

const row = (id: number, first: string, last: string, over: Record<string, unknown> = {}) => ({
  id, first_name: first, middle_name: null, last_name: last, full_name: `${first} ${last}`, email: `${first.toLowerCase()}@example.test`, mobile: '9876543210', image: null, image_url: null,
  employee_no: `E-${id}`, employee_id: null, department_id: 1, allocated_standards: null, jobtitle_id: null, user_profile_id: 3, status: 1, joined_date: '2026-04-01', city: null, state: null,
  supervisor_opt: null, reporting_manager_id: null, shift_id: null, shift_name: null, location_id: null, location_name: 'Surat', profile_name: 'HR Manager', department_name: 'Science',
  jobrole: 'Teacher', jobrole_id: null, is_former: false, last_working_day: null, ...over,
})

const PEOPLE = [
  row(7, 'Anil', 'Shah'),
  row(8, 'Bina', 'Rao', { status: 0, is_former: true, last_working_day: '2026-12-18' }),
]

const REFERENCE = { status: 1, data: { shifts: [], departments: [], job_roles: [], user_profiles: [], levels_of_responsibility: [], managers: [], next_employee_no: 'E-9', default_schedule: [], locations: [] } }

let active: { restore: () => void } | null = null

afterEach(async () => {
  active?.restore()
  active = null
  await disposeAll()
})

async function openDirectory(width = 1440) {
  const screen = await screenKit({
    pathname: '/module/organizational-management/user-management/employee-directory',
    respond: async (call: Call) => {
      if (call.method === 'GET' && call.path.endsWith('/employees-management')) {
        const former = call.query.get('former')
        const found = PEOPLE.filter((person) => (former === 'only' ? person.is_former : former === 'show' ? true : !person.is_former))
        return { status: 1, message: 'ok', data: found, meta: { total: found.length, empty_is_expected: false, empty_reason: null } }
      }
      if (call.path.endsWith('/employees-management/reference-data')) return REFERENCE
      if (call.path.endsWith('/field-settings/resolve/tbluser/list')) return { success: true, message: 'ok', data: { entity: 'tbluser', surface: 'list', can_manage: false, can_view_all: true, fields: [] } }
      return undefined
    },
  })
  active = screen
  Object.defineProperty(screen.k.w, 'innerWidth', { value: width, configurable: true, writable: true })

  const { EmployeeDirectory } = await import('../../components/domain/organization/employee-directory')
  await screen.mount(screen.k.h(EmployeeDirectory, null), 120)

  const listCalls = () => screen.calls.filter((call) => call.method === 'GET' && call.path.endsWith('/employees-management'))
  const choose = async (label: string) => {
    const { k } = screen
    const trigger = k.one('button[role="combobox"][aria-label="Show"]')
    assert.ok(trigger, 'the "Show" choice is drawn')
    await k.click(trigger)
    await settle(k, 6)
    const option = k.all('[role="option"]').find((candidate) => textOf(candidate) === label)
    assert.ok(option, `"${label}" is offered`)
    await k.act(async () => { option.dispatchEvent(new k.w.Event('pointerdown', { bubbles: true, cancelable: true })) })
    await settle(k, 12)
  }
  const page = () => textOf(screen.k.w.document.body)

  return { ...screen, listCalls, choose, page }
}

describe('the "Show" choice', () => {
  it('is drawn with a name, offers three choices in plain words, and starts on current employees', async () => {
    const s = await openDirectory()
    const trigger = s.k.one('button[role="combobox"][aria-label="Show"]')
    assert.ok(trigger)
    assert.equal(textOf(trigger), 'Current employees')

    await s.k.click(trigger)
    await settle(s.k, 6)
    assert.deepEqual(s.k.all('[role="option"]').map((option) => textOf(option)), ['Current employees', 'Include former employees', 'Former employees only'])
  })

  it('is 44 pixels high on a phone', async () => {
    const s = await openDirectory(390)
    const trigger = s.k.one('button[role="combobox"][aria-label="Show"]')

    assert.match(trigger!.className, /(^|\s)h-11(\s|$)/)
  })
})

describe('the list', () => {
  it('is asked for exactly as it always was by default: no `former`, and the person who left is not in it', async () => {
    const s = await openDirectory()

    assert.equal(s.listCalls().at(-1)?.query.has('former'), false)
    assert.ok(s.page().includes('Anil Shah'))
    assert.equal(s.page().includes('Bina Rao'), false)
    assert.equal(s.page().includes('Former employee'), false)
  })

  it('includes people who left, each with a small badge and the day they left under the name, when asked (`former=show`)', async () => {
    const s = await openDirectory()
    await s.choose('Include former employees')

    assert.equal(s.listCalls().at(-1)?.query.get('former'), 'show')
    assert.ok(s.page().includes('Anil Shah'))
    assert.ok(s.page().includes('Bina Rao'))

    const rowOfBina = s.k.all('tr').find((candidate) => (candidate.textContent ?? '').includes('Bina Rao'))
    assert.ok(rowOfBina)
    assert.match(textOf(rowOfBina), /Bina Rao\s*bina@example\.test\s*Former employee\s*Left on 18 Dec 2026/)

    const rowOfAnil = s.k.all('tr').find((candidate) => (candidate.textContent ?? '').includes('Anil Shah'))
    assert.doesNotMatch(textOf(rowOfAnil), /Former employee|Left on/, 'no badge for a person who is still here')
  })

  it('lists only people who left when asked (`former=only`)', async () => {
    const s = await openDirectory()
    await s.choose('Former employees only')

    assert.equal(s.listCalls().at(-1)?.query.get('former'), 'only')
    assert.ok(s.page().includes('Bina Rao'))
    assert.equal(s.page().includes('Anil Shah'), false)
  })

  it('goes back to the default when "Current employees" is chosen again, and asks for no `former`', async () => {
    const s = await openDirectory()
    await s.choose('Include former employees')
    await s.choose('Current employees')

    assert.equal(s.listCalls().at(-1)?.query.has('former'), false)
    assert.equal(s.page().includes('Bina Rao'), false)
  })

  it('says a filter is in force, so an empty list is not read as an empty company', async () => {
    const s = await openDirectory()
    await s.choose('Former employees only')

    assert.match(s.page(), /1 matching member/)
  })

  it('is cleared with Reset, with the rest of the filters', async () => {
    const s = await openDirectory()
    await s.choose('Former employees only')
    const box = s.k.one('input[placeholder="Search..."]') as HTMLInputElement
    await typeInto(s.k, box, 'Bina')
    await s.k.tick(500)
    await settle(s.k, 8)

    const reset = s.k.all('button').find((candidate) => textOf(candidate) === 'Reset')
    assert.ok(reset, 'Reset is offered once a filter is set')
    await s.k.click(reset)
    await settle(s.k, 12)

    assert.equal(textOf(s.k.one('button[role="combobox"][aria-label="Show"]')), 'Current employees')
    assert.equal(s.listCalls().at(-1)?.query.has('former'), false)
  })
})
