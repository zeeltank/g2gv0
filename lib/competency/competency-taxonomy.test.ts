import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import {
  NEEDS_CATEGORY,
  categoryCell,
  categoryChange,
  categoryHint,
  categoryOptions,
  cleanNodeName,
  filingFailure,
  filterLabel,
  nameProblem,
  placeLabel,
  summarySentence,
} from './competency-taxonomy'
import type { TaxonomyGroup } from '../../services/competency/competency-taxonomy'

/**
 * The words and small rules of the Competency Taxonomy screens (FO2, 5 Dec 2026). Pinned: a competency is written "Group › Category"; until it is filed its OLD category keeps showing and the
 * screen says it needs a category; where the server has no taxonomy the old category shows exactly as before; the form says ONLY what changed (an untouched save never changes a category).
 */

const GROUPS: TaxonomyGroup[] = [
  { id: 1, name: 'Technical', competencies: 3, categories: [{ id: 11, name: 'General', competencies: 2 }, { id: 12, name: 'Software', competencies: 1 }] },
  { id: 2, name: 'Leadership', competencies: 0, categories: [] },
  { id: 3, name: 'Functional', competencies: 1, categories: [{ id: 31, name: 'General', competencies: 1 }] },
]

describe('the place of a competency', () => {
  it('is written "Group › Category" and has no label when either half is missing', () => {
    assert.equal(placeLabel({ group: 'Technical', category: 'General' }), 'Technical › General')
    assert.equal(placeLabel(null), null)
    assert.equal(placeLabel(undefined), null)
    assert.equal(placeLabel({ group: '', category: 'General' }), null)
  })

  it('offers every category, as "Group › Category", and leaves out a group that has none (nothing can be filed there)', () => {
    assert.deepEqual(categoryOptions(GROUPS), [
      { label: 'Technical › General', value: '11' },
      { label: 'Technical › Software', value: '12' },
      { label: 'Functional › General', value: '31' },
    ])
    assert.deepEqual(categoryOptions([]), [])
  })
})

describe('the Category column and the drawer row', () => {
  const filed = { category_id: 11, category: 'General', group_id: 1, group: 'Technical' }

  it('shows the category from the tree when the competency is filed', () => {
    assert.deepEqual(categoryCell(filed, 'migrated', true), { text: 'Technical › General', filed: true, needsCategory: false })
  })

  it('shows the OLD category, and says it needs a category, when the taxonomy exists but the competency is not filed', () => {
    assert.deepEqual(categoryCell(null, 'migrated', true), { text: 'migrated', filed: false, needsCategory: true })
    assert.deepEqual(categoryCell(undefined, '  technical ', true), { text: 'technical', filed: false, needsCategory: true })
    assert.deepEqual(categoryCell(null, null, true), { text: '—', filed: false, needsCategory: true })
  })

  it('shows the old category exactly as before when the server has no taxonomy - even if a place were passed', () => {
    assert.deepEqual(categoryCell(null, 'technical', false), { text: 'technical', filed: false, needsCategory: false })
    assert.deepEqual(categoryCell(filed, 'technical', false), { text: 'technical', filed: false, needsCategory: false })
    assert.deepEqual(categoryCell(null, '', false), { text: '—', filed: false, needsCategory: false })
  })
})

describe('what the form says about the category', () => {
  it('says nothing when it was not touched, the new id when it changed, and null when it was cleared', () => {
    assert.equal(categoryChange(11, '11'), undefined, 'same category: nothing is sent')
    assert.equal(categoryChange(null, ''), undefined, 'still none: nothing is sent')
    assert.equal(categoryChange(11, '12'), 12)
    assert.equal(categoryChange(null, '12'), 12, 'a competency that had none and gets one')
    assert.equal(categoryChange(11, ''), null, 'cleared on purpose')
    assert.equal(categoryChange(11, 'not-a-number'), undefined, 'a value that is not an id is never sent')
  })

  it('gives the hint about the old category only while there is an old one and no new one', () => {
    assert.match(categoryHint('migrated', null) ?? '', /Its old category is "migrated"\. Choose a category to replace it/)
    assert.equal(categoryHint('migrated', 11), null)
    assert.equal(categoryHint('  ', null), null)
    assert.equal(categoryHint(null, null), null)
  })
})

describe('the sentences', () => {
  it('labels the filter with its count when there is one', () => {
    assert.equal(NEEDS_CATEGORY, 'Needs a category')
    assert.equal(filterLabel(199), 'Needs a category (199)')
    assert.equal(filterLabel(0), 'Needs a category (0)')
    assert.equal(filterLabel(null), 'Needs a category')
  })

  it('sums up how many competencies still need a category, in the right number', () => {
    assert.equal(summarySentence(199, 266), '199 of 266 competencies need a category.')
    assert.equal(summarySentence(1, 266), '1 of 266 competencies needs a category.')
    assert.equal(summarySentence(2, null), '2 competencies need a category.')
    assert.equal(summarySentence(1, null), '1 competency needs a category.')
    assert.equal(summarySentence(0, 266), 'Every competency has a category.')
    assert.equal(summarySentence(0, 0), 'There are no competencies to file yet.')
    assert.equal(summarySentence(null, null), '')
  })

  it('says what was saved and what was not, never just "saved"', () => {
    assert.equal(filingFailure('Your role does not have edit rights on Competency Library.', false), 'The competency was saved, but its category was not: Your role does not have edit rights on Competency Library.')
    assert.equal(
      filingFailure('That category was not found.', true),
      'The competency was created, but its category was not: That category was not found. Open it and choose the category again.',
    )
  })
})

describe('names', () => {
  it('cleans spaces the way the server does and refuses an empty or over-long name', () => {
    assert.equal(cleanNodeName('  Machine   learning '), 'Machine learning')
    assert.equal(nameProblem('   '), 'Give it a name.')
    assert.equal(nameProblem('Technical'), null)
    assert.equal(nameProblem('a'.repeat(191)), null)
    assert.equal(nameProblem('a'.repeat(192)), 'A name can be at most 191 characters.')
  })
})
