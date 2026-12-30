/**
 * THE "HIRED ON AN OFFER" PANEL (24 Dec 2026, finish run track FE-3c, decision D6).
 *
 * What HR reads about a person who was hired on an offer: the employment type, the designation, the grade and the CTC of the offer, and one sentence when payroll has no pay heads for
 * the person yet. The real panel, the real service and the real API client run in the fake browser; only the network is replaced (the screen-access harness's `fetch`), so every request
 * is on record: its path, its query and its headers.
 *
 * Pinned: each line is printed from a full answer; the offer's own words are printed when there is no figure; the pay-heads sentence appears only when payroll has nothing; nothing at all
 * is drawn (no heading, no box, no error) for an empty answer, for a failed read (403, 404, 500, a dropped connection) and for every role but HR, which makes no request; the credential rides
 * in the Authorization header and never in the URL; a new person is never shown the last person's terms; the amount is never logged. Everything invented: no real person, no real figure.
 */
/* eslint-disable @typescript-eslint/no-require-imports -- the panel comes in through `require`, see lib/talent/my-test-kit.ts */
import assert from 'node:assert/strict'
import { afterEach, describe, it } from 'node:test'
import type { ComponentType } from 'react'
import { cleanup, waitFor } from '../screen-access/harness'
import { buttonNamed, callsTo, codeOf, designBreaches, mountScreen, ok, pageText, refused, type Answerer } from '../talent/my-test-kit'

afterEach(cleanup)

type PanelProps = { employeeId: number | string; name?: string; framed?: boolean; onSalaryPage?: boolean }

const MODULE = '../../components/domain/organization/employee-hire-terms'

/** The real panel with these props, chosen after the fake browser exists (it must share one copy of the auth context and React with the harness). */
const panel = (props: PanelProps) => (): ComponentType => {
  const { EmployeeHireTerms } = require(MODULE) as typeof import('../../components/domain/organization/employee-hire-terms')
  const { createElement } = require('react') as typeof import('react')
  return function Panel() { return createElement(EmployeeHireTerms, props) }
}

const FULL = {
  employee_id: 7,
  employment_type: 'Full-Time',
  designation: 'Senior Teacher',
  grade: 'L3',
  ctc: { amount: 600000, text: '600000', currency: 'INR', period: 'year', effective_from: '2027-01-05', offer_id: 31 },
  salary_structure: { exists: true, latest_year: 2026 },
}

const NOTHING = { employee_id: 7, employment_type: null, designation: null, grade: null, ctc: null, salary_structure: { exists: false, latest_year: null } }

const HR_ROLES = ['administrator', 'hr_manager', 'hr_executive']
const OTHER_ROLES = ['employee', 'reporting_manager', 'department_head', 'executive', 'auditor', 'recruiter']

const PATH = '/employees-management/7/hire-terms'

/** The server as it answers this one read: the way the Laravel controller writes a 200. */
const answering = (data: unknown): Answerer => (call) => (call.method === 'GET' && call.path.endsWith(PATH) ? ok({ status: 1, message: 'Success', data }) : null)

async function open(role: string, answer: Answerer, props: Partial<PanelProps> = {}) {
  const t = await mountScreen(panel({ employeeId: 7, ...props }), { role, answer })
  await t.k.tick(60)
  return t
}

const reads = (t: Awaited<ReturnType<typeof open>>) => callsTo(t, 'GET', PATH)

