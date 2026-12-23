/**
 * THE SELF-REVIEW ON "MY PERFORMANCE" (23 Dec 2026, track FE-C of hp_erp docs/talent-management/SELF-REVIEW-AND-AUDIT-CONTRACT.md).
 *
 * Part one is the pure helpers (lib/talent/my-self-review.ts): when the button is offered and what it says, the choices of the rating, what counts as a change, what is sent,
 * where each sentence of the server belongs. Part two is the real screen: the real Performance entry, hooks, service, API client, side sheet, rating selector and confirm
 * dialog in a fake browser, signed in as an employee, with only `fetch` replaced by a stand-in for the Performance controller that answers the way the contract says it does
 * (rows carry `rating_scale` and `can_self_review`; PUT with `self_rating` and `self_comments`; 403 "Your self-review is closed..." once the manager has the review; 422
 * sentences of its own). Pinned:
 *   - the button is offered exactly when the server says `can_self_review` is true, and says Edit instead of Write once something is saved; an older server (no flags) offers nothing;
 *   - the rating is one choice per whole point of the cycle's scale (3, 5, 10), a saved 3.4 is a choice of its own, and comments stop at 5,000 characters with a live count;
 *   - nothing is sent until Save, Save is off until something changed, and the request is a PUT to that review with `self_rating` and `self_comments` and NOTHING else;
 *   - the server's sentences land where they belong (beside the rating, beside the comments, at the top), what was typed is kept, and a 403 turns the sheet into a read-only view;
 *   - closing with something unsaved asks first; focus returns to the button that opened the sheet on Escape, Cancel and after a save;
 *   - after a save: a notice, the list asked again behind the sheet without being blanked, and the row shows what the server stored.
 */
/* eslint-disable @typescript-eslint/no-require-imports -- the components come in through `require`, see lib/talent/my-test-kit.ts */
import assert from 'node:assert/strict'
import { afterEach, describe, it } from 'node:test'
import { absent, cleanup, waitFor } from '../screen-access/harness'
import {
  ME,
  buttonNamed,
  callsTo,
  codeOf,
  designBreaches,
  mountScreen,
  pageText,
  performanceList,
  refused,
  textOf,
  typeInto,
  type Answerer,
  type Call,
  type Reply,
} from './my-test-kit'
import {
  COMMENTS_TOO_LONG,
  SAVED_NOTICE,
  SELF_COMMENTS_MAX,
  canSelfReview,
  commentsAreTooLong,
  countWords,
  draftOf,
  formatCount,
  hasChanges,
  hasSavedSelfReview,
  isClosedBy,
  normalComments,
  payloadOf,
  pointsOf,
  ratingChoices,
  savedRatingWords,
  selfReviewButtonWords,
  sentencesOf,
} from './my-self-review'

afterEach(cleanup)

/* ------------------------------------------------------------------ *
 * Part one: the pure helpers
 * ------------------------------------------------------------------ */

const failureOf = (kind: 'session' | 'refused' | 'missing' | 'rule' | 'network' | 'fault', message: string, fields: Record<string, string> = {}) => ({ kind, message, fields })

describe('when the button is offered, and what it says', () => {
  it('is offered only when the server said `true`: false, nothing, null and look-alikes offer nothing', () => {
    assert.equal(canSelfReview({ can_self_review: true }), true)
    for (const not of [false, undefined, null, 'true', 1, 'yes', 0]) {
      assert.equal(canSelfReview({ can_self_review: not as never }), false, `${String(not)}`)
    }
    assert.equal(canSelfReview({}), false, 'an older server sends no flag at all')
  })

  it('says Write until a rating or some comments are saved, then Edit', () => {
    assert.equal(selfReviewButtonWords({ self_rating: null, self_comments: null }), 'Write your self-review')
    assert.equal(selfReviewButtonWords({ self_rating: null, self_comments: '   \n ' }), 'Write your self-review', 'spaces are not comments')
    assert.equal(selfReviewButtonWords({ self_rating: 4, self_comments: null }), 'Edit your self-review')
    assert.equal(selfReviewButtonWords({ self_rating: null, self_comments: 'Led the audit' }), 'Edit your self-review')
    assert.equal(selfReviewButtonWords({ self_rating: 0, self_comments: null }), 'Edit your self-review', 'a rating of 0 is a rating')
    assert.equal(hasSavedSelfReview({ self_rating: 3.4, self_comments: '' }), true)
  })
})

describe('the points a review is rated on', () => {
  it('is what the server sent from 3 to 10, and 5 for anything else', () => {
    for (const points of [3, 4, 5, 7, 10]) assert.equal(pointsOf({ rating_scale: points }), points)
    for (const odd of [undefined, 2, 11, 0, -5, 7.5, 'many', null]) assert.equal(pointsOf({ rating_scale: odd as never }), 5, `${String(odd)}`)
  })
})

describe('the choices of the rating', () => {
  const words = (points: number, saved?: unknown) => ratingChoices(points, saved).map((choice) => choice.label)
  const values = (points: number, saved?: unknown) => ratingChoices(points, saved).map((choice) => choice.value)

  it('is one choice for each whole point, 1 (lowest) to N (highest), for a scale of 3, 5 and 10', () => {
    assert.deepEqual(words(3), ['1 (lowest)', '2', '3 (highest)'])
    assert.deepEqual(words(5), ['1 (lowest)', '2', '3', '4', '5 (highest)'])
    assert.deepEqual(words(10), ['1 (lowest)', '2', '3', '4', '5', '6', '7', '8', '9', '10 (highest)'])
    assert.deepEqual(values(5), ['1', '2', '3', '4', '5'])
    assert.equal(values(10).length, 10)
  })

  it('offers a saved rating that is not a whole point as a choice of its own, in its place', () => {
    assert.deepEqual(words(5, 3.4), ['1 (lowest)', '2', '3', '3.4', '4', '5 (highest)'])
    assert.deepEqual(values(5, 3.4), ['1', '2', '3', '3.4', '4', '5'])
    assert.deepEqual(words(5, 4.5).slice(-3), ['4', '4.5', '5 (highest)'])
    assert.deepEqual(words(3, '2.5'), ['1 (lowest)', '2', '2.5', '3 (highest)'], 'a rating sent as text is read as a number')
    assert.deepEqual(words(5, 0).slice(0, 2), ['0', '1 (lowest)'], 'a saved 0 is not rounded up to 1')
    assert.deepEqual(words(5, 6).slice(-2), ['5 (highest)', '6'], 'a rating above the scale is still shown, so it is not changed unseen')
  })

  it('adds nothing for a saved whole point, or for nothing usable', () => {
    assert.deepEqual(words(5, 4), words(5))
    assert.deepEqual(words(5, 4.0), words(5))
    for (const none of [null, undefined, '', 'abc', Number.NaN, -1]) assert.deepEqual(words(5, none), words(5), `${String(none)}`)
  })

  it('words a saved rating the way the list does, or says there is none', () => {
    assert.equal(savedRatingWords(5, 1), '1 (lowest)')
    assert.equal(savedRatingWords(5, 5), '5 (highest)')
    assert.equal(savedRatingWords(5, 3.4), '3.4')
    assert.equal(savedRatingWords(5, null), null)
  })
})

describe('what counts as a change, and what is sent', () => {
  it('starts as what is saved, with line endings as a text box writes them', () => {
    assert.deepEqual(draftOf({ self_rating: null, self_comments: null }), { rating: '', comments: '' })
    assert.deepEqual(draftOf({ self_rating: 4, self_comments: 'a\r\nb' }), { rating: '4', comments: 'a\nb' })
    assert.deepEqual(draftOf({ self_rating: 3.4, self_comments: '' }), { rating: '3.4', comments: '' })
  })

  it('is a change when the rating or the words differ, and not when only spaces or line endings do', () => {
    const saved = { self_rating: 4, self_comments: 'Led the audit\nand the close' }
    assert.equal(hasChanges(draftOf(saved), saved), false)
    assert.equal(hasChanges({ rating: '5', comments: 'Led the audit\nand the close' }, saved), true)
    assert.equal(hasChanges({ rating: '', comments: 'Led the audit\nand the close' }, saved), true)
    assert.equal(hasChanges({ rating: '4', comments: 'Led the audit' }, saved), true)
    assert.equal(hasChanges({ rating: '4', comments: '  Led the audit\r\nand the close \n\n' }, saved), false, 'spaces around the words and CRLF are not a change')
    assert.equal(hasChanges({ rating: '', comments: '' }, { self_rating: null, self_comments: null }), false)
    assert.equal(hasChanges({ rating: '', comments: '  ' }, { self_rating: null, self_comments: null }), false)
    assert.equal(hasChanges({ rating: '', comments: 'x' }, { self_rating: null, self_comments: '' }), true)
    assert.equal(hasChanges({ rating: '3.4', comments: '' }, { self_rating: 3.4, self_comments: null }), false)
  })

  it('sends exactly self_rating and self_comments: numbers, trimmed words, null for nothing', () => {
    assert.deepEqual(payloadOf({ rating: '4', comments: ' Led the audit \r\n' }), { self_rating: 4, self_comments: 'Led the audit' })
    assert.deepEqual(payloadOf({ rating: '', comments: '' }), { self_rating: null, self_comments: null })
    assert.deepEqual(payloadOf({ rating: '3.4', comments: '   ' }), { self_rating: 3.4, self_comments: null })
    assert.deepEqual(Object.keys(payloadOf({ rating: '2', comments: 'x' })).sort(), ['self_comments', 'self_rating'])
    assert.equal(normalComments(null), '')
  })
})

