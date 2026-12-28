/**
 * HR'S SIDE OF THE SERVER'S CLOCK (Talent interviewer programme, wave 4, slice S7b, 28 Dec 2026): the time and the hints in the candidate's report, "Give more time", and the one change to the
 * assessment block that goes with them (P1: no "Send the next test" after the last test).
 *
 * The real report section, block, dialog and Results screen in a fake browser, with only the server's answers replaced.
 *
 * Pinned:
 *   - THE REPORT SHOWS THE TIME and the hints: "Time taken 14 min of 20", "Over by 2 min" in the warning colour (never red) when it ran over, "Left the page 3 times · Pasted 2 times" only for a
 *     count above 0 and always followed by "A hint, not proof: nothing is failed because of it.", "Handed in after the time ran out." for the flag `timed_out`, and a line when HR gave
 *     more time; a server that sends none of the keys gets none of it (nothing is drawn, not even an empty box);
 *   - "GIVE MORE TIME": minutes from 5 to 240, starting at 15; the reason is REQUIRED (the dialog says so beside its box and does not send without one); the server's own sentence for each of its
 *     refusals is shown word for word and the list is read again; the call carries the sitting, the minutes and the trimmed reason; on success the screen says what happened with the new end time
 *     and reads the list again; focus goes back to the button that opened it;
 *   - THE ROW ITEM is on a row only when the server says `can_extend`, and there is exactly one;
 *   - P1: after the LAST test of the plan, passed, the block offers no invite and says "All tests of this plan are done. To sit a test again, use Retake in Results."; before the last test, and when
 *     the number of tests is not known (an older server, no report), it is what it always was.
 */
/* eslint-disable @typescript-eslint/no-require-imports -- the code under test comes in through `require`, like lib/talent/candidate-report.test.tsx */
import assert from 'node:assert/strict'
import { afterEach, describe, it, mock } from 'node:test'
import { cleanup, harness, waitFor } from '../screen-access/harness'
import type { Call, Reply } from '../screen-access/fake-server'
import { textOf, typeInto } from '../fields/dom-helpers'
import { ApiError } from '../../services/core/api-client'
import {
  durationText,
  endTimeText,
  EXTENDED_LINE,
  HINT_NOTE,
  hintsLine,
  overText,
  roundTimeNotes,
  TIMED_OUT_LINE,
  timeTakenLine,
} from '../../components/domain/talent/recruitment/assessment-time-format'
import { checkMinutes, checkReason, EXTEND_EXPLAINER } from '../../components/domain/talent/recruitment/assessment-extend-time-dialog'

afterEach(async () => {
  mock.restoreAll()
  await cleanup()
})

// ── the words, on their own ───────────────────────────────────────────────────────────────────────────────────────────────────

