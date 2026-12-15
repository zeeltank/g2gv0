import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { at, automationRun, runStep } from './fixtures'
import { runFinishedLine, runOutcomeLine, runTookLine, stepOutcomeLine, stepRetryLine } from './runs'

describe('how a run went, in one sentence', () => {
  it('explains a run that did not simply succeed by its reason: failed, skipped, missed, cancelled', () => {
    for (const [status, reason] of [
      ['failed', 'The department has no head to give the task to.'],
      ['skipped', 'The previous run was still going.'],
      ['missed', 'The clock was not running from Sun 20 Dec, 11:00 PM to Mon 21 Dec, 1:00 AM: 1 run was missed.'],
      ['cancelled', 'Cancelled by hand.'],
    ] as const) {
      assert.equal(runOutcomeLine(automationRun({ status, reason, summary: null })), reason, status)
    }
  })

  it('says what a run that succeeded did, and how many people it reached when it has no summary', () => {
    assert.equal(runOutcomeLine(automationRun({ status: 'succeeded', summary: 'Gave 4 people a task' })), 'Gave 4 people a task')
    assert.equal(runOutcomeLine(automationRun({ status: 'succeeded', summary: null, records_affected: 4 })), 'Reached 4 people')
    assert.equal(runOutcomeLine(automationRun({ status: 'succeeded', summary: null, records_affected: 0 })), null)
  })

  it('says what happens next for a run that is still going, and falls back to its summary', () => {
    assert.equal(runOutcomeLine(automationRun({ status: 'waiting', next: 'It will carry on at Mon 21 Dec 2026, 10:00 AM (Asia/Kolkata).', summary: null })), 'It will carry on at Mon 21 Dec 2026, 10:00 AM (Asia/Kolkata).')
    assert.equal(runOutcomeLine(automationRun({ status: 'queued', next: 'It will start at the next clock tick.' })), 'It will start at the next clock tick.')
    assert.equal(runOutcomeLine(automationRun({ status: 'running', next: null, summary: 'Working through 12 people' })), 'Working through 12 people')
  })

  it('falls back to the summary for a failed run with no reason, and to nothing when there is neither', () => {
    assert.equal(runOutcomeLine(automationRun({ status: 'failed', reason: null, summary: 'Got as far as step 2' })), 'Got as far as step 2')
    assert.equal(runOutcomeLine(automationRun({ status: 'failed', reason: '   ', summary: null })), null)
  })
})

describe('when a run finished and how long it took', () => {
  it('writes the finish in the server\'s own label, and says nothing for a run that is still going', () => {
    assert.equal(runFinishedLine(automationRun({ finished_at: at('2026-12-14T03:30:05Z') })), 'Finished Mon 14 Dec 2026, 9:00 AM (Asia/Kolkata)')
    assert.equal(runFinishedLine(automationRun({ finished_at: null })), null)
  })

  it('says how long it took in words, and nothing when the server did not say', () => {
    assert.equal(runTookLine(automationRun({ duration_seconds: 3 })), 'Took 3 seconds')
    assert.equal(runTookLine(automationRun({ duration_seconds: 0 })), 'Took under a second')
    assert.equal(runTookLine(automationRun({ duration_seconds: 125 })), 'Took 2 minutes 5 seconds')
    assert.equal(runTookLine(automationRun({ duration_seconds: null })), null)
  })
})

describe('what a step says', () => {
  it('says the error before the result, because a step that failed has the reason to say first', () => {
    assert.equal(stepOutcomeLine(runStep({ result: 'Created 4 tasks.', error: null })), 'Created 4 tasks.')
    assert.equal(stepOutcomeLine(runStep({ result: null, error: 'The department has no head to give the task to.' })), 'The department has no head to give the task to.')
    assert.equal(stepOutcomeLine(runStep({ result: 'Created 1 task.', error: 'Then it stopped.' })), 'Then it stopped.')
    assert.equal(stepOutcomeLine(runStep({ result: null, error: null })), null)
  })

  it('says when a step that failed will try again', () => {
    assert.equal(stepRetryLine(runStep({ status: 'retry_wait', next_attempt_at: at('2026-12-14T03:35:00Z') })), 'It will try again at Mon 14 Dec 2026, 9:05 AM (Asia/Kolkata).')
    assert.equal(stepRetryLine(runStep({ status: 'failed', next_attempt_at: at('2026-12-14T03:35:00Z') })), null)
    assert.equal(stepRetryLine(runStep({ status: 'retry_wait', next_attempt_at: null })), null)
  })
})
