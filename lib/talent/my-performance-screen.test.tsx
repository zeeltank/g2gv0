/**
 * "MY PERFORMANCE" AND "MY COMPENSATION" FOR AN EMPLOYEE, THROUGH THEIR HOOKS (21 Dec 2026, frontend track 2).
 *
 * The real Performance screen entry is rendered in a fake browser against a fake Laravel (only `fetch` is replaced), as an employee and as HR. The fake answers the way
 * the real controllers do: goals, appraisals, compensation and bonus are NOT narrowed to the caller by the server (they answer with the organisation's rows), so every
 * list below also holds a colleague's row, and the screen must keep it off the page. Pinned:
 *   - an employee gets My performance / My compensation and none of HR's tabs; HR gets the management centre, unchanged;
 *   - the Compensation row opens My compensation, any other address opens My performance, and pay is not requested for someone who only opened Performance;
 *   - every request names the signed-in person, and no row, name or figure of anyone else reaches the page;
 *   - a review shows its rating and final rating only when it is final, never the calibrated or potential rating; an appraisal that is not approved shows only where it stands;
 *   - a pay revision or bonus that is not approved is not drawn at all; money is in the row's currency through the management centre's own formatter;
 *   - every list has its loading, empty and failed state;
 *   - the one thing an employee writes here is their own self-review, and only on a review the server marks `can_self_review`. The reviews below are an older server's (they carry
 *     no flag), so nothing is offered and nothing is written; the form itself is pinned in my-self-review.test.tsx.
 */
/* eslint-disable @typescript-eslint/no-require-imports -- the components come in through `require`, see lib/talent/my-test-kit.ts */
import assert from 'node:assert/strict'
import { afterEach, describe, it } from 'node:test'
import { cleanup, waitFor } from '../screen-access/harness'
import {
  ME,
  buttonNamed,
  callsTo,
  mountScreen,
  pageText,
  performanceList,
  refused,
  tabNamed,
  textOf,
  type Answerer,
  type Call,
} from './my-test-kit'

afterEach(cleanup)

const OTHER = 99
const PERFORMANCE_ROW = '/module/talent-management/performance-reviews-and-appraisals'
const COMPENSATION_ROW = '/module/talent-management/compensation'

const review = (over: Record<string, unknown>) => ({
  id: 301,
  employee: { id: ME, name: 'Test Person', employee_no: 'E-28', initials: 'TP', image: null, joined_date: '2022-04-04', joined_label: '04 Apr 2022', location: 'Surat' },
  department_id: 3,
  department: 'Finance',
  jobrole: 'Accountant',
  manager_id: 63,
  manager: 'Hema Rao',
  manager_initials: 'HR',
  cycle_id: 9,
  cycle: 'Annual review 2026',
  cycle_type: 'annual',
  cycle_type_label: 'Annual',
  stage: 'self_review',
  stage_label: 'Self Review',
  status: 'pending',
  status_label: 'Pending',
  self_rating: null,
  manager_rating: 3.5,
  calibrated_rating: 4.5,
  overall_rating: null,
  overall_rating_label: null,
  potential_rating: 4,
  potential_rating_label: 'High potential',
  is_draft: false,
  self_comments: null,
  manager_comments: 'Private draft feedback',
  due_date: '2027-01-15',
  due_label: '15 Jan 2027',
  is_overdue: false,
  ...over,
})

const goal = (over: Record<string, unknown>) => ({
  id: 501,
  title: 'Close the books in five days',
  description: null,
  category: 'kra',
  category_label: 'KRA',
  weightage: 20,
  metric: 'Days to close',
  target_value: '5',
  achieved_value: '7',
  unit: 'days',
  progress: 40,
  status: 'active',
  status_label: 'Active',
  start_date: '2026-04-01',
  start_label: '01 Apr 2026',
  due_date: '2027-03-31',
  due_label: '31 Mar 2027',
  is_overdue: false,
  self_rating: null,
  manager_rating: 4,
  manager_comments: 'Hidden goal comment',
  user_id: ME,
  employee_name: 'Test Person',
  employee_initials: 'TP',
  employee_no: 'E-28',
  department_id: 3,
  department: 'Finance',
  cycle_id: 9,
  cycle: 'Annual review 2026',
  review_id: 301,
  ...over,
})

