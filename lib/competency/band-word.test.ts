import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { bandWord } from './band-word'

/**
 * The word of a band's label: "Word - meaning", where the word is the organisation's and may itself hold " - ". The labels below are the server's own
 * (`AssessmentScoringService::publishedBands`, pinned in `CapabilityScaleTest`).
 */
describe('bandWord', () => {
  it('is the word before the meaning, for each default label', () => {
    assert.equal(bandWord('Strategic Leadership - near-complete mastery'), 'Strategic Leadership')
    assert.equal(bandWord('Advanced Practice - solid working command'), 'Advanced Practice')
    assert.equal(bandWord('Applied Expertise - dependable on routine work'), 'Applied Expertise')
    assert.equal(bandWord('Working Knowledge - has the foundations'), 'Working Knowledge')
    assert.equal(bandWord('Awareness - aware of it, not yet able'), 'Awareness')
  })

  it('still reads the old labels an older server sends', () => {
    assert.equal(bandWord('Expert - near-complete mastery'), 'Expert')
  })

  it('keeps a separator the organisation wrote inside its own word', () => {
    assert.equal(bandWord('Level 4 - Senior - solid working command'), 'Level 4 - Senior')
    assert.equal(bandWord('A - B - C - has the foundations'), 'A - B - C')
  })

  it('is the whole text when there is no separator, and nothing when there is no label', () => {
    assert.equal(bandWord('Principal'), 'Principal')
    assert.equal(bandWord('  Principal  '), 'Principal')
    assert.equal(bandWord(''), '')
    assert.equal(bandWord(null), '')
    assert.equal(bandWord(undefined), '')
  })

  it('does not cut a hyphen that is not a separator', () => {
    assert.equal(bandWord('Hands-on - dependable on routine work'), 'Hands-on')
    assert.equal(bandWord('Hands-on'), 'Hands-on')
  })
})
