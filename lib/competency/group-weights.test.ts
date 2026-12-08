import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

import {
  NOT_FILED,
  changedWeights,
  confirmCopy,
  draftFrom,
  groupSizeText,
  hasInvalid,
  parseWeight,
  percentText,
  previewSentence,
  sharesFor,
  totalLine,
  typedFrom,
} from './group-weights'
import type { GroupWeightsGroup, GroupWeightsPreview } from '../../services/competency/group-weights'

/**
 * The words and the counting of the group-weights panel (FO8, 7 Dec 2026). Pure functions, so no DOM.
 *
 * `sharesFor` is the screen's copy of the back end's rule (GroupWeights::shares), so the same hand-worked cases as tests/Feature/GroupWeightsArithmeticTest.php are pinned here: if one side
 * changes and the other does not, a person would see one number while typing and another after saving, and one of the two files fails.
 */

const near = (actual: number, expected: number, why = '') => assert.ok(Math.abs(actual - expected) < 1e-9, `${why} expected ${expected}, got ${actual}`)

const group = (id: number, name: string, weight: number | null, competencies = 3, categories = 1): GroupWeightsGroup => ({ id, name, weight, competencies, categories, share: 0 })

/** Shares compared to 6 decimals, so a third is a third however the float falls. */
const rounded = (shares: Record<number, number>) => Object.fromEntries(Object.entries(shares).map(([id, v]) => [id, Math.round(v * 1e6) / 1e6]))

describe('sharesFor - the same rule as the back end', () => {
  it('counts every bucket the same when nothing is typed', () => {
    const s = sharesFor([10, 20, 30], {})
    near(s[10], 100 / 3)
    near(s[20], 100 / 3)
    near(s[30], 100 / 3)
    assert.deepEqual(sharesFor([], { 10: 40 }), {}, 'no buckets, no shares, no division by zero')
    assert.deepEqual(sharesFor([10], {}), { 10: 100 })
  })

  it('gives a bucket with no number an equal part of what is left', () => {
    // typed 40 for one of three: what is left (30 each) is below an equal share (33.3), so the equal share wins and the typed number is scaled into the rest
    assert.deepEqual(rounded(sharesFor([10, 20, 30], { 10: 40 })), rounded({ 10: 100 / 3, 20: 100 / 3, 30: 100 / 3 }))
    // typed 20 for one of FOUR: what is left (26.7 each) is above an equal share (25), so it is what it always was
    assert.deepEqual(rounded(sharesFor([10, 20, 30, 40], { 10: 20 })), rounded({ 10: 20, 20: 80 / 3, 30: 80 / 3, 40: 80 / 3 }))
    // a number can never be typed for Not filed: it takes what is left
    assert.deepEqual(sharesFor([10, 20, NOT_FILED], { 10: 20, 20: 30, [NOT_FILED]: 80 }), { 10: 20, 20: 30, 0: 50 })
    assert.deepEqual(sharesFor([10, 20, 30], { 10: 0 }), { 10: 0, 20: 50, 30: 50 })
  })

  it('scales numbers that fill the total and the rest keeps an equal share, never zero', () => {
    assert.deepEqual(sharesFor([10, 20], { 10: 20, 20: 30 }), { 10: 40, 20: 60 })
    assert.deepEqual(rounded(sharesFor([10, 20, 30], { 10: 60, 20: 60 })), rounded({ 10: 100 / 3, 20: 100 / 3, 30: 100 / 3 }))
    assert.deepEqual(rounded(sharesFor([10, 20, NOT_FILED], { 10: 70, 20: 30 })), rounded({ 10: (70 * 2) / 3, 20: (30 * 2) / 3, 0: 100 / 3 }))
    // 99 typed would leave Not filed 1%; it keeps an equal share instead
    assert.deepEqual(rounded(sharesFor([10, 20, NOT_FILED], { 10: 99, 20: 99 })), rounded({ 10: 100 / 3, 20: 100 / 3, 0: 100 / 3 }))
  })

  it('reads all zeros as no weights and never divides by zero', () => {
    assert.deepEqual(sharesFor([10, 20], { 10: 0, 20: 0 }), { 10: 50, 20: 50 })
    // ... but with a bucket that cannot be typed, the zeros leave it everything
    assert.deepEqual(sharesFor([10, 20, NOT_FILED], { 10: 0, 20: 0 }), { 10: 0, 20: 0, 0: 100 })
  })

  it('treats anything that is not a usable number as nothing typed, and ignores repeats', () => {
    const s = sharesFor([10, 20, 30, 40], { 10: -5, 20: Number.NaN, 30: null, 40: undefined })
    assert.deepEqual(s, { 10: 25, 20: 25, 30: 25, 40: 25 })
    assert.deepEqual(sharesFor([10, 20, 10], {}), { 10: 50, 20: 50 })
  })

  it('always adds up to 100', () => {
    for (const typed of [{}, { 10: 40 }, { 10: 20, 20: 30 }, { 10: 60, 20: 60 }, { 10: 0 }, { 10: 7.5, 20: 11.25 }]) {
      const total = Object.values(sharesFor([10, 20, 30], typed)).reduce((a, b) => a + b, 0)
      near(total, 100, JSON.stringify(typed))
    }
  })
})

