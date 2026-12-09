import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import {
  activityPhrase,
  attentionGroups,
  calendarDaysBetween,
  canRemindCourse,
  certificatePhrase,
  courseBadge,
  departmentOptions,
  dueInfo,
  filterLabel,
  initials,
  learningLine,
  overviewSentence,
  pageRange,
  parseDay,
  peopleCount,
  reminderKey,
  reminderOutcomeFromFailure,
  reminderSentSentence,
  requestProblem,
  scopeDescription,
  scopeNoun,
  TEAM_FILTERS,
} from './team-learning'

/**
 * TEAM LEARNING (S5, owner decision D6): the sentences and dates a manager reads.
 *
 * "Today" is fixed at 9 December 2026 in every test, so nothing here depends on the day the suite runs.
 */

const today = new Date(2026, 11, 9)

describe('calendar days', () => {
  it('reads a yyyy-MM-dd as a local calendar day and refuses a date that does not exist', () => {
    const day = parseDay('2026-12-09')
    assert.equal(day?.getFullYear(), 2026)
    assert.equal(day?.getMonth(), 11)
    assert.equal(day?.getDate(), 9)

    assert.equal(parseDay('2026-02-31'), null, 'February 31st must not roll into March')
    assert.equal(parseDay('not a date'), null)
    assert.equal(parseDay(''), null)
    assert.equal(parseDay(null), null)
    assert.ok(parseDay('2026-12-09T08:30:00+05:30'), 'the date part of a timestamp is read')
  })

  it('counts whole calendar days, across a month end and a leap day', () => {
    assert.equal(calendarDaysBetween(new Date(2026, 11, 9), new Date(2026, 11, 9)), 0)
    assert.equal(calendarDaysBetween(new Date(2026, 11, 9), new Date(2026, 11, 10)), 1)
    assert.equal(calendarDaysBetween(new Date(2026, 11, 9), new Date(2026, 10, 27)), -12)
    assert.equal(calendarDaysBetween(new Date(2028, 1, 28), new Date(2028, 2, 1)), 2)
  })
})

describe('the due phrase', () => {
  it('says Overdue with the right number and the right plural', () => {
    assert.deepEqual(dueInfo('2026-12-08', today).phrase, 'Overdue 1 day')
    assert.deepEqual(dueInfo('2026-11-27', today).phrase, 'Overdue 12 days')
    assert.equal(dueInfo('2026-11-27', today).tone, 'overdue')
    assert.equal(dueInfo('2026-11-27', today).days, -12)
    assert.equal(dueInfo('2026-11-27', today).dateLabel, '27 Nov 2026')
  })

  it('names today and tomorrow, and counts days up to the 7-day window the server uses', () => {
    assert.equal(dueInfo('2026-12-09', today).phrase, 'Due today')
    assert.equal(dueInfo('2026-12-10', today).phrase, 'Due tomorrow')
    assert.equal(dueInfo('2026-12-12', today).phrase, 'Due in 3 days')
    assert.equal(dueInfo('2026-12-16', today).phrase, 'Due in 7 days')
    assert.equal(dueInfo('2026-12-16', today).tone, 'soon')
  })

  it('goes quiet past the window, and adds the year only when it is not this one', () => {
    const later = dueInfo('2026-12-17', today)
    assert.equal(later.tone, 'later')
    assert.equal(later.phrase, 'Due 17 Dec')

    assert.equal(dueInfo('2027-03-14', today).phrase, 'Due 14 Mar 2027')
  })

  it('has a phrase for no date at all', () => {
    const none = dueInfo(null, today)
    assert.equal(none.tone, 'none')
    assert.equal(none.phrase, 'No due date')
    assert.equal(none.days, null)
    assert.equal(none.dateLabel, null)
  })
})