const appraisal = (over: Record<string, unknown>) => ({
  id: 601,
  user_id: ME,
  employee_name: 'Test Person',
  employee_initials: 'TP',
  employee_no: 'E-28',
  department_id: 3,
  department: 'Finance',
  jobrole: 'Accountant',
  cycle_id: 8,
  cycle: 'Annual review 2025',
  review_id: 290,
  final_rating: 4.2,
  final_rating_label: 'Exceeds expectations',
  recommendation: 'promote',
  recommendation_label: 'Promote',
  current_designation: 'Accountant',
  proposed_designation: 'Senior Accountant',
  current_grade: 'G5',
  proposed_grade: 'G6',
  is_promotion: true,
  effective_date: '2026-04-01',
  effective_label: '01 Apr 2026',
  status: 'approved',
  status_label: 'Approved',
  approver_id: 12,
  approver: 'Asha Verma',
  approved_label: '02 Mar 2026',
  remarks: 'HR internal remark',
  created_at: '2026-02-01 10:00:00',
  ...over,
})

const revision = (over: Record<string, unknown>) => ({
  id: 701,
  user_id: ME,
  employee_name: 'Test Person',
  employee_initials: 'TP',
  employee_no: 'E-28',
  department_id: 3,
  department: 'Finance',
  cycle_id: 8,
  cycle: 'Annual review 2025',
  review_id: 290,
  appraisal_id: 601,
  currency: 'INR',
  current_ctc: 800000,
  proposed_ctc: 880000,
  increment_amount: 80000,
  increment_pct: 10,
  revision_type: 'merit',
  revision_type_label: 'Merit increase',
  effective_date: '2026-04-01',
  effective_label: '01 Apr 2026',
  status: 'approved',
  status_label: 'Approved',
  approver_id: 12,
  approver: 'Asha Verma',
  approved_label: '02 Mar 2026',
  remarks: 'HR internal remark',
  created_at: '2026-02-01 10:00:00',
  ...over,
})

const bonus = (over: Record<string, unknown>) => ({
  id: 801,
  user_id: ME,
  employee_name: 'Test Person',
  employee_initials: 'TP',
  employee_no: 'E-28',
  department_id: 3,
  department: 'Finance',
  cycle_id: 8,
  cycle: 'Annual review 2025',
  review_id: 290,
  appraisal_id: 601,
  bonus_type: 'performance',
  bonus_type_label: 'Performance bonus',
  currency: 'INR',
  amount: 50000,
  pct_of_ctc: null,
  payout_month: '2027-03',
  payout_label: 'Mar 2027',
  payout_date: '2027-03-31',
  payout_date_label: '31 Mar 2027',
  status: 'approved',
  status_label: 'Approved',
  approver_id: 12,
  approver: 'Asha Verma',
  approved_label: '02 Mar 2026',
  remarks: 'HR internal remark',
  created_at: '2026-02-01 10:00:00',
  ...over,
})

interface World {
  reviews?: unknown[]
  goals?: unknown[]
  appraisals?: unknown[]
  revisions?: unknown[]
  bonuses?: unknown[]
  on?: Record<string, (call: Call) => ReturnType<Answerer>>
}

/** A Laravel stand-in with the performance reads an employee may make. Like the real controllers it narrows only the reviews: everything else is the organisation's. */
function performanceServer(world: World = {}): Answerer {
  return (call) => {
    const key = `${call.method} ${call.path.replace(/^.*\/api/, '')}`
    const custom = world.on?.[key]
    if (custom) return custom(call)
    if (key === 'GET /performance/reviews') return performanceList(world.reviews ?? [])
    if (key === 'GET /performance/goals') return performanceList(world.goals ?? [])
    if (key === 'GET /performance/appraisals') return performanceList(world.appraisals ?? [])
    if (key === 'GET /performance/compensation') return performanceList(world.revisions ?? [])
    if (key === 'GET /performance/bonus') return performanceList(world.bonuses ?? [])
    return null
  }
}

const gate = () => (require('../../components/domain/talent/performance/performance-center') as typeof import('../../components/domain/talent/performance/performance-center')).PerformanceCenter
const money = (amount: number, currency = 'INR') => (require('../../components/domain/talent/performance/performance-shared') as typeof import('../../components/domain/talent/performance/performance-shared')).formatMoney(amount, currency)

