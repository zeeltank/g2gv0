/**
 * The paper editor of a test (Recruitment > Candidate assessments > a test > Paper), against a fake back end (Talent interviewer programme, wave 2, 26 Dec 2026, slice S3).
 *
 * Pinned:
 *   - a simple test's paper is typed as multiple-choice rows with marks, a running total against the test's ("20 of 20 marks"), and a question's problem is said beside it, numbered as the server
 *     numbers it;
 *   - Save draft sends the options trimmed and the correct answer as its text with the marks; Publish needs the marks to add up, saves what is on the screen first, and says it plainly otherwise;
 *   - "Paste questions" previews what it found row by row (a row it could not read is shown with its reason, never dropped) and adds only the good rows when told to;
 *   - a paper candidates have already sat says that saving makes a new version;
 *   - a competency test's paper is read-only (with the answer marked) and "Generate paper" writes it, once, on request;
 *   - a paper that cannot be loaded says so with Try again.
 */
/* eslint-disable @typescript-eslint/no-require-imports -- the code under test comes in through `require`, like lib/talent/finish-r2-assessment-screen.test.tsx */
import assert from 'node:assert/strict'
import { afterEach, describe, it, mock } from 'node:test'
import { cleanup, harness } from '../screen-access/harness'

afterEach(async () => {
  mock.restoreAll()
  await cleanup()
})

const SIMPLE = { id: 11, jobrole_id: 101, jobrole: 'Accountant', title: 'Numerical reasoning', kind: 'simple', total_marks: 20, round_no: 1, test_types: ['aptitude'], question_count: 4, qualification_marks: 12, time_limit_minutes: 30, is_active: true }
const COMPETENCY = { ...SIMPLE, id: 12, kind: 'competency', round_no: 2, title: 'Competency check' }

const paperOf = (extra: Record<string, unknown> = {}) => ({
  test_id: 5, title: 'Numerical reasoning', instructions: null, status: 'draft', published: false, written_by: 'person', question_count: 2, total_marks: 10, test_total_marks: 20, marks_match: false, locked: false,
  questions: [
    { id: 1, format: 'mcq', question_text: 'What is 2 + 2?', options: ['3', '4'], correct_option: '4', max_score: 5 },
    { id: 2, format: 'mcq', question_text: 'What is 3 + 3?', options: ['5', '6'], correct_option: '6', max_score: 5 },
  ],
  ...extra,
})

interface Options {
  blueprint?: Record<string, unknown>
  paper?: Record<string, unknown> | null
  loadFails?: boolean
}

async function mountEditor(options: Options = {}) {
  const t = await harness({ pathname: '/module/talent-management/recruitment' })
  const { recruitmentService } = require('../../services/talent/recruitment') as typeof import('../../services/talent/recruitment')
  const { AssessmentPaperEditor } = require('../../components/domain/talent/recruitment/assessment-paper-editor') as typeof import('../../components/domain/talent/recruitment/assessment-paper-editor')

  const calls = { saves: [] as unknown[][], publishes: [] as number[], generates: [] as number[], changed: 0, order: [] as string[], loads: 0 }
  const blueprint = (options.blueprint ?? SIMPLE) as never
  let saved: Record<string, unknown> | null = options.paper === undefined ? paperOf() : options.paper

  mock.method(recruitmentService, 'getAssessmentPaper', (async (id: number) => {
    calls.loads++
    if (options.loadFails && calls.loads === 1) throw new Error('The paper could not be loaded.')
    return { status: 1, data: { blueprint_id: id, round_no: 1, kind: 'simple', total_marks: 20, rounds_ready: true, paper: saved } }
  }) as never)
  mock.method(recruitmentService, 'saveAssessmentPaper', (async (...args: unknown[]) => {
    calls.saves.push(args)
    calls.order.push('save')
    const payload = args[1] as { questions: Array<{ question_text: string; options: string[]; correct_option: string; max_score: number }> }
    const total = payload.questions.reduce((sum, q) => sum + q.max_score, 0)
    saved = paperOf({ question_count: payload.questions.length, total_marks: total, marks_match: total === 20, questions: payload.questions.map((q, i) => ({ id: i + 1, format: 'mcq', ...q })) })
    return { status: 1, message: 'Saved as a draft. Publish it when it is ready.', data: { paper: saved, copied: false } }
  }) as never)
  mock.method(recruitmentService, 'publishAssessmentPaper', (async (id: number) => {
    calls.publishes.push(id)
    calls.order.push('publish')
    saved = { ...(saved as Record<string, unknown>), status: 'published', published: true }
    return { status: 1, message: 'Published. Every candidate of this test now sits this paper.', data: { paper: saved, published: true } }
  }) as never)
  mock.method(recruitmentService, 'generateAssessmentPaper', (async (id: number) => {
    calls.generates.push(id)
    saved = paperOf({ status: 'published', published: true, written_by: 'model', marks_match: true, total_marks: 20, question_count: 1, questions: [{ id: 9, format: 'mcq', question_text: 'About ledgers', options: ['A', 'B'], correct_option: 'B', max_score: 20, about: { item: 'Posting journal entries', competency: 'General Ledger', required_level: 4 } }] })
    return { status: 1, message: 'The paper was written. Review it: every candidate of this test will sit it.', data: { paper: saved, generated: true } }
  }) as never)

  await t.mount(t.k.h(AssessmentPaperEditor, { blueprint, onClose: () => undefined, onChanged: () => { calls.changed++ } }))
  await t.k.tick(120)

  return { ...t, calls }
}

