/**
 * The candidate's own page (`/assessment/{token}`), against a fake API (Talent interviewer programme, wave 2, 26 Dec 2026, slice S3). No account, no login.
 *
 * Pinned:
 *   - the header says which test of the plan this is ("Test 2 of 3 · Numerical reasoning") when the server says so, and says nothing about a plan when it does not (a test sent before tests were
 *     numbered, or an older server);
 *   - the questions are in the order the server sent them (the sitting's own order: the paper is the same for every candidate, the order is not);
 *   - a multiple-choice pick saved earlier is restored when the link is reopened, and picking saves at once with the option sent in the right field;
 *   - the short notice says what the answers are used for and how to have them corrected or deleted;
 *   - nothing of the pass mark, the weight or the answer key is on the page;
 *   - a link that cannot be opened prints the server's own sentence.
 */
/* eslint-disable @typescript-eslint/no-require-imports -- the code under test comes in through `require`, like lib/talent/finish-r2-assessment-screen.test.tsx */
import assert from 'node:assert/strict'
import { Suspense } from 'react'
import { afterEach, describe, it, mock } from 'node:test'
import { cleanup, harness, waitFor } from '../screen-access/harness'

afterEach(async () => {
  mock.restoreAll()
  await cleanup()
})

const TOKEN = 'a'.repeat(64)

const question = (id: number, answer: string | null = null) => ({ id, format: 'mcq', question: `Question number ${id}`, options: ['Right', 'Wrong'], max_score: 5, answer })

const paper = (extra: Record<string, unknown> = {}) => ({
  organisation: 'Acme Learning', candidate_name: 'Meera', title: 'Numerical reasoning', instructions: 'Answer every question.', time_limit_minutes: 30, expires_at: '2026-12-30 10:00:00', total_marks: 20,
  round: { no: 2, total: 3, name: 'Numerical reasoning' },
  // the sitting's own order: 4, 3, 2, 1
  questions: [question(4), question(3, 'Wrong'), question(2), question(1)],
  ...extra,
})

async function mountPage(options: { data?: Record<string, unknown>; refuse?: string } = {}) {
  const t = await harness({ pathname: `/assessment/${TOKEN}` })
  const { assessmentApi, CareersError } = require('../../lib/careers-api') as typeof import('../../lib/careers-api')
  const Page = (require('../../app/assessment/[token]/page') as { default: React.ComponentType<{ params: Promise<{ token: string }> }> }).default

  const calls = { saves: [] as unknown[][], submits: 0 }
  mock.method(assessmentApi, 'show', (async () => {
    if (options.refuse) throw new CareersError(options.refuse, 410)
    return options.data ?? paper()
  }) as never)
  mock.method(assessmentApi, 'saveAnswer', (async (...args: unknown[]) => { calls.saves.push(args); return { status: 1, message: 'Saved.' } }) as never)
  mock.method(assessmentApi, 'submit', (async () => { calls.submits++; return { status: 1, message: 'Your answers have been submitted. The hiring team will be in touch.' } }) as never)

  await t.mount(t.k.h(Suspense, { fallback: null }, t.k.h(Page, { params: Promise.resolve({ token: TOKEN }) })))
  await waitFor(t.k, () => text(t).includes('Meera') || text(t).includes('cannot be opened'), 'the page', 100)
  await t.k.tick(40)

  return { ...t, calls }
}

type Mounted = Awaited<ReturnType<typeof mountPage>>

const text = (t: { k: { w: { document: Document } } }) => (t.k.w.document.body.textContent ?? '').replace(/\s+/g, ' ')

describe('the candidate\'s page of a test in a plan', () => {
  it('says which test it is, shows the questions in the sitting\'s order, restores the saved pick and prints the notice', async () => {
    const t = await mountPage()

    assert.equal(t.k.one('[data-testid="test-place"]')?.textContent, 'Test 2 of 3 · Numerical reasoning')
    assert.ok(text(t).includes('Meera, here is your assessment'))
    assert.ok(text(t).includes('20 marks in total · about 30 minutes'))

    // the order the questions are drawn in is the order they are found in the page text
    const body = text(t)
    const drawn = [1, 2, 3, 4].sort((a, b) => body.indexOf(`Question number ${a}`) - body.indexOf(`Question number ${b}`))
    assert.deepEqual(drawn, [4, 3, 2, 1], 'in the order the server sent them (the sitting\'s own order)')

    const checked = (t.k.all('input[type="radio"]') as HTMLInputElement[]).filter((r) => r.checked).map((r) => r.value)
    assert.deepEqual(checked, ['Wrong'], 'the pick saved on question 3 is restored')

    assert.equal(t.k.one('[data-testid="answers-notice"]')?.textContent, 'Your answers are used only to assess your application. Ask the hiring team to correct or delete them.')
    for (const secret of ['pass_percent', 'correct_option', 'weight', 'qualified']) assert.ok(!(t.k.w.document.body.innerHTML).includes(secret), secret + ' is not on the page')
  })

  it('saves a pick at once, in the right field, and submits with the final-answer words', async () => {
    const t = await mountPage()

    const right = (t.k.all('input[type="radio"]') as HTMLInputElement[]).find((r) => r.value === 'Right' && !r.checked)!
    await t.k.click(right)
    await t.k.tick(60)

    assert.deepEqual(t.calls.saves[0].slice(1, 3), [4, { answer: undefined, selected_option: 'Right' }])

    await t.k.click(t.k.withText('Submit assessment')!)
    await t.k.tick(100)
    assert.equal(t.calls.submits, 1)
    assert.ok(text(t).includes('Your answers have been submitted. The hiring team will be in touch.'))
    assert.ok(text(t).includes('The link will not open again.'))
  })
})

describe('a test that is not part of a plan, and a link that cannot be opened', () => {
  it('says nothing about a plan when the server does not name one, and still prints the notice', async () => {
    const t = await mountPage({ data: paper({ round: null }) })

    assert.equal(t.k.one('[data-testid="test-place"]'), null)
    assert.equal(t.k.one('[data-testid="answers-notice"]') !== null, true)
    assert.ok(text(t).includes('Meera, here is your assessment'))

    // an older server that sends no `round` at all
    const { round: _unused, ...withoutRound } = paper()
    void _unused
    const old = await mountPage({ data: withoutRound })
    assert.equal(old.k.one('[data-testid="test-place"]'), null)
  })

  it('prints the server\'s own sentence for a link that cannot be opened and nothing else', async () => {
    const t = await mountPage({ refuse: 'This assessment link has already been used.' })

    assert.ok(text(t).includes('This link cannot be opened'))
    assert.ok(text(t).includes('This assessment link has already been used.'))
    assert.equal(t.k.one('[data-testid="answers-notice"]'), null)
  })
})
