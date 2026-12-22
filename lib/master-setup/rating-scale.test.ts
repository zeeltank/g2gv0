import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import {
  POINTS_DEFAULT,
  POINTS_MAX,
  POINTS_MIN,
  POINTS_PATH,
  RATING_SCALE_KEY,
  acceptDefaults,
  cleanDraft,
  listedSettings,
  pointsBounds,
  pointsDefault,
  ratingText,
  readDraft,
  readPreview,
  sameDraft,
  scaleOf,
  withPoints,
} from './rating-scale'
import type { AreaSetting, PreviewResult } from '@/types/master-setup'

/**
 * "Performance rating scale" as its form edits it, without a browser: what a rule is read as, what is sent, what counts as a change, how the server's worked examples are read, and
 * how a Performance screen reads a scale the server sent. The setting is shaped as the contract lists it (`default_points`, a whole number from 3 to 10).
 */

const setting = (key: string, over: Partial<AreaSetting> = {}): AreaSetting => ({ key, label: key, type: 'number', unit: null, min: null, max: null, default: null, options: [], help: null, ...over })

const SETTINGS: AreaSetting[] = [setting('default_points', { min: 3, max: 10, default: 5 })]

describe('the area', () => {
  it('is the one the server names, with one box of the name it uses for its sentence', () => {
    assert.equal(RATING_SCALE_KEY, 'performance.rating_scale')
    assert.equal(POINTS_PATH, 'default_points')
  })

  it('starts from 5 points, which is what every cycle has always been rated on, and takes 3 to 10', () => {
    assert.equal(POINTS_DEFAULT, 5)
    assert.equal(POINTS_MIN, 3)
    assert.equal(POINTS_MAX, 10)
  })
})

describe('reading a rule', () => {
  it('starts a new rule from 5 points, marked as not chosen yet', () => {
    assert.deepEqual(readDraft(null, SETTINGS), { default_points: 5, fromDefaults: true, listed: { points: true }, bounds: { min: 3, max: 10 } })
  })

  it('starts from the server’s own number when it gives one it takes, and from 5 when it gives none or something else', () => {
    assert.equal(pointsDefault([setting('default_points', { default: 7 })]), 7)
    assert.equal(pointsDefault([setting('default_points', { default: '8' })]), 8, 'a number sent as text')
    assert.equal(pointsDefault([setting('default_points', { default: 3 })]), 3)
    assert.equal(pointsDefault([setting('default_points', { default: 10 })]), 10)
    assert.equal(pointsDefault([setting('default_points', { default: 2 })]), 5, 'the server takes 3 to 10')
    assert.equal(pointsDefault([setting('default_points', { default: 11 })]), 5)
    assert.equal(pointsDefault([setting('default_points', { default: 6.5 })]), 5, 'half a point is not a scale')
    assert.equal(pointsDefault([setting('default_points', { default: 'many' })]), 5)
    assert.equal(pointsDefault([setting('default_points', { default: null })]), 5)
    assert.equal(pointsDefault([]), 5)
    assert.equal(readDraft(null, [setting('default_points', { default: 7 })]).default_points, 7)
  })

  it('reads a saved rule as it is', () => {
    const draft = readDraft({ default_points: 7 }, SETTINGS)
    assert.equal(draft.default_points, 7)
    assert.equal(draft.fromDefaults, false)
  })

  it('reads a number sent as text, and ignores what is not a whole number', () => {
    assert.equal(readDraft({ default_points: '9' }, SETTINGS).default_points, 9)
    assert.equal(readDraft({ default_points: 'seven' }, SETTINGS).default_points, 5, 'what is not a number is the starting number')
    assert.equal(readDraft({ default_points: 7.5 }, SETTINGS).default_points, 5)
    assert.equal(readDraft({ default_points: null }, SETTINGS).default_points, 5)
    assert.equal(readDraft({}, SETTINGS).default_points, 5, 'a rule with no number')
    assert.equal(readDraft({ default_points: -4 }, SETTINGS).default_points, 5)
  })

  it('knows whether the server lists the box', () => {
    assert.deepEqual(listedSettings(SETTINGS), { points: true })
    assert.deepEqual(listedSettings([]), { points: false })
    assert.deepEqual(listedSettings([setting('something_else')]), { points: false })
  })

  it('takes the fewest and most points from the server when it says them, and from 3 and 10 when it does not', () => {
    assert.deepEqual(pointsBounds(SETTINGS), { min: 3, max: 10 })
    assert.deepEqual(pointsBounds([setting('default_points', { min: 4, max: 9 })]), { min: 4, max: 9 })
    assert.deepEqual(pointsBounds([setting('default_points')]), { min: 3, max: 10 })
    assert.deepEqual(pointsBounds([setting('default_points', { min: 9, max: 4 })]), { min: 3, max: 10 }, 'a range that makes no sense is not taken')
    assert.deepEqual(pointsBounds([]), { min: 3, max: 10 })
  })
})