describe('the words of the time and the hints', () => {
  it('says a time in minutes, and hours when it is long', () => {
    assert.equal(durationText(10), 'under 1 min')
    assert.equal(durationText(29), 'under 1 min')
    assert.equal(durationText(30), '1 min')
    assert.equal(durationText(840), '14 min')
    assert.equal(durationText(3540), '59 min')
    assert.equal(durationText(3600), '1 h')
    assert.equal(durationText(3900), '1 h 5 min')
    assert.equal(overText(20), 'Over by less than a minute')
    assert.equal(overText(120), 'Over by 2 min')
  })

  it('"Time taken 14 min of 20" when the limit is known, and without "of" when it is not (it is never guessed)', () => {
    assert.deepEqual(timeTakenLine({ time_taken_s: 840, overtime_s: 0, time_limit_minutes: 20 }), { taken: 'Time taken 14 min of 20', over: null })
    assert.deepEqual(timeTakenLine({ time_taken_s: 840, overtime_s: 0 }), { taken: 'Time taken 14 min', over: null }, 'inside its time, on a server that does not send the limit: no "of N"')
    assert.deepEqual(timeTakenLine({ time_taken_s: 840, overtime_s: null }), { taken: 'Time taken 14 min', over: null }, 'an untimed test')
  })

  it('works the time allowed out from the time taken and the overtime when the test ran over (the overtime is measured from the deadline, so an extension is in it)', () => {
    assert.deepEqual(timeTakenLine({ time_taken_s: 1320, overtime_s: 120 }), { taken: 'Time taken 22 min of 20', over: 'Over by 2 min' })
    assert.deepEqual(timeTakenLine({ time_taken_s: 1320, overtime_s: 120, time_limit_minutes: 20 }), { taken: 'Time taken 22 min of 20', over: 'Over by 2 min' })
    // no sensible allowed time can be worked out (the overtime is nearly the whole time): no "of N"
    assert.deepEqual(timeTakenLine({ time_taken_s: 100, overtime_s: 90 }), { taken: 'Time taken 2 min', over: 'Over by 2 min' })
  })

  it('has nothing to say when the server did not say how long the test took', () => {
    assert.equal(timeTakenLine({}), null)
    assert.equal(timeTakenLine({ time_taken_s: null, overtime_s: null }), null)
    assert.equal(timeTakenLine({ time_taken_s: -5 }), null)
    assert.equal(roundTimeNotes({}), null)
    assert.equal(roundTimeNotes({ flags: ['awaiting_marks', 'no_pass_mark'], integrity: { left_page: 0, pasted: 0 } }), null, 'a flag of another kind is not a time')
  })

  it('"Left the page 3 times · Pasted 2 times": only a count above zero, in the singular for one', () => {
    assert.equal(hintsLine({ integrity: { left_page: 3, pasted: 2 } }), 'Left the page 3 times · Pasted 2 times')
    assert.equal(hintsLine({ integrity: { left_page: 1, pasted: 0 } }), 'Left the page 1 time')
    assert.equal(hintsLine({ integrity: { left_page: 0, pasted: 1 } }), 'Pasted 1 time')
    assert.equal(hintsLine({ integrity: { left_page: 0, pasted: 0 } }), null)
    assert.equal(hintsLine({}), null)
  })

  it('writes the end time in the reader\'s own way, and says nothing for a time that cannot be read', () => {
    assert.match(endTimeText('2026-12-28T12:45:00Z', 'UTC') ?? '', /^28 Dec,? 12:45\s?[ap]m$/i)
    assert.equal(endTimeText(null), null)
    assert.equal(endTimeText('not a time'), null)
  })

  it('checks the minutes and the reason with the server\'s own sentences', () => {
    assert.equal(checkMinutes('15'), null)
    assert.equal(checkMinutes('5'), null)
    assert.equal(checkMinutes('240'), null)
    assert.equal(checkMinutes(''), 'Say how many minutes to give.')
    assert.equal(checkMinutes('4'), 'Give at least 5 minutes.')
    assert.equal(checkMinutes('241'), 'Give at most 240 minutes at a time.')
    assert.equal(checkMinutes('12.5'), 'Give a whole number of minutes, from 5 to 240.')
    assert.equal(checkMinutes('-10'), 'Give a whole number of minutes, from 5 to 240.')
    assert.equal(checkReason('Power cut at the centre'), null)
    assert.equal(checkReason(''), 'Say why more time is being given.')
    assert.equal(checkReason('   '), 'Say why more time is being given.')
    assert.equal(checkReason('x'.repeat(200)), null)
    assert.equal(checkReason('x'.repeat(201)), 'Keep the reason to 200 characters.')
  })
})

// ── the report ────────────────────────────────────────────────────────────────────────────────────────────────────────────────

const APPLICATION = 5

const round = (extra: Record<string, unknown> = {}) => ({
  round_no: 1, name: 'Accountant exam', kind: 'simple', state: 'graded', band: 'strong', competencies: [], probes: [], sitting_id: 11, attempt_no: 1,
  score: 16, max_score: 20, percent: 80, pass_percent: 50, margin: 30, qualified: true, qualification_marks: 10, fit_percent: null, invited_at: '2026-12-20 10:00:00', submitted_at: '2026-12-22 10:00:00',
  graded_at: '2026-12-22 10:05:00', awaiting: 0, flags: [], ...extra,
})

const reportOf = (rounds: unknown[], total = rounds.length) => ({
  pack_version: 1, audience: 'hr', generated_at: '2026-12-28T10:00:00+00:00',
  application: { id: APPLICATION, name: 'Meera K Shah', job_title: 'Accountant', department: 'Finance', applied_on: '2026-12-10', stage: 'Assessment', status: 'Assessment', stage_key: 'assessment' },
  resume: { has_file: true },
  assessment: { rounds_total: total, complete: false, rounds },
  verdict: { value: null, label: 'No decision yet', reason: null, source: null, by: null, at: null, needs_decision: false, why: [] },
  interviews: [],
})

const resultOf = (extra: Record<string, unknown> = {}) => ({
  id: 11, status: 'graded', title: 'Accountant exam', score: 16, max_score: 20, percent: 80, qualification_marks: 10, qualified: true, invited_at: '2026-12-20 10:00:00', submitted_at: '2026-12-22 10:00:00',
  graded_at: '2026-12-22 10:05:00', expires_at: null, link_used: true, answers: [], round_no: 2, attempt_no: 1, pass_percent: 50, ...extra,
})

interface Options {
  /** The report the fake back end answers with. */
  report?: Record<string, unknown>
  /** Answers the report with a status of its own instead (404, 409, 403, 500). */
  reportStatus?: number
  /** The assessment result of the card below the report. */
  result?: Record<string, unknown> | null
  roundNo?: number
}