describe('last activity', () => {
  it('reads as a plain day count and is honest when nothing was recorded', () => {
    assert.equal(activityPhrase('2026-12-09T07:00:00+05:30', today), 'Active today')
    assert.equal(activityPhrase('2026-12-08T22:00:00+05:30', today), 'Active yesterday')
    assert.equal(activityPhrase('2026-12-04T10:00:00+05:30', today), 'Active 5 days ago')
    assert.equal(activityPhrase('2026-09-01T10:00:00+05:30', today), 'Active 1 Sep 2026')
    assert.equal(activityPhrase(null, today), 'No activity recorded')
  })
})

describe('who the screen is about', () => {
  it('names the scope the server chose', () => {
    assert.equal(scopeNoun('team'), 'your team')
    assert.equal(scopeNoun('department'), 'your department')
    assert.equal(scopeNoun('organization'), 'the organization')
    assert.equal(scopeNoun(undefined), 'your team')

    assert.equal(scopeDescription('team'), 'The people who report to you')
    assert.equal(scopeDescription('organization'), 'Everyone in the organization')
    assert.equal(scopeDescription('something new'), 'The people you manage')
  })
})

describe('the sentence of the Overview', () => {
  const base = { scope: 'team', people: 12, with_assignments: 10, overdue: 4, due_in_7_days: 3 }

  it('leads with the overdue count, as the spec words it', () => {
    assert.equal(overviewSentence(base), '4 of 12 people have something overdue.')
  })

  it('agrees the verb with the count', () => {
    assert.equal(overviewSentence({ ...base, overdue: 1 }), '1 of 12 people has something overdue.')
    assert.equal(overviewSentence({ ...base, people: 1, overdue: 1 }), '1 of 1 person has something overdue.')
  })

  it('moves on to what falls due when nothing is overdue', () => {
    assert.equal(overviewSentence({ ...base, overdue: 0 }), 'Nothing is overdue. 3 assignments are due in the next 7 days.')
    assert.equal(overviewSentence({ ...base, overdue: 0, due_in_7_days: 1 }), 'Nothing is overdue. 1 assignment is due in the next 7 days.')
    assert.equal(overviewSentence({ ...base, overdue: 0, due_in_7_days: 0 }), 'Nothing is overdue and nothing falls due in the next 7 days.')
  })

  it('says so when nobody has learning yet, and when there is nobody', () => {
    assert.equal(overviewSentence({ ...base, overdue: 0, with_assignments: 0 }), 'No one in your team has learning assigned yet.')
    assert.equal(overviewSentence({ ...base, scope: 'organization', overdue: 0, with_assignments: 0 }), 'No one in the organization has learning assigned yet.')
    assert.equal(overviewSentence({ ...base, people: 0, with_assignments: 0, overdue: 0 }), 'No one is in your team yet.')
  })
})

describe('the filters of the People tab', () => {
  it('are the six the API accepts, in the order a manager reaches for them', () => {
    assert.deepEqual(
      TEAM_FILTERS.map((item) => item.id),
      ['all', 'overdue', 'due_soon', 'not_started', 'in_progress', 'completed'],
    )
    assert.equal(filterLabel('due_soon'), 'Due soon')
    assert.equal(filterLabel('nonsense'), 'Everyone')
  })
})

describe("one person's learning in two lines", () => {
  const row = { assigned: 4, not_started: 1, in_progress: 2, completed: 1, overdue: 2, next_due_date: '2026-11-27' }

  it('puts completion first and the rest of the split second', () => {
    assert.deepEqual(learningLine(row), { primary: '1 of 4 completed', secondary: '2 in progress, 1 not started', overdue: 2 })
  })

  it('leaves out what is zero, and says so when nothing is assigned', () => {
    assert.deepEqual(learningLine({ ...row, assigned: 2, in_progress: 0, not_started: 0, completed: 2, overdue: 0 }), {
      primary: '2 of 2 completed',
      secondary: null,
      overdue: 0,
    })
    assert.deepEqual(learningLine({ ...row, assigned: 0, not_started: 0, in_progress: 0, completed: 0, overdue: 0 }), {
      primary: 'Nothing assigned',
      secondary: null,
      overdue: 0,
    })
  })
})