describe('what is sent', () => {
  it('is the one number, and nothing else', () => {
    assert.deepEqual(cleanDraft(readDraft({ default_points: 7 }, SETTINGS)), { default_points: 7 })
  })

  it('sends the starting number as it is on screen', () => {
    assert.deepEqual(cleanDraft(readDraft(null, SETTINGS)), { default_points: 5 })
  })

  it('sends only what the server lists', () => {
    assert.deepEqual(cleanDraft(readDraft({ default_points: 7 }, [])), {})
  })

  it('does not decide what is allowed: a number the server will refuse is sent so it can say why', () => {
    assert.deepEqual(cleanDraft(withPoints(readDraft({ default_points: 7 }, SETTINGS), 2)), { default_points: 2 })
    assert.deepEqual(cleanDraft(withPoints(readDraft({ default_points: 7 }, SETTINGS), 11)), { default_points: 11 })
    assert.deepEqual(cleanDraft(withPoints(readDraft({ default_points: 7 }, SETTINGS), 0)), { default_points: 0 })
  })
})

describe('what counts as a change', () => {
  const saved = readDraft({ default_points: 7 }, SETTINGS)

  it('is a different number, and not the same number typed again', () => {
    assert.equal(sameDraft(saved, saved), true)
    assert.equal(sameDraft(saved, withPoints(saved, 7)), true)
    assert.equal(sameDraft(saved, withPoints(saved, 8)), false)
    assert.equal(sameDraft(saved, withPoints(saved, 3)), false)
  })

  it('is also the first save of the starting number, which nothing else would let a person save', () => {
    const start = readDraft(null, SETTINGS)
    assert.equal(sameDraft(start, start), true, 'untouched')
    assert.equal(sameDraft(start, acceptDefaults(start)), false, '"Use these values" is a change although no number moved')
    assert.equal(sameDraft(start, withPoints(start, 5)), false, 'so is typing the same thing')
    assert.equal(acceptDefaults(start).fromDefaults, false)
    assert.deepEqual(cleanDraft(acceptDefaults(start)), cleanDraft(start), 'and what is sent is what was on screen')
  })

  it('does not call a rule changed because it was read again with the same number', () => {
    assert.equal(sameDraft(readDraft({ default_points: 7 }, SETTINGS), saved), true)
  })

  it('leaves the draft it came from untouched', () => {
    const changed = withPoints(saved, 9)
    assert.equal(changed.default_points, 9)
    assert.equal(saved.default_points, 7)
  })
})

/** What the server sends, shaped as the contract writes it. The area is not about leave, so it sends no `leave_types`. */
function result(person: Record<string, unknown>): PreviewResult {
  return { payload: {}, sentences: [], person: { as_of: '2027-01-04', typical: true, person: null, ...person } } as unknown as PreviewResult
}

