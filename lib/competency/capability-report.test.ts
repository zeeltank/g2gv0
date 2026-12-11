import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { capabilityReportSummary, capabilitySnapshot, formatDelta, sourceLabel } from './capability-report'
import type { CapabilityProgress } from '@/services/competency/capability-progress'

const data: CapabilityProgress = {
  user: { id: 63, name: 'Milan Baldaniya' },
  competencies: [
    { competency_id: 444, competency_name: 'Software Testing and Quality', competency_code: null, required_proficiency: 3, is_mandatory: true, measured_level: 3.4, coverage: 1, state: 'met', changes: 2, last_changed_at: '2026-12-11 10:00:00', started_from: 2, task_evidence: { verified: 3, awaiting: 0, last_verified_at: '2026-12-11 09:00:00', line: '3 verified tasks' } },
    { competency_id: 445, competency_name: 'Secure Software Engineering', competency_code: null, required_proficiency: 3, is_mandatory: true, measured_level: 2, coverage: 1, state: 'gap', changes: 0, last_changed_at: null, started_from: null, task_evidence: null },
  ],
  history: [
    { id: 1, kasba_item_id: 1, kasba_type: 'skill', item_label: 'Test design', competency_id: 444, competency_name: 'Software Testing and Quality', course_id: 211, course_title: 'Testing course', old_rating: 2, new_rating: 3, source: 'lms_quiz', source_ref_id: 26, assessor_name: null, note: 'Auto-applied', changed_at: '2026-12-11 10:00:00' },
  ],
  overall_score: 75,
  overall_score_items: [],
  overall_score_history: [],
  is_self: true,
}

describe('capability report facts', () => {
  it('keeps prior/current levels and derives the measured gap movement', () => {
    assert.deepEqual(capabilitySnapshot(data.competencies[0]), {
      required: 3, previous: 2, current: 3.4, previousGap: 1, currentGap: 0, gapChange: 1,
    })
  })

  it('does not invent a baseline when the API has no prior level', () => {
    const summary = capabilityReportSummary(data)
    assert.equal(summary.baselineGap, null)
    assert.equal(summary.currentGap, 1)
    assert.equal(summary.gapChange, null)
    assert.equal(summary.verifiedTasks, 3)
  })

  it('names the evidence source and formats signed changes', () => {
    assert.equal(sourceLabel(data.history[0]), 'Course quiz')
    assert.equal(formatDelta(1.25), '+1.25')
    assert.equal(formatDelta(-0.5), '-0.50')
    assert.equal(formatDelta(0), 'No measured change')
  })
})
