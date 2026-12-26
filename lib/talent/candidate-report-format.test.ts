/**
 * THE WORDS OF THE CANDIDATE REPORT (Talent interviewer programme, wave 1, 26 Dec 2026): the labels the contract fixes and the small decisions behind them, with no screen.
 *
 *   bands       Strong, Meets the bar, Borderline, Below the bar, Not marked yet
 *   decisions   Move to interview, Hold, Do not move forward, and No decision yet for none
 *   tests       "Test N of M" (never "Round"), interviews "Interview N"
 *
 * A number the server did not send is a dash, never 0%; a band or a decision the list does not know reads as "not marked yet" / "no decision yet" instead of inventing a result.
 */
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import {
  BAND_LABELS,
  DECISION_CHOICES,
  DECISION_LABELS,
  NO_DECISION_LABEL,
  bandLabel,
  bandOf,
  bandTone,
  dayText,
  decidedLine,
  decisionLabel,
  decisionState,
  noRoundsText,
  percentText,
  roundDate,
  roundHeading,
  roundResult,
} from '../../components/domain/talent/recruitment/candidate-report-format'

describe('the labels of the contract', () => {
  it('has the five bands and the three decisions in the words the owner chose', () => {
    assert.deepEqual(BAND_LABELS, { strong: 'Strong', meets: 'Meets the bar', borderline: 'Borderline', below: 'Below the bar', pending: 'Not marked yet' })
    assert.deepEqual(DECISION_LABELS, { advance: 'Move to interview', hold: 'Hold', decline: 'Do not move forward' })
    assert.equal(NO_DECISION_LABEL, 'No decision yet')
    assert.deepEqual(DECISION_CHOICES.map((choice) => choice.value), ['advance', 'hold', 'decline'])
    assert.deepEqual(DECISION_CHOICES.map((choice) => choice.label), ['Move to interview', 'Hold', 'Do not move forward'])
  })

  it('says in one sentence what "Move to interview" does and what "Do not move forward" does not', () => {
    const help = Object.fromEntries(DECISION_CHOICES.map((choice) => [choice.value, choice.help]))

    assert.equal(help.advance, 'Moves the candidate to Interview Scheduled if they are in Assessment.')
    assert.equal(help.decline, 'This does not reject the candidate.')
    for (const sentence of Object.values(help)) assert.ok(!sentence.includes('!'), 'no exclamation mark')
  })

  it('reads a band or a decision it does not know as the neutral one, never as a result', () => {
    for (const unknown of [null, undefined, '', 'excellent', 'STRONG']) {
      assert.equal(bandOf(unknown), 'pending')
      assert.equal(bandLabel(unknown), 'Not marked yet')
      assert.equal(bandTone(unknown), 'none')
    }
    for (const unknown of [null, undefined, '', 'shortlisted', 'reject']) assert.equal(decisionLabel(unknown), 'No decision yet')

    assert.equal(decisionLabel('advance'), 'Move to interview')
    assert.deepEqual(['strong', 'meets', 'borderline', 'below', 'pending'].map(bandTone), ['good', 'good', 'caution', 'low', 'none'])
  })
})

describe('"Test N of M"', () => {
  it('numbers a test against the plan and never prints a total smaller than its own number', () => {
    assert.equal(roundHeading({ round_no: 1 }, 2), 'Test 1 of 2')
    assert.equal(roundHeading({ round_no: 2 }, 2), 'Test 2 of 2')
    assert.equal(roundHeading({ round_no: 2 }, 1), 'Test 2 of 2', 'a plan counted short does not print "Test 2 of 1"')
    assert.equal(roundHeading({ round_no: 1 }, 0), 'Test 1 of 1')
    assert.equal(roundHeading({ round_no: 0 }, null), 'Test 1 of 1')
    assert.ok(!/round/i.test(roundHeading({ round_no: 3 }, 3)), 'the word for a test is Test; "Round" belongs to interviews')
  })

  it('says the result of a test in words, with null meaning "not decided", never a fail', () => {
    assert.equal(roundResult({ qualified: true, state: 'graded' }), 'Passed')
    assert.equal(roundResult({ qualified: false, state: 'graded' }), 'Not passed')
    assert.equal(roundResult({ qualified: null, state: 'submitted' }), 'Waiting for marks')
    assert.equal(roundResult({ qualified: null, state: 'started' }), 'In progress')
    assert.equal(roundResult({ qualified: null, state: 'invited' }), 'Not started')
    assert.equal(roundResult({ qualified: null, state: 'graded' }), 'Not decided yet')
  })

  it('says what to say when there are no tests', () => {
    assert.equal(noRoundsText(1), 'No test has been sent to this candidate yet.')
    assert.equal(noRoundsText(0), 'No test is set up for this role yet.')
    assert.equal(noRoundsText(null), 'No test is set up for this role yet.')
  })
})

