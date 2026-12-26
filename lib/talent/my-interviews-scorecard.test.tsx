import assert from 'node:assert/strict'
import { afterEach, describe, it } from 'node:test'
import { disposeAll } from '../scaffolds/dom-test-kit'
import { choose, textOf, typeInto } from '../fields/dom-helpers'
import { failure, myTalentScreen, ok, type Call } from './my-talent-kit'

/**
 * THE SCORECARD INSIDE "MY INTERVIEWS", AND THE BLIND RULE AS THE SCREEN SHOWS IT (Talent interviewer programme, wave 2, 26 Dec 2026, slice S4). The REAL screens, hooks, service and API
 * client; only `fetch` is a stand-in, a small fake server that answers like hp_erp's MyTalentInterviewsController: it keeps who has submitted, and it shows the others' scorecards ONLY after
 * the person's own is in.
 *
 * EXPECTED, written before the assertions:
 *   before      the brief ends with "Your scorecard" (the form) and "The other interviewers": a COUNT ("2 of 3 interviewers have submitted."), and not one name, rating or word of anybody else,
 *               even when a payload carries them (the screen draws only what the server marks visible)
 *   submit      the person fills the form and presses Submit: ONE request to the submit route with the ratings, the overall and the texts and nothing that names a person or a criterion's name
 *   after       the brief reloads and now shows the other interviewers' scorecards (names, ratings in the organisation's words, comments), and the decision's reason and who decided it
 *   draft       a change saves by itself to the draft route
 *   refused     the server's own sentence is shown and the typing stays
 *   attendance  "I did not attend" posts `{attended: false}`
 *   list        a row says "Scorecard due", "Scorecard overdue" or "Scorecard submitted" in words, and the screen says how many are owed
 *   old server  a server that sends no scorecard (an older one) says so in one sentence and the brief stays complete
 */

type Screen = Awaited<ReturnType<typeof myTalentScreen>>

let active: Screen | null = null

afterEach(async () => {
  active?.restore()
  active = null
  await disposeAll()
})

const clone = <T,>(value: T): T => JSON.parse(JSON.stringify(value))

const SCALE = [
  { level: 1, word: 'Awareness' }, { level: 2, word: 'Working Knowledge' }, { level: 3, word: 'Applied Expertise' }, { level: 4, word: 'Advanced Practice' }, { level: 5, word: 'Strategic Leadership' },
]

const FORM = {
  available: true, reason: null, message: null, status: 'none', scale: SCALE,
  recommendations: [{ value: 'strong_no', label: 'Strong no' }, { value: 'no', label: 'No' }, { value: 'yes', label: 'Yes' }, { value: 'strong_yes', label: 'Strong yes' }],
  criteria: [
    { key: 'role_knowledge', name: 'Role knowledge', level: null, required_level: null, note: '' },
    { key: 'communication', name: 'Communication', level: null, required_level: null, note: '' },
  ],
  recommendation: null, comments: '', strengths: '', concerns: '', submitted_at: null, edited: false, edited_at: null, can_amend: false, amend_until: null, locked: false,
  entered_by_hr: false, min_comment: 10, max_criteria: 5, edit_window_hours: 24, feedback_due: true, overdue: false,
}

const SUBMITTED_FORM = { ...FORM, status: 'submitted', submitted_at: '2099-01-12T10:00:00+00:00', can_amend: true, recommendation: 'yes', comments: 'A calm and clear interview.', feedback_due: false }

const OTHERS_SCORECARDS = [
  {
    name: 'Dev Patel', kind: 'employee', status: 'submitted', recommendation: 'strong_no', recommendation_label: 'Strong no',
    criteria: [{ key: 'role_knowledge', name: 'Role knowledge', level: 2, level_word: 'Working Knowledge', required_level: null, note: 'Thin on the syllabus' }, { key: 'communication', name: 'Communication', level: null, level_word: null, required_level: null, note: '' }],
    comments: 'DEV-COMMENT: not ready for this level.', strengths: 'Punctual', concerns: 'Syllabus gaps', submitted_at: '2099-01-12T09:00:00+00:00', edited: true, edited_at: '2099-01-12T09:30:00+00:00',
  },
]