describe('the 5,000 characters', () => {
  it('is the number the server takes, written with a comma, in the sentence and in the count', () => {
    assert.equal(SELF_COMMENTS_MAX, 5000)
    assert.equal(formatCount(5000), '5,000')
    assert.equal(formatCount(1234), '1,234')
    assert.equal(formatCount(999), '999')
    assert.equal(formatCount(0), '0')
    assert.equal(COMMENTS_TOO_LONG, 'Your comments can have at most 5,000 characters.')
    assert.equal(countWords(''), '0 of 5,000 characters')
    assert.equal(countWords('x'.repeat(1234)), '1,234 of 5,000 characters')
  })

  it('allows exactly 5,000 and refuses one more', () => {
    assert.equal(commentsAreTooLong('x'.repeat(5000)), false)
    assert.equal(commentsAreTooLong('x'.repeat(5001)), true)
    assert.equal(commentsAreTooLong(''), false)
  })
})

describe('where each sentence of the server belongs', () => {
  it('puts a 422 about the rating beside the rating, and about the comments beside the comments', () => {
    assert.deepEqual(sentencesOf(failureOf('rule', 'A rating on this cycle is from 0 to 5.', { self_rating: 'A rating on this cycle is from 0 to 5.' })), {
      rating: 'A rating on this cycle is from 0 to 5.',
      comments: undefined,
      top: undefined,
    })
    const both = sentencesOf(failureOf('rule', 'x', { self_rating: 'r', self_comments: 'c' }))
    assert.equal(both.rating, 'r')
    assert.equal(both.comments, 'c')
    assert.equal(both.top, undefined)
  })

  it('puts a sentence about any other field at the top, and keeps the box sentences beside their boxes', () => {
    const mixed = sentencesOf(failureOf('rule', 'x', { self_rating: 'r', is_draft: 'The draft flag is wrong.' }))
    assert.equal(mixed.rating, 'r')
    assert.equal(mixed.top, 'The draft flag is wrong.')
    assert.deepEqual(sentencesOf(failureOf('rule', 'The draft flag is wrong.', { is_draft: 'The draft flag is wrong.' })), { top: 'The draft flag is wrong.' })
  })

  it('puts everything that is not a box rule at the top, in the server\'s own words', () => {
    for (const kind of ['refused', 'network', 'fault', 'session', 'missing'] as const) {
      assert.deepEqual(sentencesOf(failureOf(kind, `said ${kind}`)), { top: `said ${kind}` })
    }
  })

  it('treats only a 403 as "this self-review is closed"', () => {
    assert.equal(isClosedBy(failureOf('refused', 'Your self-review is closed: your manager has your review now.')), true)
    for (const kind of ['rule', 'network', 'fault', 'session', 'missing'] as const) assert.equal(isClosedBy(failureOf(kind, 'x')), false, kind)
  })
})

/* ------------------------------------------------------------------ *
 * Part two: the real screen
 * ------------------------------------------------------------------ */

const PERFORMANCE_ROW = '/module/talent-management/performance-reviews-and-appraisals'
const COMPENSATION_ROW = '/module/talent-management/compensation'
const CLOSED = 'Your self-review is closed: your manager has your review now.'
const REFUSAL_5 = 'A rating on this cycle is from 0 to 5.'

type Row = Record<string, unknown> & { id: number; stage: string; rating_scale?: number; self_rating: number | null; self_comments: string | null }

/** A review as the Performance list sends it to the person it is about (what is still being decided about them is null). */
const review = (over: Record<string, unknown> = {}): Row =>
  ({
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
    manager_rating: null,
    calibrated_rating: null,
    overall_rating: null,
    overall_rating_label: null,
    potential_rating: null,
    potential_rating_label: null,
    is_draft: false,
    self_comments: null,
    manager_comments: null,
    due_date: '2027-01-15',
    due_label: '15 Jan 2027',
    is_overdue: false,
    rating_scale: 5,
    can_self_review: true,
    ...over,
  }) as Row

interface World {
  reviews?: Row[]
  /** Answers first, by "METHOD /path", so a test can make one call fail. */
  on?: Record<string, (call: Call) => Reply | null>
  /** What a server that changes what it is given stores (and answers with): the words come back as this says, not as they were sent. */
  keep?: (words: { self_rating: number | null; self_comments: string | null }) => { self_rating: number | null; self_comments: string | null }
}

/**
 * A stand-in for the Performance controller, as far as the self-review goes: the list of the person's own reviews, and PUT /performance/reviews/{id} with the rules of the
 * contract (403 once the review is past the self-review stage, 422 with a sentence for a rating outside the scale or comments over 5,000). It keeps what it was given, so
 * the list asked for again afterwards shows it.
 */
function selfReviewServer(world: World = {}) {
  const state = { reviews: (world.reviews ?? [review()]).map((row) => ({ ...row })) }
  const answer: Answerer = (call) => {
    const key = `${call.method} ${call.path.replace(/^.*\/api/, '')}`
    const custom = world.on?.[key]
    if (custom) {
      const reply = custom(call)
      if (reply) return reply
    }
    if (key === 'GET /performance/reviews') return performanceList(state.reviews.map((row) => ({ ...row })))
    if (key === 'GET /performance/goals' || key === 'GET /performance/appraisals') return performanceList([])

    const put = /^PUT \/performance\/reviews\/(\d+)$/.exec(key)
    if (!put) return null
    const row = state.reviews.find((candidate) => candidate.id === Number(put[1]))
    if (!row) return refused(404, 'Review not found')
    const body = call.body ?? {}
    if (row.stage !== 'self_review') return { status: 403, body: { status: 0, message: CLOSED, ignored: Object.keys(body) } }

    const errors: Record<string, string[]> = {}
    const points = Number(row.rating_scale ?? 5)
    if (typeof body.self_rating === 'number' && (body.self_rating > points || body.self_rating < 0)) errors.self_rating = [`A rating on this cycle is from 0 to ${points}.`]
    if (typeof body.self_comments === 'string' && body.self_comments.length > SELF_COMMENTS_MAX) errors.self_comments = [COMMENTS_TOO_LONG]
    if (Object.keys(errors).length > 0) return { status: 422, body: { status: 0, message: 'The given data was invalid.', errors } }

    const sent = { self_rating: 'self_rating' in body ? (body.self_rating as number | null) : row.self_rating, self_comments: 'self_comments' in body ? (body.self_comments as string | null) : row.self_comments }
    Object.assign(row, world.keep ? world.keep(sent) : sent)
    return { status: 200, body: { status: 1, message: 'Review updated', data: { ...row } } }
  }
  /** The manager takes the review: from now on the person may not write on it. */
  const moveOn = (id: number) => {
    const row = state.reviews.find((candidate) => candidate.id === id)
    if (row) Object.assign(row, { stage: 'manager_review', stage_label: 'Manager Review', can_self_review: false })
  }
  return { state, answer, moveOn }
}

const gate = () =>
  (require('../../components/domain/talent/performance/performance-center') as typeof import('../../components/domain/talent/performance/performance-center')).PerformanceCenter

async function mountReviews(world: World = {}, pathname = PERFORMANCE_ROW) {
  const backend = selfReviewServer(world)
  const t = await mountScreen(gate, { answer: backend.answer, pathname })
  await waitFor(t.k, () => t.k.all('[aria-busy="true"]').length === 0, 'the lists to load', 80)
  return { ...t, backend }
}
type Opened = Awaited<ReturnType<typeof mountReviews>>

/** A plain boolean on purpose: a failed assert.equal on two DOM nodes would try to print both and run the process out of memory. */
const hasFocus = (t: Opened, node: Element | null | undefined) => Boolean(node) && t.k.w.document.activeElement === node

