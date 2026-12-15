import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import {
  canEditSchedule, guardWords, HELD_HEADLINE, HELD_RELEASE, heldCount, heldWords, jobDescription, jobLastLine, jobNextLine, jobScheduleWords, jobsSummaryLine, jobTitle, jobZoneWords,
  overrideNote, retimeWords, splitExpression,
} from './jobs'
import {
  eventsProject, FIXED_TIME, heldDocumentsPurge, heldLeaveEscalate, LEAVE_HELD_NOTE, narrowedPayload, readinessRecompute, schedulerPayload, scheduledTask as task,
} from './jobs-fixtures'

const NOW = new Date('2026-12-18T10:30:00Z')

/** The words nobody who has never seen the scheduler should have to read. */
const ENVIRONMENT_WORDS = /SCHEDULER_HOLD|environment file|configuration cache|php artisan|preflight|`/i

describe('a job\'s name and schedule', () => {
  it('is named by the catalogue label, else the command, else the key', () => {
    assert.equal(jobTitle(task()), 'Escalate overdue leave approvals')
    assert.equal(jobTitle(task({ label: null })), 'leave:escalate')
    assert.equal(jobTitle(task({ label: '  ', command: null, key: 'event:abc123' })), 'event:abc123')
  })

  it('says the schedule in words, from the five boxes', () => {
    assert.equal(jobScheduleWords(task()), 'Runs every hour, on the hour')
    assert.equal(jobScheduleWords(readinessRecompute()), 'Runs at 02:00 every day')
    assert.equal(jobScheduleWords(eventsProject()), 'Runs every 5 minutes')
  })

  it('says "Custom schedule" for a shape it will not put in a sentence, and does not repeat the server\'s sentence for it', () => {
    const odd = { minute: '1-5,10', hour: '*', day: '*', month: '*', day_of_week: '*' }
    assert.equal(jobScheduleWords(task({ schedule: odd, describes: 'Every so often' })), 'Custom schedule')
    assert.equal(jobScheduleWords(task({ schedule: odd, describes: null })), 'Custom schedule')
  })

  it('does not repeat the server\'s "Every 7 minutes" for */7: seven does not divide the hour, so the gaps are not equal', () => {
    // `ScheduleReader::describe()` says "Every 7 minutes" for any `*/N`; the minutes are 0, 7, 14 ... 56 and then 0 again, four minutes later.
    const words = jobScheduleWords(task({ schedule: { minute: '*/7', hour: '*', day: '*', month: '*', day_of_week: '*' }, describes: 'Every 7 minutes' }))
    assert.equal(words, 'Custom schedule')
    assert.ok(!/every 7 minutes/i.test(words), 'expected: !/every 7 minutes/i.test(words)')
  })

  it('says a schedule that no clock has is not valid, and never repeats the server\'s "Daily at 25:00"', () => {
    const words = jobScheduleWords(task({ schedule: { minute: '0', hour: '25', day: '*', month: '*', day_of_week: '*' }, describes: 'Daily at 25:00' }))
    assert.ok(words.includes('not valid'), words)
    assert.ok(words.includes('will not run'), words)
    assert.ok(words.includes('The hour must be a number from 0 to 23.'), 'and says which box is wrong')
    assert.ok(!words.includes('25:00'), words)
  })

  it('names the zone it is read in, and calls Universal time by that name', () => {
    assert.equal(jobZoneWords(task({ timezone: 'UTC' })), 'Universal time')
    assert.equal(jobZoneWords(task({ timezone: 'Asia/Kolkata' })), 'Asia/Kolkata')
  })

  it('reads an expression of five words as the five boxes, and anything else as none', () => {
    assert.deepEqual(splitExpression('30 2 * * *'), { minute: '30', hour: '2', day: '*', month: '*', day_of_week: '*' })
    assert.equal(splitExpression('30 2 *'), null)
    assert.equal(splitExpression(''), null)
  })
})

describe('whether this organisation can give a job another time', () => {
  it('can for a job the server says is retimable, and for a server that does not say', () => {
    assert.equal(canEditSchedule(task()), true)
    assert.equal(canEditSchedule(task({ retimable: undefined })), true, 'an older server sends no such field: nothing says it is fixed')
  })

  it('cannot for a job whose time is fixed, nor for one that runs for the whole installation, nor for one the catalogue does not describe', () => {
    assert.equal(canEditSchedule(readinessRecompute()), false)
    assert.equal(canEditSchedule(eventsProject()), false)
    assert.equal(canEditSchedule(task({ task_key: null })), false)
  })

  it('says the server\'s own sentence for a fixed time, and nothing for a job that can be retimed or that runs for everyone', () => {
    assert.equal(retimeWords(readinessRecompute()), FIXED_TIME)
    assert.equal(retimeWords(task()), null)
    assert.equal(retimeWords(eventsProject()), null, 'its own sentence is the estate reason')
    assert.equal(retimeWords(readinessRecompute({ retime_note: null })), null, 'and nothing invented when the server gave none')
  })
})

describe('the next run', () => {
  it('writes it in the zone the job is read in, with that zone named', () => {
    assert.equal(jobNextLine(task()), 'Next run Fri 18 Dec 2026, 11:00 AM (Universal time)')
    assert.equal(jobNextLine(task({ timezone: 'Asia/Kolkata', next_run_at: '2026-12-19T08:00:00+05:30' })), 'Next run Sat 19 Dec 2026, 8:00 AM (Asia/Kolkata)')
  })

  it('says a switched-off job does not run here, and says nothing about a next run for a held one', () => {
    assert.equal(jobNextLine(task({ disabled_here: true, next_run_at: null })), 'Switched off for this organisation, so it will not run here.')
    assert.equal(jobNextLine(heldLeaveEscalate()), null)
  })

  it('says so when the schedule could not be read, instead of a blank', () => {
    assert.equal(jobNextLine(task({ next_run_at: null })), 'The schedule could not be read, so no next time can be shown.')
  })
})

describe('the last run', () => {
  it('says how it ended, how long ago, and how long it took', () => {
    assert.equal(jobLastLine(task(), NOW), 'Last run: Done, 3 hours ago, took 2 seconds')
    assert.equal(jobLastLine(task({ last_run_status: 'failed', last_run_duration_ms: 300 }), NOW), 'Last run: Failed, 3 hours ago, took under a second')
  })

  it('reads the ledger\'s time as Universal time, whatever the zone of the machine', () => {
    const before = process.env.TZ
    try {
      process.env.TZ = 'Pacific/Kiritimati'
      assert.equal(jobLastLine(task({ last_run_at: '2026-12-18 09:30:00.000' }), NOW), 'Last run: Done, 1 hour ago, took 2 seconds')
    } finally {
      if (before === undefined) delete process.env.TZ
      else process.env.TZ = before
    }
  })

  it('says "not recorded" when there is no ledger row, which is different from "never"', () => {
    assert.equal(jobLastLine(task({ available: { last_run: false }, last_run_at: null, last_run_status: null, last_run_duration_ms: null }), NOW), 'Last run: not recorded')
  })

  it('says a pass a guard stopped on purpose did not start', () => {
    assert.equal(jobLastLine(heldLeaveEscalate(), NOW), 'Last run: Skipped on purpose, it did not start, 30 minutes ago')
  })

  it('says a pass that started and never reported that it finished says so, for the row the ledger really writes: no status, no time, no duration', () => {
    // `TaskRunLedger::start()` writes only `started_at`; the row has `status` NULL until `finish()` closes it, and the reader sends that NULL with `available.last_run: true`.
    const open = task({ last_run_status: null, last_run_at: null, last_run_duration_ms: null, available: { last_run: true } })
    assert.equal(jobLastLine(open, NOW), 'Last run: Started, and has not reported that it finished')
    assert.ok(!jobLastLine(open, NOW).includes('Ran'), 'never "Ran", which says it finished')
  })

  it('leaves out a duration it does not have', () => {
    assert.equal(jobLastLine(task({ last_run_duration_ms: null }), NOW), 'Last run: Done, 3 hours ago')
  })
})

describe('a held job', () => {
  it('says plainly that it will not start by itself, why, and who to ask, and none of the instructions for the person who edits the environment file', () => {
    const held = heldWords(heldLeaveEscalate())
    assert.equal(held?.headline, 'Held: it will not start by itself.')
    assert.equal(held?.why, 'Escalating a waiting leave step is permanent, and a backlog of waiting steps exists, so the first start of the clock must not act on it.')
    assert.equal(held?.release, 'Ask the person who looks after the server to release it.')
    assert.equal(held?.release, HELD_RELEASE)
    for (const text of [held?.headline, held?.why, held?.release]) assert.ok(!ENVIRONMENT_WORDS.test(text ?? ''), `no environment-file wording in "${text}"`)
  })

  it('does not promise that an administrator can release it: the server says it cannot be done from this screen', () => {
    assert.ok(!/administrator/i.test(HELD_HEADLINE), HELD_HEADLINE)
    assert.equal(HELD_HEADLINE, 'Held: it will not start by itself.')
  })

  it('reads the reason from the description when the server gives the sentence there only, as it does for a task with no description of its own', () => {
    const held = heldWords(heldLeaveEscalate({ held_reason: null }))
    assert.equal(held?.why, 'Escalating a waiting leave step is permanent, and a backlog of waiting steps exists, so the first start of the clock must not act on it.')
  })

  it('shows the server\'s sentence when it is not in the usual shape and has nothing to hide', () => {
    const held = heldWords(task({ held: true, held_reason: 'It was held back on purpose.', description: null }))
    assert.equal(held?.why, 'It was held back on purpose.')
    assert.equal(held?.release, HELD_RELEASE)
  })

  it('leaves out a sentence it cannot split that talks about the environment file, instead of printing it', () => {
    const held = heldWords(task({ held: true, held_reason: 'Remove leave.escalate from SCHEDULER_HOLD in the environment file.', description: null }))
    assert.equal(held?.why, null)
    assert.equal(held?.release, HELD_RELEASE)
  })

  it('still says it is held, and who to ask, when the server gives no reason', () => {
    const held = heldWords(task({ held: true, held_reason: null, description: null }))
    assert.equal(held?.headline, HELD_HEADLINE)
    assert.equal(held?.why, null)
    assert.equal(held?.release, HELD_RELEASE)
  })

  it('is nothing for a job that is not held, and for a server that does not say', () => {
    assert.equal(heldWords(task({ held: false })), null)
    assert.equal(heldWords(task({ held: undefined })), null)
  })

  it('does not print the held sentence as the job\'s description: the real description of a held job IS that sentence', () => {
    assert.equal(heldLeaveEscalate().description, LEAVE_HELD_NOTE, 'the shape the server sends')
    assert.equal(jobDescription(heldLeaveEscalate()), null)
    assert.equal(jobDescription(heldDocumentsPurge()), null)
  })

  it('keeps what a job says about itself after the held sentence, and a description of a job that is not held', () => {
    assert.equal(jobDescription(heldLeaveEscalate({ description: `${LEAVE_HELD_NOTE} Passes steps up.` })), 'Passes steps up.')
    assert.equal(jobDescription(task({ description: 'Clears old files.' })), 'Clears old files.')
    assert.equal(jobDescription(task({ description: null })), null)
    assert.equal(jobDescription(task({ description: '   ' })), null)
  })

  it('shows nothing of a description that begins "HELD:" when it cannot be told apart from the rest', () => {
    assert.equal(jobDescription(heldLeaveEscalate({ held_reason: null })), null)
  })

  it('counts held jobs from the rows when the summary has no count, as it does when the list is narrowed to one module', () => {
    const tasks = [heldLeaveEscalate(), heldDocumentsPurge(), eventsProject()]
    assert.equal(narrowedPayload(tasks).summary.held, undefined, 'the shape the server sends for ?module=')
    assert.equal(heldCount(narrowedPayload(tasks)), 2)
    assert.equal(heldCount(schedulerPayload(tasks)), 2)
    assert.equal(heldCount(narrowedPayload([eventsProject()])), 0)
  })
})

describe('guards, settings and the summary', () => {
  it('says the guards of a job in plain words', () => {
    assert.deepEqual(guardWords(task({ in_background: false })), ['Skips a run if the last one has not finished', 'Starts on one server only, even when several share the work'])
    assert.deepEqual(guardWords(task({ without_overlapping: false, on_one_server: false, in_background: true })), ['Runs in the background, and the scheduler does not wait for it'])
    assert.deepEqual(guardWords(task({ without_overlapping: false, on_one_server: false, in_background: false })), [])
  })

  it('says a saved schedule that the job does not use is kept but not used, and what the system ships when this organisation has its own', () => {
    assert.equal(overrideNote(task({ tenant_scoped: false, overridden: true })), 'A schedule saved earlier for this organisation is kept, but this job does not use it.')
    assert.equal(overrideNote(task({ overridden: true, expression: '30 6 * * *' })), 'This organisation has its own schedule. By default the job runs every hour, on the hour.')
    assert.equal(overrideNote(task({ overridden: true, expression: '0 6 * * *', shipped_expression: '1-5,10 * * * *' })), 'This organisation has its own schedule instead of the one the system ships.')
    assert.equal(overrideNote(task()), null)
    assert.equal(overrideNote(task({ overridden: true, disabled_here: true })), null, 'a switch-off keeps the shipped schedule: nothing to say beyond "off"')
  })

  it('says a time saved earlier for a job whose time is fixed is kept and not used, which is what override_time_ignored means', () => {
    // The server shows the shipped time (`expression` equals `shipped_expression`), still reports the saved row (`overridden`) and says it is not read.
    const ignored = readinessRecompute({ overridden: true, override_time_ignored: true })
    assert.equal(ignored.expression, ignored.shipped_expression)
    assert.equal(overrideNote(ignored), 'A time saved earlier for this organisation is kept, but it is not used: this job runs at its fixed time.')
    assert.equal(overrideNote(readinessRecompute({ overridden: true, override_time_ignored: false })), null, 'a switch-off row saved with the shipped time says nothing')
  })

  it('says how many jobs there are and what is wrong with them', () => {
    assert.equal(jobsSummaryLine({ total: 25, failing: 0 }), '25 system jobs')
    assert.equal(jobsSummaryLine({ total: 1, failing: 1 }), '1 system job: 1 failed its last run')
    assert.equal(jobsSummaryLine({ total: 25, failing: 2, held: 1 }), '25 system jobs: 2 failed their last run and 1 held')
    assert.equal(jobsSummaryLine({ total: 25, failing: 0, held: 2 }), '25 system jobs: 2 held')
  })
})