describe('reading the worked examples', () => {
  it('reads the examples in the server’s order, and the number of points they were worked on', () => {
    const read = readPreview(result({ points: 7, examples: [{ rating: 4, label: 'Meets' }, { rating: 7, label: 'Outstanding' }] }))
    assert.deepEqual(read.examples, [{ rating: 4, label: 'Meets' }, { rating: 7, label: 'Outstanding' }])
    assert.equal(read.points, 7)
  })

  it('reads a half rating, a rating sent as text, and a rating of 0', () => {
    assert.deepEqual(readPreview(result({ examples: [{ rating: 3.5, label: 'Meets' }, { rating: '7', label: 'Outstanding' }, { rating: 0, label: 'Below Expectations' }] })).examples, [
      { rating: 3.5, label: 'Meets' },
      { rating: 7, label: 'Outstanding' },
      { rating: 0, label: 'Below Expectations' },
    ])
  })

  it('leaves out an example sent in a shape it cannot read', () => {
    assert.deepEqual(readPreview(result({})).examples, [])
    assert.deepEqual(readPreview(result({ examples: 'soon' })).examples, [])
    assert.deepEqual(readPreview(result({ examples: [null, 'x', 4] })).examples, [])
    assert.deepEqual(readPreview(result({ examples: [{ rating: 'high', label: 'Meets' }] })).examples, [])
    assert.deepEqual(readPreview(result({ examples: [{ rating: -2, label: 'Meets' }] })).examples, [])
    assert.deepEqual(readPreview(result({ examples: [{ rating: 4, label: '' }] })).examples, [], 'a rating with no word is not an example')
    assert.deepEqual(readPreview(result({ examples: [{ rating: 4, label: '   ' }] })).examples, [])
    assert.deepEqual(readPreview(result({ examples: [{ rating: 4, label: 3 }] })).examples, [])
    assert.deepEqual(readPreview(result({ examples: [{ rating: 4 }] })).examples, [])
    assert.deepEqual(readPreview(result({ examples: [{ label: 'Meets' }] })).examples, [])
  })

  it('does not take a number of points that is not a count', () => {
    assert.equal(readPreview(result({ points: 0 })).points, null)
    assert.equal(readPreview(result({ points: 'seven' })).points, null)
    assert.equal(readPreview(result({ points: 6.5 })).points, null)
    assert.equal(readPreview(result({})).points, null)
    assert.equal(readPreview(result({ points: '7' })).points, 7)
  })

  it('never words a rating itself: a word is only ever what the server sent', () => {
    // A rating of 4 on a 7-point scale is "Meets" or "Exceeds" depending on the server's rule; whatever it says is what is read.
    assert.deepEqual(readPreview(result({ examples: [{ rating: 4, label: 'Whatever the server says' }] })).examples, [{ rating: 4, label: 'Whatever the server says' }])
  })
})

describe('reading the scale of a cycle', () => {
  it('is the number the server sent when it is a whole number from 3 to 10', () => {
    for (const points of [3, 4, 5, 6, 7, 8, 9, 10]) assert.equal(scaleOf(points), points)
    assert.equal(scaleOf('7'), 7, 'a number sent as text')
  })

  it('is 5, which is what every cycle has always had, for anything else', () => {
    for (const odd of [undefined, null, '', 'seven', 0, 1, 2, 11, 100, -3, 6.5, Number.NaN, {}, []]) assert.equal(scaleOf(odd), 5, `${String(odd)}`)
  })
})

describe('words for a rating', () => {
  it('says a rating with at most two decimals and no trailing zeros', () => {
    assert.equal(ratingText(4), '4')
    assert.equal(ratingText(3.5), '3.5')
    assert.equal(ratingText(3.25), '3.25')
    assert.equal(ratingText(3.256), '3.26')
    assert.equal(ratingText(0), '0')
    assert.equal(ratingText(10), '10')
  })
})
