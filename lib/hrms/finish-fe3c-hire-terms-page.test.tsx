/**
 * MOUNT POINT 2: PAYROLL > SALARY STRUCTURE (24 Dec 2026, finish run track FE-3c, decision D6).
 *
 * The page is a grid of everyone with an optional single-employee filter. When ONE employee is chosen in that filter, the "Hired on an offer" panel is drawn above the grid for that
 * person; with nobody chosen nothing extra is drawn and no read is made (the grid is for many people: no call per row). The real page, hooks, panel and API clients run in the fake
 * browser, only the network replaced. Pinned: the grid is exactly what it was in every case (its rows, its heads, its buttons); the panel names the person and points at the grid below
 * for the pay heads; choosing nobody again takes it away; a refused read draws nothing; a role that is not HR never asks; nothing is written.
 */
/* eslint-disable @typescript-eslint/no-require-imports -- the page comes in through `require`, see lib/talent/my-test-kit.ts */
import assert from 'node:assert/strict'
import { afterEach, describe, it } from 'node:test'
import type { ComponentType } from 'react'
import { cleanup, waitFor } from '../screen-access/harness'
import { buttonNamed, callsTo, mountScreen, ok, pageText, refused, textOf, type Answerer } from '../talent/my-test-kit'

afterEach(cleanup)

const page = (): ComponentType =>
  (require('../../components/domain/hrms/hrit/payroll-management/salary-structure/page') as typeof import('../../components/domain/hrms/hrit/payroll-management/salary-structure/page')).default

const TYPES = [
  { id: 1, payroll_type: 1, payroll_name: 'Basic', amount_type: 1, status: 1, sort_order: 1, sub_institute_id: 6 },
  { id: 2, payroll_type: 2, payroll_name: 'Provident fund', amount_type: 1, status: 1, sort_order: 2, sub_institute_id: 6 },
]

const PEOPLE = [
  { id: 7, employee_no: 'E-7', first_name: 'Asha', middle_name: null, last_name: 'Rao', department: 'Science', department_id: 1, gender: 'F', status: 1 },
  { id: 8, employee_no: 'E-8', first_name: 'Dev', middle_name: null, last_name: 'Patel', department: 'Commerce', department_id: 2, gender: 'M', status: 1 },
]

const FULL = {
  employee_id: 7,
  employment_type: 'Full-Time',
  designation: 'Senior Teacher',
  grade: 'L3',
  ctc: { amount: 600000, text: '600000', currency: 'INR', period: 'year', effective_from: '2027-01-05', offer_id: 31 },
  salary_structure: { exists: false, latest_year: null },
}

type Terms = (id: number) => ReturnType<Answerer>

/** The server as the page meets it: the grid's own read, and the one read of the panel (answered by `terms`, by person). */
const server = (terms: Terms): Answerer => (call) => {
  if (call.method !== 'GET') return null
  if (call.path.endsWith('/employee-salary-structure')) return ok({ payrollTypes: TYPES, employees: PEOPLE, employeeLists: PEOPLE, employeeSalaryStructures: {}, emp_status: 1 })
  const found = /\/employees-management\/(\d+)\/hire-terms$/.exec(call.path)
  return found ? terms(Number(found[1])) : null
}

const terms: Terms = (id) => (id === 7 ? ok({ status: 1, message: 'Success', data: FULL }) : refused(404, 'Employee not found'))

async function openPage(role: string, answer: Answerer = server(terms)) {
  const t = await mountScreen(page, { role, answer, pathname: '/module/hrit-solutions/payroll-management/salary-structure' })
  if (role === 'administrator' || role === 'hr_manager' || role === 'hr_executive') {
    await waitFor(t.k, () => pageText(t).includes('Salary Grid'), 'the salary grid', 120)
  } else {
    await t.k.tick(60)
  }
  return t
}

type Page = Awaited<ReturnType<typeof openPage>>

