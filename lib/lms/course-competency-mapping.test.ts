import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { mappingItems, mappingWithChange } from './course-competency-mapping'

const rows = [
  { id: 1, competency_id: 444, competency_name: 'Testing', competency_code: null, proficiency_level: 3, is_primary: true, achieved_level: null, mean_percent: null, quiz_attempts: 0, quiz_learners: 0 },
  { id: 2, competency_id: 445, competency_name: 'Security', competency_code: null, proficiency_level: 4, is_primary: false, achieved_level: null, mean_percent: null, quiz_attempts: 0, quiz_learners: 0 },
]

describe('course competency mapping payload', () => {
  it('keeps every existing level and primary flag in a sync payload', () => {
    assert.deepEqual(mappingItems(rows), [
      { competency_id: 444, proficiency_level: 3, is_primary: true },
      { competency_id: 445, proficiency_level: 4, is_primary: false },
    ])
  })

  it('changes one row without resetting another row', () => {
    assert.deepEqual(mappingWithChange(rows, 445, { proficiency_level: 2 }), [
      { competency_id: 444, proficiency_level: 3, is_primary: true },
      { competency_id: 445, proficiency_level: 2, is_primary: false },
    ])
  })
})