type Mounted = Awaited<ReturnType<typeof mountEditor>>

const text = (t: { k: { w: { document: Document } } }) => (t.k.w.document.body.textContent ?? '').replace(/\s+/g, ' ')
const button = (t: Mounted, label: string) => t.k.all('button').find((b) => b.getAttribute('aria-label') === label || b.textContent?.trim() === label) as HTMLButtonElement | undefined

async function typeInto(t: Mounted, element: Element, value: string) {
  await t.k.act(async () => {
    const setter = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(element), 'value')!.set!
    setter.call(element, value)
    element.dispatchEvent(new t.k.w.Event('input', { bubbles: true }))
  })
}

describe('writing a simple test\'s paper', () => {
  it('loads the saved paper into rows with the answer chosen and the marks added up against the test\'s total', async () => {
    const t = await mountEditor()

    assert.equal(t.k.all('textarea[aria-label^="Question "]').length, 2)
    assert.equal((t.k.one('textarea[aria-label="Question 1"]') as HTMLTextAreaElement).value, 'What is 2 + 2?')
    const radios = t.k.all('input[type="radio"][name="correct-0"]') as HTMLInputElement[]
    assert.deepEqual(radios.map((r) => r.checked), [false, true], 'the second option is the correct answer')
    assert.ok(text(t).includes('2 questions · 10 of 20 marks'))
    assert.ok(text(t).includes('The questions add up to 10 marks but this test is out of 20.'), 'said before publishing is tried')
    assert.equal(button(t, 'Publish')!.disabled, true)
    assert.ok(text(t).includes('Draft'))
  })

  it('says what is wrong with a question, numbered as the server numbers it, and does not let a draft with a problem be saved', async () => {
    const t = await mountEditor({ paper: null })

    assert.ok(text(t).includes('1 question · 1 of 20 marks'), 'a blank paper starts with one empty question')
    assert.ok(text(t).includes('Question 1: write the question text.'))
    assert.equal(button(t, 'Save draft')!.disabled, true)

    await typeInto(t, t.k.one('textarea[aria-label="Question 1"]')!, 'Which is a prime number?')
    await typeInto(t, t.k.one('input[aria-label="Option 1 of question 1"]')!, '4')
    await typeInto(t, t.k.one('input[aria-label="Option 2 of question 1"]')!, '7')
    assert.ok(text(t).includes('Question 1: mark one answer option as the correct answer.'))

    await t.k.click(t.k.one('input[aria-label="Option 2 of question 1 is the correct answer"]')!)
    await t.k.tick(20)
    assert.ok(!text(t).includes('Question 1:'), 'the problem is gone')
    assert.equal(button(t, 'Save draft')!.disabled, false)
  })

  it('saves the draft with the options trimmed, the correct answer as its text and the marks, then says so', async () => {
    const t = await mountEditor({ paper: null })
    await typeInto(t, t.k.one('textarea[aria-label="Question 1"]')!, ' Which is a prime number? ')
    await typeInto(t, t.k.one('input[aria-label="Option 1 of question 1"]')!, ' 4 ')
    await typeInto(t, t.k.one('input[aria-label="Option 2 of question 1"]')!, '7')
    await t.k.click(t.k.one('input[aria-label="Option 2 of question 1 is the correct answer"]')!)
    await typeInto(t, t.k.one('input[aria-label="Marks of question 1"]')!, '5')

    await t.k.click(button(t, 'Save draft')!)
    await t.k.tick(60)

    assert.deepEqual(t.calls.saves[0], [11, { title: 'Numerical reasoning', questions: [{ question_text: 'Which is a prime number?', options: ['4', '7'], correct_option: '7', max_score: 5 }] }])
    assert.ok(text(t).includes('Saved as a draft. Publish it when it is ready.'))
    assert.equal(t.calls.changed, 1, 'the plan behind the dialog is told')
  })

  it('publishes only when the marks add up, saving what is on the screen first', async () => {
    const t = await mountEditor()

    await typeInto(t, t.k.one('input[aria-label="Marks of question 1"]')!, '10')
    await typeInto(t, t.k.one('input[aria-label="Marks of question 2"]')!, '10')
    assert.ok(text(t).includes('2 questions · 20 of 20 marks'))
    assert.ok(!text(t).includes('The questions add up to'))
    assert.equal(button(t, 'Publish')!.disabled, false)

    await t.k.click(button(t, 'Publish')!)
    await t.k.tick(100)

    assert.deepEqual(t.calls.order, ['save', 'publish'], 'what is on the screen is what is published')
    assert.deepEqual(t.calls.publishes, [11])
    assert.ok(text(t).includes('Published. Every candidate of this test now sits this paper.'))
  })

  it('adds and removes questions and options, never below two options and never the only question', async () => {
    const t = await mountEditor()

    await t.k.click(button(t, 'Add a question')!)
    await t.k.tick(20)
    assert.equal(t.k.all('textarea[aria-label^="Question "]').length, 3)
    assert.equal(button(t, 'Remove option 1 of question 1')!.disabled, true, 'a question keeps its two options')

    await t.k.click(t.k.all('button').find((b) => b.textContent?.includes('Add an option'))!)
    await t.k.tick(20)
    assert.equal(button(t, 'Remove option 1 of question 1')!.disabled, false)

    await t.k.click(button(t, 'Remove question 3')!)
    await t.k.click(button(t, 'Remove question 2')!)
    await t.k.tick(20)
    assert.equal(button(t, 'Remove question 1')!.disabled, true, 'the only question stays')
  })
})