const readsOf = (t: Page) => t.server.log.filter((call) => call.method === 'GET' && /\/hire-terms$/.test(call.path))

/** Chooses a person in the Employee filter, the way a person does: opens the list and picks the option. An empty label picks "All employees". */
async function chooseEmployee(t: Page, label: string) {
  const trigger = t.k.one('#structureEmployee button[role="combobox"]')
  assert.ok(trigger, 'the Employee filter is drawn')
  await t.k.click(trigger)
  await t.k.tick(10)
  const option = t.k.all('[role="option"]').find((candidate) => textOf(candidate).startsWith(label))
  assert.ok(option, `"${label}" is offered in the Employee filter`)
  await t.k.act(async () => { option.dispatchEvent(new t.k.w.Event('pointerdown', { bubbles: true, cancelable: true })) })
  await t.k.tick(200)
}

/** What the grid shows, for the checks that it is exactly what it was. */
function grid(t: Page) {
  const text = pageText(t)
  return {
    title: /Salary Grid — \d{4}/.test(text),
    rows: ['Asha Rao', 'Dev Patel'].filter((name) => t.k.all('tbody tr').some((row) => textOf(row).includes(name))),
    heads: ['Basic', 'Provident fund'].filter((head) => t.k.all('thead th').some((cell) => textOf(cell).startsWith(head))),
    // The amount boxes: text boxes with a decimal keypad (AmountInput), not type="number", so a cleared box can really be empty.
    inputs: t.k.all('tbody input[inputmode="decimal"]').length,
    buttons: ['Export CSV', 'Save Structure', 'Search'].filter((name) => buttonNamed(t, new RegExp(name)) !== null),
  }
}

const THE_GRID = { title: true, rows: ['Asha Rao', 'Dev Patel'], heads: ['Basic', 'Provident fund'], inputs: 4, buttons: ['Export CSV', 'Save Structure', 'Search'] }