async function mountEmployee(world: World = {}, pathname = PERFORMANCE_ROW) {
  const t = await mountScreen(gate, { answer: performanceServer(world), pathname })
  await waitFor(t.k, () => t.k.all('[aria-busy="true"]').length === 0, 'the lists to load', 80)
  return t
}

const FULL: World = {
  reviews: [
    review({ id: 301 }),
    review({ id: 300, cycle: 'Annual review 2025', stage: 'completed', stage_label: 'Completed', status: 'completed', self_rating: 4, overall_rating: 4.2, overall_rating_label: 'Exceeds expectations', self_comments: 'Led the audit', manager_comments: 'A strong year', due_date: '2026-01-15', manager_rating: 4.1, calibrated_rating: 4.3 }),
    review({ id: 299, employee: { id: OTHER, name: 'Colleague Name', employee_no: 'E-99', initials: 'CN' }, cycle: 'Colleague cycle', manager: 'Colleague Manager' }),
  ],
  goals: [goal({}), goal({ id: 502, user_id: OTHER, title: 'Colleague goal', employee_name: 'Colleague Name' })],
  appraisals: [
    appraisal({}),
    appraisal({ id: 602, cycle: 'Annual review 2026', status: 'pending_approval', status_label: 'Pending Approval', final_rating: 3.1, final_rating_label: 'Meets expectations', recommendation: 'exit', recommendation_label: 'Exit' }),
    appraisal({ id: 603, user_id: OTHER, employee_name: 'Colleague Name', cycle: 'Colleague appraisal' }),
  ],
  revisions: [
    revision({}),
    revision({ id: 700, current_ctc: 700000, proposed_ctc: 800000, increment_pct: 14.3, revision_type_label: 'Probation confirmation', effective_date: '2025-04-01' }),
    revision({ id: 702, current_ctc: 880000, proposed_ctc: 968000, effective_date: '2099-04-01' }),
    revision({ id: 703, proposed_ctc: 1500000, status: 'draft', effective_date: '2026-10-01' }),
    revision({ id: 704, proposed_ctc: 1700000, status: 'pending_approval', effective_date: '2026-11-01' }),
    revision({ id: 705, user_id: OTHER, employee_name: 'Colleague Name', current_ctc: 900000, proposed_ctc: 999999 }),
  ],
  bonuses: [
    bonus({}),
    bonus({ id: 802, bonus_type_label: 'Spot bonus', amount: 10000, status: 'paid', payout_date: '2026-06-30' }),
    bonus({ id: 803, bonus_type_label: 'Retention bonus', amount: 77777, status: 'draft' }),
    bonus({ id: 804, user_id: OTHER, amount: 123456, employee_name: 'Colleague Name', status: 'paid' }),
  ],
}

describe('who gets which screen', () => {
  it('gives an employee My performance and none of HR\'s tabs, calibration or nine-box', async () => {
    const t = await mountEmployee(FULL)
    const text = pageText(t)
    assert.ok(text.includes('My performance'))
    assert.deepEqual(t.k.all('[role="tab"]').map((tab) => tab.textContent?.trim()), ['My performance', 'My compensation'])
    for (const word of ['Calibration', '9-Box', 'Nine', 'Workflows', 'Review Board', 'Cycle Timeline', 'Launch', 'Create Cycle', 'Employee List', 'Saved views', 'Activity Feed']) {
      assert.ok(!new RegExp(word, 'i').test(text), `no "${word}" for an employee`)
    }
    assert.ok(!buttonNamed(t, /force/i) && !buttonNamed(t, /advance/i))
  })

  it('never asks for the endpoints HR works from: overview, cycles, filters, team comparison, calibration, activity, saved views', async () => {
    const t = await mountEmployee(FULL)
    for (const path of ['/performance/overview', '/performance/cycles', '/performance/filters', '/performance/team-comparison', '/performance/timeline', '/performance/calibration-sessions', '/performance/activity', '/performance/saved-views', '/performance/reviews/board']) {
      assert.equal(callsTo(t, 'GET', path).length, 0, `${path} is not read by an employee screen`)
    }
  })

  it('gives HR the management centre, and no employee screen', async () => {
    const t = await mountScreen(gate, { role: 'hr_manager', pathname: PERFORMANCE_ROW, answer: () => null })
    await waitFor(t.k, () => pageText(t).includes('Performance & Rewards Center'), 'the management centre', 80)
    const text = pageText(t)
    assert.ok(/Calibration/.test(text), 'HR still has calibration')
    assert.equal(t.k.all('[role="tab"]').some((tab) => tab.textContent?.trim() === 'My compensation'), false)
  })
})

