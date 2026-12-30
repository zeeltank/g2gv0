import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { clockHealth } from './fixtures'
import { clockDetails, hostLine, PLAIN_PROBLEM, rhythmWords } from './clock-words'

const NOW = new Date('2026-12-18T10:30:00Z')

/** What an administrator really reads in `last_error`: the exception text of the tick, which can name a table and carry the query (`Heartbeat::record()` keeps 500 characters). */
const SQL_PROBLEM = "SQLSTATE[42S02]: Base table or view not found: 1146 Table 'g2g.g2g_automation_runs' doesn't exist (Connection: mysql, SQL: select count(*) as aggregate from `g2g_automation_runs` where `status` = queued)"

describe('the clock\'s details in words', () => {
  it('says when it last ran, and that nothing waits and nothing is stuck, for a healthy clock', () => {
    assert.deepEqual(clockDetails(clockHealth({ last_tick_at: '2026-12-18T10:29:30Z' }), NOW, null), [
      { label: 'Last time it ran', text: 'just now' },
      { label: 'Waiting to start', text: 'Nothing is waiting to start.' },
      { label: 'Left half-done', text: 'No run was left half-done.' },
    ])
  })

  it('says when it last ran in minutes and hours, and says it has never run when it has not', () => {
    assert.equal(clockDetails(clockHealth({ last_tick_at: '2026-12-18T10:15:00Z' }), NOW, null)[0].text, '15 minutes ago')
    assert.equal(clockDetails(clockHealth({ last_tick_at: '2026-12-18T05:30:00Z' }), NOW, null)[0].text, '5 hours ago')
    assert.equal(clockDetails(clockHealth({ last_tick_at: null, status: 'never' }), NOW, null)[0].text, 'It has never run.')
  })

  it('says how many runs are due and how many were left half-done, with the right verbs for one and for many', () => {
    const one = clockDetails(clockHealth({ due_now: 1, stuck_runs: 1 }), NOW, null)
    assert.equal(one[1].text, '1 run is due and has not started yet.')
    assert.equal(one[2].text, '1 run was left half-done when the part running it stopped.')
    const many = clockDetails(clockHealth({ due_now: 3, stuck_runs: 2 }), NOW, null)
    assert.equal(many[1].text, '3 runs are due and have not started yet.')
    assert.equal(many[2].text, '2 runs were left half-done when the part running them stopped.')
  })
})

describe('naming the day a clock last ran, in the organisation\'s zone and never in a zone nobody chose', () => {
  // 17 Dec 10:00 UTC is 23:00 on the 17th in Auckland (UTC+13 in December), and 18 Dec 11:30 UTC is 00:30 on the 19th there: two calendar days apart on the wall, one in Universal time.
  const LAST = '2026-12-17T10:00:00Z'
  const LATER = new Date('2026-12-18T11:30:00Z')

  it('counts the days on the organisation\'s own calendar', () => {
    assert.equal(clockDetails(clockHealth({ last_tick_at: LAST }), LATER, 'Pacific/Auckland')[0].text, '2 days ago')
    assert.equal(clockDetails(clockHealth({ last_tick_at: LAST }), LATER, 'UTC')[0].text, 'yesterday')
  })

  it('says how many days ago, and never names a day, when the zone is not known (nothing is guessed to be Universal time)', () => {
    assert.equal(clockDetails(clockHealth({ last_tick_at: LAST }), LATER, null)[0].text, '1 day ago')
    assert.equal(clockDetails(clockHealth({ last_tick_at: '2026-12-10T10:00:00Z' }), LATER, null)[0].text, '8 days ago')
    assert.equal(clockDetails(clockHealth({ last_tick_at: '2026-10-01T10:00:00Z' }), LATER, null)[0].text, 'more than a month ago')
  })

  it('says a server last ran the same way, for the same two days', () => {
    const host = { host: 'Server 1', last_tick_at: LAST, last_ok_at: LAST, ticks: 3, last_duration_ms: 412, last_error: null }
    assert.ok(hostLine(host, LATER, 'Pacific/Auckland').startsWith('Server 1: last ran 2 days ago,'), 'expected: hostLine(host, LATER, Pacific/Auckland).startsWith(Server 1: last ran 2 days ago')
    assert.ok(hostLine(host, LATER, null).startsWith('Server 1: last ran 1 day ago,'), 'expected: hostLine(host, LATER, null).startsWith(Server 1: last ran 1 day ago,)')
  })
})

