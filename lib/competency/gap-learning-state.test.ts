import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { learningEmptyState } from './gap-learning-state'
import type { CompetencyGap, CompetencyGapRow } from '../../services/competency/gap'

/**
 * QF30 - what "Your required learning" may say when no course is assigned. The cases are the two seen in the browser on 5 Dec (dev, tenant 6):
 * user 63 (three requirements, one below: Secure Software Engineering 2.27 of 3) and user 42 (a role with no requirements at all).
 */
const row = (name: string, state: CompetencyGapRow['state'], over: Partial<CompetencyGapRow> = {}): CompetencyGapRow => ({
  competency_id: 1, competency_name: name, competency_code: null, required_proficiency: 3, is_mandatory: true,
  measured_level: state === 'unmeasured' ? null : 3, state, gap: state === 'gap' ? 0.73 : 0, coverage: 1, ...over,
})
const gapOf = (rows: CompetencyGapRow[]): CompetencyGap =>
  ({ user_id: 63, jobrole_id: 1, competencies: rows, mandatory_below_required: [], coverage: { competencies_required: rows.length, competencies_unmeasured: 0 } }) as CompetencyGap

describe('learningEmptyState', () => {
  it('user 63: one requirement below the level and no course -> a gap is named, never "meeting every requirement"', () => {
    const s = learningEmptyState(gapOf([
      row('Back-End Design and Development', 'met'), row('Secure Software Engineering', 'gap'), row('Software Configuration Management', 'met'),
    ]))
    assert.deepEqual(s, { kind: 'gap-no-course', below: ['Secure Software Engineering'] })
  })

  it('every below-level requirement is named', () => {
    const s = learningEmptyState(gapOf([row('A', 'gap'), row('B', 'gap'), row('C', 'met')]))
    assert.deepEqual(s, { kind: 'gap-no-course', below: ['A', 'B'] })
  })

  it('user 42: a role with no requirements says nothing more (the card above already says so)', () => {
    assert.deepEqual(learningEmptyState(gapOf([])), { kind: 'no-requirements' })
  })

  it('nothing below the level but some requirements unrated -> "not measured yet", not "met"', () => {
    assert.deepEqual(learningEmptyState(gapOf([row('A', 'met'), row('B', 'unmeasured'), row('C', 'unmeasured')])), { kind: 'unmeasured', count: 2 })
  })

  it('a gap outranks an unmeasured requirement', () => {
    assert.equal(learningEmptyState(gapOf([row('A', 'gap'), row('B', 'unmeasured')])).kind, 'gap-no-course')
  })

  it('every requirement measured and met -> the only case that may be called met', () => {
    assert.deepEqual(learningEmptyState(gapOf([row('A', 'met'), row('B', 'met')])), { kind: 'all-met' })
  })

  it('no gap data (still loading or unavailable) is never turned into "met"', () => {
    assert.deepEqual(learningEmptyState(null), { kind: 'unknown' })
    assert.deepEqual(learningEmptyState(undefined), { kind: 'unknown' })
  })
})
