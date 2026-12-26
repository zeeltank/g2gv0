/**
 * Recruitment > Candidate assessments > Exam templates, on a server that has the ROUND-WISE TESTS (Talent interviewer programme, wave 2, 26 Dec 2026, slice S3): the real screen against a fake
 * back end (only the service calls are replaced).
 *
 * Pinned:
 *   - a job role is ONE card holding its tests in order ("Test 1 of 2", "Test 2 of 2"), each with its pass mark in percent, weight, link days, whether a clear pass moves on by itself, and what
 *     its paper looks like; the one plain sentence about moving on is on the card;
 *   - the order can be changed with Up and Down until candidates were sent any test; then the buttons are off and the card says why;
 *   - a test is paused and resumed from the card, and removing a test candidates were sent pauses it and says so;
 *   - "Add a test" opens "Test details" with the pass mark in percent (no marks field), sends the percent, and for a simple test opens the paper editor straight after;
 *   - a role that already has tests can still be chosen and says "2 tests set up";
 *   - "Copy plan to another role" offers only roles with no test of their own, and says what was copied;
 *   - an older server (no `rounds_ready`) keeps today's one-template-per-role screen word for word.
 */
/* eslint-disable @typescript-eslint/no-require-imports -- the code under test comes in through `require`, like lib/talent/finish-r2-assessment-screen.test.tsx */
import assert from 'node:assert/strict'
import { afterEach, describe, it, mock } from 'node:test'
import { cleanup, harness, waitFor } from '../screen-access/harness'

afterEach(async () => {
  mock.restoreAll()
  await cleanup()
})

const ROLES = [
  { id: 101, jobrole: 'Accountant', department: 'Finance', competency_count: 2, strategy: 'competency', has_template: true, tests: 2 },
  { id: 102, jobrole: 'Clerk', department: 'Finance', competency_count: 0, strategy: 'catalogue', has_template: false, tests: 0 },
  { id: 103, jobrole: 'Cashier', department: 'Finance', competency_count: 0, strategy: 'catalogue', has_template: false, tests: 0 },
]

const test = (extra: Record<string, unknown>) => ({
  department_id: null, jobrole_id: 101, jobrole: 'Accountant', department_name: 'Finance', test_types: ['aptitude'], question_count: 4, total_marks: 20, qualification_marks: 12, time_limit_minutes: 30,
  is_active: true, updated_at: null, tests_in_plan: 2, weight: 1, auto_advance: true, valid_days: 7, sittings: 0, open_sittings: 0, ...extra,
})

const PAPER = { status: 'published', published: true, question_count: 4, total_marks: 20, locked: false }
const ONE = test({ id: 11, title: 'Numerical reasoning', round_no: 1, kind: 'simple', pass_percent: 60, paper_test_id: 5, paper: PAPER })
const TWO = test({ id: 12, title: 'Competency check', round_no: 2, kind: 'competency', pass_percent: 72.5, weight: 2, auto_advance: false, valid_days: 3, paper_test_id: null, paper: null })

interface Options {
  blueprints?: unknown[]
  roundsReady?: boolean
}