describe('Salary Structure: the panel above the grid', () => {
  it('draws nothing extra and makes no read while nobody is chosen in the filter', async () => {
    const t = await openPage('administrator')

    assert.equal(readsOf(t).length, 0, 'the grid is for many people: no call per row')
    assert.doesNotMatch(pageText(t), /Hired on an offer|CTC on the offer|Pay heads are not set/)
    assert.deepEqual(grid(t), THE_GRID)
  })

  it('draws the panel for the person chosen, above the grid, and the grid is untouched', async () => {
    const t = await openPage('hr_manager')
    await chooseEmployee(t, 'Asha Rao')
    await waitFor(t.k, () => pageText(t).includes('Hired on an offer'), 'the panel', 60)

    const text = pageText(t)
    assert.equal(readsOf(t).length, 1)
    assert.ok(readsOf(t)[0].path.endsWith('/employees-management/7/hire-terms'), 'for the person chosen')
    assert.match(text, /Hired on an offer Asha Rao\. Employment type and CTC were recorded when the offer was accepted; designation and grade are what the person holds now\. Only HR can see this\./, 'a card that names the person')
    assert.match(text, /Employment type Full-Time/)
    assert.match(text, /Designation Senior Teacher/)
    assert.match(text, /Grade L3/)
    assert.match(text, /CTC on the offer ₹6,00,000 per year, from 5 Jan 2027/)
    assert.ok(text.indexOf('Hired on an offer') < text.indexOf('Salary Grid'), 'above the grid')
    assert.ok(text.indexOf('Filters') < text.indexOf('Hired on an offer'), 'under the filters that chose the person')
    assert.deepEqual(grid(t), THE_GRID, 'the grid, its heads and its buttons are as they were')
  })

  it('sends the person to the grid below for the pay heads, not to the page they are already on', async () => {
    const t = await openPage('administrator')
    await chooseEmployee(t, 'Asha Rao')
    await waitFor(t.k, () => pageText(t).includes('Hired on an offer'), 'the panel', 60)

    const text = pageText(t)
    assert.match(text, /Pay heads are not set yet\. Set them in the grid below\./)
    assert.doesNotMatch(text, /Payroll > Salary Structure/)
  })

  it('takes the panel away when "All employees" is chosen again, and asks for nobody else', async () => {
    const t = await openPage('administrator')
    await chooseEmployee(t, 'Asha Rao')
    await waitFor(t.k, () => pageText(t).includes('Hired on an offer'), 'the panel', 60)

    await chooseEmployee(t, 'All employees')
    assert.doesNotMatch(pageText(t), /Hired on an offer|CTC on the offer/)
    assert.equal(readsOf(t).length, 1, 'no further read')
    assert.deepEqual(grid(t), THE_GRID)
  })

  it('asks for the next person when another is chosen, and never shows the last person\'s terms for them', async () => {
    const t = await openPage('administrator')
    await chooseEmployee(t, 'Asha Rao')
    await waitFor(t.k, () => pageText(t).includes('Hired on an offer'), 'the panel', 60)

    await chooseEmployee(t, 'Dev Patel')
    await t.k.tick(60)

    assert.equal(readsOf(t).length, 2)
    assert.ok(readsOf(t)[1].path.endsWith('/employees-management/8/hire-terms'))
    assert.doesNotMatch(pageText(t), /Hired on an offer|Senior Teacher|6,00,000/, 'person 8 was refused: nothing is drawn, and nothing of person 7')
    assert.deepEqual(grid(t), THE_GRID)
  })

  it('draws nothing, and no error, when the read is refused', async () => {
    const t = await openPage('administrator', server(() => refused(403, 'You do not have permission to perform this action.')))
    await chooseEmployee(t, 'Asha Rao')
    await t.k.tick(60)

    assert.equal(readsOf(t).length, 1)
    assert.doesNotMatch(pageText(t), /Hired on an offer|permission|CTC/)
    assert.equal(t.k.all('[role="alert"]').length, 0)
    assert.deepEqual(grid(t), THE_GRID)
  })

  it('draws nothing for a person who was not hired on an offer', async () => {
    const t = await openPage('administrator', server(() => ok({ status: 1, message: 'Success', data: { employee_id: 7, employment_type: null, designation: null, grade: null, ctc: null, salary_structure: { exists: false, latest_year: null } } })))
    await chooseEmployee(t, 'Asha Rao')
    await t.k.tick(60)

    assert.equal(readsOf(t).length, 1)
    assert.doesNotMatch(pageText(t), /Hired on an offer|Pay heads are not set/)
    assert.deepEqual(grid(t), THE_GRID)
  })

  it('says nothing about pay heads when payroll already has a structure for the person', async () => {
    const t = await openPage('administrator', server(() => ok({ status: 1, message: 'Success', data: { ...FULL, salary_structure: { exists: true, latest_year: 2026 } } })))
    await chooseEmployee(t, 'Asha Rao')
    await waitFor(t.k, () => pageText(t).includes('Hired on an offer'), 'the panel', 60)

    assert.doesNotMatch(pageText(t), /Pay heads/)
  })
})

describe('Salary Structure: everybody else, and what is never written', () => {
  it('keeps the page closed to a role that is not HR, and asks for nobody\'s terms', async () => {
    const t = await openPage('employee')

    assert.match(pageText(t), /Access Restricted/)
    assert.equal(readsOf(t).length, 0)
    assert.doesNotMatch(pageText(t), /Hired on an offer|CTC/)
    assert.equal(callsTo(t, 'GET', '/hire-terms').length, 0)
  })

  it('writes nothing: the panel is a read, and choosing a person saves nothing', async () => {
    const t = await openPage('administrator')
    await chooseEmployee(t, 'Asha Rao')
    await waitFor(t.k, () => pageText(t).includes('Hired on an offer'), 'the panel', 60)

    assert.deepEqual(t.server.log.filter((call) => call.method !== 'GET'), [])
  })
})
