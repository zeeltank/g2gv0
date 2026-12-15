import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { automationDetail, automationRow } from './fixtures'
import { attentionLine, lastRunLine, nextRunLine, ownerLine, rowActions, weekLine, whenIntro } from './rows'

const NOW = new Date('2026-12-18T10:30:00Z')

describe('the last run, in a line', () => {
  it('says what happened and how long ago, with the server\'s word for what happened', () => {
    const done = automationRow({ last_run: { id: 1, status: 'succeeded', status_label: 'Done', at: '2026-12-18T08:30:00Z' } })
    assert.equal(lastRunLine(done, NOW), 'Done, 2 hours ago')
    const failed = automationRow({ last_run: { id: 1, status: 'failed', status_label: 'Failed', at: '2026-12-17T10:00:00Z' } })
    assert.equal(lastRunLine(failed, NOW), 'Failed, yesterday')
  })

  it('says "Has not run yet" for a workflow with no run', () => {
    assert.equal(lastRunLine(automationRow({ last_run: null }), NOW), 'Has not run yet')
  })

  it('says only the word when the run has no time yet (it is waiting to start)', () => {
    assert.equal(lastRunLine(automationRow({ last_run: { id: 2, status: 'queued', status_label: 'Waiting to start', at: null } }), NOW), 'Waiting to start')
  })

  it('never says a run is in the future "ago", and gives the date for an old one', () => {
    const ahead = automationRow({ last_run: { id: 1, status: 'succeeded', status_label: 'Done', at: '2026-12-18T10:33:00Z' } })
    assert.equal(lastRunLine(ahead, NOW), 'Done, just now', 'three minutes ahead is what two clocks can differ by')
    const farAhead = automationRow({ last_run: { id: 1, status: 'succeeded', status_label: 'Done', at: '2026-12-25T10:30:00Z' } })
    assert.equal(lastRunLine(farAhead, NOW), 'Done, on Fri 25 Dec 2026', 'a week ahead is not "just now"')
    const old = automationRow({ last_run: { id: 1, status: 'succeeded', status_label: 'Done', at: '2026-11-02T10:30:00Z' } })
    assert.equal(lastRunLine(old, NOW), 'Done, on Mon 2 Nov 2026')
  })
})

describe('the next run, in a line', () => {
  it('writes the next time in the row\'s own zone and names the zone', () => {
    assert.equal(nextRunLine(automationRow({ next_run_at: '2026-12-21T04:30:00Z', zone: 'Asia/Kolkata' }), NOW), 'Next run Mon 21 Dec 2026, 10:00 AM (Asia/Kolkata)')
    assert.equal(nextRunLine(automationRow({ next_run_at: '2026-12-21T04:30:00Z', zone: 'America/New_York' }), NOW), 'Next run Sun 20 Dec 2026, 11:30 PM (America/New_York)')
  })

  it('follows daylight saving: the same morning rule is a different instant after the clocks change', () => {
    assert.equal(nextRunLine(automationRow({ next_run_at: '2026-03-09T13:00:00Z', zone: 'America/New_York' }), new Date('2026-03-08T12:00:00Z')), 'Next run Mon 9 Mar 2026, 9:00 AM (America/New_York)')
    assert.equal(nextRunLine(automationRow({ next_run_at: '2026-03-06T14:00:00Z', zone: 'America/New_York' }), new Date('2026-03-05T12:00:00Z')), 'Next run Fri 6 Mar 2026, 9:00 AM (America/New_York)')
  })

  it('has nothing to say for a workflow with no next time', () => {
    assert.equal(nextRunLine(automationRow({ next_run_at: null }), NOW), null)
  })

  it('says "Due now" for a time that has just passed, and "Was due" with the time for one that is well past: that is what a stopped clock looks like', () => {
    assert.equal(nextRunLine(automationRow({ next_run_at: '2026-12-18T10:28:00Z' }), NOW), 'Due now')
    assert.equal(nextRunLine(automationRow({ next_run_at: '2026-12-18T10:25:00Z' }), NOW), 'Due now', 'exactly five minutes late is still on time')
    assert.equal(nextRunLine(automationRow({ next_run_at: '2026-12-14T03:30:00Z', zone: 'Asia/Kolkata' }), NOW), 'Was due Mon 14 Dec 2026, 9:00 AM (Asia/Kolkata) and has not started')
  })

  it('measures against the `now` it is given, so a time two minutes ahead of the SERVER is the next run however fast the visitor\'s computer is', () => {
    const server = new Date('2026-12-18T10:30:00Z')
    assert.equal(nextRunLine(automationRow({ next_run_at: '2026-12-18T10:32:00Z', zone: 'Asia/Kolkata' }), server), 'Next run Fri 18 Dec 2026, 4:02 PM (Asia/Kolkata)')
  })
})

describe('the facts of a row', () => {
  it('lists what happened this week without the zero parts', () => {
    assert.equal(weekLine(automationRow({ runs_7d: { done: 5, failed: 1, other: 0 } })), '5 done, 1 failed in the last 7 days')
    assert.equal(weekLine(automationRow({ runs_7d: { done: 0, failed: 0, other: 0 } })), 'No runs in the last 7 days')
  })

  it('names the owner, or says the owner is not known', () => {
    assert.equal(ownerLine(automationRow({ owner: { id: 5, name: 'Asha Rao' } })), 'Asha Rao')
    assert.equal(ownerLine(automationRow({ owner: { id: 5, name: null } })), 'Owner not known')
    assert.equal(ownerLine(automationRow({ owner: { id: 5, name: '  ' } })), 'Owner not known')
  })
})