describe('which tab opens', () => {
  it('opens My performance for the Performance row, and asks for no pay at all', async () => {
    const t = await mountEmployee(FULL, PERFORMANCE_ROW)
    assert.equal(tabNamed(t, 'My performance')!.getAttribute('aria-selected'), 'true')
    assert.equal(callsTo(t, 'GET', '/performance/compensation').length, 0, 'no pay is requested for someone who only opened Performance')
    assert.equal(callsTo(t, 'GET', '/performance/bonus').length, 0)
    assert.ok(!pageText(t).includes('Cost to company'))
  })

  it('opens My compensation for the Compensation row, and reads pay only', async () => {
    const t = await mountEmployee(FULL, COMPENSATION_ROW)
    assert.equal(tabNamed(t, 'My compensation')!.getAttribute('aria-selected'), 'true')
    assert.ok(pageText(t).includes('Your current cost to company'))
    assert.ok(callsTo(t, 'GET', '/performance/compensation').length >= 1 && callsTo(t, 'GET', '/performance/bonus').length >= 1)
    assert.equal(callsTo(t, 'GET', '/performance/reviews').length, 0)
    assert.equal(callsTo(t, 'GET', '/performance/goals').length, 0)
  })

  it('opens My performance for an address that names neither row', async () => {
    const t = await mountEmployee(FULL, '/module/talent-management')
    assert.equal(tabNamed(t, 'My performance')!.getAttribute('aria-selected'), 'true')
  })

  it('reads pay when the person opens the tab, and the tabs move with the arrow keys', async () => {
    const t = await mountEmployee(FULL)
    assert.equal(callsTo(t, 'GET', '/performance/compensation').length, 0)
    await t.k.press('ArrowRight', tabNamed(t, 'My performance')!)
    await waitFor(t.k, () => pageText(t).includes('Your current cost to company'), 'the pay', 80)
    assert.equal(tabNamed(t, 'My compensation')!.getAttribute('aria-selected'), 'true')
    assert.ok(pageText(t).includes('My compensation'))
    await t.k.click(tabNamed(t, 'My performance')!)
    await waitFor(t.k, () => pageText(t).includes('Annual review 2026'), 'the reviews again', 80)
  })
})

describe('every request names the signed-in person', () => {
  it('sends user_id_filter on each read of My performance', async () => {
    const t = await mountEmployee(FULL)
    for (const path of ['/performance/reviews', '/performance/goals', '/performance/appraisals']) {
      const calls = callsTo(t, 'GET', path)
      assert.ok(calls.length >= 1, `${path} was read`)
      assert.equal(calls[0].query.get('user_id_filter'), String(ME), `${path} asks for the caller's own rows`)
      assert.equal(calls[0].query.get('per_page'), '200')
    }
  })

  it('sends user_id_filter on each read of My compensation, and writes nothing anywhere', async () => {
    const t = await mountEmployee(FULL, COMPENSATION_ROW)
    for (const path of ['/performance/compensation', '/performance/bonus']) {
      assert.equal(callsTo(t, 'GET', path)[0].query.get('user_id_filter'), String(ME))
    }
    assert.deepEqual(t.server.log.filter((call) => call.method !== 'GET'), [], 'nothing is written from My compensation: no POST, PUT or DELETE')
  })
})