describe('who needs attention', () => {
  const person = (name: string, overdue: number, next: string | null) => ({
    name,
    assigned: 2,
    not_started: 1,
    in_progress: 1,
    completed: 0,
    overdue,
    next_due_date: next,
  })

  it('puts a person in one group only: overdue first (oldest first), then due within the week (nearest first)', () => {
    const rows = [
      person('Due in 5', 0, '2026-12-14'),
      person('Overdue 3 days', 1, '2026-12-06'),
      person('Later', 0, '2027-01-20'),
      person('Overdue 12 days', 2, '2026-11-27'),
      person('Due tomorrow', 0, '2026-12-10'),
      person('Nothing due', 0, null),
      person('Overdue and soon', 1, '2026-12-01'),
    ]

    const groups = attentionGroups(rows, today)

    assert.deepEqual(groups.overdue.map((r) => r.name), ['Overdue 12 days', 'Overdue and soon', 'Overdue 3 days'])
    assert.deepEqual(groups.soon.map((r) => r.name), ['Due tomorrow', 'Due in 5'])
  })

  it('is empty when nobody is late and nothing is close', () => {
    const groups = attentionGroups([person('Later', 0, '2027-01-20'), person('None', 0, null)], today)
    assert.deepEqual(groups, { overdue: [], soon: [] })
  })
})

describe('paging and counting words', () => {
  it('prints the range of the page', () => {
    assert.equal(pageRange(1, 25, 118), '1–25 of 118')
    assert.equal(pageRange(5, 25, 118), '101–118 of 118')
    assert.equal(pageRange(1, 25, 0), '0')
  })

  it('counts people in the singular and the plural', () => {
    assert.equal(peopleCount(1), '1 person')
    assert.equal(peopleCount(0), '0 people')
    assert.equal(peopleCount(118), '118 people')
  })

  it('keys a reminder by person and course, one slot for "everything"', () => {
    assert.equal(reminderKey(7, 12), '7:12')
    assert.equal(reminderKey(7), '7:all')
    assert.equal(reminderKey(7, null), '7:all')
  })
})

describe("a course on a person's list", () => {
  it('wears one badge, with overdue ahead of not started and in progress', () => {
    assert.deepEqual(courseBadge({ status: 'completed', due_date: '2026-01-01' }, today), { label: 'Completed', variant: 'active' })
    assert.deepEqual(courseBadge({ status: 'pending_approval', due_date: '2026-01-01' }, today), { label: 'Waiting for HR', variant: 'pending' })
    assert.deepEqual(courseBadge({ status: 'in_progress', due_date: '2026-12-01', overdue: true }, today), { label: 'Overdue', variant: 'error' })
    assert.deepEqual(courseBadge({ status: 'in_progress', due_date: '2026-12-30' }, today), { label: 'In progress', variant: 'processing' })
    assert.deepEqual(courseBadge({ status: 'not_started', due_date: null }, today), { label: 'Not started', variant: 'inactive' })
  })

  it("works out overdue itself when the server's flag is missing", () => {
    assert.equal(courseBadge({ status: 'not_started', due_date: '2026-12-01' }, today).label, 'Overdue')
  })

  it('offers a reminder only for an obligation that is still open', () => {
    assert.equal(canRemindCourse({ status: 'not_started' }), true)
    assert.equal(canRemindCourse({ status: 'in_progress' }), true)
    assert.equal(canRemindCourse({ status: 'completed' }), false)
    assert.equal(canRemindCourse({ status: 'pending_approval' }), false)
  })

  it('reads the certificate: none, no expiry, valid, expiring, expired', () => {
    assert.equal(certificatePhrase(null, today), null)
    assert.deepEqual(certificatePhrase({ expires_at: null }, today), { tone: 'none', text: 'Certificate does not expire' })
    assert.deepEqual(certificatePhrase({ expires_at: '2027-03-12' }, today), { tone: 'later', text: 'Certificate valid until 12 Mar 2027' })
    assert.deepEqual(certificatePhrase({ expires_at: '2026-12-21' }, today), { tone: 'soon', text: 'Certificate expires in 12 days' })
    assert.deepEqual(certificatePhrase({ expires_at: '2026-12-09' }, today), { tone: 'soon', text: 'Certificate expires today' })
    assert.deepEqual(certificatePhrase({ expires_at: '2026-12-06' }, today), { tone: 'overdue', text: 'Certificate expired 3 days ago' })
    assert.deepEqual(certificatePhrase({ expires_at: '2026-12-08' }, today), { tone: 'overdue', text: 'Certificate expired 1 day ago' })
  })
})