describe('what HR reads', () => {
  it('prints each line of a full answer, under its own heading, for every HR role', async () => {
    for (const role of HR_ROLES) {
      const t = await open(role, answering(FULL))
      const text = pageText(t)

      assert.equal(reads(t).length, 1, `${role}: one read`)
      assert.match(text, /^Hired on an offer /, `${role}: the heading comes first`)
      assert.match(text, /Employment type and CTC were recorded when the offer was accepted; designation and grade are what the person holds now\. Only HR can see this\./)
      assert.match(text, /Employment type Full-Time/)
      assert.match(text, /Designation Senior Teacher/)
      assert.match(text, /Grade L3/)
      assert.match(text, /CTC on the offer ₹6,00,000 per year, from 5 Jan 2027/)
      assert.doesNotMatch(text, /Pay heads/, `${role}: payroll has a structure, so there is nothing to say about pay heads`)
      assert.ok(t.k.one('section h3'), `${role}: a part of the drawer, with its heading`)
      await cleanup()
    }
  })

  it('prints only the lines that have a value', async () => {
    const t = await open('hr_manager', answering({ ...FULL, designation: null, grade: '', ctc: null }))
    const text = pageText(t)

    assert.match(text, /Employment type Full-Time/)
    assert.doesNotMatch(text, /Designation|Grade|CTC on the offer/)
  })

  it('prints the offer\'s own words when there is no figure, marked as written, and no number of its own', async () => {
    const t = await open('administrator', answering({ ...FULL, ctc: { amount: null, text: '12 LPA', currency: null, period: null, effective_from: '2027-01-05', offer_id: 31 } }))
    const text = pageText(t)

    assert.match(text, /CTC on the offer 12 LPA, from 5 Jan 2027 As the offer wrote it/)
    assert.doesNotMatch(text, /₹|per year/)
  })

  it('says nothing about the figure\'s wording when the offer said one plain number', async () => {
    const t = await open('administrator', answering(FULL))
    assert.doesNotMatch(pageText(t), /As the offer wrote it/)
  })

  it('draws a card, with the person\'s name, when it is asked to sit on a page', async () => {
    const t = await open('hr_manager', answering(FULL), { framed: true, name: 'Asha Rao' })
    const text = pageText(t)

    assert.match(text, /^Hired on an offer Asha Rao\. Employment type and CTC were recorded when the offer was accepted; designation and grade are what the person holds now\. Only HR can see this\./)
    assert.ok(t.k.one('h2'), 'the heading is a card title, like its neighbours on a page')
    assert.ok(t.k.one('section') === null, 'and it is not the plain part of a drawer')
  })
})

describe('the pay-heads sentence', () => {
  it('appears only when payroll has no structure for the person', async () => {
    const without = await open('administrator', answering({ ...FULL, salary_structure: { exists: false, latest_year: null } }))
    assert.match(pageText(without), /Pay heads are not set yet\. Set them on Payroll > Salary Structure\./)
    await cleanup()

    const withOne = await open('administrator', answering({ ...FULL, salary_structure: { exists: true, latest_year: 2027 } }))
    assert.doesNotMatch(pageText(withOne), /Pay heads/)
    await cleanup()

    const unsaid = await open('administrator', answering({ ...FULL, salary_structure: undefined }))
    assert.doesNotMatch(pageText(unsaid), /Pay heads/, 'an answer that does not say is not read as "none"')
  })

  it('points at the grid, not at its own page, when it sits on Payroll > Salary Structure', async () => {
    const t = await open('administrator', answering({ ...FULL, salary_structure: { exists: false, latest_year: null } }), { framed: true, onSalaryPage: true })
    const text = pageText(t)

    assert.match(text, /Pay heads are not set yet\. Set them in the grid below\./)
    assert.doesNotMatch(text, /Payroll > Salary Structure/)
  })
})