const sheetOf = (t: Opened) => t.k.one('[role="dialog"]')
const questionOf = (t: Opened) => t.k.one('[role="alertdialog"]')
const inSheet = (t: Opened, name: string) => (sheetOf(t) ? Array.from(sheetOf(t)!.querySelectorAll('button')) : []).find((button) => textOf(button) === name) as HTMLElement | undefined
const inQuestion = (t: Opened, name: string) => (questionOf(t) ? Array.from(questionOf(t)!.querySelectorAll('button')) : []).find((button) => textOf(button) === name) as HTMLElement | undefined
const labelled = (t: Opened, label: string) => {
  const found = t.k.all('[role="dialog"] label').find((candidate) => textOf(candidate) === label) as HTMLLabelElement | undefined
  return found ? t.k.one(`[id="${found.htmlFor}"]`) : null
}
const comments = (t: Opened) => labelled(t, 'Your comments') as HTMLTextAreaElement
const ratingTrigger = (t: Opened) => t.k.all('button[role="combobox"]').find((candidate) => candidate.getAttribute('aria-label') === 'Your rating') as HTMLElement
const rowOf = (t: Opened, cycle: string) => t.k.all('li').find((item) => item.querySelector('h3')?.textContent === cycle) as HTMLElement
const puts = (t: Opened, id = 301) => callsTo(t, 'PUT', `/performance/reviews/${id}`)

/** Presses "Write your self-review" (or Edit) the way a keyboard user does: focus on the button, then the press. */
async function openSheet(t: Opened, name = 'Write your self-review', focusFirst = true) {
  const button = buttonNamed(t, name)
  assert.ok(button, `"${name}" is offered`)
  if (focusFirst) button.focus()
  await t.k.click(button)
  await t.k.tick(80)
  assert.ok(sheetOf(t), 'the sheet is open')
  return button
}

/** Chooses a point of the rating the way a person does: open the list, press the choice. */
async function chooseRating(t: Opened, label: string) {
  await t.k.click(ratingTrigger(t))
  await t.k.tick(20)
  const option = t.k.all('[role="option"]').find((candidate) => textOf(candidate) === label)
  assert.ok(option, `"${label}" is offered`)
  await t.k.act(async () => {
    option.dispatchEvent(new t.k.w.MouseEvent('pointerdown', { bubbles: true, cancelable: true }))
  })
  await t.k.tick(220) // the closed list stays on the page for 150 ms (its exit animation)
}

/** Presses a button by its words: the question's when one is open (it sits above the sheet), otherwise the sheet's. */
async function press(t: Opened, name: string, wait = 80) {
  const button = questionOf(t) ? inQuestion(t, name) : inSheet(t, name)
  assert.ok(button, `"${name}" is on screen`)
  await t.k.click(button)
  await t.k.tick(wait)
}

describe('which reviews offer the self-review', () => {
  const WORLD: World = {
    reviews: [
      review({ id: 301, cycle: 'Cycle one' }),
      review({ id: 302, cycle: 'Cycle two', self_rating: 4 }),
      review({ id: 303, cycle: 'Cycle three', self_comments: 'Led the audit' }),
      review({ id: 304, cycle: 'Cycle four', stage: 'manager_review', stage_label: 'Manager Review', can_self_review: false, self_rating: 3, self_comments: 'Kept the books' }),
      review({ id: 305, cycle: 'Cycle five', rating_scale: undefined, can_self_review: undefined }),
      review({ id: 306, cycle: 'Cycle six', stage: 'completed', stage_label: 'Completed', status: 'completed', can_self_review: false, self_rating: 4, overall_rating: 4.2 }),
      review({ id: 307, cycle: 'Cycle seven', can_self_review: null }),
    ],
  }

  it('shows one button on exactly the reviews that say can_self_review is true, and none on any other', async () => {
    const t = await mountReviews(WORLD)
    const mine = (cycle: string) => Array.from(rowOf(t, cycle).querySelectorAll('button')).map((button) => textOf(button))
    assert.deepEqual(mine('Cycle one'), ['Write your self-review'])
    assert.deepEqual(mine('Cycle two'), ['Edit your self-review'], 'a rating is saved')
    assert.deepEqual(mine('Cycle three'), ['Edit your self-review'], 'comments are saved')
    assert.deepEqual(mine('Cycle four'), [], 'the manager has it')
    assert.deepEqual(mine('Cycle five'), [], 'no flag at all: an older server')
    assert.deepEqual(mine('Cycle six'), [], 'completed')
    assert.deepEqual(mine('Cycle seven'), [], 'null is not true')
    assert.equal(t.k.all('li button').filter((button) => /self-review/i.test(textOf(button))).length, 3, 'and three in all')
  })

  it('tells a screen reader which review a button is for, and that it opens a dialog', async () => {
    const t = await mountReviews(WORLD)
    for (const cycle of ['Cycle one', 'Cycle two', 'Cycle three']) {
      const button = rowOf(t, cycle).querySelector('button') as HTMLElement
      assert.equal(button.getAttribute('aria-haspopup'), 'dialog', cycle)
      const described = t.k.one(`[id="${button.getAttribute('aria-describedby')}"]`)
      assert.equal(textOf(described), cycle, 'the button is described by the name of its review')
    }
  })

  it('offers nothing at all when the server sends neither flag, and the review reads as it always did', async () => {
    const t = await mountReviews({ reviews: [review({ rating_scale: undefined, can_self_review: undefined, self_rating: 4, self_comments: 'Led the audit' })] })
    absent(buttonNamed(t, /self-review/i))
    const text = textOf(rowOf(t, 'Annual review 2026'))
    assert.ok(text.includes('Waiting for your self-review'), 'the stage is still said')
    assert.ok(text.includes('Your rating 4.0') && text.includes('Your comments: Led the audit'), text)
    absent(sheetOf(t))
    assert.deepEqual(t.server.log.filter((call) => call.method !== 'GET'), [], 'and nothing could be written')
  })

  it('shows a review past the self-review stage read only, with its rating and comments and no button', async () => {
    const t = await mountReviews(WORLD)
    const text = textOf(rowOf(t, 'Cycle four'))
    assert.ok(text.includes('With your manager'))
    assert.ok(text.includes('Your rating 3.0') && text.includes('Your comments: Kept the books'), text)
    assert.equal(rowOf(t, 'Cycle four').querySelectorAll('button').length, 0)
  })

  it('is not part of My compensation', async () => {
    const t = await mountReviews(WORLD, COMPENSATION_ROW)
    absent(buttonNamed(t, /self-review/i))
  })
})

describe('opening the sheet', () => {
  it('says what it is for, and has a rating and comments with labels that point at them, Save off and Cancel on', async () => {
    const t = await mountReviews()
    const before = t.server.log.length
    await openSheet(t)
    const sheet = sheetOf(t)!
    const text = textOf(sheet)
    assert.ok(text.includes('Your self-review'), text)
    assert.ok(text.includes('Rate your own work for Annual review 2026. Your manager reads it when your review moves on to them.'), text)

    for (const name of ['Your rating', 'Your comments']) {
      const label = t.k.all('[role="dialog"] label').find((candidate) => textOf(candidate) === name) as HTMLLabelElement | undefined
      assert.ok(label, `a visible label "${name}"`)
      assert.ok(t.k.one(`[id="${label.htmlFor}"]`), `"${name}" points at an element that exists`)
    }
    assert.ok(sheet.contains(labelled(t, 'Your rating')) && sheet.contains(labelled(t, 'Your comments')))
    assert.equal(ratingTrigger(t).getAttribute('aria-label'), 'Your rating', 'the selector has the same name as its label')
    assert.ok(labelled(t, 'Your rating')!.contains(ratingTrigger(t)), 'and the label points at the field that holds it')
    assert.equal(comments(t).tagName, 'TEXTAREA')
    assert.equal(comments(t).value, '')
    assert.equal(textOf(ratingTrigger(t)), 'Choose a rating', 'no rating yet, and the box says what to do')
    for (const control of Array.from(sheet.querySelectorAll('input, textarea'))) {
      const id = control.getAttribute('id')
      assert.ok(id && t.k.all('label').some((label) => (label as HTMLLabelElement).htmlFor === id), 'a box without a label')
    }

    assert.equal(inSheet(t, 'Save')?.hasAttribute('disabled'), true, 'nothing changed, so nothing to save')
    assert.equal(inSheet(t, 'Cancel')?.hasAttribute('disabled'), false)
    assert.equal(t.server.log.length, before, 'opening the sheet asks the server for nothing')
    assert.equal(puts(t).length, 0)
  })

  it('shows no id of anything on the sheet, and keeps to the design rules of these screens', async () => {
    const t = await mountReviews()
    await openSheet(t)
    const text = textOf(sheetOf(t))
    assert.ok(!text.includes('301') && !text.includes(String(ME)), text)
    const classes = t.k.all('[role="dialog"] [class]').map((node) => node.getAttribute('class') ?? '').join(' ')
    assert.doesNotMatch(classes, /\buppercase\b|tracking-(?:wide|wider|widest)|font-mono|font-bold|font-extrabold|font-black|bg-gradient|gradient-to/)
  })

  it('starts as what is saved: the rating chosen, the comments in the box, and the button says Edit', async () => {
    const t = await mountReviews({ reviews: [review({ self_rating: 4, self_comments: 'Led the audit' })] })
    await openSheet(t, 'Edit your self-review')
    assert.equal(textOf(ratingTrigger(t)), '4')
    assert.equal(comments(t).value, 'Led the audit')
    assert.equal(inSheet(t, 'Save')?.hasAttribute('disabled'), true, 'nothing changed')
  })
})

