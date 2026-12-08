import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import {
  DESCRIPTION_LIMIT,
  describeLevel,
  descriptionFor,
  descriptionLength,
  descriptionLine,
  levelBand,
  levelTitle,
  linesToPrint,
  overLimitSentence,
} from './level-display'
import { toLevelDescriptions } from '../../services/competency/competency-levels'

/**
 * A decimal level shown honestly, and the line "what level 3 looks like" (FO7, owner points 6 and 19).
 *
 * The engine compares a competency's level - a weighted mean such as 2.8 - with a whole bar of 3 and reports a gap. A screen that printed that 2.8 as "3" or "L3" said the opposite. The
 * eight values the brief names are pinned (2.0, 2.8, 3.0, 3.4, 4.96, 1.0, 5.0, nothing), with the words QF18 gave the five levels.
 */
const WORDS = { 1: 'Awareness', 2: 'Working Knowledge', 3: 'Applied Expertise', 4: 'Advanced Practice', 5: 'Strategic Leadership' }

describe('describeLevel - a decimal is never rounded up into a level it has not reached', () => {
  it('a whole level reads as the level and its word', () => {
    assert.equal(describeLevel(2.0, WORDS)?.text, '2 - Working Knowledge')
    assert.equal(describeLevel(3.0, WORDS)?.text, '3 - Applied Expertise')
    assert.equal(describeLevel(1.0, WORDS)?.text, '1 - Awareness')
    assert.equal(describeLevel(5.0, WORDS)?.text, '5 - Strategic Leadership')
  })

  it('2.8 is below a bar of 3: one decimal and the two words it lies between, not "3"', () => {
    const level = describeLevel(2.8, WORDS)
    assert.equal(level?.text, '2.8 - between Working Knowledge and Applied Expertise')
    assert.equal(level?.number, '2.8')
    assert.equal(level?.whole, false)
    assert.equal(level?.band, 2, 'it has reached level 2, not 3')
  })

  it('3.4 has reached 3 and lies between 3 and 4', () => {
    assert.equal(describeLevel(3.4, WORDS)?.text, '3.4 - between Applied Expertise and Advanced Practice')
    assert.equal(describeLevel(3.4, WORDS)?.band, 3)
  })

  it('4.96 does not round up to 5: it stays below the top level it has not reached', () => {
    const level = describeLevel(4.96, WORDS)
    assert.equal(level?.text, '4.9 - between Advanced Practice and Strategic Leadership')
    assert.equal(level?.number, '4.9')
    assert.equal(level?.band, 4)
    assert.doesNotMatch(level?.text ?? '', /^5/)
  })

  it('the same guard holds on every step, not only the last (2.97 is not "3.0")', () => {
    assert.equal(describeLevel(2.97, WORDS)?.number, '2.9')
    assert.equal(describeLevel(1.99, WORDS)?.number, '1.9')
    assert.equal(describeLevel(2.04, WORDS)?.band, 2)
  })

  it('a rounding error in the arithmetic (2.9999999999) is the whole level, a true 2.99 is not', () => {
    assert.equal(describeLevel(2.9999999999, WORDS)?.text, '3 - Applied Expertise')
    assert.equal(levelBand(2.9999999999), 3)
    assert.equal(levelBand(2.99), 2)
  })

  it('nothing measured is nothing - never a 0, never a word', () => {
    assert.equal(describeLevel(null, WORDS), null)
    assert.equal(describeLevel(undefined, WORDS), null)
    assert.equal(describeLevel('', WORDS), null)
    assert.equal(describeLevel('abc', WORDS), null)
    assert.equal(describeLevel(0, WORDS), null)
    assert.equal(levelBand(null), null)
  })

  it('a value off the scale says so instead of borrowing a level', () => {
    assert.equal(describeLevel(0.5, WORDS)?.text, '0.5 - below Awareness')
    assert.equal(describeLevel(0.96, WORDS)?.text, '0.9 - below Awareness')
    assert.equal(describeLevel(5.4, WORDS)?.text, '5.4 - above Strategic Leadership')
  })

  it('a number off the wire as text is read as a number', () => {
    assert.equal(describeLevel('2.80', WORDS)?.text, '2.8 - between Working Knowledge and Applied Expertise')
  })

  it('without words from the organisation it falls back to the five default words', () => {
    assert.equal(describeLevel(3)?.text, '3 - Applied Expertise')
    assert.equal(describeLevel(2.5, {})?.text, '2.5 - between Working Knowledge and Applied Expertise')
  })

  it('the organisation\'s own words win', () => {
    assert.equal(describeLevel(3, { ...WORDS, 3: 'Proficient' })?.text, '3 - Proficient')
  })
})