async function mountBlock(options: Options = {}) {
  const delegate = (call: Call): Reply | null => {
    if (call.method === 'GET' && call.path.endsWith(`/talent/applications/${APPLICATION}/report`)) {
      if (options.reportStatus) return { status: options.reportStatus, body: { status: 0, message: 'Not available', data: null } }
      return { status: 200, body: { status: 1, data: options.report ?? reportOf([round()]) } }
    }
    if (call.method === 'GET' && call.path.endsWith(`/talent/applications/${APPLICATION}/assessment`)) return { status: 200, body: { status: 1, data: options.result === undefined ? null : options.result } }
    return null
  }

  const t = await harness({ pathname: '/module/talent-management/recruitment', delegate })
  const { CandidateAssessmentBlock } = require('../../components/domain/talent/recruitment/candidate-assessment-block') as typeof import('../../components/domain/talent/recruitment/candidate-assessment-block')

  await t.mount(t.k.h(CandidateAssessmentBlock, { applicationId: APPLICATION, candidateStage: 'Assessment', roundNo: options.roundNo }))
  await t.k.tick(40)
  await waitFor(t.k, () => !textOf(t.k.w.document.body).includes('Loading'), 'the block', 100)
  await t.k.tick(40)

  return t
}

type Block = Awaited<ReturnType<typeof mountBlock>>

const bodyText = (t: Block) => textOf(t.k.w.document.body)
const notesOf = (t: Block, at = 0) => t.k.all('[data-testid="report-round"]')[at]?.querySelector('[data-testid="round-time-notes"]') ?? null

describe('the report shows the time and the hints of each test', () => {
  it('says "Time taken 14 min of 20" and the counts, and always says that they are a hint and nothing more', async () => {
    const t = await mountBlock({ report: reportOf([round({ time_taken_s: 840, overtime_s: 0, time_limit_minutes: 20, integrity: { left_page: 3, pasted: 2 }, flags: ['left_page', 'pasted'] })]) })
    const notes = notesOf(t)!

    assert.ok(notes, 'the notes are drawn')
    assert.equal(textOf(notes.querySelector('[data-testid="round-time-taken"]')), 'Time taken 14 min of 20')
    assert.equal(textOf(notes.querySelector('[data-testid="round-hints"]')), 'Left the page 3 times · Pasted 2 times')
    assert.equal(textOf(notes.querySelector('[data-testid="round-hint-note"]')), 'A hint, not proof: nothing is failed because of it.')
    assert.equal(HINT_NOTE, 'A hint, not proof: nothing is failed because of it.')
    assert.equal(notes.querySelector('[data-testid="round-over"]'), null, 'it did not run over')
    assert.equal(notes.querySelector('[data-testid="round-timed-out"]'), null)
  })

  it('says "Over by 2 min" in the warning colour when the test ran over, and never in red', async () => {
    const t = await mountBlock({ report: reportOf([round({ time_taken_s: 1320, overtime_s: 120, integrity: { left_page: 0, pasted: 0 }, flags: [] })]) })
    const notes = notesOf(t)!

    assert.equal(textOf(notes.querySelector('[data-testid="round-time-taken"]')), 'Time taken 22 min of 20 · Over by 2 min')
    const over = notes.querySelector('[data-testid="round-over"]')!
    assert.equal(textOf(over), 'Over by 2 min')
    assert.ok((over.getAttribute('class') ?? '').includes('text-warning'), 'the warning colour')
    assert.ok(!/destructive|red-/.test(notes.innerHTML), 'never red: these are hints')
  })

  it('shows a count only when it is above zero, and no hint line at all when there is none', async () => {
    const one = await mountBlock({ report: reportOf([round({ time_taken_s: 600, integrity: { left_page: 1, pasted: 0 }, flags: ['left_page'] })]) })
    assert.equal(textOf(notesOf(one)!.querySelector('[data-testid="round-hints"]')), 'Left the page 1 time')
    assert.ok(!bodyText(one).includes('Pasted'))
    await one.k.unmount()

    const none = await mountBlock({ report: reportOf([round({ time_taken_s: 600, integrity: { left_page: 0, pasted: 0 }, flags: [] })]) })
    const notes = notesOf(none)!
    assert.equal(textOf(notes.querySelector('[data-testid="round-time-taken"]')), 'Time taken 10 min')
    assert.equal(notes.querySelector('[data-testid="round-hints"]'), null)
    assert.ok(!bodyText(none).includes('A hint, not proof'), 'and so no sentence about hints either')
  })

  it('says a test was "Handed in after the time ran out." for the flag timed_out, and when HR gave more time', async () => {
    const t = await mountBlock({ report: reportOf([round({ time_taken_s: 1500, overtime_s: 300, integrity: { left_page: 0, pasted: 0 }, flags: ['timed_out', 'time_extended'] })]) })
    const notes = notesOf(t)!

    // the flag also covers a candidate who handed in LATE by hand, so "closed automatically" (the brief's words) would not always be true
    assert.equal(textOf(notes.querySelector('[data-testid="round-timed-out"]')), 'Handed in after the time ran out.')
    assert.equal(TIMED_OUT_LINE, 'Handed in after the time ran out.')
    assert.equal(textOf(notes.querySelector('[data-testid="round-extended"]')), 'The hiring team gave this candidate more time.')
    assert.equal(EXTENDED_LINE, 'The hiring team gave this candidate more time.')
    assert.ok(!/destructive|red-/.test(notes.innerHTML))
  })

  it('draws it on each test of the report on its own', async () => {
    const t = await mountBlock({
      report: reportOf([
        round({ round_no: 1, time_taken_s: 840, integrity: { left_page: 2, pasted: 0 }, flags: ['left_page'] }),
        round({ round_no: 2, name: 'Aptitude paper', time_taken_s: 1200, integrity: { left_page: 0, pasted: 4 }, flags: ['pasted'] }),
      ]),
    })

    assert.equal(t.k.all('[data-testid="round-time-notes"]').length, 2)
    assert.ok(textOf(notesOf(t, 0)).includes('Left the page 2 times') && !textOf(notesOf(t, 0)).includes('Pasted'))
    assert.ok(textOf(notesOf(t, 1)).includes('Pasted 4 times') && !textOf(notesOf(t, 1)).includes('Left the page'))
  })

  it('draws NOTHING for a server that has none of the keys: not the lines, not an empty box', async () => {
    const t = await mountBlock({ report: reportOf([round(), round({ round_no: 2, name: 'Aptitude paper', flags: ['awaiting_marks'] })]) })

    assert.equal(t.k.all('[data-testid="report-round"]').length, 2)
    assert.equal(t.k.all('[data-testid="round-time-notes"]').length, 0)
    for (const word of ['Time taken', 'Left the page', 'Pasted', 'A hint, not proof', 'Closed automatically']) assert.ok(!bodyText(t).includes(word), word)
  })
})

