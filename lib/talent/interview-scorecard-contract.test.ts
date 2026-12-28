import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { describe, it } from 'node:test'
import { normaliseDebrief } from '../../services/talent/interview-debrief'
import { normaliseAnswer, normaliseOthers, normaliseScorecard } from '../../services/talent/me'

/**
 * THE FRONT END READS WHAT THE BACK END REALLY SENDS (Talent interviewer programme, wave 2, 26 Dec 2026, slice S4).
 *
 * `interview-scorecard-contract.fixture.json` is not written by hand: it is the JSON hp_erp's own routes answered in a test world (the real controllers, service and feedback table: a brief
 * before and after the person's own scorecard is in, the answer to a submission, an attendance answer, the HR debrief with an old feedback row, the list with a late interview), dumped once. The
 * other screen tests use fixtures written by the person who wrote the screen, which proves the screen reads its own idea of the shape; this one proves the two repositories agree on the NAMES.
 *
 * If the back end renames a key, the fixture is dumped again and this test says what the screen no longer reads.
 */

const FIXTURE = JSON.parse(readFileSync(new URL('./interview-scorecard-contract.fixture.json', import.meta.url), 'utf8')) as Record<string, any>

describe('the form of the person\'s own scorecard, as the server sends it', () => {
  it('is read whole: the criteria of the role, the organisation\'s five words, the four recommendations, the rules and where the person stands', () => {
    const form = normaliseScorecard(FIXTURE.brief_before.my_scorecard)

    assert.ok(form)
    assert.equal(form.available, true)
    assert.equal(form.status, 'none')
    assert.deepEqual(form.criteria.map((criterion) => [criterion.key, criterion.name, criterion.required_level, criterion.level]), [['c7', 'Problem solving', 3, null], ['c8', 'Communication', 2, null]])
    assert.deepEqual(form.scale.map((entry) => entry.word), ['Awareness', 'Working Knowledge', 'Applied Expertise', 'Advanced Practice', 'Strategic Leadership'])
    assert.deepEqual(form.recommendations.map((choice) => choice.value), ['strong_no', 'no', 'yes', 'strong_yes'])
    assert.deepEqual([form.min_comment, form.edit_window_hours, form.feedback_due, form.overdue, form.locked, form.can_amend], [10, 24, true, false, false, false])
  })

  it('says submitted, editable and not yet edited after a submission, with the sentence the server gave', () => {
    const answer = normaliseAnswer(FIXTURE.submit_answer)

    assert.equal(answer.message, 'Scorecard submitted.')
    assert.equal(answer.changed, true)
    assert.ok(answer.scorecard)
    assert.deepEqual([answer.scorecard.status, answer.scorecard.can_amend, answer.scorecard.edited, answer.scorecard.recommendation], ['submitted', true, false, 'yes'])
    assert.deepEqual(answer.scorecard.criteria.map((criterion) => criterion.level), [4, 3])
    assert.equal(answer.scorecard.comments, 'A clear, structured interview with good examples.')
  })

  it('says why the form is closed and what to press when the person said they did not attend', () => {
    const answer = normaliseAnswer(FIXTURE.attendance_answer)

    assert.equal(answer.message, 'Noted. You will not be asked for a scorecard.')
    assert.ok(answer.scorecard)
    assert.deepEqual([answer.scorecard.available, answer.scorecard.reason], [false, 'did_not_attend'])
    assert.match(answer.scorecard.message ?? '', /You said you did not attend this interview\./)
  })
})