describe('when there is nothing to show, nothing is drawn', () => {
  it('draws no heading and no box for a person who was not hired on an offer', async () => {
    for (const data of [NOTHING, { ...NOTHING, salary_structure: { exists: true, latest_year: 2026 } }, { ...NOTHING, ctc: { amount: null, text: null, currency: null, period: null, effective_from: null, offer_id: null } }]) {
      const t = await open('administrator', answering(data))

      assert.equal(reads(t).length, 1, 'the read was made')
      assert.equal(pageText(t), '', 'and nothing was drawn')
      assert.equal(t.k.all('section, h2, h3, dl, p, [role="alert"]').length, 0)
      await cleanup()
    }
  })

  it('draws nothing for an answer that is not an answer', async () => {
    for (const body of [{ status: 1, message: 'ok', data: [] }, { status: 0, message: 'Employee not found' }, { status: 1, message: 'ok' }]) {
      const t = await open('administrator', () => ok(body))
      assert.equal(pageText(t), '', JSON.stringify(body))
      await cleanup()
    }
  })

  it('draws nothing, and no error, when the read is refused or fails', async () => {
    const failures: Array<[string, Answerer]> = [
      ['403', () => refused(403, 'You do not have permission to perform this action.')],
      ['404', () => refused(404, 'Employee not found')],
      ['500', () => refused(500, 'The server is busy.')],
      ['401', () => refused(401, 'Token expired')],
      ['dropped connection', () => ({ status: 0, body: null, dropped: true })],
    ]
    for (const [what, answer] of failures) {
      const t = await open('administrator', answer)
      assert.equal(reads(t).length, 1, `${what}: the read was made`)
      assert.equal(pageText(t), '', `${what}: nothing is drawn, not even the server's sentence`)
      assert.equal(t.k.all('[role="alert"], [role="status"]').length, 0, `${what}: no banner`)
      await cleanup()
    }
  })
})

describe('who is asked, and how', () => {
  it('makes no request and draws nothing for any role but HR', async () => {
    for (const role of OTHER_ROLES) {
      const t = await open(role, answering(FULL))

      assert.equal(reads(t).length, 0, `${role}: the server would refuse, so it is not asked`)
      assert.equal(t.server.log.filter((call) => call.path.includes('hire-terms')).length, 0)
      assert.equal(pageText(t), '', `${role}: nothing is drawn`)
      await cleanup()
    }
  })

  it('asks once, for this person, with the credential in the Authorization header and nothing in the URL', async () => {
    const t = await open('hr_executive', answering(FULL))
    const [call] = reads(t)

    assert.equal(reads(t).length, 1)
    assert.equal(call.method, 'GET')
    assert.ok(call.path.endsWith(PATH))
    assert.equal(call.query.toString(), '', 'no token, no organisation and no person in a query string')
    assert.equal(call.headers.Authorization, 'Bearer test-token')
    assert.equal(call.body, undefined)
  })

  it('asks with a person given as text, as the Salary Structure filter holds it', async () => {
    const t = await open('administrator', answering(FULL), { employeeId: '7' })
    assert.equal(reads(t).length, 1)
    assert.match(pageText(t), /Senior Teacher/)
  })

  it('does not ask for a person that is not a number', async () => {
    for (const employeeId of ['', 'abc', 0, -3, 1.5]) {
      const t = await open('administrator', answering(FULL), { employeeId })
      assert.equal(t.server.log.filter((call) => call.path.includes('hire-terms')).length, 0, `employeeId ${JSON.stringify(employeeId)}`)
      assert.equal(pageText(t), '')
      await cleanup()
    }
  })

  it('only reads: no write of any kind is sent', async () => {
    const t = await open('administrator', answering(FULL))
    assert.deepEqual(t.server.log.filter((call) => call.method !== 'GET'), [])
  })
})