// ── P1 ────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────

describe('after the last test of the plan (P1)', () => {
  const buttons = (t: Block) => t.k.all('button').map((button) => textOf(button))

  it('offers no invite for the last test, passed, and says what to do instead', async () => {
    const t = await mountBlock({ report: reportOf([round({ round_no: 1 }), round({ round_no: 2, name: 'Aptitude paper' })], 2), result: resultOf({ round_no: 2, qualified: true }) })

    assert.equal(textOf(t.k.one('[data-testid="plan-done"]')), 'All tests of this plan are done. To sit a test again, use Retake in Results.')
    assert.ok(!buttons(t).includes('Send the next test'), 'no button that would send the same test again')
    assert.ok(!buttons(t).includes('Send a new assessment'))
    assert.ok(!bodyText(t).includes('A finished test is only sent again from Results'), 'the older help line is not repeated beside it')
  })

  it('still offers "Send the next test" before the last test', async () => {
    const t = await mountBlock({ report: reportOf([round({ round_no: 1 }), round({ round_no: 2, name: 'Aptitude paper' })], 2), result: resultOf({ round_no: 1, qualified: true }) })

    assert.ok(buttons(t).includes('Send the next test'))
    assert.equal(t.k.one('[data-testid="plan-done"]'), null)
  })

  it('treats a test the plan has more of than the report says as the last only when the report says so (the report\'s number is the plan\'s)', async () => {
    const t = await mountBlock({ report: reportOf([round({ round_no: 1 }), round({ round_no: 2, name: 'Aptitude paper' })], 3), result: resultOf({ round_no: 2, qualified: true }) })

    assert.ok(buttons(t).includes('Send the next test'), 'a third test exists: Test 2 is not the last')
    assert.equal(t.k.one('[data-testid="plan-done"]'), null)
  })

  it('still offers a new assessment for a last test that was NOT passed, and for one still being marked', async () => {
    const failed = await mountBlock({ report: reportOf([round({ round_no: 2 })], 2), result: resultOf({ round_no: 2, qualified: false }) })
    assert.ok(buttons(failed).includes('Send a new assessment'))
    assert.equal(failed.k.one('[data-testid="plan-done"]'), null)
    await failed.k.unmount()

    const marking = await mountBlock({ report: reportOf([round({ round_no: 2 })], 2), result: resultOf({ round_no: 2, qualified: null }) })
    assert.ok(buttons(marking).includes('Send a new assessment'))
    assert.equal(marking.k.one('[data-testid="plan-done"]'), null)
  })

  it('is exactly what it was when the number of tests is not known: an older server with no report, a host that is not ready, a refusal', async () => {
    for (const status of [404, 409, 403]) {
      const t = await mountBlock({ reportStatus: status, result: resultOf({ round_no: 2, qualified: true }) })

      assert.ok(buttons(t).includes('Send the next test'), `report ${status}: today's button`)
      assert.equal(t.k.one('[data-testid="plan-done"]'), null)
      assert.equal(t.k.all('[data-testid="candidate-report"]').length, 0, 'and the report block is not drawn')
      await t.k.unmount()
    }

    // a test sent before tests were numbered has no round number: it is "Send a new assessment", as always
    const numbered = await mountBlock({ report: reportOf([round({ round_no: 1 })], 1), result: resultOf({ round_no: undefined, qualified: true }) })
    assert.ok(buttons(numbered).includes('Send a new assessment'))
    assert.equal(numbered.k.one('[data-testid="plan-done"]'), null)
  })

  it('reads the test of the Results row it was opened from (Test 2 of 2): that test is the last one, so there is no invite', async () => {
    // the Results list opens a row of Test 2 of 2 by asking for that test; the card then shows it, and it is the last
    const t = await mountBlock({ roundNo: 2, report: reportOf([round({ round_no: 1 }), round({ round_no: 2, name: 'Aptitude paper' })], 2), result: resultOf({ round_no: 2, qualified: true }) })
    const asked = t.server.calls('GET', `/talent/applications/${APPLICATION}/assessment`)

    assert.equal(asked.length > 0 && asked.every((call) => call.query.get('round_no') === '2'), true, 'the card asked for Test 2')
    assert.ok(t.k.one('[data-testid="plan-done"]'))
  })
})