describe('levelBand - the whole level a value has reached', () => {
  it('floors, within 1 to 5', () => {
    assert.equal(levelBand(2.8), 2)
    assert.equal(levelBand(3), 3)
    assert.equal(levelBand(4.96), 4)
    assert.equal(levelBand(5), 5)
    assert.equal(levelBand(7), 5)
    assert.equal(levelBand(0.9), null, 'below level 1 has reached nothing')
  })
})

describe('the line under a rating control', () => {
  it('reads "Level 3 - Applied Expertise: ..." when the level has a description', () => {
    assert.equal(
      descriptionLine(3, 'Works alone and teaches the people around them.', WORDS),
      'Level 3 - Applied Expertise: Works alone and teaches the people around them.',
    )
    assert.equal(levelTitle(1, WORDS), 'Level 1 - Awareness')
  })

  it('is nothing when there is no description, a blank one, or no level chosen', () => {
    assert.equal(descriptionLine(3, null, WORDS), null)
    assert.equal(descriptionLine(3, '   ', WORDS), null)
    assert.equal(descriptionLine(null, 'Text', WORDS), null)
    assert.equal(descriptionLine(6, 'Text', WORDS), null, 'there is no level 6')
    assert.equal(descriptionLine(2.5, 'Text', WORDS), null, 'a rating is a whole level')
  })

  it('descriptionFor finds a competency by number or by the string key the wire uses, and a level that has none gives null', () => {
    const d = toLevelDescriptions({ '12': { '1': 'One', '3': 'Three' } })
    assert.equal(descriptionFor(d, 12, 3), 'Three')
    assert.equal(descriptionFor(d, '12', 1), 'One')
    assert.equal(descriptionFor(d, 12, 2), null)
    assert.equal(descriptionFor(d, 99, 3), null)
    assert.equal(descriptionFor({}, 12, 3), null)
    assert.equal(descriptionFor(null, 12, 3), null)
  })

  it('the batch answer is read defensively: an empty answer, a list, a bad level and blank text come out as nothing', () => {
    assert.deepEqual(toLevelDescriptions([] as never[]), {})
    assert.deepEqual(toLevelDescriptions({}), {})
    assert.deepEqual(toLevelDescriptions(null), {})
    assert.deepEqual(toLevelDescriptions({ '5': { '0': 'no', '6': 'no', '2': ' ', '4': 'Yes' }, abc: { '1': 'no' } }), { 5: { 4: 'Yes' } })
  })

  it('four items rated 3 print the sentence once, under the first of them', () => {
    const byLevel = { 3: 'Works alone.', 4: 'Teaches.' }
    assert.deepEqual(linesToPrint([3, 3, null, 3], byLevel), { 0: 'Works alone.' })
    assert.deepEqual(linesToPrint([3, 4, 3], byLevel), { 0: 'Works alone.', 1: 'Teaches.' })
    assert.deepEqual(linesToPrint([null, 2], byLevel), {}, 'unrated and undescribed levels print nothing')
    assert.deepEqual(linesToPrint([3], undefined), {})
  })
})

describe('the 500-character limit', () => {
  it('counts characters, not bytes, and not the spaces around the text', () => {
    assert.equal(DESCRIPTION_LIMIT, 500)
    assert.equal(descriptionLength('é'.repeat(500)), 500)
    assert.equal(descriptionLength('  ' + 'a'.repeat(500) + '  '), 500)
    assert.equal(overLimitSentence(3, 'é'.repeat(500)), null)
    assert.equal(overLimitSentence(3, 'a'.repeat(501)), 'Level 3: the description is 501 characters and the limit is 500. Shorten it and save again; nothing was saved.')
  })
})