describe('my reviews', () => {
  it('shows each review with where it stands, the due day and the rating the person gave', async () => {
    const t = await mountEmployee(FULL)
    const text = pageText(t)
    assert.ok(text.includes('Annual review 2026') && text.includes('Annual review 2025'))
    assert.ok(text.includes('Waiting for your self-review'), 'the stage in plain words')
    assert.ok(text.includes('Due 15 Jan 2027'), 'the due day as a person writes it')
    assert.ok(text.includes('Hema Rao'), 'the person\'s own manager, by name')
    assert.ok(buttonNamed(t, /self-review/i) === null, 'these reviews carry no can_self_review (an older server), so no self-review is offered, even at the self-review stage')
  })

  it('offers no way to send a review to the manager, and keeps the old stage words on the row, when the server sends no flag, whatever is saved', async () => {
    const t = await mountEmployee({ reviews: [review({ id: 310, cycle: 'Saved on an older server', self_rating: 4, self_comments: 'Led the audit' })] })
    const row = textOf(t.k.all('li').find((li) => li.textContent?.includes('Saved on an older server')))
    assert.ok(row.includes('Waiting for your self-review'), `the old words: ${row}`)
    assert.ok(!row.includes('Saved, not sent'), 'only a server that says the review is open to the person gets the new words')
    assert.ok(buttonNamed(t, /send to my manager/i) === null && buttonNamed(t, /self-review/i) === null, 'no button of any kind')
    assert.deepEqual(t.server.log.filter((call) => call.method !== 'GET'), [], 'and nothing can be saved or sent')
  })

  it('shows the final rating and the manager\'s words only once the review is completed', async () => {
    const t = await mountEmployee(FULL)
    const items = t.k.all('li').filter((li) => li.textContent?.includes('Annual review 2025') && li.textContent.includes('Completed'))
    const done = textOf(items[0])
    assert.ok(done.includes('Final rating Exceeds expectations (4.2)'), done)
    assert.ok(done.includes('Your rating 4.0'))
    assert.ok(done.includes('Led the audit') && done.includes('A strong year'))
    const open = t.k.all('li').find((li) => li.textContent?.includes('Annual review 2026'))
    const openText = textOf(open)
    assert.ok(!openText.includes('Final rating'), 'no final rating while it is still moving')
    assert.ok(!openText.includes('Private draft feedback'), 'no manager comments while it is still moving')
  })

  it('never draws the manager\'s rating, the calibrated rating or the potential rating', async () => {
    const t = await mountEmployee(FULL)
    const text = pageText(t)
    for (const hidden of ['3.5', '4.5', '4.1', '4.3', 'High potential', 'potential', 'alibrat']) assert.ok(!text.includes(hidden), `"${hidden}" is not on the page`)
  })

  it('keeps a colleague\'s review off the page, even when the server sends it', async () => {
    const t = await mountEmployee(FULL)
    const text = pageText(t)
    assert.ok(!text.includes('Colleague'))
  })

  it('says so when there is no review, and says what went wrong with Try again when the read fails', async () => {
    const empty = await mountEmployee({})
    assert.ok(pageText(empty).includes('You have no performance review yet'))

    let attempts = 0
    const t = await mountScreen(gate, {
      pathname: PERFORMANCE_ROW,
      answer: performanceServer({ ...FULL, on: { 'GET /performance/reviews': () => { attempts += 1; return attempts === 1 ? refused(500, 'Server Error') : performanceList([review({})]) } } }),
    })
    await waitFor(t.k, () => pageText(t).includes('Your reviews could not be loaded. Server Error'), 'the failure', 80)
    assert.ok(!pageText(t).includes('Waiting for your self-review'), 'no review row while the reviews are failing')
    assert.ok(pageText(t).includes('Close the books in five days'), 'the goals do not depend on the reviews')
    await t.k.click(buttonNamed(t, 'Try again')!)
    await waitFor(t.k, () => pageText(t).includes('Annual review 2026'), 'the reviews after a retry', 80)
    assert.equal(attempts, 2)
  })

  it('shows a skeleton that names what it waits for', async () => {
    let release = () => {}
    const t = await mountScreen(gate, {
      pathname: PERFORMANCE_ROW,
      answer: performanceServer(FULL),
      configure: (server) => { release = server.hold((call) => call.path.endsWith('/performance/reviews')) },
    })
    await t.k.tick(30)
    const busy = t.k.all('[aria-busy="true"]').find((node) => node.textContent?.includes('Loading your reviews'))
    assert.ok(busy, 'the reviews say they are loading')
    assert.ok(pageText(t).includes('Close the books in five days'), 'the other lists are not held back by it')
    release()
    await waitFor(t.k, () => t.k.all('[aria-busy="true"]').length === 0, 'everything to load', 80)
  })
})