// ── the dialog ────────────────────────────────────────────────────────────────────────────────────────────────────────────────

async function mountDialog(options: { extend?: (...args: unknown[]) => Promise<unknown> } = {}) {
  const t = await harness({ pathname: '/module/talent-management/recruitment' })
  const { recruitmentService } = require('../../services/talent/recruitment') as typeof import('../../services/talent/recruitment')
  const { AssessmentExtendTimeDialog } = require('../../components/domain/talent/recruitment/assessment-extend-time-dialog') as typeof import('../../components/domain/talent/recruitment/assessment-extend-time-dialog')

  const calls = { extends: [] as unknown[][], closed: 0, done: [] as Array<{ message: string; deadlineAt: string | null }>, stale: 0 }
  mock.method(recruitmentService, 'extendSittingTime', (async (...args: unknown[]) => {
    calls.extends.push(args)
    return options.extend ? options.extend(...args) : { status: 1, message: 'The candidate now has 15 more minutes.', data: { deadline_at: '2026-12-28T12:45:00Z', token_expires_at: '2026-12-30T10:00:00Z' } }
  }) as never)

  await t.mount(
    t.k.h(AssessmentExtendTimeDialog, {
      target: { id: 7, candidate: 'Candidate 1', roundNo: 2, deadlineAt: '2026-12-28T12:30:00Z' },
      onClose: () => { calls.closed += 1 },
      onDone: (done: { message: string; deadlineAt: string | null }) => { calls.done.push(done) },
      onStale: () => { calls.stale += 1 },
    }),
  )
  await t.k.tick(40)

  const dialog = () => t.k.one('[role="dialog"]')!
  const field = (label: string) => {
    const wanted = Array.from(dialog().querySelectorAll('label')).find((node) => textOf(node) === label) as HTMLLabelElement
    return dialog().querySelector(`[id="${wanted.htmlFor}"]`) as HTMLInputElement & HTMLTextAreaElement
  }
  const give = () => t.k.all('[role="dialog"] button').find((button) => textOf(button) === 'Give more time' || textOf(button) === 'Giving time')! as HTMLButtonElement

  return { ...t, calls, dialog, field, give }
}

