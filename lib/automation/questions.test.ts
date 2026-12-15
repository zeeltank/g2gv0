import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import {
  archivedNotice, archiveQuestion, cancelRunQuestion, pauseQuestion, PAUSED_NOTICE, resumedNotice, retryRunQuestion, runJobQuestion, runStartedNotice, switchOffJobQuestion,
} from './questions'

/** The words a person is asked to confirm, and told afterwards, written out in full so a change of wording is a deliberate one. */

describe('the questions before something is hard to take back', () => {
  it('asks before pausing, naming the workflow and what pausing does and leaves alone', () => {
    assert.deepEqual(pauseQuestion('Weekly team review'), {
      title: 'Pause “Weekly team review”?',
      description: 'It will not start by itself again until you press Start again. A run that is already going carries on.',
      confirmLabel: 'Pause',
    })
  })

  it('asks before archiving, and says it stops for good, leaves the list and keeps its history', () => {
    const q = archiveQuestion('Weekly team review')
    assert.equal(q.title, 'Archive “Weekly team review”?')
    assert.ok(q.description.startsWith('It stops for good and leaves the list. Its history stays.'))
    // What the server really cancels (AutomationService::archive): the runs waiting to start AND the runs waiting for a later step.
    assert.ok(q.description.includes('Runs that are waiting to start, and runs that are waiting for a later step, are cancelled.'))
    assert.ok(!q.description.includes('Any run that has not started'), 'that sentence leaves out the runs that are asleep between two steps')
    assert.equal(q.confirmLabel, 'Archive')
  })

  it('shortens a very long name so the buttons stay on the screen, and tidies the spaces in it', () => {
    const long = 'A'.repeat(100)
    assert.equal(pauseQuestion(long).title, `Pause “${'A'.repeat(57)}…”?`)
    assert.equal(pauseQuestion('  Two   words ').title, 'Pause “Two words”?')
  })

  it('asks before stopping a run, and says what stays done', () => {
    assert.deepEqual(cancelRunQuestion(), {
      title: 'Stop this run?',
      description: 'It will not do any more steps. What it has already done stays done.',
      confirmLabel: 'Stop this run',
    })
  })

  it('asks before trying a run again, and says the steps that worked are not repeated and that by hand it can be done five times', () => {
    const q = retryRunQuestion()
    assert.ok(q.description.includes('the steps that worked are not done twice'))
    assert.ok(q.description.includes('up to five times by hand'))
    assert.equal(q.confirmLabel, 'Try again')
  })

  it('asks before running a system job by hand, and says it runs once, here only, and does not wait for its time', () => {
    assert.deepEqual(runJobQuestion('Leave escalation'), {
      title: 'Run “Leave escalation” now?',
      description: 'It runs once, right now, for this organisation only. It does not wait for its usual time.',
      confirmLabel: 'Run now',
    })
  })

  it('asks before switching a system job off, and says it is only for this organisation', () => {
    const q = switchOffJobQuestion('Leave escalation')
    assert.equal(q.title, 'Switch off “Leave escalation” for this organisation?')
    assert.ok(q.description.includes('Other organisations are not affected.'))
  })
})

describe('the sentences said afterwards', () => {
  it('says "Started. It runs within a minute." for a new run, and says so when the click had already been answered', () => {
    assert.equal(runStartedNotice(true), 'Started. It runs within a minute.')
    assert.equal(runStartedNotice(false), 'It had already been started. It runs within a minute.')
  })

  it('says a paused workflow will not start by itself, and that Start again does not make up what was missed on a schedule', () => {
    assert.equal(PAUSED_NOTICE, 'Paused. It will not start by itself until you press Start again.')
    assert.equal(resumedNotice('schedule'), 'Started again. It does not make up the runs it missed while it was paused.')
    assert.equal(resumedNotice('event'), 'Started again.')
    assert.equal(resumedNotice('manual'), 'Started again.')
  })

  it('says what was archived and that the history stays', () => {
    assert.equal(archivedNotice('Weekly team review'), 'Archived “Weekly team review”. Its history stays.')
  })
})
