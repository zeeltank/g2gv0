import assert from 'node:assert/strict'
import { afterEach, describe, it } from 'node:test'
import { disposeAll } from '../scaffolds/dom-test-kit'
import { choose, textOf, typeInto } from '../fields/dom-helpers'
import { myTalentScreen } from './my-talent-kit'
import { designBreaches } from './my-test-kit'
import type { InterviewTransport, MyScorecard, ScorecardAnswer, ScorecardInput } from '../../types/my-interviews'

/**
 * THE SCORECARD FORM (Talent interviewer programme, wave 2, 26 Dec 2026, slice S4): what an interviewer fills in for ONE interview. The REAL component in a fake browser; only the
 * transport (what the form saves and submits through) is a stand-in, and it answers in the shape of hp_erp's InterviewScorecardService.
 *
 * EXPECTED, written before the assertions:
 *   the form    the criteria the server proposed, each with a rating list in the ORGANISATION's five words and "Not assessed", an optional note, then four labelled overall choices (none
 *               chosen), a comment, strengths and concerns, and one Submit button
 *   draft       a change saves by itself a moment later, once, with the ratings keyed by criterion; the form says "Saving" and then "Saved"
 *   submit      the three rules of the server are checked first, each in its own sentence, and nothing is sent; a complete form is sent whole, once; the server's refusal is shown and the typing stays
 *   after       "Your scorecard is in", "You can still change it" with the hours; a change is saved with its own button and then says "Edited"; past the window it is locked and draws no control
 *   cannot      before the interview starts, for a cancelled one or after "I did not attend" there is a sentence and no form; "I did not attend" is its own quiet button and "I did attend" takes it back
 *   words       no uppercase label, no colour alone, no exclamation mark, no emoji
 */

type Screen = Awaited<ReturnType<typeof myTalentScreen>>

let active: Screen | null = null

afterEach(async () => {
  active?.restore()
  active = null
  await disposeAll()
})

const SCALE = [
  { level: 1, word: 'Awareness' }, { level: 2, word: 'Working Knowledge' }, { level: 3, word: 'Applied Expertise' }, { level: 4, word: 'Advanced Practice' }, { level: 5, word: 'Strategic Leadership' },
]

const CARD: MyScorecard = {
  available: true, reason: null, message: null, status: 'none', scale: SCALE,
  recommendations: [{ value: 'strong_no', label: 'Strong no' }, { value: 'no', label: 'No' }, { value: 'yes', label: 'Yes' }, { value: 'strong_yes', label: 'Strong yes' }],
  criteria: [
    { key: 'c7', name: 'Problem solving', level: null, required_level: 3, note: '', anchors: { 3: 'Chooses the right method and checks the answer.' } },
    { key: 'communication', name: 'Communication', level: null, required_level: null, note: '' },
  ],
  recommendation: null, comments: '', strengths: '', concerns: '', submitted_at: null, edited: false, can_amend: false, locked: false, entered_by_hr: false,
  min_comment: 10, edit_window_hours: 24, feedback_due: true, overdue: false,
}

const clone = <T,>(value: T): T => JSON.parse(JSON.stringify(value))

interface Sent {
  kind: 'save' | 'submit' | 'attendance'
  input?: ScorecardInput
  attended?: boolean
}

/** A transport that records what it was given and answers like the server does: `answer` decides the card that comes back. */
function transportOf(sent: Sent[], answer: (kind: Sent['kind'], input?: ScorecardInput) => ScorecardAnswer | Promise<ScorecardAnswer>): InterviewTransport {
  return {
    save: async (input) => { sent.push({ kind: 'save', input }); return answer('save', input) },
    submit: async (input) => { sent.push({ kind: 'submit', input }); return answer('submit', input) },
    attendance: async (attended) => { sent.push({ kind: 'attendance', attended }); return answer('attendance') },
  }
}

const card = (over: Partial<MyScorecard> = {}): MyScorecard => ({ ...clone(CARD), ...over })
const reply = (scorecard: MyScorecard, message = 'Saved.', changed = true): ScorecardAnswer => ({ message, changed, scorecard })

async function openForm(scorecard: MyScorecard, transport: InterviewTransport, extra: Record<string, unknown> = {}) {
  const screen = await myTalentScreen({ respond: () => undefined })
  active = screen
  const { InterviewScorecardForm } = await import('../../components/domain/talent/interviews/interview-scorecard-form')
  await screen.mount(screen.k.h(InterviewScorecardForm, { scorecard, transport, autosaveMs: 15, ...extra } as never), 60)
  return screen
}