async function mountScreen(options: Options = {}) {
  const t = await harness({ pathname: '/module/talent-management/recruitment' })
  const { recruitmentService } = require('../../services/talent/recruitment') as typeof import('../../services/talent/recruitment')
  const { CmCandidateAssessments } = require('../../components/domain/competency/cm-candidate-assessments') as typeof import('../../components/domain/competency/cm-candidate-assessments')

  const calls = {
    reorder: [] as unknown[][], pause: [] as unknown[][], remove: [] as number[], saved: [] as Array<Record<string, unknown>>, copy: [] as unknown[][], paperOpened: [] as number[],
  }

  mock.method(recruitmentService, 'getCandidateAssessments', (async () => ({
    status: 1, data: [], summary: { total: 0, invited: 0, started: 0, submitted: 0, graded: 0, passed: 0, failed: 0, avg_percent: null }, jobs: [], statuses: [],
  })) as never)
  mock.method(recruitmentService, 'getAssessmentBlueprints', (async () => ({
    // once a test has been added the server lists it too (the screen reads the list again to open the paper editor on the new test)
    status: 1,
    data: [...(options.blueprints ?? [ONE, TWO]), ...(calls.saved.length > 0 && !calls.saved[0].id ? [test({ id: 99, title: 'Added', round_no: 3, kind: 'simple', pass_percent: 60, paper: null, paper_test_id: null })] : [])],
    test_types: { aptitude: 'Aptitude', domain_knowledge: 'Domain knowledge' },
    rounds_ready: options.roundsReady ?? true,
    max_tests: 8,
  })) as never)
  mock.method(recruitmentService, 'getInvitableApplications', (async () => ({ status: 1, data: [] })) as never)
  mock.method(recruitmentService, 'getAssessmentJobRoles', (async () => ({ status: 1, data: ROLES, total: ROLES.length })) as never)
  mock.method(recruitmentService, 'reorderAssessmentPlan', (async (...args: unknown[]) => { calls.reorder.push(args); return { status: 1, message: 'The tests were put in the new order.', data: {} } }) as never)
  mock.method(recruitmentService, 'pauseAssessmentBlueprint', (async (...args: unknown[]) => { calls.pause.push(args); return { status: 1, message: args[1] ? 'Paused. Nobody new will be sent this test.' : 'Resumed. This test can be sent again.', data: {} } }) as never)
  mock.method(recruitmentService, 'deleteAssessmentBlueprint', (async (id: number) => {
    calls.remove.push(id)
    return { status: 1, message: 'Candidates have already been sent this test, so it cannot be removed. It is paused instead: nobody new will be sent it.', data: { id, paused: true, removed: false } }
  }) as never)
  mock.method(recruitmentService, 'saveAssessmentBlueprint', (async (payload: Record<string, unknown>) => { calls.saved.push(payload); return { status: 1, message: 'Blueprint saved.', data: { id: 99 } } }) as never)
  mock.method(recruitmentService, 'getAssessmentPaper', (async (id: number) => { calls.paperOpened.push(id); return { status: 1, data: { blueprint_id: id, round_no: 3, kind: 'simple', total_marks: 20, rounds_ready: true, paper: null } } }) as never)
  mock.method(recruitmentService, 'copyAssessmentPlan', (async (...args: unknown[]) => { calls.copy.push(args); return { status: 1, message: 'Copied 2 tests to "Clerk", with 1 paper.', data: { blueprint_ids: [1, 2], jobrole_id: 102, papers_copied: 1, papers_to_write: 1 } } }) as never)

  await t.mount(t.k.h(CmCandidateAssessments, null))
  await waitFor(t.k, () => text(t).includes('Candidate assessments'), 'the screen', 200)
  await t.k.tick(300)
  await t.k.click(t.k.all('button').find((b) => b.textContent?.includes('Exam templates'))!)
  await t.k.tick(60)

  return { ...t, calls }
}

type Mounted = Awaited<ReturnType<typeof mountScreen>>

const text = (t: { k: { w: { document: Document } } }) => (t.k.w.document.body.textContent ?? '').replace(/\s+/g, ' ')
const button = (t: Mounted, label: string) => t.k.all('button').find((b) => b.getAttribute('aria-label') === label || b.textContent?.trim() === label) as HTMLButtonElement | undefined

async function typeInto(t: Mounted, input: HTMLElement, value: string) {
  await t.k.act(async () => {
    const setter = Object.getOwnPropertyDescriptor(t.k.w.HTMLInputElement.prototype, 'value')!.set!
    setter.call(input, value)
    input.dispatchEvent(new t.k.w.Event('input', { bubbles: true }))
  })
}