describe('the rating', () => {
  /** Opens the sheet of the first review and its list of ratings, and says what the list offers. */
  const optionsFor = async (row: Row) => {
    const t = await mountReviews({ reviews: [row] })
    await openSheet(t, hasSavedSelfReview(row) ? 'Edit your self-review' : 'Write your self-review')
    await t.k.click(ratingTrigger(t))
    await t.k.tick(20)
    return t.k.all('[role="option"]').map((option) => textOf(option))
  }

  it('is three choices for a cycle rated on 3 points', async () => {
    assert.deepEqual(await optionsFor(review({ rating_scale: 3 })), ['1 (lowest)', '2', '3 (highest)'])
  })

  it('is five choices for a cycle rated on 5 points', async () => {
    assert.deepEqual(await optionsFor(review({ rating_scale: 5 })), ['1 (lowest)', '2', '3', '4', '5 (highest)'])
  })

  it('is ten choices for a cycle rated on 10 points, with the two ends said', async () => {
    const ten = await optionsFor(review({ rating_scale: 10 }))
    assert.equal(ten.length, 10)
    assert.equal(ten[0], '1 (lowest)')
    assert.equal(ten[9], '10 (highest)')
    assert.deepEqual(ten.slice(1, 9), ['2', '3', '4', '5', '6', '7', '8', '9'])
  })

  it('is five choices when the server said nothing usable about the scale', async () => {
    assert.deepEqual(await optionsFor(review({ rating_scale: undefined })), ['1 (lowest)', '2', '3', '4', '5 (highest)'])
  })

  it('offers a saved rating that is not a whole point as its own choice, in its place', async () => {
    assert.deepEqual(await optionsFor(review({ self_rating: 3.4, self_comments: 'Kept the books' })), ['1 (lowest)', '2', '3', '3.4', '4', '5 (highest)'])
  })

  it('shows that saved rating as it was keyed, and sends it back unchanged when only the comments change', async () => {
    const t = await mountReviews({ reviews: [review({ self_rating: 3.4, self_comments: 'Kept the books' })] })
    await openSheet(t, 'Edit your self-review')
    assert.equal(textOf(ratingTrigger(t)), '3.4', 'the rating shows as it was keyed')
    await typeInto(t, comments(t), 'Kept the books, and the close')
    await press(t, 'Save')
    assert.deepEqual(puts(t)[0].body, { self_rating: 3.4, self_comments: 'Kept the books, and the close' }, 'the 3.4 was not rounded')
    assert.equal(t.backend.state.reviews[0].self_rating, 3.4)
  })

  it('shows a rating above the scale as its own choice instead of changing it without telling, and the server refuses it beside the rating', async () => {
    const t = await mountReviews({ reviews: [review({ rating_scale: 5, self_rating: 6, self_comments: 'x' })] })
    await openSheet(t, 'Edit your self-review')
    assert.equal(textOf(ratingTrigger(t)), '6')
    await typeInto(t, comments(t), 'x, and more')
    await press(t, 'Save')
    const beside = t.k.one('[role="dialog"] [role="alert"]')
    assert.equal(textOf(beside), REFUSAL_5)
    assert.ok(labelled(t, 'Your rating')!.parentElement!.contains(beside), 'in the field of the rating')
  })
})

describe('nothing is sent until Save, and then only the two fields', () => {
  it('sends nothing while the person chooses and types, then one PUT to that review with self_rating and self_comments and nothing else', async () => {
    const t = await mountReviews()
    await openSheet(t)
    await chooseRating(t, '4')
    await typeInto(t, comments(t), 'Led the audit and the year end close.')
    assert.equal(puts(t).length, 0, 'nothing is sent until Save')
    assert.equal(t.server.log.filter((call) => call.method !== 'GET').length, 0)
    assert.equal(inSheet(t, 'Save')?.hasAttribute('disabled'), false)

    await press(t, 'Save')
    assert.equal(puts(t).length, 1)
    const sent = puts(t)[0]
    assert.deepEqual(sent.body, { self_rating: 4, self_comments: 'Led the audit and the year end close.' })
    assert.deepEqual(Object.keys(sent.body ?? {}).sort(), ['self_comments', 'self_rating'], 'no manager, overall, potential, status, draft flag, user or organisation')
    assert.equal(Array.from(sent.query.keys()).length, 0, 'and nothing in the address either')
    assert.ok(sent.path.endsWith('/performance/reviews/301'))
    assert.equal(sent.headers.Authorization, 'Bearer test-token', 'who is writing is said by the token')
    assert.equal(t.backend.state.reviews[0].self_rating, 4)
    assert.equal(t.backend.state.reviews[0].self_comments, 'Led the audit and the year end close.')
  })

  it('a rating alone is a self-review, and so are comments alone: the other field goes as null', async () => {
    const one = await mountReviews()
    await openSheet(one)
    await chooseRating(one, '3')
    await press(one, 'Save')
    assert.deepEqual(puts(one)[0].body, { self_rating: 3, self_comments: null })
    await cleanup()

    const two = await mountReviews()
    await openSheet(two)
    await typeInto(two, comments(two), '  A year of steady work.  \r\n')
    await press(two, 'Save')
    assert.deepEqual(puts(two)[0].body, { self_rating: null, self_comments: 'A year of steady work.' }, 'trimmed, as the server would keep it')
  })

  it('clearing the comments sends null for them and keeps the rating', async () => {
    const t = await mountReviews({ reviews: [review({ self_rating: 4, self_comments: 'Led the audit' })] })
    await openSheet(t, 'Edit your self-review')
    await typeInto(t, comments(t), '')
    await press(t, 'Save')
    assert.deepEqual(puts(t)[0].body, { self_rating: 4, self_comments: null })
  })

  it('keeps Save off until something has changed, and off again when it is put back', async () => {
    const t = await mountReviews({ reviews: [review({ self_rating: 4, self_comments: 'Led the audit' })] })
    await openSheet(t, 'Edit your self-review')
    const save = () => inSheet(t, 'Save')!
    assert.equal(save().hasAttribute('disabled'), true)
    await typeInto(t, comments(t), 'Led the audit!')
    assert.equal(save().hasAttribute('disabled'), false)
    await typeInto(t, comments(t), 'Led the audit')
    assert.equal(save().hasAttribute('disabled'), true, 'put back as it was')
    await typeInto(t, comments(t), '  Led the audit  ')
    assert.equal(save().hasAttribute('disabled'), true, 'spaces around the words are not a change')
    await chooseRating(t, '5 (highest)')
    assert.equal(save().hasAttribute('disabled'), false)
    await click(t, save())
    assert.equal(puts(t).length, 1)
  })

  it('does nothing when Save is pressed with nothing changed', async () => {
    const t = await mountReviews()
    await openSheet(t)
    await t.k.click(inSheet(t, 'Save')!)
    await t.k.tick(40)
    assert.equal(puts(t).length, 0)
  })
})

async function click(t: Opened, node: HTMLElement) {
  await t.k.click(node)
  await t.k.tick(80)
}

