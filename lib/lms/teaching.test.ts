import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import {
  attendanceCounts,
  canCancelOwnRegistration,
  markAllSentence,
  registrationNote,
  seatsHeld,
  sessionDayLabel,
  sessionEnded,
  splitTeaching,
  timeRangeLabel,
  toggledStatus,
  unmarkedAttendees,
  unmarkedCount,
} from './teaching'

/**
 * SESSIONS (S5): the trainer's list and a learner's own registration.
 *
 * "Now" is Wednesday 9 December 2026, 11:00, in every test.
 */

const now = new Date(2026, 11, 9, 11, 0)
const today = new Date(2026, 11, 9)

describe('giving up a seat (LMS-044)', () => {
  it('is offered only while attendance is not on record', () => {
    assert.equal(canCancelOwnRegistration('registered'), true)
    assert.equal(canCancelOwnRegistration(null), true)
    assert.equal(canCancelOwnRegistration(undefined), true)
    assert.equal(canCancelOwnRegistration('attended'), false)
    assert.equal(canCancelOwnRegistration('no-show'), false)
  })

  it('is replaced by a sentence that says why, and only then', () => {
    assert.match(registrationNote('attended') ?? '', /attended this session/)
    assert.match(registrationNote('no-show') ?? '', /no-show/)
    assert.equal(registrationNote('registered'), null)
    assert.equal(registrationNote(null), null)
  })
})

describe('times and days', () => {
  it('prints the time range the way the calendar does', () => {
    assert.equal(timeRangeLabel('09:00:00', '10:30:00'), '09:00 – 10:30')
    assert.equal(timeRangeLabel('09:00', null), '09:00')
    assert.equal(timeRangeLabel(null, null), '—')
  })

  it('names today and tomorrow and otherwise gives the weekday', () => {
    assert.equal(sessionDayLabel('2026-12-09', today), 'Today')
    assert.equal(sessionDayLabel('2026-12-10', today), 'Tomorrow')
    assert.equal(sessionDayLabel('2026-12-14', today), 'Mon 14 Dec')
    assert.equal(sessionDayLabel('2026-12-02', today), 'Wed 2 Dec')
    assert.equal(sessionDayLabel('2027-01-04', today), 'Mon 4 Jan 2027')
    assert.equal(sessionDayLabel(null, today), '—')
  })

  it('knows when a session is over', () => {
    assert.equal(sessionEnded({ event_date: '2026-12-09', from_time: '09:00', to_time: '10:30' }, now), true)
    assert.equal(sessionEnded({ event_date: '2026-12-09', from_time: '10:00', to_time: '11:00:00' }, now), true, 'ends exactly now')
    assert.equal(sessionEnded({ event_date: '2026-12-09', from_time: '10:00', to_time: '12:00' }, now), false)
    assert.equal(sessionEnded({ event_date: '2026-12-08', from_time: null, to_time: null }, now), true)
    assert.equal(sessionEnded({ event_date: '2026-12-10', from_time: '09:00', to_time: '10:00' }, now), false)
    assert.equal(sessionEnded({ event_date: null, from_time: '09:00', to_time: '10:00' }, now), false)
  })
})

describe("the trainer's list", () => {
  const session = (id: number, date: string | null, from: string | null, registered = 0, attended = 0, no_show = 0) => ({
    id,
    event_date: date,
    from_time: from,
    to_time: null,
    registered,
    attended,
    no_show,
  })

  it('splits today-and-later from the past 30 days, soonest first and latest first', () => {
    const { upcoming, past } = splitTeaching(
      [
        session(1, '2026-12-14', '09:00'),
        session(2, '2026-12-03', '09:00'),
        session(3, '2026-12-09', '15:00'),
        session(4, '2026-11-20', '09:00'),
        session(5, '2026-12-09', '08:00'),
        session(6, null, null),
      ],
      today,
    )

    assert.deepEqual(upcoming.map((s) => s.id), [5, 3, 1])
    assert.deepEqual(past.map((s) => s.id), [2, 4, 6], 'a session with no date sinks to the end of the past list')
  })

  it("reads the server's counts as exclusive: registered is the people not yet marked, attended and no-show are people too", () => {
    // GET /lms/sessions/teaching: one count per registration status, a cancelled seat counts nowhere.
    const real = { registered: 2, attended: 1, no_show: 1 }

    assert.equal(unmarkedCount(real), 2, 'the two plain "registered" are the ones still to mark')
    assert.equal(seatsHeld(real), 4, 'seats held is the three statuses added up')
    assert.equal(unmarkedCount({ registered: 0, attended: 5, no_show: 0 }), 0)
    assert.equal(seatsHeld({ registered: 0, attended: 5, no_show: 0 }), 5)
    assert.equal(unmarkedCount({ registered: 6, attended: 0, no_show: 0 }), 6)
    assert.equal(seatsHeld({ registered: 0, attended: 0, no_show: 0 }), 0)
  })
})

describe('the attendee list', () => {
  const people = [
    { user_id: 1, status: 'registered' },
    { user_id: 2, status: 'attended' },
    { user_id: 3, status: 'no-show' },
    { user_id: 4, status: 'cancelled' },
    { user_id: 5, status: 'registered' },
  ]

  it('counts every status, and counts a seat only for a person who holds one', () => {
    assert.deepEqual(attendanceCounts(people), { seated: 4, registered: 2, attended: 1, noShow: 1, cancelled: 1 })
    assert.deepEqual(attendanceCounts([]), { seated: 0, registered: 0, attended: 0, noShow: 0, cancelled: 0 })
  })

  it('"Mark all attended" touches only people still plainly registered', () => {
    assert.deepEqual(unmarkedAttendees(people).map((p) => p.user_id), [1, 5])
  })

  it('takes a second press of the same button back to "registered"', () => {
    assert.equal(toggledStatus('registered', 'attended'), 'attended')
    assert.equal(toggledStatus('attended', 'attended'), 'registered')
    assert.equal(toggledStatus('attended', 'no-show'), 'no-show')
    assert.equal(toggledStatus('no-show', 'no-show'), 'registered')
  })

  it('words the confirmation with the real numbers', () => {
    assert.equal(markAllSentence(8, 0, null), 'This records 8 people as attended.')
    assert.equal(markAllSentence(1, 0, null), 'This records 1 person as attended.')
    assert.equal(
      markAllSentence(8, 1, 'Fire safety basics'),
      "This records 8 people as attended. Each one's attendance counts toward Fire safety basics. 1 marked no-show stays as it is.",
    )
    assert.equal(markAllSentence(8, 2, null), 'This records 8 people as attended. 2 marked no-show stay as they are.')
  })
})