describe('numbers and dates', () => {
  it('writes a percent with at most one decimal, and a dash for a number nobody sent (never 0%)', () => {
    assert.equal(percentText(80), '80%')
    assert.equal(percentText(66.67), '66.7%')
    assert.equal(percentText(45.04), '45%')
    assert.equal(percentText(0), '0%', 'a real zero is a zero')
    assert.equal(percentText(null), '—')
    assert.equal(percentText(undefined), '—')
  })

  it('writes the server\'s dates as "23 Dec 2026" without moving them across a time zone, and nothing for what is not a date', () => {
    assert.equal(dayText('2026-12-23 10:00:00'), '23 Dec 2026')
    assert.equal(dayText('2026-12-23T23:30:00+00:00'), '23 Dec 2026')
    assert.equal(dayText('2026-12-23'), '23 Dec 2026')
    for (const nothing of [null, undefined, '', 'yesterday', '23/12/2026']) assert.equal(dayText(nothing), null)
  })

  it('dates a test by the last thing that happened to it, and says what that was', () => {
    assert.deepEqual(roundDate({ graded_at: '2026-12-22 10:05:00', submitted_at: '2026-12-21 10:00:00', invited_at: '2026-12-20 10:00:00' }), { label: 'Marked', value: '22 Dec 2026' })
    assert.deepEqual(roundDate({ graded_at: null, submitted_at: '2026-12-21 10:00:00', invited_at: '2026-12-20 10:00:00' }), { label: 'Handed in', value: '21 Dec 2026' })
    assert.deepEqual(roundDate({ graded_at: null, submitted_at: null, invited_at: '2026-12-20 10:00:00' }), { label: 'Sent', value: '20 Dec 2026' })
    assert.equal(roundDate({ graded_at: null, submitted_at: null, invited_at: null }), null)
  })
})

describe('the decision', () => {
  it('says who decided and when, "by the tests" for the rule, and nothing while there is no decision', () => {
    assert.equal(decidedLine({ value: 'hold', source: 'person', by: 'Hari Tester', at: '2026-12-24 11:00:00' }), 'Decided by Hari Tester on 24 Dec 2026')
    assert.equal(decidedLine({ value: 'advance', source: 'rule', by: null, at: '2026-12-24 11:00:00' }), 'Decided by the tests on 24 Dec 2026')
    assert.equal(decidedLine({ value: 'hold', source: 'person', by: null, at: '2026-12-24 11:00:00' }), 'Decided on 24 Dec 2026')
    assert.equal(decidedLine({ value: 'hold', source: 'person', by: 'Hari Tester', at: null }), 'Decided by Hari Tester')
    assert.equal(decidedLine({ value: null, source: null, by: null, at: null }), null)
    assert.equal(decidedLine(null), null)
  })

  it('lets a person save only a choice that is new (or a changed reason) and clear only a saved decision', () => {
    const none = { value: null, reason: null }
    const held = { value: 'hold' as const, reason: 'Wait' }

    assert.deepEqual(decisionState(none, null, ''), { canSave: false, canClear: false })
    assert.deepEqual(decisionState(none, 'hold', ''), { canSave: true, canClear: false })
    assert.deepEqual(decisionState(held, 'hold', 'Wait'), { canSave: false, canClear: true }, 'nothing new')
    assert.deepEqual(decisionState(held, 'hold', '  Wait  '), { canSave: false, canClear: true }, 'spaces are not a change')
    assert.deepEqual(decisionState(held, 'hold', 'Wait for the second test'), { canSave: true, canClear: true }, 'a changed reason')
    assert.deepEqual(decisionState(held, 'decline', 'Wait'), { canSave: true, canClear: true }, 'another choice')
    assert.deepEqual(decisionState(null, 'advance', ''), { canSave: true, canClear: false })
  })
})
