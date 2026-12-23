import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { describe, it } from 'node:test'
import { DEFAULT_LEVEL_NAMES } from '../competency/proficiency-scale'
import { LEVEL_MEANINGS, PROFICIENCY_MAX_LENGTH, proficiencyOptions, proficiencyToSend } from './proficiency-options'

/**
 * The "Target proficiency" choices of the AI course sheet: the five levels in the organisation's own words, the default set until it rewords one. The form holds the LEVEL ('1' to '5'),
 * the word is looked up when the request is made, so a choice made before the words arrive still means the same level.
 */

const OWN = { 1: 'Novice', 2: 'Apprentice', 3: 'Practitioner', 4: 'Senior', 5: 'Principal' }

describe('proficiencyOptions', () => {
  it('is "Not specified" and the five levels, lowest first, each as "Word — what it means", in the default set when the organisation has no words', () => {
    assert.deepEqual(proficiencyOptions(DEFAULT_LEVEL_NAMES), [
      { value: '', label: 'Not specified' },
      { value: '1', label: 'Awareness — aware of it, not yet able' },
      { value: '2', label: 'Working Knowledge — has the foundations' },
      { value: '3', label: 'Applied Expertise — dependable on routine work' },
      { value: '4', label: 'Advanced Practice — solid working command' },
      { value: '5', label: 'Strategic Leadership — near-complete mastery' },
    ])
    assert.deepEqual(proficiencyOptions(null), proficiencyOptions(DEFAULT_LEVEL_NAMES), 'no words at all is the default set')
    assert.deepEqual(proficiencyOptions({}), proficiencyOptions(DEFAULT_LEVEL_NAMES))
  })

  it('says the organisation\'s own word for each level it has named, and the default word for one it has not', () => {
    assert.deepEqual(proficiencyOptions(OWN).map((o) => o.label), [
      'Not specified',
      'Novice — aware of it, not yet able',
      'Apprentice — has the foundations',
      'Practitioner — dependable on routine work',
      'Senior — solid working command',
      'Principal — near-complete mastery',
    ])
    assert.equal(proficiencyOptions({ 3: 'Practitioner' })[3].label, 'Practitioner — dependable on routine work')
    assert.equal(proficiencyOptions({ 3: 'Practitioner' })[2].label, 'Working Knowledge — has the foundations')
    assert.equal(proficiencyOptions({ 2: '   ' })[2].label, 'Working Knowledge — has the foundations', 'a blank word is no word')
  })

  it('has the same five meanings as the result bands the server publishes', () => {
    // AssessmentScoringService::BAND_MEANINGS, pinned on the server in CapabilityScaleTest
    assert.deepEqual(LEVEL_MEANINGS, { 1: 'aware of it, not yet able', 2: 'has the foundations', 3: 'dependable on routine work', 4: 'solid working command', 5: 'near-complete mastery' })
  })

  it('has option values that are the levels, so two levels that share a word still mean two choices', () => {
    assert.deepEqual(proficiencyOptions({ 1: 'Same', 2: 'Same' }).map((o) => o.value), ['', '1', '2', '3', '4', '5'])
  })
})

describe('proficiencyToSend', () => {
  it('is the organisation\'s word for the chosen level, the default word when it has none, and nothing when nothing is chosen', () => {
    assert.equal(proficiencyToSend(OWN, '3'), 'Practitioner')
    assert.equal(proficiencyToSend(OWN, '5'), 'Principal')
    assert.equal(proficiencyToSend({}, '3'), 'Applied Expertise')
    assert.equal(proficiencyToSend(null, '1'), 'Awareness')
    assert.equal(proficiencyToSend({ 4: '  Senior  ' }, '4'), 'Senior', 'outer spaces are tidied')
    assert.equal(proficiencyToSend(OWN, ''), undefined)
    assert.equal(proficiencyToSend(OWN, '  '), undefined)
  })

  it('is nothing for a choice that is not one of the five levels', () => {
    for (const bad of ['0', '6', '2.5', 'Expert', 'x', '-1']) assert.equal(proficiencyToSend(OWN, bad), undefined, bad)
  })

  it('follows the words, not the moment of the choice: the same choice is sent in the words that have arrived since', () => {
    assert.equal(proficiencyToSend(DEFAULT_LEVEL_NAMES, '5'), 'Strategic Leadership')
    assert.equal(proficiencyToSend(OWN, '5'), 'Principal')
  })

  it('is cut to what the server takes, by characters and never in the middle of one', () => {
    const long = 'x'.repeat(150)
    assert.equal(Array.from(proficiencyToSend({ 2: long }, '2') ?? '').length, PROFICIENCY_MAX_LENGTH)
    const emoji = '🙂'.repeat(120)
    const sent = proficiencyToSend({ 2: emoji }, '2') ?? ''
    assert.equal(Array.from(sent).length, PROFICIENCY_MAX_LENGTH)
    assert.equal(sent, '🙂'.repeat(PROFICIENCY_MAX_LENGTH), 'no lone half of a character')
  })
})

describe('the AI course sheet', () => {
  const source = readFileSync(new URL('../../components/domain/lms/catalog/ai-course-sheet.tsx', import.meta.url), 'utf8')

  it('takes its words from the one reader and keeps no set of its own', () => {
    assert.match(source, /useProficiencyNames\(\)/)
    assert.match(source, /proficiencyOptions\(levelNames\)/)
    assert.match(source, /proficiency: proficiencyToSend\(levelNames, form\.proficiency\)/)
    for (const old of ["value: 'Basic'", "value: 'Intermediate'", "value: 'Expert'", "value: 'Advanced'", 'PROFICIENCY_LEVELS']) {
      assert.ok(!source.includes(old), `the sheet no longer carries ${old}`)
    }
  })
})