describe('while it is being saved', () => {
  it('says Saving…, cannot be pressed twice, cannot be typed into, and does not close on Escape', async () => {
    const t = await mountReviews()
    await openSheet(t)
    await chooseRating(t, '4')
    await typeInto(t, comments(t), 'Words')
    const release = t.server.hold((call) => call.method === 'PUT')
    await t.k.click(inSheet(t, 'Save')!)
    await t.k.tick(30)

    const saving = inSheet(t, 'Saving…')
    assert.ok(saving, 'the button says so')
    assert.equal(saving.hasAttribute('disabled'), true)
    assert.equal(inSheet(t, 'Cancel')?.hasAttribute('disabled'), true)
    assert.equal(comments(t).hasAttribute('readonly'), true, 'the words cannot change under the request')
    assert.equal(ratingTrigger(t).hasAttribute('disabled'), true)
    await t.k.click(saving)
    await t.k.press('Escape', comments(t))
    await t.k.tick(40)
    assert.ok(sheetOf(t), 'the sheet stays until the answer comes')
    absent(questionOf(t), 'and does not ask to discard what is on its way to being saved')

    release()
    await t.k.tick(120)
    assert.equal(puts(t).length, 1, 'one request')
    absent(sheetOf(t), 'the answer closed it')
  })
})

describe('after a save', () => {
  it('closes the sheet, says Saved. in a plain notice, asks the list again, and the row shows what the server stored', async () => {
    const t = await mountReviews()
    const asked = callsTo(t, 'GET', '/performance/reviews').length
    await openSheet(t)
    await chooseRating(t, '4')
    await typeInto(t, comments(t), 'Led the audit.')
    await press(t, 'Save', 120)

    absent(sheetOf(t), 'the sheet closed')
    const notice = t.k.all('[role="status"]').find((node) => textOf(node) === SAVED_NOTICE)
    assert.ok(notice, 'a notice says it')
    assert.equal(SAVED_NOTICE, 'Saved. Your manager will read it when your review moves on to them.')

    const after = callsTo(t, 'GET', '/performance/reviews')
    assert.equal(after.length, asked + 1, 'the list was asked again')
    assert.equal(after[after.length - 1].query.get('user_id_filter'), String(ME), 'for this person only, as the first time')

    const text = textOf(rowOf(t, 'Annual review 2026'))
    assert.ok(text.includes('Your rating 4.0') && text.includes('Your comments: Led the audit.'), text)
    assert.ok(buttonNamed(t, 'Edit your self-review'), 'the button now says Edit')
    absent(buttonNamed(t, 'Write your self-review'))
  })

  it('shows the new words at once and does not blank the list while it is asked again: the row and its button stay', async () => {
    const t = await mountReviews()
    const opener = await openSheet(t)
    await chooseRating(t, '2')
    await typeInto(t, comments(t), 'Steady year.')
    const release = t.server.hold((call) => call.method === 'GET' && call.path.endsWith('/performance/reviews'))
    await press(t, 'Save', 120)

    absent(sheetOf(t))
    assert.equal(t.k.all('[aria-busy="true"]').filter((node) => node.textContent?.includes('Loading your reviews')).length, 0, 'no skeleton in place of the rows')
    const text = textOf(rowOf(t, 'Annual review 2026'))
    assert.ok(text.includes('Your rating 2.0') && text.includes('Steady year.'), `what the server stored is on the row before the list is back: ${text}`)
    assert.ok(hasFocus(t, opener), 'and focus is on the button that opened the sheet')

    release()
    await t.k.tick(120)
    const again = buttonNamed(t, 'Edit your self-review')
    assert.ok(again && again === opener, 'the very same button, not a new one')
    assert.ok(hasFocus(t, again))
    assert.ok(textOf(rowOf(t, 'Annual review 2026')).includes('Steady year.'))
  })

  it('shows what the server answered with, not what was typed: a server that keeps ratings in halves turns a saved 3.4 into 3.5 on the row at once', async () => {
    const t = await mountReviews({
      reviews: [review({ self_rating: 3.4, self_comments: 'Kept the books' })],
      keep: (words) => ({ ...words, self_rating: words.self_rating === null ? null : Math.round(words.self_rating * 2) / 2 }),
    })
    await openSheet(t, 'Edit your self-review')
    await typeInto(t, comments(t), 'Kept the books, and the close')
    const release = t.server.hold((call) => call.method === 'GET' && call.path.endsWith('/performance/reviews'))
    await press(t, 'Save', 120)
    assert.deepEqual(puts(t)[0].body, { self_rating: 3.4, self_comments: 'Kept the books, and the close' }, 'it was sent as typed')
    const text = textOf(rowOf(t, 'Annual review 2026'))
    assert.ok(text.includes('Your rating 3.5') && text.includes('Kept the books, and the close'), `the row shows the server's answer before the list is back: ${text}`)
    release()
    await t.k.tick(120)
    assert.ok(textOf(rowOf(t, 'Annual review 2026')).includes('Your rating 3.5'), 'and the list says the same')
  })

  it('keeps the rows and says the list could not be refreshed when the second answer fails, and Try again brings it back', async () => {
    let asks = 0
    const t = await mountReviews({ on: { 'GET /performance/reviews': () => { asks += 1; return asks === 2 ? refused(500, 'Server Error') : null } } })
    await openSheet(t)
    await chooseRating(t, '5 (highest)')
    await press(t, 'Save', 120)

    assert.ok(textOf(rowOf(t, 'Annual review 2026')).includes('Your rating 5.0'), 'the rows are still there')
    assert.ok(pageText(t).includes('Your reviews could not be refreshed. Server Error'), pageText(t))
    assert.ok(pageText(t).includes(SAVED_NOTICE), 'and the save itself is not taken back')
    await t.k.click(buttonNamed(t, 'Try again')!)
    await t.k.tick(80)
    assert.ok(!pageText(t).includes('could not be refreshed'))
    assert.equal(asks, 3)
  })

  it('takes the notice away when the person opens the sheet again', async () => {
    const t = await mountReviews()
    await openSheet(t)
    await chooseRating(t, '3')
    await press(t, 'Save', 120)
    assert.ok(pageText(t).includes(SAVED_NOTICE))
    await openSheet(t, 'Edit your self-review')
    assert.ok(!t.k.all('[role="status"]').some((node) => textOf(node) === SAVED_NOTICE))
  })
})

