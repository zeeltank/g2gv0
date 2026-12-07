import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import {
  DETAIL_KEYS,
  DETAIL_LABELS,
  EVIDENCE_FIELDS,
  detailsForSave,
  detailsFromRecord,
  overviewRows,
  recordCarriesDetails,
  type CompetencyDetailFields,
} from './competency-details'

/**
 * The one rule behind the ten competency details (FO3): what a save may say about them. The data-loss traps are the cases that matter - a record that never carried the
 * block must not be turned into "clear everything", and an unchanged value is not sent back over what a colleague saved in the meantime.
 */

const STORED: CompetencyDetailFields = {
  department: 'Operations',
  proficiency_scale: '1-5 level scale',
  business_link: 'https://example.test/business',
  learning_resources: 'Course A',
  assessment_method: null,
  certifications: null,
  experience_projects: null,
  sop_link: null,
  related_competencies: 'Negotiation',
  tags: 'core',
}

const typedFrom = (loaded: Partial<CompetencyDetailFields> | null): Record<string, string> => ({ ...detailsFromRecord(loaded) })

describe('the ten keys and their words', () => {
  it('are exactly the ten the server stores, each with a label, and the evidence block lists eight of them', () => {
    assert.equal(DETAIL_KEYS.length, 10)
    for (const key of DETAIL_KEYS) assert.ok(DETAIL_LABELS[key], `label for ${key}`)
    assert.deepEqual(EVIDENCE_FIELDS.map((f) => f.key), [
      'business_link', 'learning_resources', 'assessment_method', 'certifications', 'experience_projects', 'sop_link', 'related_competencies', 'tags',
    ])
  })
})

describe('recordCarriesDetails: the proof that the server stores these fields', () => {
  it('is true for a record with the block, even when every value in it is empty', () => {
    assert.equal(recordCarriesDetails({ details: STORED }), true)
    assert.equal(recordCarriesDetails({ details: detailsFromRecord(null) }), true)
  })

  it('is false for a list row (it has department: null and proficiency_level, but no block), for an older back end and for nothing', () => {
    assert.equal(recordCarriesDetails({ department: null, proficiency_level: 'High' } as never), false)
    assert.equal(recordCarriesDetails({}), false)
    assert.equal(recordCarriesDetails({ details: null }), false)
    assert.equal(recordCarriesDetails(null), false)
    assert.equal(recordCarriesDetails(undefined), false)
  })
})

describe('detailsFromRecord', () => {
  it('turns stored text into form text and "nothing recorded" or a missing block into empty boxes', () => {
    const values = detailsFromRecord(STORED)
    assert.equal(values.department, 'Operations')
    assert.equal(values.assessment_method, '')
    assert.deepEqual(detailsFromRecord(undefined), detailsFromRecord(null))
    assert.ok(Object.values(detailsFromRecord(null)).every((v) => v === ''))
  })
})

describe('detailsForSave: what a save says', () => {
  it('THE LOSS TRAP: a record that never carried the block, with nothing typed, says nothing at all', () => {
    assert.equal(detailsForSave(undefined, typedFrom(null)), undefined)
    assert.equal(detailsForSave(null, {}), undefined)
  })

  it('a record that never carried the block sends only what was typed (a new competency)', () => {
    assert.deepEqual(detailsForSave(undefined, { ...typedFrom(null), tags: '  core, lead  ', sop_link: 'https://example.test/sop' }), {
      sop_link: 'https://example.test/sop',
      tags: 'core, lead',
    })
  })

  it('an untouched save of a loaded record says nothing - the stored values stay, and nothing is sent over a colleague\'s change', () => {
    assert.equal(detailsForSave(STORED, typedFrom(STORED)), undefined)
    assert.equal(detailsForSave(STORED, { ...typedFrom(STORED), tags: 'core ' }), undefined, 'trailing space is not a change')
  })

  it('a changed value is sent alone; emptying a loaded value sends an empty string, which clears it on purpose', () => {
    assert.deepEqual(detailsForSave(STORED, { ...typedFrom(STORED), tags: 'core, new', business_link: '' }), { tags: 'core, new', business_link: '' })
  })

  it('typing into a box the block carried as nothing recorded is a change; leaving it empty is not', () => {
    assert.deepEqual(detailsForSave(STORED, { ...typedFrom(STORED), certifications: 'PMP' }), { certifications: 'PMP' })
    assert.equal(detailsForSave(STORED, { ...typedFrom(STORED), certifications: '' }), undefined)
  })

  it('a block that lacks some keys treats those keys as never loaded: empty means "not sent", not "clear"', () => {
    const partial = { department: 'Operations' } as Partial<CompetencyDetailFields>
    assert.equal(detailsForSave(partial, { ...typedFrom(null), department: 'Operations' }), undefined)
    assert.deepEqual(detailsForSave(partial, { ...typedFrom(null), department: 'Operations', tags: 'x' }), { tags: 'x' })
  })
})

describe('overviewRows: what the panel adds to Basic information', () => {
  it('lists department, proficiency scale note, related competencies and tags, with null for nothing recorded', () => {
    assert.deepEqual(overviewRows(STORED).map((r) => [r.label, r.value]), [
      ['Department', 'Operations'],
      ['Proficiency scale note', '1-5 level scale'],
      ['Related competencies', 'Negotiation'],
      ['Tags', 'core'],
    ])
    assert.equal(overviewRows({ ...STORED, tags: '   ' })[3].value, null)
  })

  it('lists nothing when the record carries no block - a row of dashes would claim "nothing recorded" where the truth is "cannot tell"', () => {
    assert.deepEqual(overviewRows(undefined), [])
    assert.deepEqual(overviewRows(null), [])
  })
})