describe('Paste questions', () => {
  const BLOCK = '1. What is 2 + 2?\na) 3\nb) 4 *\n\n2. Pick one\na) Only option *\n\n3. Which is bigger?\na) 9\nb) 10\nAnswer: B\nMarks: 4\n'

  it('previews every row it found with its problem, and adds only the good rows', async () => {
    const t = await mountEditor({ paper: null })

    await t.k.click(button(t, 'Paste questions')!)
    await t.k.tick(20)
    await typeInto(t, t.k.one('textarea:not([aria-label])')!, BLOCK)
    await t.k.tick(20)

    assert.ok(text(t).includes('Found 3 questions, 1 to fix'))
    assert.ok(text(t).includes('Question 2: give at least 2 answer options.'), 'a row it could not use is shown with the reason')
    assert.ok(text(t).includes('Which is bigger?'))
    assert.equal(t.k.all('textarea[aria-label^="Question "]').length, 1, 'nothing is added until the person says so')

    await t.k.click(t.k.all('button').find((b) => b.textContent?.trim() === 'Add 2 questions')!)
    await t.k.tick(30)

    const questions = t.k.all('textarea[aria-label^="Question "]') as HTMLTextAreaElement[]
    assert.deepEqual(questions.map((q) => q.value), ['What is 2 + 2?', 'Which is bigger?'], 'the empty first question made way for the pasted ones')
    assert.equal((t.k.one('input[aria-label="Marks of question 2"]') as HTMLInputElement).value, '4')
    assert.ok(text(t).includes('2 questions · 5 of 20 marks'))
  })
})

describe('a paper candidates have sat, a competency paper, and a failure', () => {
  it('says that saving makes a new version when the paper was already sent', async () => {
    const t = await mountEditor({ paper: paperOf({ locked: true, published: true, status: 'published' }) })

    assert.ok(text(t).includes('Candidates have already been sent this paper, so it is never changed. Saving makes a new version; until you publish it nobody new can be sent this test.'))
  })

  it('reads a competency paper with the answer marked and writes one on request, never offering hand-editing', async () => {
    const t = await mountEditor({ blueprint: COMPETENCY, paper: null })

    assert.ok(text(t).includes('No paper has been written yet.'))
    assert.equal(t.k.all('textarea').length, 0, 'no hand-editing of a generated paper')
    assert.equal(button(t, 'Publish'), undefined)

    await t.k.click(button(t, 'Generate paper')!)
    await t.k.tick(100)

    assert.deepEqual(t.calls.generates, [12])
    assert.ok(text(t).includes('The paper was written. Review it: every candidate of this test will sit it.'))
    assert.ok(text(t).includes('About ledgers'))
    assert.ok(text(t).includes('About Posting journal entries (General Ledger)'))
    assert.ok(text(t).includes('B (correct)'))
  })

  it('says a paper could not be loaded and tries again', async () => {
    const t = await mountEditor({ loadFails: true })

    assert.ok(text(t).includes('The paper could not be loaded.'))
    await t.k.click(button(t, 'Try again')!)
    await t.k.tick(120)

    assert.ok(!text(t).includes('The paper could not be loaded.'))
    assert.equal(t.k.all('textarea[aria-label^="Question "]').length, 2)
  })
})
