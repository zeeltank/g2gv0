import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { DEFAULT_SETTINGS, graceWords, pauseWords, settingsFromDoc, settingsProblems, settingsToDoc } from './settings'

/** Hand-written expectations: the defaults are the server's, the schedule-only options go only with a schedule, and the one refused combination is caught. */

describe('settingsFromDoc', () => {
  it('takes the server\'s defaults when nothing is stored, as a template carries nothing', () => {
    assert.deepEqual(settingsFromDoc(undefined), { retries: '3', overlap: 'skip', misfire: 'fire_once', graceMin: '60', pauseAfter: '5' })
    assert.deepEqual(settingsFromDoc({}), DEFAULT_SETTINGS)
  })

  it('reads what is stored, including a zero, which is a choice and not a gap', () => {
    assert.deepEqual(settingsFromDoc({ retries: 0, overlap: 'allow', misfire: 'catch_up', misfire_grace_min: 0, pause_after_failures: 0 }), {
      retries: '0', overlap: 'allow', misfire: 'catch_up', graceMin: '0', pauseAfter: '0',
    })
  })
})

describe('settingsToDoc', () => {
  const draft = { retries: '2', overlap: 'queue_one' as const, misfire: 'skip' as const, graceMin: '30', pauseAfter: '8' }

  it('sends all five for a workflow on a schedule', () => {
    assert.deepEqual(settingsToDoc(draft, 'schedule'), { retries: 2, pause_after_failures: 8, overlap: 'queue_one', misfire: 'skip', misfire_grace_min: 30 })
  })

  it('sends only the two that apply for a workflow started by hand or by an event, because the engine never reads the others there', () => {
    assert.deepEqual(settingsToDoc(draft, 'manual'), { retries: 2, pause_after_failures: 8 })
    assert.deepEqual(settingsToDoc(draft, 'event'), { retries: 2, pause_after_failures: 8 })
    assert.deepEqual(settingsToDoc(draft, ''), { retries: 2, pause_after_failures: 8 })
  })

  it('sends a box left empty as the default and a value that is not a number as typed, so the server explains', () => {
    assert.deepEqual(settingsToDoc({ ...draft, graceMin: '', pauseAfter: '' }, 'schedule'), { retries: 2, pause_after_failures: 5, overlap: 'queue_one', misfire: 'skip', misfire_grace_min: 60 })
    assert.equal(settingsToDoc({ ...draft, pauseAfter: 'lots' }, 'manual').pause_after_failures, 'lots')
  })
})

describe('R3-15: a grace period nobody can see', () => {
  // The box for "how late is still fine" is drawn only for "run it once"; the server still checks the number whatever the clock is told to do with a missed run.
  const draft = { retries: '2', overlap: 'queue_one' as const, misfire: 'fire_once' as const, graceMin: '5000', pauseAfter: '8' }

  it('sends what is typed, even a mistake, while the box is on the page, so the sentence of the server lands beside it', () => {
    assert.equal(settingsToDoc(draft, 'schedule').misfire_grace_min, 5000)
    assert.equal(settingsToDoc({ ...draft, graceMin: 'abc' }, 'schedule').misfire_grace_min, 'abc')
  })

  it('sends the usual 60 instead of a mistake that is hidden (the box is off the page), so the server cannot refuse a number nobody can reach', () => {
    for (const misfire of ['skip', 'catch_up'] as const) {
      assert.equal(settingsToDoc({ ...draft, misfire }, 'schedule').misfire_grace_min, 60, `${misfire}: too long`)
      assert.equal(settingsToDoc({ ...draft, misfire, graceMin: 'abc' }, 'schedule').misfire_grace_min, 60, `${misfire}: not a number`)
      assert.equal(settingsToDoc({ ...draft, misfire, graceMin: '-5' }, 'schedule').misfire_grace_min, 60, `${misfire}: below zero`)
      assert.equal(settingsToDoc({ ...draft, misfire, graceMin: '2.5' }, 'schedule').misfire_grace_min, 60, `${misfire}: not whole`)
    }
  })

  it('keeps a hidden number that is fine, so changing the form does not change what was stored', () => {
    assert.equal(settingsToDoc({ ...draft, misfire: 'skip', graceMin: '30' }, 'schedule').misfire_grace_min, 30)
    assert.equal(settingsToDoc({ ...draft, misfire: 'catch_up', graceMin: '0' }, 'schedule').misfire_grace_min, 0)
    assert.equal(settingsToDoc({ ...draft, misfire: 'catch_up', graceMin: '1440' }, 'schedule').misfire_grace_min, 1440)
  })
})

describe('settingsProblems: the one combination the server refuses', () => {
  const server = 'To catch up on missed runs, let runs overlap or wait behind the last one. "Skip" would drop all but the first.'

  it('says what the server says when "run every missed one" is chosen with "skip the new run"', () => {
    assert.deepEqual(settingsProblems({ ...DEFAULT_SETTINGS, misfire: 'catch_up', overlap: 'skip' }, 'schedule'), { 'settings.overlap': server })
  })

  it('accepts catching up when runs may overlap or wait', () => {
    assert.deepEqual(settingsProblems({ ...DEFAULT_SETTINGS, misfire: 'catch_up', overlap: 'allow' }, 'schedule'), {})
    assert.deepEqual(settingsProblems({ ...DEFAULT_SETTINGS, misfire: 'catch_up', overlap: 'queue_one' }, 'schedule'), {})
  })

  it('says nothing for a workflow that is not on a schedule, where neither choice is drawn or sent', () => {
    assert.deepEqual(settingsProblems({ ...DEFAULT_SETTINGS, misfire: 'catch_up', overlap: 'skip' }, 'event'), {})
  })

  it('accepts the defaults', () => {
    assert.deepEqual(settingsProblems(DEFAULT_SETTINGS, 'schedule'), {})
  })
})

describe('the sentences under the boxes', () => {
  it('says how late a missed run may still start, in hours and minutes', () => {
    assert.equal(graceWords('60'), 'A run up to 1 hour late still starts.')
    assert.equal(graceWords('90'), 'A run up to 1 hour 30 minutes late still starts.')
    assert.equal(graceWords('1440'), 'A run up to 1 day late still starts.')
    assert.equal(graceWords('5'), 'A run up to 5 minutes late still starts.')
    assert.equal(graceWords('0'), 'A run that is even a minute late is skipped.')
  })

  it('says nothing about a box that is empty or not a number', () => {
    assert.equal(graceWords(''), '')
    assert.equal(graceWords('abc'), '')
    assert.equal(graceWords('-5'), '')
  })

  it('says when the workflow pauses itself, or that it never does', () => {
    assert.equal(pauseWords('5'), 'After 5 failed runs in a row it pauses itself and tells its owner.')
    assert.equal(pauseWords('1'), 'After 1 failed run in a row it pauses itself and tells its owner.')
    assert.equal(pauseWords('0'), 'It never pauses itself, however many runs fail.')
    assert.equal(pauseWords(''), '')
  })
})
