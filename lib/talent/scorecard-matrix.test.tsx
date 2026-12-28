import assert from 'node:assert/strict'
import { afterEach, describe, it } from 'node:test'
import { disposeAll } from '../scaffolds/dom-test-kit'
import { textOf } from '../fields/dom-helpers'
import { failure, myTalentScreen, ok, type Call } from './my-talent-kit'

/**
 * THE HR DEBRIEF AND THE SCORECARD MATRIX (Talent interviewer programme, wave 2, 26 Dec 2026, slice S4): every interviewer's scorecard side by side, who owes one, and what HR may do
 * about it. The REAL screens, hook, service and API client; only `fetch` is a stand-in, answering in the shapes of hp_erp's InterviewDebriefController.
 *
 * EXPECTED, written before the assertions:
 *   header      the candidate and the role, the interview's facts (when, how long, where, how, the link, the instructions for the panel)
 *   counts      "1 of 3 scorecards are in." and how many are overdue (not "more than a day late": the organisation sets how late is overdue)
 *   people      each person with where they stand IN WORDS (Submitted, Draft saved, Not asked, Not submitted), an outside guest named as one, the reason somebody was excused, and ONE action that
 *               fits: Send back (asks first), Excuse, or Ask again
 *   matrix      criteria down the side and the interviewers across the top; a person with no scorecard is "No scorecard"; a draft shows that one is saved and NEVER a word of it
 *   earlier     feedback from before scorecards had an author is listed apart, read-only, as "Author not recorded"
 *   states      loading, a server that has not run the database updates (the facts and the candidate, one sentence), not found, a refusal with its sentence
 *   never       nothing of the HR pack beyond the name and the role is drawn (no e-mail, no pay)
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

const person = (over: Record<string, unknown>) => ({
  id: 1, name: 'Meera Shah', kind: 'employee', state: 'active', state_note: null, feedback_state: 'pending', overdue: false, scorecard: 'none', submitted_at: null, edited: false, ...over,
})

const DEBRIEF = {
  ready: true,
  interview: { id: 71, interview_no: 2, date: '2099-01-12', time: '14:05', duration_minutes: 45, status: 'Scheduled', status_key: 'scheduled', location: 'Room 7', mode: 'video', meeting_link: 'https://meet.example.test/room-7', instructions: 'Ask about classroom technology.' },
  candidate_pack: { audience: 'hr', application: { name: 'Aarav Shah', job_title: 'Mathematics Teacher', email: 'SENTINEL-EMAIL@leak.example.test', expected_salary: 987654 }, offer: { status: 'SENTINEL-OFFER' } },
  participants: [
    person({ id: 1, name: 'Meera Shah', feedback_state: 'submitted', scorecard: 'submitted', submitted_at: '2099-01-12T10:00:00+00:00', edited: true }),
    person({ id: 2, name: 'Dev Patel', feedback_state: 'pending', overdue: true, scorecard: 'draft' }),
    person({ id: 3, name: 'Isha Rao', state: 'waived', state_note: 'On leave that week', feedback_state: 'waived' }),
    person({ id: 4, name: 'Dr Rao', kind: 'guest' }),
  ],
  scorecards: [
    {
      participant_id: 1, name: 'Meera Shah', kind: 'employee', status: 'submitted', recommendation: 'yes', recommendation_label: 'Yes',
      criteria: [
        { key: 'c7', name: 'Problem solving', level: 4, level_word: 'Advanced Practice', required_level: 3, note: 'Quick to see the method' },
        { key: 'communication', name: 'Communication', level: null, level_word: null, required_level: null, note: '' },
      ],
      comments: 'MERA-COMMENT: a calm, well planned interview.', strengths: 'Plans lessons well', concerns: '', edited: true, submitted_at: '2099-01-12T10:00:00+00:00', entered_by: null,
    },
    // a server that wrongly sent the words of a draft: the screen takes none of them
    { participant_id: 2, name: 'Dev Patel', kind: 'employee', status: 'draft', comments: 'SENTINEL-DRAFT-WORDS', recommendation: 'no' },
  ],
  criteria: [{ key: 'c7', name: 'Problem solving', required_level: 3 }, { key: 'communication', name: 'Communication', required_level: null }],
  legacy_feedback: [{ id: 9, author: 'Author not recorded', recommendation: 'hire', recommendation_label: 'Hire', criteria: [{ name: 'Skills', score: 7, scale: 10 }], strengths: '', concerns: '', comments: 'Old words of an old form.', written_on: '2026-11-01' }],
  counts: { expected: 3, submitted: 1, pending: 2, overdue: 1 },
  scale: SCALE,
}

interface Options {
  debrief?: unknown
  respond?: (call: Call) => unknown | Promise<unknown>
}

async function openDebrief(opts: Options = {}) {
  const screen = await myTalentScreen({
    role: 'hr_manager',
    respond: async (call) => {
      const own = opts.respond ? await opts.respond(call) : undefined
      if (own !== undefined) return own
      if (/\/interview-schedules\/71\/brief$/.test(call.path)) return opts.debrief === undefined ? ok(clone(DEBRIEF)) : opts.debrief
      return undefined
    },
  })
  active = screen
  const { InterviewDebriefPanel } = await import('../../components/domain/talent/interviews/interview-debrief')
  await screen.mount(screen.k.h(InterviewDebriefPanel, { interviewId: 71 } as never), 100, 'hr_manager')
  return screen
}

const text = (screen: Screen) => textOf(screen.k.w.document.body)
const buttonNamed = (screen: Screen, label: string) => screen.k.all('button').find((node) => (node.getAttribute('aria-label') ?? textOf(node)) === label)
const asked = (screen: Screen) => screen.calls.map((call) => `${call.method} ${call.path.replace(/^.*\/api/, '')}`)

describe('the HR debrief', () => {
  it('names the candidate and the role and gives the interview\'s facts, the link and the instructions for the panel', async () => {
    const screen = await openDebrief()
    const page = text(screen)

    assert.match(page, /Aarav Shah/)
    assert.match(page, /Mathematics Teacher, Interview 2/)
    assert.match(page, /When 12 Jan 2099 at 2:05 pm/)
    assert.match(page, /How long 45 minutes/)
    assert.match(page, /Where Room 7/)
    assert.match(page, /How Video call/)
    const link = screen.k.all('a').find((node) => node.getAttribute('href') === 'https://meet.example.test/room-7')
    assert.ok(link, 'the meeting link is a link')
    assert.match(link.getAttribute('rel') ?? '', /noopener/)
    assert.match(page, /Instructions for the panel Ask about classroom technology\./)
    assert.deepEqual(asked(screen).filter((call) => call.startsWith('GET')), ['GET /interview-schedules/71/brief'])
  })

  it('says how many scorecards are in and how many are overdue (the organisation sets how late is overdue: Master Setup > Interview rules)', async () => {
    const screen = await openDebrief()

    assert.match(text(screen), /1 of 3 scorecards are in\./)
    assert.match(text(screen), /1 scorecard is overdue\./)
    assert.doesNotMatch(text(screen), /more than a day late/)
  })

  it('lists every person with where they stand in words, the guest as one, and the reason somebody was excused', async () => {
    const screen = await openDebrief()
    const rows = screen.k.all('[data-testid="debrief-person"]').map((node) => textOf(node))

    assert.equal(rows.length, 4)
    assert.match(rows[0], /Meera Shah Submitted Edited/)
    assert.match(rows[1], /Dev Patel Draft saved/)
    assert.match(rows[2], /Isha Rao On leave that week Not asked/)
    assert.match(rows[3], /Dr Rao \(outside guest\) Not submitted/)
  })

  it('offers the one action that fits each person, by name', async () => {
    const screen = await openDebrief()

    assert.ok(buttonNamed(screen, 'Send back: Meera Shah'), 'a submitted scorecard can be sent back')
    assert.ok(buttonNamed(screen, 'Excuse: Dev Patel'))
    assert.ok(buttonNamed(screen, 'Ask again: Isha Rao'), 'an excused person can be asked again')
    assert.ok(buttonNamed(screen, 'Excuse: Dr Rao'))
    assert.equal(buttonNamed(screen, 'Send back: Dev Patel'), undefined, 'there is nothing to send back from a draft')
  })

  it('asks before it sends a scorecard back, does it on the second press and reloads', async () => {
    const screen = await openDebrief({
      respond: (call) => (call.method === 'POST' && call.path.endsWith('/participants/1/send-back') ? { status: true, message: 'Sent back. The interviewer can change it and submit it again.', data: { changed: true } } : undefined),
    })

    await screen.k.click(buttonNamed(screen, 'Send back: Meera Shah') as Element)
    assert.match(text(screen), /Send this scorecard back to Meera Shah\? They can change it and submit it again/)
    assert.deepEqual(asked(screen).filter((call) => call.startsWith('POST')), [], 'nothing yet: it asked first')

    await screen.k.click(screen.k.one('[role="alertdialog"] button') as Element)
    await screen.k.tick(80)

    assert.deepEqual(asked(screen).filter((call) => call.startsWith('POST')), ['POST /interview-schedules/71/participants/1/send-back'])
    assert.match(text(screen), /Sent back\. The interviewer can change it and submit it again\./)
    assert.equal(asked(screen).filter((call) => call.startsWith('GET /interview-schedules/71/brief')).length, 2, 'the debrief reloaded')
  })

  it('"Keep it" does nothing', async () => {
    const screen = await openDebrief()

    await screen.k.click(buttonNamed(screen, 'Send back: Meera Shah') as Element)
    await screen.k.click(screen.k.all('[role="alertdialog"] button').find((node) => textOf(node) === 'Keep it') as Element)

    assert.equal(screen.k.one('[role="alertdialog"]'), null)
    assert.deepEqual(asked(screen).filter((call) => call.startsWith('POST')), [])
  })

  it('excuses somebody and asks somebody again with one press each, and says what the server said', async () => {
    const screen = await openDebrief({
      respond: (call) => {
        if (call.method !== 'POST') return undefined
        if (call.path.endsWith('/participants/4/waive')) return { status: true, message: 'Excused. They will not be asked for a scorecard.', data: { changed: true } }
        if (call.path.endsWith('/participants/3/resolve')) return { status: true, message: 'Done. They will be asked for a scorecard again.', data: { changed: true } }
        return undefined
      },
    })

    await screen.k.click(buttonNamed(screen, 'Excuse: Dr Rao') as Element)
    await screen.k.tick(80)
    assert.match(text(screen), /Excused\. They will not be asked for a scorecard\./)

    await screen.k.click(buttonNamed(screen, 'Ask again: Isha Rao') as Element)
    await screen.k.tick(80)
    assert.match(text(screen), /Done\. They will be asked for a scorecard again\./)
    assert.deepEqual(asked(screen).filter((call) => call.startsWith('POST')), ['POST /interview-schedules/71/participants/4/waive', 'POST /interview-schedules/71/participants/3/resolve'])
  })

  it('shows a refusal in the server\'s own sentence and changes nothing on the page', async () => {
    const screen = await openDebrief({ respond: (call) => (call.method === 'POST' ? failure(422, 'This person has already submitted a scorecard.') : undefined) })

    await screen.k.click(buttonNamed(screen, 'Excuse: Dev Patel') as Element)
    await screen.k.tick(80)

    assert.match(text(screen), /This person has already submitted a scorecard\./)
    assert.ok(screen.k.one('[role="alert"]'))
  })

  it('draws the matrix: criteria down the side, the interviewers across the top, a draft as a fact and never as words', async () => {
    const screen = await openDebrief()
    const table = screen.k.one('[data-testid="scorecard-matrix"] table') as Element
    const heads = Array.from(table.querySelectorAll('thead th')).map((node) => textOf(node))

    assert.deepEqual(heads, ['Criterion', 'Meera Shah Submitted, edited', 'Dev Patel Draft saved', 'Isha Rao Not asked', 'Dr Rao Not submitted'])
    const rows = Array.from(table.querySelectorAll('tbody tr')).map((row) => Array.from(row.children).map((cell) => textOf(cell)))

    assert.deepEqual(rows[0], ['Problem solving Role asks for level 3', '4. Advanced Practice Quick to see the method', 'No scorecard', 'No scorecard', 'No scorecard'])
    assert.deepEqual(rows[1], ['Communication', 'Not assessed', 'No scorecard', 'No scorecard', 'No scorecard'])
    assert.deepEqual(rows[2], ['Overall', 'Yes', 'No scorecard', 'No scorecard', 'No scorecard'])
    assert.equal(rows[3][0], 'Comment')
    assert.match(rows[3][1], /MERA-COMMENT: a calm, well planned interview\./)
    assert.deepEqual(rows[3].slice(2), ['-', '-', '-'])
    assert.equal(rows[4][1], 'Plans lessons well')
    assert.equal(rows[5][1], 'Nothing written')
    assert.doesNotMatch(text(screen), /SENTINEL-DRAFT-WORDS/)
    assert.doesNotMatch(table.innerHTML, /SENTINEL-DRAFT-WORDS/)
  })

  it('lists the feedback from before scorecards had an author apart, read-only, as "Author not recorded"', async () => {
    const screen = await openDebrief()
    const old = screen.k.all('[data-testid="legacy-feedback"]').map((node) => textOf(node))

    assert.equal(old.length, 1)
    assert.match(old[0], /Author not recorded, 2026-11-01/)
    assert.match(old[0], /Overall: Hire/)
    assert.match(old[0], /Skills 7 of 10/)
    assert.match(old[0], /Old words of an old form\./)
    assert.match(text(screen), /Written before scorecards had an author\. It is kept as it was and is not counted as a scorecard\./)
    assert.equal(screen.k.all('[data-testid="legacy-feedback"] button').length, 0)
  })

  it('draws nothing of the HR pack beyond the name and the role', async () => {
    const screen = await openDebrief()
    const everything = screen.k.w.document.body.innerHTML + text(screen)

    for (const sentinel of ['SENTINEL-EMAIL', '987654', 'SENTINEL-OFFER']) assert.ok(!everything.includes(sentinel), `the page must not carry ${sentinel}`)
  })

  it('says so once, and keeps the facts, on a server that has not run the two database updates', async () => {
    const old = clone(DEBRIEF)
    old.ready = false
    old.participants = []
    old.scorecards = []
    old.criteria = []
    old.legacy_feedback = []
    const screen = await openDebrief({ debrief: ok(old) })
    const page = text(screen)

    assert.match(page, /Scorecards need a database update that has not been applied on this server yet\./)
    assert.match(page, /Aarav Shah/)
    assert.match(page, /Where Room 7/)
    assert.equal(screen.k.all('[data-testid="scorecard-matrix"]').length, 0)
  })

  it('says "not found" for an interview of another organisation and shows a refusal as a sentence with a way to try again', async () => {
    const missing = await openDebrief({ debrief: failure(404, 'Interview not found.') })
    assert.match(text(missing), /This interview was not found\./)

    await disposeAll()
    active?.restore()
    const refused = await openDebrief({ debrief: failure(409, 'This needs a database update that has not been applied yet.') })
    assert.match(text(refused), /This needs a database update that has not been applied yet\./)
  })

  it('has an empty matrix say so in a sentence when nobody is on the interview', async () => {
    const empty = clone(DEBRIEF)
    empty.participants = []
    empty.scorecards = []
    empty.counts = { expected: 0, submitted: 0, pending: 0, overdue: 0 }
    const screen = await openDebrief({ debrief: ok(empty) })

    assert.match(text(screen), /Nobody is on this interview yet/)
    assert.match(text(screen), /Nobody has been asked for a scorecard yet\./)
  })
})