describe('Give more time (the dialog)', () => {
  it('says what it does, starts at 15 minutes, and says the bounds and that the reason is needed', async () => {
    const m = await mountDialog()
    const text = textOf(m.dialog())

    assert.ok(text.includes('Give more time'))
    assert.ok(text.includes('The candidate keeps the same link. Their clock moves later by this many minutes.'))
    assert.equal(EXTEND_EXPLAINER, 'The candidate keeps the same link. Their clock moves later by this many minutes.')
    assert.ok(text.includes('Candidate 1, Test 2. The test now ends at '))
    assert.equal(m.field('Minutes to add').value, '15')
    assert.equal(m.field('Minutes to add').getAttribute('min'), '5')
    assert.equal(m.field('Minutes to add').getAttribute('max'), '240')
    assert.ok(text.includes('From 5 to 240 minutes.'))
    assert.ok(text.includes('Required, up to 200 characters.'))
    assert.equal(m.field('Reason').getAttribute('maxlength'), '200')
    assert.ok(m.k.w.document.activeElement === m.field('Minutes to add'), 'focus starts on the first box')
    assert.ok(!text.includes('!'), 'no exclamation marks')
  })

  it('does not send without a reason: it says so beside the box and puts focus there', async () => {
    const m = await mountDialog()

    await m.k.click(m.give())
    await m.k.tick(30)

    assert.equal(m.calls.extends.length, 0, 'nothing was sent')
    assert.equal(textOf(m.k.one('[data-testid="extend-reason-help"]')), 'Say why more time is being given.')
    assert.equal(m.field('Reason').getAttribute('aria-invalid'), 'true')
    assert.ok(m.k.w.document.activeElement === m.field('Reason'), 'focus is on the box that is wrong')

    await typeInto(m.k, m.field('Reason'), '   ')
    await m.k.click(m.give())
    await m.k.tick(30)
    assert.equal(m.calls.extends.length, 0, 'spaces are not a reason')

    await typeInto(m.k, m.field('Reason'), 'Power cut at the centre')
    assert.equal(m.field('Reason').getAttribute('aria-invalid'), null, 'the sentence goes as soon as the box is changed')
  })

  it('does not send minutes outside 5 to 240, or a reason over 200 characters, and says why in the server\'s words', async () => {
    const m = await mountDialog()
    await typeInto(m.k, m.field('Reason'), 'Power cut at the centre')

    for (const [value, sentence] of [['4', 'Give at least 5 minutes.'], ['241', 'Give at most 240 minutes at a time.'], ['', 'Say how many minutes to give.'], ['12.5', 'Give a whole number of minutes, from 5 to 240.']] as const) {
      await typeInto(m.k, m.field('Minutes to add'), value)
      await m.k.click(m.give())
      await m.k.tick(30)
      assert.equal(textOf(m.k.one('[data-testid="extend-minutes-help"]')), sentence, `minutes "${value}"`)
    }
    assert.equal(m.calls.extends.length, 0)

    await typeInto(m.k, m.field('Minutes to add'), '15')
    await typeInto(m.k, m.field('Reason'), 'x'.repeat(201))
    await m.k.click(m.give())
    await m.k.tick(30)
    assert.equal(textOf(m.k.one('[data-testid="extend-reason-help"]')), 'Keep the reason to 200 characters.')
    assert.equal(m.calls.extends.length, 0)
  })

  it('sends the sitting, the minutes and the reason, and hands the answer back', async () => {
    const m = await mountDialog()
    await typeInto(m.k, m.field('Minutes to add'), '20')
    await typeInto(m.k, m.field('Reason'), '  Power cut at the centre  ')

    await m.k.click(m.give())
    await m.k.tick(40)

    assert.deepEqual(m.calls.extends, [[7, 20, 'Power cut at the centre']], 'the sitting\'s own id, the minutes as a number, the reason trimmed')
    assert.deepEqual(m.calls.done, [{ message: 'The candidate now has 15 more minutes.', deadlineAt: '2026-12-28T12:45:00Z' }])
    assert.equal(m.calls.stale, 0)
  })

  it('shows the server\'s own sentence for each refusal, word for word, keeps the dialog open and tells the screen to read the list again', async () => {
    const refusals = [
      'This attempt was replaced by a retake, so it cannot be given more time.',
      'The candidate has already handed this test in, so there is no time to give.',
      'This test has no time limit, so there is nothing to extend.',
      'The candidate has not started this test yet, so the time has not begun to run. If their link has run out, send a new one.',
      'This needs a database update that has not been applied yet.',
    ]

    for (const sentence of refusals) {
      const m = await mountDialog({ extend: async () => { throw new ApiError(sentence, 409) } })
      await typeInto(m.k, m.field('Reason'), 'Power cut at the centre')
      await m.k.click(m.give())
      await m.k.tick(40)

      const alert = m.k.one('[role="dialog"] [role="alert"]')
      assert.equal(textOf(alert), sentence, sentence)
      assert.equal(m.calls.done.length, 0)
      assert.equal(m.calls.stale, 1, 'the list is read again: the row was out of date')
      assert.ok(m.dialog(), 'the dialog stays open')
      assert.equal(m.give().disabled, false, 'and can be pressed again')
      await m.k.unmount()
    }
  })

  it('says a refusal of the reason or the minutes in the server\'s words too, and has a plain sentence when there was no answer at all', async () => {
    const sentence = new ApiError('Say why more time is being given.', 422)
    const refused = await mountDialog({ extend: async () => { throw sentence } })
    await typeInto(refused.k, refused.field('Reason'), 'Power cut at the centre')
    await refused.k.click(refused.give())
    await refused.k.tick(40)
    assert.equal(textOf(refused.k.one('[role="dialog"] [role="alert"]')), 'Say why more time is being given.')
    assert.equal(refused.calls.stale, 0, 'a refusal of the words is not an out-of-date row')
    await refused.k.unmount()

    const offline = await mountDialog({ extend: async () => { throw new TypeError('Failed to fetch') } })
    await typeInto(offline.k, offline.field('Reason'), 'Power cut at the centre')
    await offline.k.click(offline.give())
    await offline.k.tick(40)
    assert.equal(textOf(offline.k.one('[role="dialog"] [role="alert"]')), 'The server could not be reached. Check your connection and try again.')
  })

  it('cannot be sent twice while the first is on its way', async () => {
    let release: (value: unknown) => void = () => undefined
    const m = await mountDialog({ extend: () => new Promise((resolve) => { release = resolve }) })
    await typeInto(m.k, m.field('Reason'), 'Power cut at the centre')

    await m.k.click(m.give())
    await m.k.tick(20)
    assert.equal(m.give().disabled, true)
    await m.k.click(m.give())
    await m.k.tick(20)
    assert.equal(m.calls.extends.length, 1)

    await m.k.act(async () => { release({ status: 1, message: 'The candidate now has 15 more minutes.', data: { deadline_at: null, token_expires_at: null } }) })
    await m.k.tick(20)
    assert.equal(m.calls.done.length, 1)
  })
})