describe('my goals', () => {
  it('shows the goal, how far along it is and what it is measured by', async () => {
    const t = await mountEmployee(FULL)
    const row = t.k.all('li').find((li) => li.textContent?.includes('Close the books in five days'))
    assert.ok(row)
    const text = textOf(row)
    assert.ok(text.includes('KRA · Due 31 Mar 2027'))
    assert.ok(text.includes('In progress'), 'the status in plain words')
    assert.ok(text.includes('40%'))
    const bar = row.querySelector('[role="progressbar"]')
    assert.equal(bar?.getAttribute('aria-valuenow'), '40', 'the bar says the same as the number')
    assert.ok(row.querySelector('[role="group"][aria-label="Progress on Close the books in five days"]'), 'and has a name')
    assert.ok(text.includes('Measure Days to close') && text.includes('Target 5 days') && text.includes('Achieved so far 7 days') && text.includes('Weight 20%'))
    assert.ok(!text.includes('Hidden goal comment'), 'the manager\'s private goal comment is not drawn')
  })

  it('keeps a colleague\'s goal off the page', async () => {
    const t = await mountEmployee(FULL)
    assert.ok(!pageText(t).includes('Colleague goal'))
  })

  it('says so when there is no goal', async () => {
    const t = await mountEmployee({ ...FULL, goals: [] })
    assert.ok(pageText(t).includes('You have no goals yet'))
  })
})

describe('my appraisals', () => {
  it('shows an approved appraisal with its rating, recommendation and what changes, and no HR names or remarks', async () => {
    const t = await mountEmployee(FULL)
    const row = t.k.all('li').find((li) => li.textContent?.includes('Annual review 2025') && li.textContent.includes('Recommendation'))
    assert.ok(row, 'the approved appraisal')
    const text = textOf(row)
    assert.ok(text.includes('Approved'))
    assert.ok(text.includes('Final rating Exceeds expectations (4.2)') && text.includes('Recommendation Promote'))
    assert.ok(text.includes('New designation Senior Accountant') && text.includes('New grade G6') && text.includes('Takes effect 1 Apr 2026'))
    const page = pageText(t)
    assert.ok(!page.includes('Asha Verma'), 'not the approver')
    assert.ok(!page.includes('HR internal remark'), 'not HR\'s remarks')
  })

  it('shows only where an appraisal stands until it is approved: no rating, no recommendation', async () => {
    const t = await mountEmployee(FULL)
    const row = t.k.all('li').find((li) => li.textContent?.includes('Annual review 2026') && li.textContent.includes('Waiting for approval'))
    assert.ok(row, 'the pending appraisal is listed')
    const text = textOf(row)
    assert.ok(text.includes('The result appears here once it is approved.'))
    for (const hidden of ['3.1', 'Meets expectations', 'Exit', 'Recommendation']) assert.ok(!text.includes(hidden), `"${hidden}" is not drawn before approval`)
    assert.ok(!pageText(t).includes('Exit'), 'the recommendation word is nowhere on the page')
  })

  it('offers nothing to acknowledge or edit on an appraisal, because the server accepts no write from an employee on one', async () => {
    const t = await mountEmployee(FULL)
    const section = t.k.all('section').find((candidate) => candidate.querySelector('h2')?.textContent === 'Appraisals')
    assert.ok(section, 'the appraisals section')
    assert.equal(Array.from(section.querySelectorAll('button')).some((button) => /acknowledg|accept|sign|approve|reject|edit|delete/i.test(button.textContent ?? '')), false)
    assert.equal(t.k.all('button').some((button) => /acknowledg|accept|sign|approve|reject|delete/i.test(button.textContent ?? '')), false, 'and nothing of the kind anywhere else on the page')
    assert.deepEqual(t.server.log.filter((call) => call.method !== 'GET'), [], 'looking at the page writes nothing')
  })

  it('keeps a colleague\'s appraisal off the page, and says so when there is none', async () => {
    const t = await mountEmployee(FULL)
    assert.ok(!pageText(t).includes('Colleague appraisal'))
    const empty = await mountEmployee({ ...FULL, appraisals: [] })
    assert.ok(pageText(empty).includes('You have no appraisal yet'))
  })
})