describe('a role\'s plan of tests', () => {
  it('is one card with the tests in order, each saying its pass mark, weight, link days, how it moves on and what its paper looks like', async () => {
    const t = await mountScreen()

    assert.equal(t.k.all('section[aria-label="Tests for Accountant"]').length, 1, 'one card for the role, not one per test')
    const say = text(t)
    assert.ok(say.includes('2 tests set up'))
    assert.ok(say.indexOf('Test 1 of 2') < say.indexOf('Test 2 of 2'))
    assert.ok(say.includes('Numerical reasoning'))
    assert.ok(say.includes('Simple test: you write the paper'))
    assert.ok(say.includes("Competency test: written from the role's competencies"))
    assert.ok(say.includes('60%') && say.includes('72.5%'))
    assert.ok(say.includes('Automatically') && say.includes('You decide'), 'the switch of each test')
    assert.ok(say.includes('4 questions, 20 marks. Published.'), 'a published simple paper')
    assert.ok(say.includes("Written from the role's competencies once, when the first candidate is sent this test."), 'a competency paper not written yet')
    assert.ok(say.includes('A clear pass starts the next test. Anything else waits for you. Nobody is rejected automatically.'))
    assert.ok(say.includes('Link works for') && say.includes('7 days') && say.includes('3 days'))
    assert.ok(!say.includes('One template per job role'), 'the one-template-per-role copy is gone on this server')
  })

  it('moves a test up or down with the order sent in full, and the first cannot go up nor the last down', async () => {
    const t = await mountScreen()

    assert.equal(button(t, 'Move Test 1 of 2 up')!.disabled, true)
    assert.equal(button(t, 'Move Test 2 of 2 down')!.disabled, true)

    await t.k.click(button(t, 'Move Test 1 of 2 down')!)
    await t.k.tick(60)

    assert.deepEqual(t.calls.reorder, [[101, [12, 11]]])
    assert.ok(text(t).includes('The tests were put in the new order.'))
  })

  it('locks the order once candidates were sent a test and says why', async () => {
    const t = await mountScreen({ blueprints: [{ ...ONE, sittings: 3, open_sittings: 1, paper: { ...PAPER, locked: true } }, TWO] })

    assert.ok(text(t).includes('Candidates have already been sent a test of this plan, so the order can no longer change.'))
    assert.equal(button(t, 'Move Test 1 of 2 down')!.disabled, true)
    assert.equal(button(t, 'Move Test 2 of 2 up')!.disabled, true)
    assert.ok(text(t).includes('Sent to 3 candidates.'))
    assert.ok(text(t).includes('Published and sent.'))
  })

  it('pauses and resumes a test from its card', async () => {
    const t = await mountScreen({ blueprints: [ONE, { ...TWO, is_active: false }] })

    assert.ok(text(t).includes('Paused'))
    await t.k.click(button(t, 'Pause Test 1 of 2')!)
    await t.k.tick(60)
    assert.deepEqual(t.calls.pause[0], [11, true])

    await t.k.click(button(t, 'Resume Test 2 of 2')!)
    await t.k.tick(60)
    assert.deepEqual(t.calls.pause[1], [12, false])
  })

  it('asks before removing, says PAUSE when candidates were sent the test, and shows the server\'s own sentence', async () => {
    const t = await mountScreen({ blueprints: [{ ...ONE, sittings: 2 }, TWO] })

    await t.k.click(button(t, 'Remove Test 1 of 2')!)
    await t.k.tick(60)
    assert.ok(text(t).includes('Pause Numerical reasoning?'))
    assert.ok(text(t).includes('Candidates have already been sent this test, so it cannot be removed.'))

    await t.k.click(t.k.withText('Pause test')!)
    await t.k.tick(80)
    assert.deepEqual(t.calls.remove, [11])
    assert.ok(text(t).includes('It is paused instead: nobody new will be sent it.'))
  })
})

describe('Add a test and Test details', () => {
  it('opens with the pass mark in percent and no marks field, sends the percent, and opens the paper editor for a simple test', async () => {
    const t = await mountScreen()

    await t.k.click(t.k.all('section[aria-label="Tests for Accountant"] button').find((b) => b.textContent?.includes('Add a test'))!)
    await t.k.tick(80)

    assert.ok(text(t).includes('Add a test · Test 3 of 3'))
    assert.ok(text(t).includes('Pass mark (%)'))
    assert.ok(!text(t).includes('Qualifies at'), 'the pass mark in marks is gone')
    assert.ok(text(t).includes('A clear pass starts the next test. Anything else waits for you. Nobody is rejected automatically.'))
    assert.ok(text(t).includes('A candidate needs 60% (12 of 20 marks).'))
    assert.ok(text(t).includes('After you save, the paper opens so you can write the questions, or paste them in.'))

    await t.k.click(t.k.withText('Add test')!)
    await t.k.tick(120)

    assert.equal(t.calls.saved.length, 1)
    const sent = t.calls.saved[0]
    assert.equal(sent.jobrole_id, 101)
    assert.equal(sent.kind, 'simple')
    assert.equal(sent.pass_percent, 60)
    assert.equal(sent.weight, 1)
    assert.equal(sent.auto_advance, true)
    assert.equal(sent.valid_days, 7)
    assert.equal('qualification_marks' in sent, false, 'the server works the marks out')
    assert.deepEqual(t.calls.paperOpened, [99], 'the paper editor opened on the new test')
  })

  it('says how many marks a pass mark is worth, and refuses a percent outside 1 to 100', async () => {
    const t = await mountScreen()
    await t.k.click(t.k.all('section[aria-label="Tests for Accountant"] button').find((b) => b.textContent?.includes('Add a test'))!)
    await t.k.tick(80)

    const percent = t.k.one('input[type="number"][max="100"][step="0.5"]') as HTMLInputElement
    const marks = t.k.all('input[type="number"]').find((i) => i.previousElementSibling?.textContent === 'Total marks') as HTMLInputElement | undefined
    assert.ok(percent)
    void marks

    await typeInto(t, percent, '72.5')
    assert.ok(text(t).includes('A candidate needs 72.5% (15 of 20 marks).'), 'the smallest whole number of marks that is at least the percent')

    await typeInto(t, percent, '0')
    assert.ok(text(t).includes('The pass mark is a percent from 1 to 100.'))
    assert.equal((t.k.withText('Add test') as HTMLButtonElement).disabled, true)
  })

  it('edits an existing test: the role is fixed, the type shows, and the save sends the percent', async () => {
    const t = await mountScreen()

    await t.k.click(button(t, 'Edit Test 2 of 2')!)
    await t.k.tick(80)

    assert.ok(text(t).includes('Test details'))
    assert.ok(text(t).includes('The role cannot be changed on an existing test.'))
    const radios = t.k.all('input[name="test-kind"]') as HTMLInputElement[]
    assert.deepEqual(radios.map((r) => r.checked), [false, true], 'Competency is chosen')

    await t.k.click(t.k.withText('Save changes')!)
    await t.k.tick(100)
    assert.equal(t.calls.saved[0].id, 12)
    assert.equal(t.calls.saved[0].pass_percent, 72.5)
    assert.equal(t.calls.saved[0].auto_advance, false)
    assert.equal(t.calls.saved[0].valid_days, 3)
  })
})