// ── the row item ──────────────────────────────────────────────────────────────────────────────────────────────────────────────

const row = (id: number, extra: Record<string, unknown> = {}) => ({
  id, application_id: id + 100, candidate: `Candidate ${id}`, email: `c${id}@example.test`, job_title: 'Accountant', blueprint: 'Hiring exam', test_types: ['aptitude'], status: 'graded',
  score: 16, max_score: 20, pass_mark: 12, qualified: true, invited_by: 'Hema Rao', invited_at: '2026-12-01 10:00:00', graded_at: '2026-12-02 11:00:00', ...extra,
})

const ROUNDS = {
  round_no: 1, attempt_no: 1, rounds_total: 2, kind: 'simple', blueprint_id: 11, pass_percent: 60, weight: 1, replaced: false,
  actions: { resend: false, retake: true, next: null }, decision: { value: null, label: 'No decision yet' }, needs_decision: false,
}

const RUNNING = { ...ROUNDS, status: 'started', score: null, max_score: null, qualified: null, graded_at: null, actions: { resend: true, retake: false, next: null }, deadline_at: '2026-12-28T12:30:00Z', integrity: { left_page: 1, pasted: 0 } }

async function mountResults(rows: unknown[], extend?: (...args: unknown[]) => Promise<unknown>) {
  const t = await harness({ pathname: '/module/talent-management/recruitment' })
  const { recruitmentService } = require('../../services/talent/recruitment') as typeof import('../../services/talent/recruitment')
  const { CmCandidateAssessments } = require('../../components/domain/competency/cm-candidate-assessments') as typeof import('../../components/domain/competency/cm-candidate-assessments')

  const calls = { reports: 0, extends: [] as unknown[][] }
  mock.method(recruitmentService, 'getCandidateAssessments', (async () => {
    calls.reports += 1
    return {
      status: 1, data: rows, summary: { total: rows.length, invited: 0, started: 1, submitted: 0, graded: 1, passed: 1, failed: 0, avg_percent: 80, needs_decision: 0 }, jobs: [{ id: 5, title: 'Accountant' }], statuses: ['started', 'graded'], rounds_ready: true, queue_ready: true,
    }
  }) as never)
  mock.method(recruitmentService, 'getAssessmentBlueprints', (async () => ({ status: 1, data: [], test_types: { aptitude: 'Aptitude' }, rounds_ready: true, max_tests: 8 })) as never)
  mock.method(recruitmentService, 'getInvitableApplications', (async () => ({ status: 1, data: [] })) as never)
  mock.method(recruitmentService, 'getAssessment', (async () => null) as never)
  mock.method(recruitmentService, 'extendSittingTime', (async (...args: unknown[]) => {
    calls.extends.push(args)
    return extend ? extend(...args) : { status: 1, message: 'The candidate now has 15 more minutes.', data: { deadline_at: '2026-12-28T12:45:00Z', token_expires_at: '2026-12-30T10:00:00Z' } }
  }) as never)

  await t.mount(t.k.h(CmCandidateAssessments, null))
  await waitFor(t.k, () => textOf(t.k.w.document.body).includes('Candidate assessments'), 'the screen', 200)
  await t.k.tick(350)

  const rowButton = (name: string) => t.k.all('tbody button').filter((button) => textOf(button) === name)
  const dialog = () => t.k.one('[role="dialog"]')

  return { ...t, calls, rowButton, dialog }
}