describe('when the server does not take it', () => {
  it('a 422 about the rating is said beside the rating, the typed words are kept, and choosing another rating takes the sentence away', async () => {
    const t = await mountReviews({ reviews: [review({ self_rating: 6, self_comments: 'Old words' })] })
    await openSheet(t, 'Edit your self-review')
    await typeInto(t, comments(t), 'My careful new words')
    await press(t, 'Save')

    const field = labelled(t, 'Your rating')!.parentElement!
    const alert = Array.from(field.querySelectorAll('[role="alert"]')).map((node) => textOf(node))
    assert.deepEqual(alert, [REFUSAL_5], 'beside the rating, in the server\'s words')
    assert.equal(t.k.all('[role="dialog"] [role="alert"]').length, 1, 'and nowhere else')
    assert.ok(sheetOf(t), 'the sheet stays')
    assert.equal(comments(t).value, 'My careful new words', 'nothing typed is lost')
    assert.equal(inSheet(t, 'Save')?.hasAttribute('disabled'), false, 'it can be tried again')
    assert.equal(t.backend.state.reviews[0].self_comments, 'Old words', 'and nothing was stored')

    await chooseRating(t, '4')
    assert.equal(t.k.all('[role="dialog"] [role="alert"]').length, 0, 'choosing a rating takes its sentence away')
    await press(t, 'Save', 120)
    absent(sheetOf(t))
    assert.equal(t.backend.state.reviews[0].self_rating, 4)
    assert.equal(t.backend.state.reviews[0].self_comments, 'My careful new words')
  })

  it('a 422 about the comments is said beside the comments, and the rating is not blamed', async () => {
    const t = await mountReviews({
      on: { 'PUT /performance/reviews/301': () => ({ status: 422, body: { status: 0, message: 'The given data was invalid.', errors: { self_comments: ['The server finds these comments too long.'] } } }) },
    })
    await openSheet(t)
    await chooseRating(t, '4')
    await typeInto(t, comments(t), 'Some comments')
    await press(t, 'Save')

    const field = comments(t).parentElement!
    assert.deepEqual(Array.from(field.querySelectorAll('[role="alert"]')).map((node) => textOf(node)), ['The server finds these comments too long.'])
    assert.equal(comments(t).getAttribute('aria-invalid'), 'true')
    assert.ok((comments(t).getAttribute('aria-describedby') ?? '').split(' ').some((id) => t.k.one(`[id="${id}"]`)?.textContent === 'The server finds these comments too long.'), 'the box names its sentence')
    assert.equal(labelled(t, 'Your rating')!.parentElement!.querySelectorAll('[role="alert"]').length, 0)
    assert.equal(comments(t).value, 'Some comments')
    assert.equal(textOf(ratingTrigger(t)), '4')

    await typeInto(t, comments(t), 'Some comments, shorter')
    assert.equal(comments(t).hasAttribute('aria-invalid'), false, 'typing in the box takes its sentence away')
  })

  it('a 422 about anything else goes at the top', async () => {
    const t = await mountReviews({
      on: { 'PUT /performance/reviews/301': () => ({ status: 422, body: { status: 0, message: 'The given data was invalid.', errors: { is_draft: ['The draft flag must be true or false.'] } } }) },
    })
    await openSheet(t)
    await chooseRating(t, '4')
    await press(t, 'Save')
    const alerts = t.k.all('[role="dialog"] [role="alert"]')
    assert.deepEqual(alerts.map((node) => textOf(node)), ['The draft flag must be true or false.'])
    assert.ok(alerts[0].parentElement === labelled(t, 'Your rating')!.parentElement!.parentElement, 'at the top of the body, not inside a field')
  })

  it('a fault and a lost connection are said at the top in words, keep everything typed, and Save can be pressed again', async () => {
    let failing: 'fault' | 'drop' | 'none' = 'fault'
    const t = await mountReviews({
      on: {
        'PUT /performance/reviews/301': () => (failing === 'fault' ? refused(500, 'The database is busy.') : failing === 'drop' ? { status: 0, body: null, dropped: true } : null),
      },
    })
    await openSheet(t)
    await chooseRating(t, '4')
    await typeInto(t, comments(t), 'Words I have written')
    await press(t, 'Save')
    assert.deepEqual(t.k.all('[role="dialog"] [role="alert"]').map((node) => textOf(node)), ['The database is busy.'])
    assert.equal(comments(t).value, 'Words I have written')
    assert.equal(textOf(ratingTrigger(t)), '4')

    failing = 'drop'
    await press(t, 'Save')
    assert.deepEqual(t.k.all('[role="dialog"] [role="alert"]').map((node) => textOf(node)), ['The server could not be reached. Check your connection and try again.'], 'the old sentence is gone, the new one is there')
    assert.equal(comments(t).value, 'Words I have written')

    failing = 'none'
    await press(t, 'Save', 120)
    absent(sheetOf(t), 'the third try went through')
    assert.equal(t.backend.state.reviews[0].self_comments, 'Words I have written')
  })

  it('a 403 says the self-review is closed at the top, and the sheet then shows what is saved, read only, with a Close button', async () => {
    const t = await mountReviews({ reviews: [review({ self_rating: 4, self_comments: 'Words saved earlier' })] })
    await openSheet(t, 'Edit your self-review')
    await typeInto(t, comments(t), 'Words typed too late')
    t.backend.moveOn(301) // the manager has the review now
    await press(t, 'Save', 120)

    const sheet = sheetOf(t)!
    assert.deepEqual(Array.from(sheet.querySelectorAll('[role="alert"]')).map((node) => textOf(node)), [CLOSED])
    const alertClasses = (sheet.querySelector('[role="alert"]')?.getAttribute('class') ?? '').split(/\s+/)
    assert.ok(alertClasses.includes('text-destructive') && alertClasses.includes('border-destructive/30'), 'red words with a red border')
    assert.ok(!alertClasses.some((name) => name.startsWith('bg-')), 'and no tint behind the words: red on pale red fails the contrast rule')
    assert.equal(sheet.querySelectorAll('input').length, 0, 'nothing to type into any more')
    absent(ratingTrigger(t), 'and nothing to choose')
    absent(inSheet(t, 'Save'))
    absent(labelled(t, 'Your comments'), 'the form is gone')
    const saved = textOf(sheet.querySelector('dl'))
    assert.ok(saved.includes('Your rating 4') && saved.includes('Your comments Words saved earlier'), saved)
    assert.ok(!saved.includes('Words typed too late'), 'what is shown as saved is what is saved')
    const footer = Array.from(sheet.querySelectorAll('div')).find((node) => (node.getAttribute('class') ?? '').split(/\s+/).includes('border-t'))
    assert.ok(footer, 'the footer of the sheet')
    assert.deepEqual(Array.from(footer.querySelectorAll('button')).map((button) => textOf(button)), ['Close'], 'one button, and it is Close')
    assert.equal(t.backend.state.reviews[0].self_comments, 'Words saved earlier', 'nothing was stored')
  })

  it('a 403 keeps the words that were typed and can no longer be saved, in a box that is read only, so they can be copied', async () => {
    const t = await mountReviews({ reviews: [review({ self_rating: 4, self_comments: 'Words saved earlier' })] })
    await openSheet(t, 'Edit your self-review')
    await typeInto(t, comments(t), 'Words typed too late')
    t.backend.moveOn(301)
    await press(t, 'Save', 120)

    const kept = labelled(t, 'What you wrote, which was not saved') as HTMLTextAreaElement | null
    assert.ok(kept, 'the typed words are still on the sheet')
    assert.equal(kept.value, 'Words typed too late')
    assert.equal(kept.hasAttribute('readonly'), true, 'they cannot be saved, so they cannot be edited')
    assert.equal(sheetOf(t)!.querySelectorAll('textarea').length, 1, 'and that is the only box')
  })

  it('a 403 shows no box of typed words when only the rating was changed', async () => {
    const t = await mountReviews()
    await openSheet(t)
    await chooseRating(t, '3')
    t.backend.moveOn(301)
    await press(t, 'Save', 120)
    assert.ok(textOf(sheetOf(t)).includes(CLOSED))
    assert.equal(sheetOf(t)!.querySelectorAll('textarea').length, 0)
  })

  it('a 403 asks the list again, so the row says where the review stands and no longer offers the button', async () => {
    const t = await mountReviews()
    const asked = callsTo(t, 'GET', '/performance/reviews').length
    await openSheet(t)
    await chooseRating(t, '3')
    t.backend.moveOn(301)
    await press(t, 'Save', 120)
    assert.equal(callsTo(t, 'GET', '/performance/reviews').length, asked + 1)
    const row = textOf(rowOf(t, 'Annual review 2026'))
    assert.ok(row.includes('With your manager'), row)
    assert.equal(rowOf(t, 'Annual review 2026').querySelectorAll('button').length, 0)
    assert.ok(sheetOf(t), 'the sheet stays until the person closes it')
  })

  it('closing the closed sheet does not ask about what was typed, and puts focus on the review, whose button is gone', async () => {
    const t = await mountReviews()
    await openSheet(t)
    await typeInto(t, comments(t), 'Words typed too late')
    t.backend.moveOn(301)
    await press(t, 'Save', 120)
    await press(t, 'Close', 120)
    absent(questionOf(t), 'there is nothing to discard: it could never be saved')
    absent(sheetOf(t))
    const heading = t.k.one('h3[data-review-heading="301"]')
    assert.ok(heading, 'the review is still there')
    assert.ok(hasFocus(t, heading), 'focus is on its heading, a real place')
    assert.equal(heading.getAttribute('tabindex'), '-1', 'a heading can be given focus by the page only with a tabindex of -1 (it is not a stop of the Tab key)')
    assert.ok(t.k.w.document.activeElement !== t.k.w.document.body)
  })
})

describe('closing with something unsaved', () => {
  it('Cancel with nothing changed closes at once, and asks nothing', async () => {
    const t = await mountReviews()
    await openSheet(t)
    await press(t, 'Cancel')
    absent(sheetOf(t))
    absent(questionOf(t))
    assert.equal(puts(t).length, 0)
  })

  it('Cancel with something unsaved asks "Discard your changes?" first; Cancel on the question keeps the sheet and every word', async () => {
    const t = await mountReviews()
    await openSheet(t)
    await chooseRating(t, '4')
    await typeInto(t, comments(t), 'Words I have not saved')
    await press(t, 'Cancel')

    const asking = questionOf(t)
    assert.ok(asking, 'the question is asked')
    const words = textOf(asking)
    assert.ok(words.includes('Discard your changes?') && words.includes('What you changed in your self-review has not been saved.'), words)
    assert.ok(inQuestion(t, 'Discard changes') && inQuestion(t, 'Cancel'))
    assert.ok(sheetOf(t), 'and the sheet is still behind it')

    await press(t, 'Cancel')
    absent(questionOf(t))
    assert.ok(sheetOf(t), 'kept')
    assert.equal(comments(t).value, 'Words I have not saved')
    assert.equal(textOf(ratingTrigger(t)), '4')
    assert.equal(puts(t).length, 0, 'and nothing was sent')
  })

  it('"Discard changes" closes the sheet, sends nothing, and the row is as it was', async () => {
    const t = await mountReviews()
    await openSheet(t)
    await typeInto(t, comments(t), 'Words I have not saved')
    await press(t, 'Cancel')
    await press(t, 'Discard changes', 120)
    absent(sheetOf(t))
    absent(questionOf(t))
    assert.equal(puts(t).length, 0)
    assert.ok(buttonNamed(t, 'Write your self-review'), 'still to write')
    assert.ok(!pageText(t).includes('Words I have not saved'))
  })

  it('Escape asks the same question when something is unsaved, and closes straight away when nothing is', async () => {
    const t = await mountReviews()
    await openSheet(t)
    await t.k.press('Escape', comments(t))
    await t.k.tick(80)
    absent(sheetOf(t), 'nothing unsaved: Escape closes it')
    absent(questionOf(t))

    await openSheet(t)
    await typeInto(t, comments(t), 'Unsaved')
    await t.k.press('Escape', comments(t))
    await t.k.tick(80)
    assert.ok(questionOf(t), 'unsaved words are asked about, not thrown away')
    assert.ok(sheetOf(t))
  })

  it('still asks after a failed save, because what was typed is still unsaved', async () => {
    const t = await mountReviews({ on: { 'PUT /performance/reviews/301': () => refused(500, 'The database is busy.') } })
    await openSheet(t)
    await typeInto(t, comments(t), 'Words')
    await press(t, 'Save')
    await press(t, 'Cancel')
    assert.ok(questionOf(t))
  })

  it('has nothing to ask about after the words are put back as they were', async () => {
    const t = await mountReviews({ reviews: [review({ self_comments: 'Led the audit' })] })
    await openSheet(t, 'Edit your self-review')
    await typeInto(t, comments(t), 'Something else')
    await typeInto(t, comments(t), 'Led the audit')
    await press(t, 'Cancel')
    absent(questionOf(t))
    absent(sheetOf(t))
  })
})