const BRIEF = {
  interview: {
    id: 71, interview_no: 2, date: '2099-01-12', time: '14:05', duration_minutes: 45, status: 'Scheduled', status_key: 'scheduled', location: 'Room 7',
    panel: [{ name: 'Meera Shah', is_me: true }, { name: 'Dev Patel', is_me: false }], mode: null, meeting_link: null, instructions: null,
  },
  candidate_pack: {
    pack_version: 1, audience: 'interviewer',
    application: { id: 5, name: 'Aarav Shah', job_title: 'Mathematics Teacher', department: 'Science', applied_on: '2098-12-20', stage: 'Interview', profile: { experience: '6 years', education: 'M.Sc.', skills: [], certifications: [], current_location: 'Surat', employment_type: 'Full-Time' } },
    resume: { has_file: false },
    screening: { summary: { strengths: [], gaps: [] } },
    assessment: { rounds_total: 0, complete: false, rounds: [] },
    verdict: { value: 'advance', label: 'Move to interview' },
    interviews: [],
  },
  my_scorecard: FORM,
  others: { visible: false, submitted: 2, total: 3 },
  feedback_state: 'pending',
}

const LIST = {
  interviews: [
    { interview_id: 71, candidate_name: 'Aarav Shah', job_title: 'Mathematics Teacher', date: '2099-01-12', time: '14:05', status: 'Scheduled', status_key: 'scheduled', interview_no: 2, group: 'upcoming', feedback_state: 'pending', feedback_due: true, overdue: false },
    { interview_id: 72, candidate_name: 'Zeenat Khan', job_title: 'Art Coordinator', date: '2098-12-01', time: '10:00', status: 'Completed', status_key: 'completed', interview_no: 1, group: 'earlier', feedback_state: 'pending', feedback_due: true, overdue: true },
    { interview_id: 73, candidate_name: 'Ravi Menon', job_title: 'Librarian', date: '2098-11-20', time: '09:00', status: 'Completed', status_key: 'completed', interview_no: 1, group: 'earlier', feedback_state: 'submitted', feedback_due: false, overdue: false },
    { interview_id: 74, candidate_name: 'Isha Rao', job_title: 'Librarian', date: '2098-11-10', time: '09:00', status: 'Completed', status_key: 'completed', interview_no: 1, group: 'earlier' },
  ],
  page: 1, per_page: 30, total: 4, has_more: false, counts: { upcoming: 1, earlier: 3, feedback_due: 2 },
}

/** The fake server: it remembers whether the person has submitted and shows the others only after that. */
function fakeServer(opts: { brief?: Record<string, unknown>; submitFails?: boolean } = {}) {
  const state = { submitted: false, attendance: [] as unknown[], saves: [] as unknown[], submits: [] as unknown[] }

  const respond = (call: Call): unknown => {
    if (/\/me\/talent\/interviews\/71\/scorecard$/.test(call.path) && call.method === 'PUT') {
      state.saves.push(call.body)
      return { status: true, message: 'Saved.', data: { changed: true, scorecard: { ...FORM, status: 'draft' } } }
    }
    if (/\/me\/talent\/interviews\/71\/scorecard\/submit$/.test(call.path)) {
      state.submits.push(call.body)
      if (opts.submitFails) return failure(422, 'The scorecard opens when the interview starts.')
      state.submitted = true
      return { status: true, message: 'Scorecard submitted.', data: { changed: true, scorecard: SUBMITTED_FORM } }
    }
    if (/\/me\/talent\/interviews\/71\/attendance$/.test(call.path)) {
      state.attendance.push(call.body)
      return { status: true, message: 'Noted. You will not be asked for a scorecard.', data: { changed: true, scorecard: { ...FORM, available: false, reason: 'did_not_attend', message: 'You said you did not attend this interview. Say that you did attend if you want to give feedback.' } } }
    }
    if (/\/me\/talent\/interviews\/71$/.test(call.path)) {
      const brief = clone({ ...BRIEF, ...(opts.brief ?? {}) }) as Record<string, any>
      if (state.submitted) {
        brief.my_scorecard = SUBMITTED_FORM
        brief.feedback_state = 'submitted'
        brief.others = { visible: true, submitted: 3, total: 3, scorecards: OTHERS_SCORECARDS }
        brief.candidate_pack.verdict = { value: 'advance', label: 'Move to interview', reason: 'Strong tests and a clear plan.', decided_by: 'Hema Joshi', decided_on: '2099-01-02' }
      }
      return ok(brief)
    }
    if (/\/me\/talent\/interviews$/.test(call.path)) return ok(clone(LIST))
    return undefined
  }

  return { state, respond }
}