describe('the "Give more time" item on a row of Results', () => {
  it('is on a row only when the server says can_extend, and there is exactly one', async () => {
    const m = await mountResults([
      row(1, { ...RUNNING, can_extend: true }),
      row(2, { ...RUNNING, can_extend: false }),
      row(3, { ...ROUNDS }),
      row(4, { ...RUNNING, can_extend: true }),
    ])

    const trs = m.k.all('tbody tr')
    const has = (tr: HTMLElement) => Array.from(tr.querySelectorAll('button')).filter((button) => textOf(button) === 'Give more time').length
    assert.deepEqual(trs.map(has), [1, 0, 0, 1], 'one item on the two rows that can have more time, none on the others')
    assert.equal(m.rowButton('Give more time').length, 2)
  })

  it('is not there for an older server: no can_extend key, and no round-wise columns at all', async () => {
    const withKeysMissing = await mountResults([row(1, { ...ROUNDS, status: 'started', score: null, max_score: null, qualified: null, graded_at: null, actions: { resend: true, retake: false, next: null } }), row(2)])
    assert.equal(withKeysMissing.rowButton('Give more time').length, 0)
    assert.ok(!textOf(withKeysMissing.k.w.document.body).includes('Give more time'))
  })

  it('opens the dialog for that row, and on success says what was done with the new end time and reads the list again', async () => {
    const m = await mountResults([row(1, { ...RUNNING, can_extend: true })])
    const before = m.calls.reports
    const opener = m.rowButton('Give more time')[0]

    opener.focus()
    await m.k.click(opener)
    await m.k.tick(80)

    assert.ok(m.dialog(), 'the dialog is open')
    assert.ok(textOf(m.dialog()).includes('Candidate 1, Test 1'))

    const reason = m.k.one('[role="dialog"] textarea') as HTMLTextAreaElement
    await typeInto(m.k, reason, 'Power cut at the centre')
    await m.k.click(m.k.all('[role="dialog"] button').find((button) => textOf(button) === 'Give more time')!)
    await m.k.tick(400)

    assert.deepEqual(m.calls.extends, [[1, 15, 'Power cut at the centre']], 'the id of the row, which is the sitting')
    assert.equal(m.dialog(), null, 'the dialog closed')
    const note = textOf(m.k.one('[role="status"]'))
    assert.ok(note.startsWith('The candidate now has 15 more minutes. The test now ends at '), note)
    assert.ok(m.calls.reports > before, 'the list was read again')
  })

  it('gives focus back to the button that opened it, after Cancel and after Escape', async () => {
    const m = await mountResults([row(1, { ...RUNNING, can_extend: true })])
    const opener = m.rowButton('Give more time')[0]

    opener.focus()
    await m.k.click(opener)
    await m.k.tick(80)
    await m.k.click(m.k.all('[role="dialog"] button').find((button) => textOf(button) === 'Cancel')!)
    await m.k.tick(80)
    assert.equal(m.dialog(), null)
    assert.ok(m.k.w.document.activeElement === opener, 'back on "Give more time" after Cancel')

    await m.k.click(opener)
    await m.k.tick(80)
    await m.k.press('Escape', m.dialog()!)
    await m.k.tick(80)
    assert.equal(m.dialog(), null)
    assert.ok(m.k.w.document.activeElement === opener, 'and after Escape')
    assert.equal(m.calls.extends.length, 0, 'nothing was sent')
  })

  it('keeps the dialog open with the server\'s own sentence when it refuses, and reads the list again so the row is up to date', async () => {
    const sentence = 'The candidate has already handed this test in, so there is no time to give.'
    const m = await mountResults([row(1, { ...RUNNING, can_extend: true })], async () => { throw new ApiError(sentence, 409) })
    const before = m.calls.reports

    await m.k.click(m.rowButton('Give more time')[0])
    await m.k.tick(80)
    await typeInto(m.k, m.k.one('[role="dialog"] textarea')!, 'Power cut at the centre')
    await m.k.click(m.k.all('[role="dialog"] button').find((button) => textOf(button) === 'Give more time')!)
    await m.k.tick(400)

    assert.equal(textOf(m.k.one('[role="dialog"] [role="alert"]')), sentence)
    assert.ok(m.calls.reports > before, 'the list was read again')
  })
})