describe('the other interviewers, as the server sends them', () => {
  it('is a count and nothing else before the person\'s own scorecard is in', () => {
    const others = normaliseOthers(FIXTURE.brief_before.others)

    assert.deepEqual(others, { visible: false, submitted: 0, total: 4, scorecards: [] })
    assert.ok(!JSON.stringify(FIXTURE.brief_before).includes('thin on the syllabus'), 'the back end sent no word of anybody else\'s')
  })

  it('is their scorecards, in the organisation\'s own words, once it is', () => {
    const others = normaliseOthers(FIXTURE.brief_after.others)

    assert.ok(others)
    assert.deepEqual([others.visible, others.submitted, others.total], [true, 2, 4])
    assert.equal(others.scorecards.length, 1, 'one other scorecard is in; the draft is not one')
    const dev = others.scorecards[0]
    assert.deepEqual([dev.name, dev.kind, dev.recommendation, dev.recommendation_label], ['Dev Patel', 'employee', 'strong_no', 'Strong no'])
    assert.deepEqual(dev.criteria.map((criterion) => [criterion.name, criterion.level, criterion.level_word]), [['Problem solving', 4, 'Advanced Practice'], ['Communication', 3, 'Applied Expertise']])
    assert.equal(dev.comments, 'Dev says: thin on the syllabus.')
  })

  it('brings the decision\'s reason and who decided it with it', () => {
    assert.equal(FIXTURE.brief_before.candidate_pack.verdict.reason, undefined)
    assert.deepEqual(FIXTURE.brief_after.candidate_pack.verdict, { value: 'advance', label: 'Move to interview', reason: 'Strong tests', decided_by: 'Hema Joshi', decided_on: '2027-03-02' })
  })
})

describe('the list, as the server sends it', () => {
  it('says where the person stands on every interview, and how many are due', () => {
    const rows = FIXTURE.list_before.interviews as Array<Record<string, any>>

    assert.equal(rows.length, 2)
    for (const row of rows) assert.deepEqual(Object.keys(row).filter((key) => key.startsWith('feedback') || key === 'overdue').sort(), ['feedback_due', 'feedback_state', 'overdue'])
    assert.deepEqual(rows.map((row) => [row.feedback_state, row.feedback_due, row.overdue]), [['pending', true, false], ['pending', true, true]], 'one ended three hours ago (due), one a day and a half ago (overdue)')
    assert.equal(FIXTURE.list_before.counts.feedback_due, 2)
  })
})

describe('the HR debrief, as the server sends it', () => {
  it('is read whole: the people and where they stand, the scorecards side by side, the criteria, the counts', () => {
    const debrief = normaliseDebrief(FIXTURE.debrief, 1)

    assert.equal(debrief.ready, true)
    assert.equal(debrief.candidate.name, 'Aarav Shah')
    assert.deepEqual(debrief.participants.map((person) => [person.name, person.kind, person.feedback_state, person.scorecard]), [
      ['Meera Shah', 'employee', 'submitted', 'submitted'],
      ['Dev Patel', 'employee', 'submitted', 'submitted'],
      ['Isha Rao', 'employee', 'pending', 'draft'],
      ['Hema Joshi', 'employee', 'pending', 'none'],
    ])
    assert.deepEqual(debrief.counts, { expected: 4, submitted: 2, pending: 2, overdue: 0 })
    assert.deepEqual(debrief.criteria.map((criterion) => [criterion.key, criterion.name, criterion.required_level]), [['c7', 'Problem solving', 3], ['c8', 'Communication', 2]])
    assert.equal(debrief.scale.length, 5)

    const cards = debrief.scorecards
    assert.deepEqual(cards.map((card) => [card.name, card.status]), [['Meera Shah', 'submitted'], ['Dev Patel', 'submitted'], ['Isha Rao', 'draft']])
    assert.equal(cards[1].recommendation_label, 'Strong no')
    assert.equal(cards[1].comments, 'Dev says: thin on the syllabus.')
    assert.equal(cards[2].comments, undefined, 'a draft carries no words')
    assert.equal(cards[2].criteria, undefined)
  })

  it('lists the old feedback apart as "Author not recorded"', () => {
    const debrief = normaliseDebrief({ ...FIXTURE.debrief, legacy_feedback: FIXTURE.debrief_with_old }, 1)

    assert.equal(debrief.legacy_feedback.length, 1)
    assert.deepEqual([debrief.legacy_feedback[0].author, debrief.legacy_feedback[0].recommendation, debrief.legacy_feedback[0].recommendation_label, debrief.legacy_feedback[0].comments], ['Author not recorded', 'hire', 'Hire', 'An old one'])
    assert.deepEqual(debrief.legacy_feedback[0].criteria, [{ name: 'Skills', score: 7, scale: 10 }])
  })

  it('holds nothing of the HR pack beyond the name and the role', () => {
    const debrief = normaliseDebrief(FIXTURE.debrief, 1)

    assert.deepEqual(Object.keys(debrief.candidate).sort(), ['job_title', 'name'])
  })
})