async function openBrief(server: ReturnType<typeof fakeServer>) {
  const screen = await myTalentScreen({ pathname: '/module/talent-management/my-interviews', respond: server.respond })
  active = screen
  const { MyInterviews } = await import('../../components/domain/talent/interviews/my-interviews')
  await screen.mount(screen.k.h(MyInterviews, null), 100)
  const opener = screen.k.all('button').find((candidate) => textOf(candidate).includes('Aarav Shah'))
  assert.ok(opener, 'the row of the first interview')
  await screen.k.click(opener)
  await screen.k.tick(120)
  return screen
}

const text = (screen: Screen) => textOf(screen.k.w.document.body)
const buttonWith = (screen: Screen, words: string) => screen.k.all('button').find((node) => textOf(node).includes(words))
const asked = (screen: Screen) => screen.calls.map((call) => `${call.method} ${call.path.replace(/^.*\/api/, '')}`)

async function fillAndSubmit(screen: Screen) {
  await choose(screen.k, screen.k.one('#rate-role_knowledge') as Element, '4')
  await screen.k.click(screen.k.all('input[type="radio"]').find((node) => (node.parentElement?.textContent ?? '').trim() === 'Yes') as Element)
  await typeInto(screen.k, screen.k.one('#scorecard-comments') as Element, 'A calm and clear interview.')
  await screen.k.click(buttonWith(screen, 'Submit scorecard') as Element)
  await screen.k.tick(160)
}

describe('before the person\'s own scorecard is in', () => {
  it('ends with their own form and then a COUNT of the others: no name, no rating, no word of anybody else', async () => {
    // a payload that carries the others' words although it says they are not visible: the screen draws only what is marked visible
    const server = fakeServer({ brief: { others: { visible: false, submitted: 2, total: 3, scorecards: OTHERS_SCORECARDS } } })
    const screen = await openBrief(server)
    const page = text(screen)

    const order = ['The panel', 'Your scorecard', 'Role knowledge', 'The other interviewers', '2 of 3 interviewers have submitted.', 'Their names and words are not shown until you submit your scorecard.']
    const at = order.map((words) => page.indexOf(words))
    assert.ok(at.every((position) => position >= 0), `every part is there: ${JSON.stringify(at)}`)
    assert.deepEqual([...at].sort((a, b) => a - b), at, 'in this order')
    assert.ok(page.endsWith('Their names and words are not shown until you submit your scorecard.'))
    assert.equal(screen.k.all('[data-testid="other-scorecard"]').length, 0)
    // ("Strong no" is one of the four choices of the person's OWN form, so it is not a needle)
    for (const word of ['DEV-COMMENT', 'Thin on the syllabus', 'Syllabus gaps', 'Dev Patel Strong no', 'Punctual']) assert.ok(!page.includes(word), `not even ${word}`)
    assert.ok(!screen.k.w.document.body.innerHTML.includes('DEV-COMMENT'))
    assert.doesNotMatch(page, /Reason:|Decided by/, 'the decision\'s reason and who decided it wait for the person\'s own scorecard')
  })

  it('says "Scorecard due" beside the interview\'s status when the interview is over and nothing of theirs is in', async () => {
    const server = fakeServer({ brief: { my_scorecard: { ...FORM, feedback_due: true, overdue: true } } })
    const screen = await openBrief(server)

    assert.match(text(screen), /Scorecard overdue/)
  })
})

