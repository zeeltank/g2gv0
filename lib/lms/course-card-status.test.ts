import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { courseCardStatus } from './course-card-status'

const NOW = new Date(2026, 11, 14, 15, 30, 0)

describe('courseCardStatus', () => {
  it('says Not Started for a course at 0% with no lesson finished, even when its stored status is in-progress', () => {
    assert.deepEqual(
      courseCardStatus({ enrollment_status: 'in-progress', progress_percent: 0, completed_content: 0, end_date: '2027-01-30' }, NOW),
      { label: 'Not Started', tone: 'inactive' },
    )
    assert.deepEqual(courseCardStatus({ enrollment_status: null, progress_percent: '0', completed_content: '0' }, NOW), {
      label: 'Not Started',
      tone: 'inactive',
    })
  })

  it('says In Progress once a lesson is finished or the percent is above zero', () => {
    assert.deepEqual(courseCardStatus({ progress_percent: 25, completed_content: 1 }, NOW), { label: 'In Progress', tone: 'processing' })
    assert.deepEqual(courseCardStatus({ progress_percent: 0, completed_content: 2 }, NOW), { label: 'In Progress', tone: 'processing' })
  })

  it('says Completed for a finished course, whatever its date or percent', () => {
    assert.deepEqual(courseCardStatus({ enrollment_status: 'completed', progress_percent: 100, end_date: '2026-11-01' }, NOW), {
      label: 'Completed',
      tone: 'success',
    })
  })

  it('says Overdue only from the day after the due date, never on the due date itself', () => {
    assert.equal(courseCardStatus({ progress_percent: 10, end_date: '2026-12-13' }, NOW).label, 'Overdue')
    assert.equal(courseCardStatus({ progress_percent: 10, end_date: '2026-12-14' }, NOW).label, 'In Progress')
    assert.equal(courseCardStatus({ progress_percent: 0, end_date: '2026-12-13' }, NOW).tone, 'error')
  })
})