describe('why a workflow needs attention', () => {
  it('is nothing for a healthy workflow', () => {
    assert.equal(attentionLine(automationRow()), null)
  })

  it('says the server\'s own reason for a pause, and falls back to a plain sentence when there is none', () => {
    assert.equal(attentionLine(automationRow({ status: 'paused', needs_attention: true, paused_reason: 'Paused by hand.' })), 'Paused by hand.')
    assert.equal(attentionLine(automationRow({ status: 'paused', needs_attention: true, paused_reason: null })), 'It is paused.')
  })

  it('says "The last run failed." when it did', () => {
    const row = automationRow({ needs_attention: true, last_run: { id: 1, status: 'failed', status_label: 'Failed', at: '2026-12-18T08:30:00Z' } })
    assert.equal(attentionLine(row), 'The last run failed.')
  })

  it('says both when a workflow paused itself because its runs failed', () => {
    const row = automationRow({
      status: 'paused', needs_attention: true, paused_reason: 'Paused after 5 failed runs in a row.',
      last_run: { id: 1, status: 'failed', status_label: 'Failed', at: '2026-12-18T08:30:00Z' },
    })
    assert.equal(attentionLine(row), 'Paused after 5 failed runs in a row. The last run failed.')
  })

  it('does not say a workflow needs attention when the server says it does not, even after a failure that is now old news', () => {
    const row = automationRow({ needs_attention: false, last_run: { id: 1, status: 'succeeded', status_label: 'Done', at: '2026-12-18T08:30:00Z' } })
    assert.equal(attentionLine(row), null)
  })

  it('has a sentence for the day the server flags a workflow for a reason this screen does not know', () => {
    assert.equal(attentionLine(automationRow({ needs_attention: true })), 'It needs a look.')
  })
})

describe('the sentence above the upcoming times', () => {
  const five = automationDetail().next_runs

  it('introduces the next times of a workflow that is on and runs on a schedule, with how many there are', () => {
    assert.equal(whenIntro({ status: 'active', trigger_kind: 'schedule', next_runs: five }), 'The next 5 times it runs:')
    assert.equal(whenIntro({ status: 'active', trigger_kind: 'schedule', next_runs: five.slice(0, 1) }), 'The next time it runs:')
    assert.equal(whenIntro({ status: 'active', trigger_kind: 'schedule', next_runs: [] }), 'No upcoming time could be worked out from its schedule.')
  })

  it('says a schedule that has finished has finished, instead of "no upcoming time could be worked out": the server\'s `schedule.finished` says its last time has passed', () => {
    const finished = { next_fire_at: null, last_fire_at: '2026-12-14T03:30:00Z', fired_count: 1, overlap: 'skip' as const, misfire: 'fire_once' as const, misfire_grace_min: 60, finished: true }
    assert.equal(whenIntro({ status: 'active', trigger_kind: 'schedule', next_runs: [], schedule: finished }), 'It has finished: its last time has passed.')
    // A schedule that is still going and has no upcoming time worked out keeps the honest "could not be worked out".
    assert.equal(whenIntro({ status: 'active', trigger_kind: 'schedule', next_runs: [], schedule: { ...finished, finished: false } }), 'No upcoming time could be worked out from its schedule.')
    assert.equal(whenIntro({ status: 'active', trigger_kind: 'schedule', next_runs: [], schedule: null }), 'No upcoming time could be worked out from its schedule.')
  })

  it('says why a workflow that is not on has no times', () => {
    assert.equal(whenIntro({ status: 'draft', trigger_kind: 'schedule', next_runs: [] }), 'It is a draft, so it does not run yet.')
    assert.equal(whenIntro({ status: 'paused', trigger_kind: 'schedule', next_runs: five }), 'It is paused, so it will not start by itself.')
  })

  it('says a workflow that starts when something happens, or by hand, has no set times', () => {
    assert.equal(whenIntro({ status: 'active', trigger_kind: 'event', next_runs: [] }), 'It starts by itself when that happens, so it has no set times.')
    assert.equal(whenIntro({ status: 'active', trigger_kind: 'manual', next_runs: [] }), 'It starts only when someone presses Run.')
  })
})

describe('the actions a person is offered', () => {
  const all = { edit: true, run: true, pause: true, archive: true }
  const none = { edit: false, run: false, pause: false, archive: false }
  const ids = (status: 'active' | 'paused' | 'draft', can: Partial<typeof all>) => rowActions({ status, can: { ...none, ...can } }).map((a) => a.id)

  it('offers every action for a running workflow the person fully controls, in the order Edit, Run now, Pause, Archive', () => {
    assert.deepEqual(ids('active', all), ['edit', 'run', 'pause', 'archive'])
    assert.deepEqual(rowActions({ status: 'active', can: all }).map((a) => a.label), ['Edit', 'Run now', 'Pause', 'Archive'])
  })

  it('offers "Start again" in place of Pause for a paused workflow', () => {
    assert.deepEqual(ids('paused', { edit: true, pause: true, archive: true }), ['edit', 'resume', 'archive'])
    assert.equal(rowActions({ status: 'paused', can: all }).find((a) => a.id === 'resume')?.label, 'Start again')
  })

  it('offers only what `can` allows: nothing at all for a person who may only look', () => {
    assert.deepEqual(ids('active', none), [])
    assert.deepEqual(ids('active', { run: true }), ['run'])
    assert.deepEqual(ids('active', { edit: true, archive: true }), ['edit', 'archive'])
  })

  it('offers neither Pause nor Start again for a draft, whatever `can.pause` says: a draft is neither on nor paused', () => {
    assert.deepEqual(ids('draft', all), ['edit', 'run', 'archive'])
  })
})