describe('what a failed reminder means', () => {
  it('treats the daily limit (429) as "already done", not as an error', () => {
    assert.deepEqual(reminderOutcomeFromFailure(429, 'This person was already reminded about their learning today. Try again tomorrow.'), {
      kind: 'already',
      message: 'This person was already reminded about their learning today. Try again tomorrow.',
    })
    assert.equal(reminderOutcomeFromFailure(429, '').kind, 'already')
    assert.match((reminderOutcomeFromFailure(429, '') as { message: string }).message, /already reminded/)
  })

  it('says in the confirmation that a reminder is in-app only', () => {
    assert.equal(reminderSentSentence('Asha Menon'), 'Reminder sent to Asha Menon. It shows in their notifications in the app. No e-mail is sent.')
    assert.equal(reminderSentSentence(''), 'Reminder sent. It shows in their notifications in the app. No e-mail is sent.')
    assert.equal(reminderSentSentence(null), 'Reminder sent. It shows in their notifications in the app. No e-mail is sent.')
  })

  it('tells a missing person apart from a real failure', () => {
    assert.equal(reminderOutcomeFromFailure(404, 'That person is not on your team.').kind, 'gone')
    assert.equal(reminderOutcomeFromFailure(500, 'Boom').kind, 'failed')
    assert.equal(reminderOutcomeFromFailure(null, 'Network').kind, 'failed')
  })
})

describe('the request form', () => {
  it('needs a course and nothing else', () => {
    assert.equal(requestProblem({ courseId: null, dueDate: '', note: '' }, today), 'Choose a course.')
    assert.equal(requestProblem({ courseId: 12, dueDate: '', note: '' }, today), null)
  })

  it('refuses a due date in the past but accepts today', () => {
    assert.equal(requestProblem({ courseId: 12, dueDate: '2026-12-08', note: '' }, today), 'The due date cannot be in the past.')
    assert.equal(requestProblem({ courseId: 12, dueDate: '2026-12-09', note: '' }, today), null)
    assert.equal(requestProblem({ courseId: 12, dueDate: '2026-02-31', note: '' }, today), 'Enter the due date as a real date.')
  })

  it('holds the note to 500 characters, counted by character and not by byte', () => {
    assert.equal(requestProblem({ courseId: 12, dueDate: '', note: 'x'.repeat(500) }, today), null)
    assert.equal(requestProblem({ courseId: 12, dueDate: '', note: 'x'.repeat(501) }, today), 'Keep the note to 500 characters.')
    assert.equal(requestProblem({ courseId: 12, dueDate: '', note: '😀'.repeat(500) }, today), null)
  })
})

describe('the department filter', () => {
  it('sorts by name and numbers same-named departments so no two lines read alike', () => {
    assert.deepEqual(
      departmentOptions([
        { id: 9, department: 'Operations' },
        { id: 3, department: 'Finance' },
        { id: 4, department: 'Operations' },
        { id: 5, department: '  ' },
      ]),
      [
        { value: '3', label: 'Finance' },
        { value: '9', label: 'Operations' },
        { value: '4', label: 'Operations (2)' },
      ],
    )
  })
})

describe('initials', () => {
  it('takes the first letter of the first and last word', () => {
    assert.equal(initials('Asha Menon'), 'AM')
    assert.equal(initials('asha kumari menon'), 'AM')
    assert.equal(initials('Madonna'), 'M')
    assert.equal(initials('  '), '?')
    assert.equal(initials(null), '?')
  })
})