describe('measuring against the server\'s clock', () => {
  it('measures from the time it is given, which is the server\'s, so a computer whose clock is fast does not change what is said', () => {
    // The caller passes the server's `now` (through lib/automation/server-clock.ts): 10:30 on the server, whatever the visitor's computer says.
    const serverSays = new Date('2026-12-18T10:30:00Z')
    assert.equal(clockDetails(clockHealth({ last_tick_at: '2026-12-18T10:29:48Z' }), serverSays, null)[0].text, 'just now')
  })
})

describe('a server that runs the clock', () => {
  const host = { host: 'Server 1', last_tick_at: '2026-12-18T10:29:48Z', last_ok_at: '2026-12-18T10:29:48Z', ticks: 1204, last_duration_ms: 412, last_error: null }

  it('says when it last ran, how long that took and how often it has run', () => {
    assert.equal(hostLine(host, NOW, null), 'Server 1: last ran just now, took under a second, has run 1,204 times in all.')
  })

  it('says when it last finished without a problem, if that was not the last time, and what the problem was, in the administrator\'s own text', () => {
    const line = hostLine({ ...host, host: 'srv-lms-01', last_ok_at: '2026-12-18T09:30:00Z', last_error: SQL_PROBLEM }, NOW, null)
    assert.equal(line, `srv-lms-01: last ran just now, took under a second, has run 1,204 times in all, last finished without a problem 1 hour ago, last problem: ${SQL_PROBLEM}.`)
  })

  it('says it plainly when the server gives only the plain sentence, which is all a person who is not an administrator is told, and does not run it into "last problem:"', () => {
    assert.equal(PLAIN_PROBLEM, 'It reported a problem.')
    const line = hostLine({ ...host, last_ok_at: '2026-12-18T09:30:00Z', last_error: PLAIN_PROBLEM }, NOW, null)
    assert.equal(line, 'Server 1: last ran just now, took under a second, has run 1,204 times in all, last finished without a problem 1 hour ago, and its last pass reported a problem.')
    assert.ok(!/last problem:/i.test(line), line)
  })

  it('says it has never finished without a problem', () => {
    assert.ok(hostLine({ ...host, last_ok_at: null }, NOW, null).includes('has never finished without a problem'), 'expected: hostLine({ ...host, last_ok_at: null }, NOW, null).includes(has never finished w')
  })

  it('says one time, not "1 times"', () => {
    assert.ok(hostLine({ ...host, ticks: 1 }, NOW, null).includes('has run 1 time in all'), 'expected: hostLine({ ...host, ticks: 1 }, NOW, null).includes(has run 1 time in all)')
  })

  it('names a server that has no name, instead of starting the sentence with a colon', () => {
    assert.ok(hostLine({ ...host, host: '' }, NOW, null).startsWith('A server: last ran'), 'expected: hostLine({ ...host, host:  }, NOW, null).startsWith(A server: last ran)')
  })
})

describe('how often the clock runs, in words', () => {
  it('says nothing for a server that does not say, so an older server draws what it always drew', () => {
    assert.equal(rhythmWords({}), null)
  })

  it('says "Every minute." for a clock that starts every minute', () => {
    assert.equal(rhythmWords({ rhythm: 'every_minute', cadence_seconds: 60 }), 'Every minute.')
  })

  it('says how late a slow clock can make a workflow, from its real gap, and never "every 1 minutes"', () => {
    assert.equal(rhythmWords({ rhythm: 'slow', cadence_seconds: 1800 }), 'Only every 30 minutes, so a workflow can start up to 30 minutes after its time.')
    assert.equal(rhythmWords({ rhythm: 'slow', cadence_seconds: 120 }), 'Only every 2 minutes, so a workflow can start up to 2 minutes after its time.')
    assert.equal(rhythmWords({ rhythm: 'slow', cadence_seconds: 91 }), 'Only every 2 minutes, so a workflow can start up to 2 minutes after its time.', 'a gap just over the every-minute line is never "1 minute"')
  })

  it('says it cannot tell yet when the clock has not run often enough', () => {
    assert.equal(rhythmWords({ rhythm: 'unknown', cadence_seconds: null }), 'Not known yet: it has not run often enough to tell.')
  })
})