describe('where focus goes when the sheet closes', () => {
  it('Escape puts it back on the button that opened the sheet', async () => {
    const t = await mountReviews()
    const opener = await openSheet(t)
    await t.k.press('Escape', comments(t))
    await t.k.tick(80)
    absent(sheetOf(t))
    assert.ok(hasFocus(t, opener), 'focus is back on "Write your self-review"')
  })

  it('Cancel does the same', async () => {
    const t = await mountReviews()
    const opener = await openSheet(t)
    await press(t, 'Cancel')
    absent(sheetOf(t))
    assert.ok(hasFocus(t, opener))
  })

  it('so does a mouse press that does not focus the button (the button is remembered, not looked for)', async () => {
    const t = await mountReviews()
    const opener = await openSheet(t, 'Write your self-review', false)
    await press(t, 'Cancel')
    assert.ok(hasFocus(t, opener))
  })

  it('so does a save', async () => {
    const t = await mountReviews()
    const opener = await openSheet(t)
    await chooseRating(t, '4')
    await press(t, 'Save', 120)
    absent(sheetOf(t))
    assert.ok(hasFocus(t, opener), 'the button that opened the sheet, which now says Edit')
    assert.equal(textOf(opener), 'Edit your self-review')
  })

  it('so does "Discard changes"', async () => {
    const t = await mountReviews()
    const opener = await openSheet(t)
    await typeInto(t, comments(t), 'Unsaved')
    await press(t, 'Cancel')
    await press(t, 'Discard changes', 120)
    absent(sheetOf(t))
    assert.ok(hasFocus(t, opener), 'the question does not pull focus anywhere else')
  })

  it('goes to the right button when two reviews offer one', async () => {
    const t = await mountReviews({ reviews: [review({ id: 301, cycle: 'Cycle one' }), review({ id: 302, cycle: 'Cycle two' })] })
    const second = rowOf(t, 'Cycle two').querySelector('button') as HTMLElement
    second.focus()
    await t.k.click(second)
    await t.k.tick(80)
    assert.ok(textOf(sheetOf(t)).includes('for Cycle two'))
    await press(t, 'Cancel')
    assert.ok(hasFocus(t, second))
  })

  it('the question inside the sheet gives focus back to the Cancel that asked it, and to the box where Escape was pressed', async () => {
    const t = await mountReviews()
    await openSheet(t)
    await typeInto(t, comments(t), 'Unsaved')

    const cancel = inSheet(t, 'Cancel')!
    cancel.focus()
    await t.k.click(cancel)
    await t.k.tick(80)
    assert.ok(questionOf(t))
    await press(t, 'Cancel')
    absent(questionOf(t))
    assert.ok(hasFocus(t, cancel), 'back on the Cancel that asked')

    const box = comments(t)
    box.focus()
    await t.k.press('Escape', box)
    await t.k.tick(80)
    assert.ok(questionOf(t))
    await t.k.press('Escape', questionOf(t)!)
    await t.k.tick(80)
    absent(questionOf(t), 'Escape on the question closes only the question')
    assert.ok(sheetOf(t), 'and the sheet is still open')
    assert.ok(hasFocus(t, box), 'focus is back where the person was typing')
  })
})

describe('the 5,000 characters', () => {
  it('has a box that stops at 5,000 and a count that follows the typing', async () => {
    const t = await mountReviews()
    await openSheet(t)
    assert.equal(comments(t).getAttribute('maxlength'), '5000')
    assert.ok(textOf(sheetOf(t)).includes('0 of 5,000 characters'))
    await typeInto(t, comments(t), 'x'.repeat(1234))
    assert.ok(textOf(sheetOf(t)).includes('1,234 of 5,000 characters'))
    const count = t.k.one(`[id="${(comments(t).getAttribute('aria-describedby') ?? '').split(' ')[0]}"]`)
    assert.equal(textOf(count), '1,234 of 5,000 characters', 'the box names its count')
  })

  it('saves exactly 5,000 characters', async () => {
    const t = await mountReviews()
    await openSheet(t)
    await typeInto(t, comments(t), 'x'.repeat(5000))
    assert.equal(textOf(t.k.one('[role="dialog"] p[id$="-count"]')), '5,000 of 5,000 characters')
    assert.equal(t.k.all('[role="dialog"] [role="alert"]').length, 0, 'no complaint at the limit')
    await press(t, 'Save', 120)
    assert.equal(puts(t).length, 1)
    assert.equal(String((puts(t)[0].body as { self_comments: string }).self_comments).length, 5000)
  })

  it('says it beside the box and does not send when there is one character more', async () => {
    const t = await mountReviews()
    await openSheet(t)
    await typeInto(t, comments(t), 'x'.repeat(5001))
    const field = comments(t).parentElement!
    assert.deepEqual(Array.from(field.querySelectorAll('[role="alert"]')).map((node) => textOf(node)), ['Your comments can have at most 5,000 characters.'])
    assert.equal(comments(t).getAttribute('aria-invalid'), 'true')
    assert.equal(inSheet(t, 'Save')?.hasAttribute('disabled'), true, 'Save is off')
    await t.k.click(inSheet(t, 'Save')!)
    await t.k.tick(60)
    assert.equal(puts(t).length, 0, 'nothing is sent')
    assert.ok(textOf(sheetOf(t)).includes('5,001 of 5,000 characters'))

    await typeInto(t, comments(t), 'x'.repeat(5000))
    assert.equal(t.k.all('[role="dialog"] [role="alert"]').length, 0)
    assert.equal(inSheet(t, 'Save')?.hasAttribute('disabled'), false)
  })

  it('opens a comment saved from before the limit with the sentence beside it, and Save off until it is shortened', async () => {
    const t = await mountReviews({ reviews: [review({ self_comments: 'y'.repeat(6000) })] })
    await openSheet(t, 'Edit your self-review')
    assert.ok(textOf(comments(t).parentElement).includes('Your comments can have at most 5,000 characters.'))
    await chooseRating(t, '3')
    assert.equal(inSheet(t, 'Save')?.hasAttribute('disabled'), true, 'a rating changed, but the comments are still too long')
    await typeInto(t, comments(t), 'y'.repeat(100))
    assert.equal(inSheet(t, 'Save')?.hasAttribute('disabled'), false)
  })
})