const text = (screen: Screen) => textOf(screen.k.w.document.body)
const buttonWith = (screen: Screen, words: string) => screen.k.all('button').find((node) => textOf(node).includes(words))

async function fillComplete(screen: Screen) {
  await choose(screen.k, screen.k.one('#rate-c7') as Element, '2')
  await screen.k.click(screen.k.all('input[type="radio"]').find((node) => (node.parentElement?.textContent ?? '').includes('Yes') && !(node.parentElement?.textContent ?? '').includes('Strong')) as Element)
  await typeInto(screen.k, screen.k.one('#scorecard-comments') as Element, 'A calm interview with clear examples.')
}

describe('the scorecard form', () => {
  it('draws the criteria with the organisation\'s five words and "Not assessed", four overall choices with none chosen, and one Submit', async () => {
    const screen = await openForm(card(), transportOf([], () => reply(card())))
    const page = text(screen)

    assert.match(page, /Problem solving/)
    assert.match(page, /The role asks for level 3: Applied Expertise\./)
    assert.match(page, /Communication/)
    const rating = screen.k.one('#rate-c7') as HTMLSelectElement
    assert.deepEqual(Array.from(rating.options).map((option) => option.textContent), ['Not assessed', '1. Awareness', '2. Working Knowledge', '3. Applied Expertise', '4. Advanced Practice', '5. Strategic Leadership'])
    assert.equal(rating.value, '')
    assert.deepEqual(screen.k.all('input[type="radio"]').map((node) => (node.parentElement?.textContent ?? '').trim()), ['Strong no', 'No', 'Yes', 'Strong yes'])
    assert.equal(screen.k.all('input[type="radio"]').filter((node) => (node as HTMLInputElement).checked).length, 0, 'nothing is pre-chosen')
    assert.ok(screen.k.one('label[for="rate-c7"]'), 'a visible label over the rating')
    assert.ok(screen.k.one('label[for="note-c7"]'), 'and over the note')
    assert.match(page, /Your comment \(at least 10 characters\)/)
    assert.match(page, /Strengths \(optional\)/)
    assert.match(page, /Concerns \(optional\)/)
    assert.ok(buttonWith(screen, 'Submit scorecard'))
    assert.ok(buttonWith(screen, 'I did not attend'), 'a quiet button of its own')
  })

  it('shows what each level looks like for a competency the organisation has described', async () => {
    const screen = await openForm(card(), transportOf([], () => reply(card())))

    assert.doesNotMatch(text(screen), /Chooses the right method/)
    await choose(screen.k, screen.k.one('#rate-c7') as Element, '3')
    assert.match(text(screen), /At this level: Chooses the right method and checks the answer\./)
  })

  it('saves a draft by itself once, a moment after the last change, with the ratings keyed by criterion and says Saving and then Saved', async () => {
    const sent: Sent[] = []
    // The pause is a real timer (the kit's tick is real too), so it must be far longer than the three changes take even on a machine that is busy with other test runs: with 15 ms the
    // pause could run out between two changes and the test failed once in a whole-folder run (26 Dec 2026). The screen's own pause is 1500 ms.
    const screen = await openForm(card(), transportOf(sent, () => reply(card({ status: 'draft' }))), { autosaveMs: 1200 })

    await choose(screen.k, screen.k.one('#rate-c7') as Element, '2')
    await typeInto(screen.k, screen.k.one('#note-c7') as Element, 'Slow to start, sound method')
    await typeInto(screen.k, screen.k.one('#scorecard-comments') as Element, 'Notes so far')
    assert.equal(sent.length, 0, 'nothing is sent while the person is still typing')

    await screen.k.tick(1700)

    assert.equal(sent.length, 1, 'one save for three changes')
    assert.equal(sent[0].kind, 'save')
    assert.deepEqual(sent[0].input, {
      ratings: [{ key: 'c7', level: 2, note: 'Slow to start, sound method' }, { key: 'communication', level: null, note: '' }],
      recommendation: null, comments: 'Notes so far', strengths: '', concerns: '',
    })
    assert.match(text(screen), /Saved/)
  })

  it('keeps what was typed and says so when a draft could not be saved', async () => {
    const screen = await openForm(card(), transportOf([], () => { throw new Error('The server is busy.') }))

    await typeInto(screen.k, screen.k.one('#scorecard-comments') as Element, 'Still here after a failure')
    await screen.k.tick(120)

    assert.equal((screen.k.one('#scorecard-comments') as HTMLTextAreaElement).value, 'Still here after a failure')
    assert.match(text(screen), /The server is busy\./)
    assert.ok(screen.k.one('[role="alert"]'))
  })

  it('checks the three rules before it sends anything, each in its own sentence', async () => {
    const sent: Sent[] = []
    const screen = await openForm(card(), transportOf(sent, () => reply(card({ status: 'submitted' }))), { autosave: false })

    await screen.k.click(buttonWith(screen, 'Submit scorecard') as Element)
    assert.match(text(screen), /Rate at least one criterion before you submit\./)

    await choose(screen.k, screen.k.one('#rate-c7') as Element, '2')
    await screen.k.click(buttonWith(screen, 'Submit scorecard') as Element)
    assert.match(text(screen), /Choose your overall recommendation before you submit\./)

    await screen.k.click(screen.k.all('input[type="radio"]').find((node) => (node.parentElement?.textContent ?? '').trim() === 'No') as Element)
    await typeInto(screen.k, screen.k.one('#scorecard-comments') as Element, 'too short')
    await screen.k.click(buttonWith(screen, 'Submit scorecard') as Element)
    assert.match(text(screen), /Write a comment of at least 10 characters before you submit\./)

    assert.equal(sent.length, 0, 'not one request went out')
  })

  it('sends a complete form whole, once, then says it is in and that it can still be changed for 24 hours', async () => {
    const sent: Sent[] = []
    let submitted = 0
    const screen = await openForm(card(), transportOf(sent, (kind) => reply(card({ status: 'submitted', submitted_at: '2027-03-10T12:00:00+00:00', can_amend: true, recommendation: 'yes' }), kind === 'submit' ? 'Scorecard submitted.' : 'Saved.')), {
      autosave: false, onSubmitted: () => { submitted += 1 },
    })

    await fillComplete(screen)
    await screen.k.click(buttonWith(screen, 'Submit scorecard') as Element)
    await screen.k.tick(40)

    assert.deepEqual(sent.map((item) => item.kind), ['submit'])
    assert.deepEqual(sent[0].input?.ratings, [{ key: 'c7', level: 2, note: '' }, { key: 'communication', level: null, note: '' }])
    assert.equal(sent[0].input?.recommendation, 'yes')
    assert.equal(sent[0].input?.comments, 'A calm interview with clear examples.')
    assert.equal(submitted, 1, 'the brief is told once, so it can open the others\' scorecards')
    assert.match(text(screen), /Your scorecard is in\. You can still change it\. It locks 24 hours after you submitted it\./)
    assert.ok(buttonWith(screen, 'Save changes'))
    assert.equal(buttonWith(screen, 'Submit scorecard'), undefined)
    assert.equal(buttonWith(screen, 'I did not attend'), undefined, 'a person who has submitted was there')
  })

  it('shows the server\'s own sentence when it refuses a submission and keeps everything that was typed', async () => {
    const screen = await openForm(card(), transportOf([], () => { throw Object.assign(new Error('The scorecard opens when the interview starts.'), { status: 422 }) }), { autosave: false })

    await fillComplete(screen)
    await screen.k.click(buttonWith(screen, 'Submit scorecard') as Element)
    await screen.k.tick(40)

    assert.match(text(screen), /The scorecard opens when the interview starts\./)
    assert.equal((screen.k.one('#scorecard-comments') as HTMLTextAreaElement).value, 'A calm interview with clear examples.')
    assert.ok(buttonWith(screen, 'Submit scorecard'), 'still there to press again')
  })

  it('changes a submitted scorecard with its own button, says Edited, and a change that breaks a rule is refused like a submission', async () => {
    const sent: Sent[] = []
    const submitted = card({ status: 'submitted', can_amend: true, recommendation: 'yes', comments: 'A calm interview with clear examples.', criteria: [{ ...CARD.criteria[0], level: 2 }, CARD.criteria[1]] })
    const screen = await openForm(submitted, transportOf(sent, () => reply({ ...submitted, edited: true }, 'Scorecard updated.')))

    await typeInto(screen.k, screen.k.one('#scorecard-comments') as Element, 'short')
    await screen.k.tick(80)
    assert.equal(sent.length, 0, 'a submitted scorecard does not autosave')

    await screen.k.click(buttonWith(screen, 'Save changes') as Element)
    assert.match(text(screen), /Write a comment of at least 10 characters before you submit\./)
    assert.equal(sent.length, 0)

    await typeInto(screen.k, screen.k.one('#scorecard-comments') as Element, 'Corrected after a second look at my notes.')
    await screen.k.click(buttonWith(screen, 'Save changes') as Element)
    await screen.k.tick(40)

    assert.deepEqual(sent.map((item) => item.kind), ['save'])
    assert.match(text(screen), /Your scorecard is in \(Edited\)\./)
  })

  it('is read-only words and no control once the window has passed', async () => {
    const locked = card({ status: 'submitted', locked: true, can_amend: false, edited: true, recommendation: 'strong_yes', comments: 'My comment stays.', criteria: [{ ...CARD.criteria[0], level: 4, note: 'Quick' }, CARD.criteria[1]] })
    const screen = await openForm(locked, transportOf([], () => reply(locked)))
    const page = text(screen)

    assert.match(page, /Your scorecard is in \(Edited\)\. It is locked: it was submitted more than 24 hours ago\. Ask HR to send it back if it needs to change\./)
    assert.match(page, /Problem solving: Advanced Practice \(Quick\)/)
    assert.match(page, /Communication: Not assessed/)
    assert.match(page, /Overall: Strong yes/)
    assert.match(page, /My comment stays\./)
    assert.equal(screen.k.all('select, input, textarea, button').length, 0, 'nothing to press or type in')
  })

  it('says why in a sentence and draws no form when the interview has not started, was cancelled, or the person was excused', async () => {
    for (const [reason, message, expected] of [
      ['not_started', null, /The scorecard opens when the interview starts\./],
      ['cancelled', 'This interview was cancelled, so there is nothing to rate.', /This interview was cancelled, so there is nothing to rate\./],
      ['waived', null, /HR has excused you from giving feedback on this interview\./],
    ] as const) {
      await disposeAll()
      active?.restore()
      const screen = await openForm(card({ available: false, reason, message }), transportOf([], () => reply(card())))

      assert.match(text(screen), expected, reason)
      assert.equal(screen.k.all('select, textarea, input').length, 0, `${reason}: no form`)
    }
  })

  it('"I did not attend" asks the server, replaces the form with a sentence and "I did attend" takes it back', async () => {
    const sent: Sent[] = []
    const gone = card({ available: false, reason: 'did_not_attend', message: 'You said you did not attend this interview. Say that you did attend if you want to give feedback.' })
    const screen = await openForm(card(), transportOf(sent, (kind, _input) => (kind === 'attendance' && sent[sent.length - 1].attended === false ? reply(gone, 'Noted. You will not be asked for a scorecard.') : reply(card(), 'Noted. You will be asked for a scorecard.'))), { autosave: false })

    await screen.k.click(buttonWith(screen, 'I did not attend') as Element)
    await screen.k.tick(40)

    assert.deepEqual(sent, [{ kind: 'attendance', attended: false }])
    assert.match(text(screen), /You said you did not attend this interview\./)
    assert.equal(screen.k.all('select').length, 0)

    await screen.k.click(buttonWith(screen, 'I did attend') as Element)
    await screen.k.tick(40)

    assert.deepEqual(sent.map((item) => item.attended), [false, true])
    assert.ok(screen.k.one('#rate-c7'), 'the form is back')
  })

  it('tells HR\'s typing apart: a scorecard entered for the person says so', async () => {
    const screen = await openForm(card({ entered_by_hr: true }), transportOf([], () => reply(card())))

    assert.match(text(screen), /This scorecard was entered for you by HR\./)
  })
})

describe('the design rules of the Talent screens, as a gate over the files of the scorecard', () => {
  it('has no hex colour, palette colour, gradient, glow, tracked or uppercase label, emoji, exclamation mark, browser date format or click on a non-control', () => {
    const files = [
      'components/domain/talent/interviews/interview-scorecard-form.tsx',
      'components/domain/talent/interviews/scorecard-matrix.tsx',
      'components/domain/talent/interviews/interview-debrief.tsx',
      'components/domain/talent/interviews/interview-debrief-sheet.tsx',
      'components/domain/talent/interviews/feedback-submit-panel.tsx',
      'components/domain/talent/interviews/scorecard-format.ts',
      'services/talent/interview-debrief.ts',
    ]

    assert.deepEqual(designBreaches(files), [])
  })
})