describe('my compensation', () => {
  it('shows the pay in force today and the revisions behind it, in the row\'s currency', async () => {
    const t = await mountEmployee(FULL, COMPENSATION_ROW)
    const text = pageText(t)
    assert.ok(text.includes(`Your current cost to company ${money(880000)}`), 'the newest approved revision whose day has come')
    assert.ok(text.includes('In force since 1 Apr 2026'))
    assert.ok(text.includes(`${money(800000)} to ${money(880000)}`) && text.includes('Up 10%'), 'from and to, and the change the server worked out')
    assert.ok(text.includes(`${money(700000)} to ${money(800000)}`) && text.includes('Probation confirmation'))
    assert.ok(text.includes(`${money(880000)} to ${money(968000)}`) && text.includes('Takes effect 1 Apr 2099'), 'a revision that has not started yet says so, and is not the current pay')
    assert.ok(!text.includes(`Your current cost to company ${money(968000)}`))
  })

  it('does not draw a revision that is a draft or waiting for approval, or anything that is not the caller\'s', async () => {
    const t = await mountEmployee(FULL, COMPENSATION_ROW)
    const text = pageText(t)
    assert.ok(!text.includes(money(1500000)) && !text.includes(money(1700000)), 'no proposal')
    assert.ok(!text.includes(money(999999)) && !text.includes('Colleague'), 'no colleague\'s pay')
    assert.ok(!text.includes('Asha Verma') && !text.includes('HR internal remark'), 'no approver and no HR remark')
  })

  it('shows approved and paid bonuses with their payout and status, and not a draft or a colleague\'s', async () => {
    const t = await mountEmployee(FULL, COMPENSATION_ROW)
    const text = pageText(t)
    assert.ok(text.includes(`Performance bonus ${money(50000)}`) && text.includes('Payout 31 Mar 2027') && text.includes('Approved, not paid yet'))
    assert.ok(text.includes(`Spot bonus ${money(10000)}`) && text.includes('Payout 30 Jun 2026') && text.includes('Paid'))
    assert.ok(text.indexOf('Performance bonus') < text.indexOf('Spot bonus'), 'the later payout first')
    assert.ok(!text.includes(money(77777)) && !text.includes('Retention bonus'), 'no draft')
    assert.ok(!text.includes(money(123456)), 'no colleague\'s bonus')
  })

  it('uses the currency of the row, not a fixed one', async () => {
    const t = await mountEmployee({ ...FULL, revisions: [revision({ currency: 'USD', current_ctc: 90000, proposed_ctc: 99000 })], bonuses: [] }, COMPENSATION_ROW)
    const text = pageText(t)
    assert.ok(text.includes(`Your current cost to company ${money(99000, 'USD')}`))
    assert.ok(!text.includes('₹'))
  })

  it('says so when no revision or bonus has been approved, even when proposals exist', async () => {
    const t = await mountEmployee({ revisions: [revision({ status: 'draft' }), revision({ id: 9, status: 'pending_approval' })], bonuses: [bonus({ status: 'draft' }), bonus({ id: 9, status: 'rejected' })] }, COMPENSATION_ROW)
    const text = pageText(t)
    assert.ok(text.includes('No approved pay revision on your record yet'))
    assert.ok(text.includes('No approved bonus on your record yet'))
    assert.ok(!text.includes(money(880000)), 'a proposal is not shown as pay')
  })

  it('says what went wrong, once, with Try again, and the bonuses still load', async () => {
    let attempts = 0
    const t = await mountScreen(gate, {
      pathname: COMPENSATION_ROW,
      answer: performanceServer({ ...FULL, on: { 'GET /performance/compensation': () => { attempts += 1; return attempts === 1 ? refused(500, 'Server Error') : performanceList([revision({})]) } } }),
    })
    await waitFor(t.k, () => pageText(t).includes('Your pay could not be loaded. Server Error'), 'the failure', 80)
    assert.ok(pageText(t).includes(`Performance bonus ${money(50000)}`), 'the bonuses do not depend on the pay')
    await t.k.click(buttonNamed(t, 'Try again')!)
    await waitFor(t.k, () => pageText(t).includes(`Your current cost to company ${money(880000)}`), 'the pay after a retry', 80)
  })

  it('does not offer Try again for a refusal, and says whom to ask', async () => {
    const t = await mountScreen(gate, {
      pathname: COMPENSATION_ROW,
      answer: performanceServer({ ...FULL, on: { 'GET /performance/compensation': () => refused(403, 'You do not have permission to perform this action.') } }),
    })
    await waitFor(t.k, () => pageText(t).includes('You do not have access to your pay'), 'the refusal', 80)
    assert.ok(pageText(t).includes('Ask an administrator for the permission'))
    assert.equal(buttonNamed(t, 'Try again'), null)
  })
})