describe('Escape belongs to the open list of ratings first', () => {
  // The list is a portalled list of the product's selector, not a Radix layer: Radix listens for Escape on the whole document before the list sees the key, and used to
  // close the sheet (and ask "Discard your changes?") when the person only meant to close the list. The real browser run of 23 Dec 2026 found it.
  const listIsOpen = (t: Opened) => ratingTrigger(t).getAttribute('aria-expanded') === 'true'
  const shown = (t: Opened) => t.k.all('[role="option"]').length

  async function openList(t: Opened) {
    await t.k.click(ratingTrigger(t))
    await t.k.tick(40)
    assert.ok(listIsOpen(t), 'the list of ratings is open')
  }

  it('Escape closes the list and nothing else: the sheet stays, nothing is asked, and focus is back on the rating box', async () => {
    const t = await mountReviews()
    await openSheet(t)
    await openList(t)
    assert.equal(shown(t), 5)

    await t.k.press('Escape', ratingTrigger(t))
    await t.k.tick(220) // a closed list stays on the page for 150 ms (its exit animation)
    assert.ok(!listIsOpen(t), 'the list closed')
    assert.equal(shown(t), 0)
    assert.ok(sheetOf(t), 'the sheet stays')
    absent(questionOf(t), 'and nothing is asked')
    assert.ok(hasFocus(t, ratingTrigger(t)), 'focus is back on the rating box')
  })

  it('a second Escape, with nothing changed, closes the sheet, and focus goes back to the button that opened it', async () => {
    const t = await mountReviews()
    const opener = await openSheet(t)
    await openList(t)
    await t.k.press('Escape', ratingTrigger(t))
    await t.k.tick(220)
    assert.ok(sheetOf(t))

    await t.k.press('Escape', ratingTrigger(t))
    await t.k.tick(80)
    absent(sheetOf(t), 'the second Escape closed the sheet')
    absent(questionOf(t), 'and there was nothing to ask about')
    assert.ok(hasFocus(t, opener))
  })

  it('with something typed, Escape on the open list does not ask "Discard your changes?", keeps every word, and the next Escape asks', async () => {
    const t = await mountReviews()
    await openSheet(t)
    await typeInto(t, comments(t), 'Words I have not saved')
    await openList(t)

    await t.k.press('Escape', ratingTrigger(t))
    await t.k.tick(220)
    assert.ok(!listIsOpen(t), 'the list closed')
    assert.ok(sheetOf(t), 'the sheet stays')
    absent(questionOf(t), 'the first Escape went to the list, so nothing is asked yet')
    assert.equal(comments(t).value, 'Words I have not saved')

    await t.k.press('Escape', ratingTrigger(t))
    await t.k.tick(80)
    assert.ok(questionOf(t), 'the next Escape asks')
    assert.ok(textOf(questionOf(t)).includes('Discard your changes?'))
    assert.ok(sheetOf(t), 'and the sheet is still behind the question')
    assert.equal(puts(t).length, 0)
  })

  it('works the same on a cycle of ten points, where the list has a search box that holds focus', async () => {
    const t = await mountReviews({ reviews: [review({ rating_scale: 10 })] })
    await openSheet(t)
    await openList(t)
    const search = t.k.one('[role="listbox"] input[aria-label="Search options"]') as HTMLInputElement | null
    assert.ok(search, 'a list of ten choices has a search box')
    search.focus()

    await t.k.press('Escape', search)
    await t.k.tick(220)
    assert.ok(!listIsOpen(t), 'the list closed')
    assert.ok(sheetOf(t), 'the sheet stays')
    absent(questionOf(t))
    assert.ok(hasFocus(t, ratingTrigger(t)), 'focus is back on the rating box')

    await t.k.press('Escape', ratingTrigger(t))
    await t.k.tick(80)
    absent(sheetOf(t), 'the next Escape closes the sheet')
  })

  it('choosing a point still closes the list, and the sheet is not closed by it', async () => {
    const t = await mountReviews()
    await openSheet(t)
    await chooseRating(t, '4')
    assert.ok(!listIsOpen(t))
    assert.ok(sheetOf(t))
    assert.equal(textOf(ratingTrigger(t)), '4')
  })
})

describe('on a phone', () => {
  it('the sheet is at most the screen wide, its body is one column whose children may shrink, and its padding is smaller', async () => {
    const t = await mountReviews()
    await openSheet(t)
    const classesOf = (node: Element | null | undefined) => (node?.getAttribute('class') ?? '').split(/\s+/)
    const sheet = sheetOf(t)!
    assert.ok(classesOf(sheet).includes('w-full') && classesOf(sheet).includes('max-w-full'), 'no wider than the screen')
    assert.ok(classesOf(sheet).includes('sm:max-w-md'), 'and a reading width from the small breakpoint up')

    const body = Array.from(sheet.querySelectorAll('div')).find((node) => classesOf(node).includes('grid'))
    assert.ok(body, 'the body is a grid')
    assert.ok(classesOf(body).includes('grid-cols-1'), 'with ONE explicit column, which can be narrower than what is in it')
    assert.ok(classesOf(body).includes('px-4') && classesOf(body).includes('sm:px-6'), '16 px of padding on a phone, 24 from small up')
    const children = Array.from(body.children)
    assert.ok(children.length >= 2)
    for (const child of children) assert.ok(classesOf(child).includes('min-w-0'), 'each child may shrink below its content')
  })

  it('and so is the read-only sheet', async () => {
    const t = await mountReviews()
    await openSheet(t)
    await chooseRating(t, '3')
    t.backend.moveOn(301)
    await press(t, 'Save', 120)
    const dl = sheetOf(t)!.querySelector('dl')
    assert.ok(dl)
    assert.ok((dl.getAttribute('class') ?? '').split(/\s+/).includes('grid-cols-1') && (dl.getAttribute('class') ?? '').split(/\s+/).includes('min-w-0'))
    for (const child of Array.from(dl.children)) assert.ok((child.getAttribute('class') ?? '').split(/\s+/).includes('min-w-0'))
  })
})

describe('the files this is made of', () => {
  // The two new files. my-performance.tsx and use-my-performance.ts are in the gate of my-performance-design.test.ts already.
  const FILES = ['components/domain/talent/performance/my-self-review-sheet.tsx', 'lib/talent/my-self-review.ts']

  it('are found and are not empty, and keep to the owner\'s design rules', () => {
    for (const file of FILES) assert.ok(codeOf(file).length > 500, file)
    assert.deepEqual(designBreaches(FILES), [])
  })

  it('put no tint behind the red words of the sheet: a pale red under red text reaches only 4.16 to 1 and the rule is 4.5 to 1 (axe, serious)', () => {
    const source = codeOf('components/domain/talent/performance/my-self-review-sheet.tsx')
    assert.ok(/text-destructive/.test(source), 'the sheet does have red words')
    assert.ok(!/bg-destructive/.test(source), 'and nothing is tinted red behind them')
  })

  it('use the product\'s own sheet, selector, text box and confirm dialog, and no browser dialog', () => {
    const source = codeOf('components/domain/talent/performance/my-self-review-sheet.tsx')
    for (const piece of ["from '@/components/ui/sheet'", "from '@/components/ui/select'", "from '@/components/ui/textarea'", "from '@/components/ui/confirm-dialog'", "from '@/hooks/use-return-focus'"]) {
      assert.ok(source.includes(piece), piece)
    }
    assert.ok(!/from 'lucide-react'/.test(source), 'no icon, no tile')
    assert.ok(!/<select\b|<textarea\b|window\.confirm|alert\(/.test(source))
  })
})

describe('the service', () => {
  it('puts only the two fields on the wire, whatever the caller passes, with the token in the header', async () => {
    const { performanceService } = require('../../services/talent/performance') as typeof import('../../services/talent/performance')
    const { w } = require('../scaffolds/dom-test-kit') as typeof import('../scaffolds/dom-test-kit')
    w.localStorage.setItem('userData', JSON.stringify({ token: 'test-token', sub_institute_id: 6, user_id: 28, user_profile_id: 4, syear: 2026 }))
    const seen: Array<{ method: string; path: string; search: string; body: unknown; headers: Record<string, string> }> = []
    const original = globalThis.fetch
    globalThis.fetch = (async (input: unknown, init?: { method?: string; body?: string; headers?: Record<string, string> }) => {
      const url = new URL(String(input), 'http://test.local')
      seen.push({ method: init?.method ?? 'GET', path: url.pathname, search: url.search, body: init?.body ? JSON.parse(init.body) : undefined, headers: init?.headers ?? {} })
      return new Response(JSON.stringify({ status: 1, message: 'Review updated', data: { id: 301, self_rating: 4, self_comments: 'x' } }), { status: 200, headers: { 'Content-Type': 'application/json' } })
    }) as typeof fetch
    try {
      const extra = { self_rating: 4, self_comments: 'x', manager_rating: 5, overall_rating: 5, is_draft: false, status: 'completed', user_id: 99, sub_institute_id: 1 }
      await performanceService.saveSelfReview(301, extra)
      assert.equal(seen.length, 1)
      assert.equal(seen[0].method, 'PUT')
      assert.ok(seen[0].path.endsWith('/performance/reviews/301'))
      assert.equal(seen[0].search, '')
      assert.deepEqual(seen[0].body, { self_rating: 4, self_comments: 'x' })
      assert.equal(seen[0].headers.Authorization, 'Bearer test-token')
    } finally {
      globalThis.fetch = original
      w.localStorage.clear()
    }
  })
})