describe('the boxes', () => {
  it('reads a box: empty is no number, a number from 0 to 100 is one, anything else is refused', () => {
    assert.deepEqual(parseWeight(''), { ok: true, value: null })
    assert.deepEqual(parseWeight('   '), { ok: true, value: null })
    assert.deepEqual(parseWeight('40'), { ok: true, value: 40 })
    assert.deepEqual(parseWeight(' 12,5 '), { ok: true, value: 12.5 }, 'a decimal comma is accepted')
    assert.deepEqual(parseWeight('0'), { ok: true, value: 0 })
    assert.deepEqual(parseWeight('100'), { ok: true, value: 100 })
    for (const bad of ['101', '-1', 'abc', '1e2', '12.', '.5', '4 0']) assert.deepEqual(parseWeight(bad), { ok: false }, bad)
  })

  it('starts from what is saved and sends only the boxes that differ', () => {
    const groups = [group(1, 'Technical', 40), group(2, 'Behavioural', null), group(3, 'Leadership', 10)]
    const draft = draftFrom(groups)
    assert.deepEqual(draft, { 1: '40', 2: '', 3: '10' })
    assert.deepEqual(changedWeights(draft, groups), [], 'nothing changed, nothing to send')

    assert.deepEqual(changedWeights({ ...draft, 2: '25', 3: '' }, groups), [
      { group_id: 2, weight: 25 },
      { group_id: 3, weight: null },
    ], 'a new number, and a cleared one')
    assert.deepEqual(changedWeights({ ...draft, 1: '40.0' }, groups), [], '40.0 is the same number as 40')
    assert.deepEqual(changedWeights({ ...draft, 2: 'x' }, groups), [], 'an invalid box is never sent')
    assert.equal(hasInvalid({ ...draft, 2: 'x' }), true)
    assert.equal(hasInvalid(draft), false)
    assert.deepEqual(typedFrom({ ...draft, 2: 'x', 3: '' }), { 1: 40 })
  })
})

describe('the sentences', () => {
  it('says how the numbers are read, never blocking on a total', () => {
    assert.equal(totalLine({ 1: '', 2: '' }, 2, false), 'No numbers yet, so every group counts the same.')
    assert.equal(totalLine({ 1: '40', 2: '' }, 2, true), 'You typed 40 in total. The groups with no number count for 33.3% each (never less than an equal share) and your numbers are scaled into the rest.')
    assert.equal(totalLine({ 1: '60', 2: '60', 3: '' }, 3, false), 'You typed 120 in total. The group with no number counts for 33.3% (never less than an equal share) and your numbers are scaled into the rest.')
    assert.equal(totalLine({ 1: '20', 2: '30' }, 2, false), 'You typed 50 in total. Total 100% after we scale it.')
    assert.equal(totalLine({ 1: '70', 2: '30' }, 2, false), 'Total 100%.')
    assert.equal(totalLine({ 1: '70', 2: '30' }, 2, true), 'You typed 100 in total. The group with no number counts for 33.3% (never less than an equal share) and your numbers are scaled into the rest.', 'Not filed has no number of its own')
  })

  it('writes percentages and group sizes plainly', () => {
    assert.equal(percentText(40), '40%')
    assert.equal(percentText(33.333), '33.3%')
    assert.equal(percentText(0), '0%')
    assert.equal(groupSizeText({ competencies: 3, categories: 1 }), '3 competencies in 1 category')
    assert.equal(groupSizeText({ competencies: 1, categories: 2 }), '1 competency in 2 categories')
    assert.equal(groupSizeText({ competencies: 0, categories: 0 }), 'No competencies yet')
  })

  const preview = (over: Partial<GroupWeightsPreview> = {}): GroupWeightsPreview => ({
    available: true, switch_on: false, groups: 2, people_in_scope: 3, people_checked: 3, roles_checked: 1, people_with_fit: 2, people_changed: 2,
    average_points: 6.2, largest_points: 10.7, limited: false, limit: 300, ...over,
  })

  it('says what turning it on would change, from the back end numbers only', () => {
    assert.equal(previewSentence(preview()), 'Turning this on changes the role fit of 2 of 2 people, by 6.2 points on average and by up to 10.7.')
    assert.equal(previewSentence(preview(), true), 'This changes the role fit of 2 of 2 people, by 6.2 points on average and by up to 10.7.')
    assert.equal(previewSentence(preview({ people_changed: 0 })), "Turning this on would not change anyone's role fit today (2 people checked).")
    assert.equal(previewSentence(preview({ people_changed: 0 }), true), "This does not change anyone's role fit today (2 people checked).")
    assert.equal(previewSentence(preview({ people_with_fit: 0, people_changed: 0 })), 'Turning this on changes nothing today: no one has a role fit to compare yet.')
    assert.match(previewSentence(preview({ limited: true, limit: 300 })) ?? '', / Only the first 300 people were counted\.$/)
    assert.equal(previewSentence(null), null, 'an older back end: no numbers, nothing guessed')
    assert.equal(previewSentence(preview({ available: false })), null)
  })

  it('asks before turning it on and repeats the numbers', () => {
    const withNumbers = confirmCopy(preview(), true)
    assert.equal(withNumbers.title, 'Turn on "Role fit uses these weights"?')
    assert.equal(withNumbers.body[1], 'Turning this on changes the role fit of 2 of 2 people, by 6.2 points on average and by up to 10.7.')
    assert.equal(withNumbers.body[2], 'Groups are weighted by the numbers saved here.')
    assert.match(withNumbers.body[3], /you can turn it off again at any time/)

    const empty = confirmCopy(null, false)
    assert.equal(empty.body[1], 'The numbers this would change could not be shown.')
    assert.equal(empty.body[2], 'No numbers are saved yet, so every group would count the same.')
  })
})
