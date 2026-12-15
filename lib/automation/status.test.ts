import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import type { AutomationStatus, RunStatus, StepStatus } from '@/lib/platform/automations'
import { isOpenRun, runStatusLook, stepStatusLook, workflowStatusLook } from './status'

const WORKFLOW_STATUSES: AutomationStatus[] = ['draft', 'active', 'paused', 'archived']
const RUN_STATUSES: RunStatus[] = ['queued', 'running', 'waiting', 'succeeded', 'failed', 'cancelled', 'skipped', 'missed']
const STEP_STATUSES: StepStatus[] = ['pending', 'running', 'waiting', 'succeeded', 'failed', 'skipped', 'retry_wait', 'cancelled']

describe('the words of a status', () => {
  it('gives a workflow status a plain word: Draft, On, Paused', () => {
    assert.deepEqual(workflowStatusLook('draft'), { word: 'Draft', tone: 'neutral', icon: 'draft' })
    assert.deepEqual(workflowStatusLook('active'), { word: 'On', tone: 'good', icon: 'on' })
    assert.deepEqual(workflowStatusLook('paused'), { word: 'Paused', tone: 'warning', icon: 'paused' })
    assert.equal(workflowStatusLook('archived').word, 'Archived')
  })

  it('gives every run status the word the server uses for it', () => {
    const words: Record<RunStatus, string> = {
      queued: 'Waiting to start', running: 'Running', waiting: 'Waiting', succeeded: 'Done', failed: 'Failed', cancelled: 'Cancelled', skipped: 'Skipped', missed: 'Missed',
    }
    for (const status of RUN_STATUSES) assert.equal(runStatusLook(status).word, words[status], status)
  })

  it('tones a run by what a reader must do about it: done is good, failed is bad, missed asks for a look, the rest is neutral', () => {
    assert.equal(runStatusLook('succeeded').tone, 'good')
    assert.equal(runStatusLook('failed').tone, 'bad')
    assert.equal(runStatusLook('missed').tone, 'warning')
    for (const status of ['queued', 'running', 'waiting', 'cancelled', 'skipped'] as const) assert.equal(runStatusLook(status).tone, 'neutral', status)
  })

  it('gives every step status a word, "Will try again" for a step that is waiting to be retried', () => {
    assert.equal(stepStatusLook('retry_wait').word, 'Will try again')
    assert.equal(stepStatusLook('retry_wait').tone, 'warning')
    assert.equal(stepStatusLook('pending').word, 'Not started')
    assert.equal(stepStatusLook('failed').tone, 'bad')
  })

  it('NEVER returns a look without a word, for any status, known or not (colour alone must not carry a status)', () => {
    for (const status of WORKFLOW_STATUSES) assert.notEqual(workflowStatusLook(status).word.trim(), '', status)
    for (const status of RUN_STATUSES) assert.notEqual(runStatusLook(status).word.trim(), '', status)
    for (const status of STEP_STATUSES) assert.notEqual(stepStatusLook(status).word.trim(), '', status)
    for (const odd of ['', 'new_thing', 'ON_HOLD', '   ']) {
      assert.notEqual(runStatusLook(odd).word.trim(), '', JSON.stringify(odd))
      assert.notEqual(workflowStatusLook(odd).word.trim(), '', JSON.stringify(odd))
    }
  })

  it('writes a status the screen has never heard of from its own name, neutral, instead of hiding it', () => {
    assert.deepEqual(runStatusLook('on_hold'), { word: 'On hold', tone: 'neutral', icon: 'unknown' })
    assert.equal(runStatusLook('').word, 'Unknown')
  })

  it('lets the server\'s own label win, so the screen and the server never name one status two ways', () => {
    assert.equal(runStatusLook('failed', 'Did not finish').word, 'Did not finish')
    assert.equal(runStatusLook('failed', 'Did not finish').tone, 'bad', 'the tone still follows the status')
    assert.equal(runStatusLook('failed', '   ').word, 'Failed', 'a blank label is ignored')
    assert.equal(runStatusLook('failed', null).word, 'Failed')
  })

  it('knows which runs are still going', () => {
    for (const status of ['queued', 'running', 'waiting']) assert.equal(isOpenRun(status), true, status)
    for (const status of ['succeeded', 'failed', 'cancelled', 'skipped', 'missed']) assert.equal(isOpenRun(status), false, status)
  })
})