describe('when the person changes', () => {
  /** A panel with a button that moves it from person 7 to person 8. */
  const switcher = (): ComponentType => {
    const { EmployeeHireTerms } = require(MODULE) as typeof import('../../components/domain/organization/employee-hire-terms')
    const React = require('react') as typeof import('react')
    return function Switcher() {
      const [id, setId] = React.useState(7)
      return React.createElement('div', null,
        React.createElement('button', { type: 'button', onClick: () => setId(8) }, 'Next person'),
        React.createElement(EmployeeHireTerms, { employeeId: id }))
    }
  }

  const SECOND = { ...FULL, employee_id: 8, designation: 'Clerk', ctc: { amount: 300000, text: null, currency: 'INR', period: 'year', effective_from: null, offer_id: 32 } }

  const server = (second: () => ReturnType<Answerer>): Answerer => (call) => {
    if (call.method !== 'GET') return null
    if (call.path.endsWith('/employees-management/7/hire-terms')) return ok({ status: 1, message: 'Success', data: FULL })
    if (call.path.endsWith('/employees-management/8/hire-terms')) return second()
    return null
  }

  it('never shows the last person\'s terms while the next person\'s are on their way, and then shows the next person\'s', async () => {
    let release = () => {}
    const t = await mountScreen(switcher, {
      role: 'administrator',
      answer: server(() => ok({ status: 1, message: 'Success', data: SECOND })),
      configure: (fake) => { release = fake.hold((call) => call.path.endsWith('/employees-management/8/hire-terms')) },
    })
    await waitFor(t.k, () => pageText(t).includes('Senior Teacher'), 'the first person\'s terms', 60)

    await t.k.click(buttonNamed(t, 'Next person') as HTMLElement)
    await t.k.tick(40)
    assert.equal(callsTo(t, 'GET', '/employees-management/8/hire-terms').length, 1, 'the next person was asked for')
    assert.doesNotMatch(pageText(t), /Senior Teacher|6,00,000/, 'the last person\'s terms are gone at once')
    assert.doesNotMatch(pageText(t), /Clerk/, 'and the next person\'s have not come yet')

    release()
    await waitFor(t.k, () => pageText(t).includes('Clerk'), 'the next person\'s terms', 60)
    assert.match(pageText(t), /CTC on the offer ₹3,00,000 per year/)
    assert.doesNotMatch(pageText(t), /Senior Teacher/)
  })

  it('shows nothing for the next person when theirs cannot be read, and never the last person\'s', async () => {
    const t = await mountScreen(switcher, { role: 'administrator', answer: server(() => refused(404, 'Employee not found')) })
    await waitFor(t.k, () => pageText(t).includes('Senior Teacher'), 'the first person\'s terms', 60)

    await t.k.click(buttonNamed(t, 'Next person') as HTMLElement)
    await t.k.tick(60)

    assert.equal(callsTo(t, 'GET', '/employees-management/8/hire-terms').length, 1)
    assert.equal(pageText(t), 'Next person', 'only the button of the test is left')
  })
})

describe('the amount stays out of every log and of the code', () => {
  it('writes nothing about the amount to the console, for an answer or a failure', async () => {
    const seen: string[] = []
    const original = { log: console.log, info: console.info, warn: console.warn, error: console.error, debug: console.debug }
    for (const name of Object.keys(original) as Array<keyof typeof original>) {
      console[name] = (...args: unknown[]) => { seen.push(args.map((arg) => (typeof arg === 'string' ? arg : JSON.stringify(arg))).join(' ')) }
    }
    try {
      const shown = await open('administrator', answering(FULL))
      assert.match(pageText(shown), /6,00,000/)
      await cleanup()
      const failed = await open('administrator', () => refused(500, 'The server is busy.'))
      assert.equal(pageText(failed), '')
    } finally {
      Object.assign(console, original)
    }

    assert.deepEqual(seen.filter((line) => /600000|6,00,000|Senior Teacher/.test(line)), [])
  })

  it('has no console call in the panel or in its words, and keeps the credential out of the service\'s URL', () => {
    for (const file of ['components/domain/organization/employee-hire-terms.tsx', 'lib/organization/employee-hire-terms.ts']) {
      assert.doesNotMatch(codeOf(file), /\bconsole\./, file)
    }

    const service = codeOf('services/organization/employee-directory.ts')
    const call = service.slice(service.indexOf('hireTerms:'), service.indexOf('bulkCenter:'))
    assert.match(call, /apiClient\.get<[^>]*>\(`\/employees-management\/\$\{id\}\/hire-terms`\)/, 'a GET of this person\'s hire terms and nothing else')
    assert.doesNotMatch(call, /baseParams|token|params|sub_institute_id/, 'no token and no organisation in the URL')
  })

  it('follows the design rules of the product\'s screens', () => {
    assert.deepEqual(designBreaches(['components/domain/organization/employee-hire-terms.tsx', 'lib/organization/employee-hire-terms.ts']), [])
  })
})