describe('submitting', () => {
  it('sends the whole form once to the submit route with nothing that names a person, then opens the others\' scorecards and the decision\'s reason', async () => {
    const server = fakeServer()
    const screen = await openBrief(server)

    await fillAndSubmit(screen)

    assert.equal(server.state.submits.length, 1, 'one request')
    assert.deepEqual(server.state.submits[0], {
      ratings: [{ key: 'role_knowledge', level: 4, note: '' }, { key: 'communication', level: null, note: '' }],
      recommendation: 'yes', comments: 'A calm and clear interview.', strengths: '', concerns: '',
    })
    assert.ok(!JSON.stringify(server.state.submits[0]).match(/user_id|sub_institute|interview_id|name|required_level/), 'no person, no organisation, no criterion name')
    assert.deepEqual(asked(screen).filter((call) => /scorecard\/submit$/.test(call)), ['POST /me/talent/interviews/71/scorecard/submit'])
    assert.equal(asked(screen).filter((call) => call === 'GET /me/talent/interviews/71').length, 2, 'the brief was read again')

    const page = text(screen)
    assert.match(page, /Your scorecard is in\. You can still change it\. It locks 24 hours after you submitted it\./)
    assert.match(page, /3 of 3 interviewers have submitted\./)
    const others = screen.k.all('[data-testid="other-scorecard"]').map((node) => textOf(node))
    assert.equal(others.length, 1)
    assert.match(others[0], /Dev Patel Strong no, edited/)
    assert.match(others[0], /Role knowledge: 2\. Working Knowledge/)
    assert.match(others[0], /Communication: Not assessed/)
    assert.match(others[0], /DEV-COMMENT: not ready for this level\./)
    assert.match(others[0], /Strengths: Punctual/)
    assert.match(others[0], /Concerns: Syllabus gaps/)
    assert.match(page, /Shortlist decision Move to interview Decided by Hema Joshi on 2 Jan 2099 Reason: Strong tests and a clear plan\./)
    assert.doesNotMatch(page, /Their names and words are not shown/)
  })

  it('shows the server\'s own sentence when it refuses and keeps what was typed', async () => {
    const server = fakeServer({ submitFails: true })
    const screen = await openBrief(server)

    await fillAndSubmit(screen)

    assert.match(text(screen), /The scorecard opens when the interview starts\./)
    assert.equal((screen.k.one('#scorecard-comments') as HTMLTextAreaElement).value, 'A calm and clear interview.')
    assert.equal(screen.k.all('[data-testid="other-scorecard"]').length, 0, 'a refusal opens nothing')
  })
})

describe('the draft and "I did not attend"', () => {
  it('saves a change by itself to the draft route', async () => {
    const server = fakeServer()
    const screen = await openBrief(server)

    await typeInto(screen.k, screen.k.one('#scorecard-comments') as Element, 'Some first thoughts')
    await screen.k.tick(1900)

    assert.equal(server.state.saves.length, 1)
    assert.equal((server.state.saves[0] as { comments: string }).comments, 'Some first thoughts')
    assert.match(text(screen), /Saved/)
  })

  it('posts `attended: false` and then says so in a sentence in place of the form', async () => {
    const server = fakeServer()
    const screen = await openBrief(server)

    await screen.k.click(buttonWith(screen, 'I did not attend') as Element)
    await screen.k.tick(120)

    assert.deepEqual(server.state.attendance, [{ attended: false }])
    assert.match(text(screen), /You said you did not attend this interview\./)
    assert.equal(screen.k.all('#scorecard-comments').length, 0)
    assert.ok(buttonWith(screen, 'I did attend'))
  })
})

describe('the list and a server that has no scorecard', () => {
  it('says in words which interviews still need a scorecard, and how many', async () => {
    const server = fakeServer()
    const screen = await myTalentScreen({ pathname: '/module/talent-management/my-interviews', respond: server.respond })
    active = screen
    const { MyInterviews } = await import('../../components/domain/talent/interviews/my-interviews')
    await screen.mount(screen.k.h(MyInterviews, null), 100)
    const rows = screen.k.all('[data-interview-id]').map((node) => textOf(node))

    assert.match(rows[0], /Aarav Shah.*Scorecard due/)
    assert.match(rows[1], /Zeenat Khan.*Scorecard overdue/)
    assert.match(rows[2], /Ravi Menon.*Scorecard submitted/)
    assert.doesNotMatch(rows[3], /Scorecard/, 'a row the server says nothing about draws nothing')
    assert.match(text(screen), /You still owe 2 scorecards\./)
    assert.equal(screen.k.all('[data-testid="feedback-due"]').length, 1)
  })

  it('says so in one sentence on a server that sends no scorecard, and the brief stays complete', async () => {
    const server = fakeServer({ brief: { my_scorecard: null, others: null, feedback_state: 'not_available_yet' } })
    const screen = await openBrief(server)
    const page = text(screen)

    assert.match(page, /Your scorecard is not available on this server yet\./)
    assert.doesNotMatch(page, /The other interviewers/)
    assert.match(page, /Aarav Shah/)
    assert.equal(screen.k.all('select').length, 0)
  })
})