describe('the role picker and copying a plan', () => {
  it('keeps a role that has tests choosable and says how many it has set up', async () => {
    const t = await mountScreen()
    await t.k.click(t.k.withText('New test')!)
    await t.k.tick(80)

    await t.k.click(t.k.all('button').find((b) => b.getAttribute('role') === 'combobox' && b.getAttribute('aria-label') === 'Job role')!)
    await t.k.tick(30)

    const accountant = t.k.all('[role="option"]').find((o) => o.textContent?.startsWith('Accountant'))!
    assert.equal(accountant.getAttribute('aria-disabled'), null, 'choosable')
    assert.ok((accountant.textContent ?? '').includes('2 tests set up'))
    assert.ok(!(accountant.textContent ?? '').includes('Already has a template'))
  })

  it('lists only roles with no test of their own and says what was copied', async () => {
    const t = await mountScreen()

    await t.k.click(t.k.all('button').find((b) => b.textContent?.includes('Copy plan to another role'))!)
    await t.k.tick(80)

    assert.ok(text(t).includes('Copies every test of Accountant with its pass mark and its paper.'))
    assert.ok(text(t).includes('The papers are copied, not shared'))
    await t.k.click(t.k.all('button').find((b) => b.getAttribute('role') === 'combobox' && (b.textContent ?? '').includes('Choose a job role'))!)
    await t.k.tick(30)
    const options = t.k.all('[role="option"]').map((o) => (o.textContent ?? '').trim())
    assert.deepEqual(options, ['Clerk', 'Cashier'], 'Accountant (the source) is not offered, and nobody with tests of their own')

    // the app's own Select takes its choice on pointer down
    const clerk = t.k.all('[role="option"]').find((o) => o.textContent?.trim() === 'Clerk')!
    await t.k.act(async () => { clerk.dispatchEvent(new t.k.w.Event('pointerdown', { bubbles: true, cancelable: true })) })
    await t.k.tick(60)
    await t.k.click(t.k.withText('Copy plan')!)
    await t.k.tick(100)

    assert.deepEqual(t.calls.copy, [[11, 102]])
    assert.ok(text(t).includes('Copied 2 tests to "Clerk", with 1 paper.'))
  })
})

describe('an older server', () => {
  it('keeps the one-template-per-role screen and none of the plan', async () => {
    const t = await mountScreen({ roundsReady: false, blueprints: [{ ...ONE, round_no: undefined, kind: undefined, sittings: undefined }] })

    assert.ok(text(t).includes('One template per job role.'))
    assert.ok(t.k.withText('New template'))
    assert.equal(t.k.all('section[aria-label^="Tests for"]').length, 0)
    assert.ok(!text(t).includes('Add a test'))
  })
})
