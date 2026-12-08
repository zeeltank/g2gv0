import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import {
  ONGOING_DATES_TEXT, ONGOING_DESCRIPTION, ONGOING_LABEL, ONGOING_SR_SUFFIX,
  ariaSort, calendarOngoingTitle, cardQuery, columnCountText, dueDisplay, filterStatusChoices, firstOfMonth, formatDueDay,
  groupFromSearch, meOngoingCount, myTasksOngoingHref, notificationDestination, openTaskChoices, pickOngoing, pickQuick, taskControls, workloadBar,
} from './ongoing-display'

/**
 * What a screen shows for an ongoing responsibility, and which controls it hides (Track F2, 8 Dec 2026, CONTRACT C9/C10.3/C10.6).
 *
 * "Ongoing" is the word where a due date would be: never "No due date", never overdue, never offered Complete, Ask for more time, Repeat, Reminder or Create follow-up. Where the
 * server says what a person may do (`can.*`) it is followed first; where it is silent (an older back end) the kind decides.
 */

const ongoing = { source: { type: 'organization', id: 7, label: 'Organization responsibility', url: '/module/crm/organizations/7', kind: 'ongoing' }, due_date: null }
const action = { source: { type: 'lead', id: 4, label: 'Lead', url: null, kind: 'action' }, due_date: '2026-12-10' }
const plain = { source: null, due_date: '2026-12-10' }
const undated = { source: null, due_date: null }

describe('the words', () => {
  it('say Ongoing, and describe it in the sentence the owner wrote', () => {
    assert.equal(ONGOING_LABEL, 'Ongoing')
    assert.equal(ONGOING_DESCRIPTION, 'Ongoing responsibility - no due date, ends when the owner changes')
    assert.equal(ONGOING_LABEL + ONGOING_SR_SUFFIX, ONGOING_DESCRIPTION)
    assert.equal(ONGOING_DATES_TEXT, 'Ongoing - ends when the owner changes')
  })
})

describe('dueDisplay: the due cell', () => {
  const format = (iso: string) => `<${iso}>`

  it('says Ongoing for a responsibility, whatever else the row holds', () => {
    assert.deepEqual(dueDisplay(ongoing, format, 'No due date'), { kind: 'ongoing' })
    assert.deepEqual(dueDisplay({ ...ongoing, due_date: '2026-12-10' }, format, 'No due date'), { kind: 'ongoing' })
  })

  it('prints the date of an action, as the screen formats it', () => {
    assert.deepEqual(dueDisplay(action, format, 'No due date'), { kind: 'date', text: '<2026-12-10>' })
    assert.deepEqual(dueDisplay(plain, format, '-'), { kind: 'date', text: '<2026-12-10>' })
  })

  it('keeps the screen\'s own empty text for a task with no date and no ongoing kind', () => {
    assert.deepEqual(dueDisplay(undated, format, 'No due date'), { kind: 'none', text: 'No due date' })
    assert.deepEqual(dueDisplay(undated, format, 'No date'), { kind: 'none', text: 'No date' })
    assert.deepEqual(dueDisplay({ source: action.source, due_date: null }, format, '-'), { kind: 'none', text: '-' })
  })
})

describe('taskControls: what the detail panel offers', () => {
  it('offers everything for an ordinary task the server allows (the unchanged behaviour)', () => {
    const c = taskControls({ ...plain, can: { update_status: true, manage: true, request_extension: true, complete: true, set_due_date: true, delete: true } })
    assert.deepEqual(c, { ongoing: false, canComplete: true, canSetDueDate: true, canRequestExtension: true, showRepeat: true, showReminder: true, canFollowUp: true, canDelete: true })
  })

  it('takes Completed, dates, extension, repeat, reminder, follow-up and delete away from an ongoing task', () => {
    const c = taskControls({ ...ongoing, can: { update_status: true, manage: true, request_extension: true, delete: true } })
    assert.deepEqual(c, { ongoing: true, canComplete: false, canSetDueDate: false, canRequestExtension: false, showRepeat: false, showReminder: false, canFollowUp: false, canDelete: false })
  })

  it('hides them even when a back end wrongly says yes: the kind is a floor, the server is only a second no', () => {
    const c = taskControls({ ...ongoing, can: { update_status: true, manage: true, request_extension: true, complete: true, set_due_date: true, delete: true } })
    assert.equal(c.canComplete, false)
    assert.equal(c.canSetDueDate, false)
    assert.equal(c.canRequestExtension, false)
    assert.equal(c.canDelete, false)
  })

  it('offers Delete to an ordinary task only when the server says so', () => {
    assert.equal(taskControls({ ...plain, can: { delete: true } }).canDelete, true)
    assert.equal(taskControls({ ...plain, can: { delete: false } }).canDelete, false)
    assert.equal(taskControls(plain).canDelete, false)
  })

  it('follows the server first for an ordinary task: can.complete false hides Completed, can.set_due_date false locks dates', () => {
    const c = taskControls({ ...plain, can: { update_status: true, manage: true, request_extension: false, complete: false, set_due_date: false } })
    assert.equal(c.canComplete, false)
    assert.equal(c.canSetDueDate, false)
    assert.equal(c.canRequestExtension, false)
  })

  it('treats an absent flag as allowed for an ordinary task (an older back end sends neither complete nor set_due_date)', () => {
    const c = taskControls({ ...plain, can: { update_status: true, manage: true, request_extension: true } })
    assert.equal(c.canComplete, true)
    assert.equal(c.canSetDueDate, true)
  })

  it('does not let a missing can object invent an extension request', () => {
    assert.equal(taskControls(plain).canRequestExtension, false)
    assert.equal(taskControls({ ...plain, can: null }).canRequestExtension, false)
  })

  it('follow-up needs the right to manage as well as an ordinary task', () => {
    assert.equal(taskControls({ ...plain, can: { manage: false } }).canFollowUp, false)
    assert.equal(taskControls({ ...plain, can: { manage: true } }).canFollowUp, true)
  })
})

describe('filterStatusChoices', () => {
  const options = [
    { value: 'PENDING', category: 'PENDING' }, { value: 'IN-PROGRESS', category: 'IN-PROGRESS' },
    { value: 'ON HOLD', category: 'ON HOLD' }, { value: 'COMPLETED', category: 'COMPLETED' }, { value: 'Signed off', category: 'COMPLETED' },
  ]

  it('removes every status in the Completed category when completing is not allowed', () => {
    assert.deepEqual(filterStatusChoices(options, false).map((o) => o.value), ['PENDING', 'IN-PROGRESS', 'ON HOLD'])
  })

  it('leaves the list alone when it is allowed', () => {
    assert.deepEqual(filterStatusChoices(options, true), options)
  })
})

describe('cardQuery: a card opens the list it counts', () => {
  const now = new Date(2026, 11, 8, 15, 30)

  it('finds the first day of the month in the viewer\'s own calendar', () => {
    assert.equal(firstOfMonth(now), '2026-12-01')
    assert.equal(firstOfMonth(new Date(2027, 0, 31, 23, 59)), '2027-01-01')
    assert.equal(firstOfMonth(new Date(2026, 1, 1, 0, 0)), '2026-02-01')
  })

  it('Finished this month lists completed work since the first of the month, not all time', () => {
    assert.deepEqual(cardQuery('completed_this_month', now), { group: 'all', status: 'COMPLETED', completedSince: '2026-12-01' })
  })

  it('Due Today opens the Today Due group, with no status filter', () => {
    assert.deepEqual(cardQuery('due_today', now), { group: 'due_today', status: 'all', completedSince: null })
  })

  it('On Hold and In Progress filter the whole list by that status', () => {
    assert.deepEqual(cardQuery('on_hold', now), { group: 'all', status: 'ON HOLD', completedSince: null })
    assert.deepEqual(cardQuery('in_progress', now), { group: 'all', status: 'IN-PROGRESS', completedSince: null })
  })
})

describe('the My Tasks address', () => {
  it('opens on the group named in the address, so the Employee dashboard tile can land on the responsibilities', () => {
    assert.equal(groupFromSearch('?group=ongoing'), 'ongoing')
    assert.equal(groupFromSearch('?tab=x&group=due_today'), 'due_today')
    assert.equal(groupFromSearch('group=recent'), 'recent')
  })

  it('ignores a group it does not know, and an address with none', () => {
    assert.equal(groupFromSearch('?group=everything'), null)
    assert.equal(groupFromSearch('?group='), null)
    assert.equal(groupFromSearch(''), null)
    assert.equal(groupFromSearch('?tab=extensions'), null)
  })

  it('builds the link to the responsibilities from the route of My Tasks', () => {
    assert.equal(myTasksOngoingHref('/module/task-management/my-tasks'), '/module/task-management/my-tasks?group=ongoing')
    assert.equal(myTasksOngoingHref('/module/x?y=1'), '/module/x?y=1&group=ongoing')
  })
})

describe('the Dashboard filters: one at a time', () => {
  it('picking a quick filter drops the Ongoing filter', () => {
    assert.deepEqual(pickQuick({ quick: null, kind: 'ongoing' }, 'overdue'), { quick: 'overdue', kind: null })
  })

  it('picking Ongoing drops the quick filter, and picking it again clears it', () => {
    assert.deepEqual(pickOngoing({ quick: 'overdue', kind: null }), { quick: null, kind: 'ongoing' })
    assert.deepEqual(pickOngoing({ quick: null, kind: 'ongoing' }), { quick: null, kind: null })
  })

  it('clearing the quick filter keeps whatever kind filter there is', () => {
    assert.deepEqual(pickQuick({ quick: 'mine', kind: null }, null), { quick: null, kind: null })
  })
})

describe('column counts', () => {
  it('say how many are on this page, because the server total is bigger', () => {
    assert.equal(columnCountText(0), '0 on this page')
    assert.equal(columnCountText(7), '7 on this page')
  })
})

describe('the Task Calendar ongoing list title', () => {
  it('counts what is listed, and says so when the list is cut short', () => {
    assert.equal(calendarOngoingTitle(21, 21), 'Ongoing responsibilities (21)')
    assert.equal(calendarOngoingTitle(100, 130), 'Ongoing responsibilities (100 of 130)')
    assert.equal(calendarOngoingTitle(0, 0), 'Ongoing responsibilities (0)')
  })

  it('does not print a smaller total than the rows it has', () => {
    assert.equal(calendarOngoingTitle(5, 3), 'Ongoing responsibilities (5)')
  })
})

describe('ariaSort', () => {
  it('names the direction on the sorted column and none on the others', () => {
    assert.equal(ariaSort('date', 'date', 'asc'), 'ascending')
    assert.equal(ariaSort('date', 'date', 'desc'), 'descending')
    assert.equal(ariaSort('title', 'date', 'asc'), 'none')
  })
})

describe('workloadBar: the Team Workload bars', () => {
  it('is relative to the busiest person and carries a text alternative', () => {
    assert.deepEqual(workloadBar({ name: 'Maria', active_tasks: 5, overdue_tasks: 2 }, 10), { now: 5, max: 10, percent: 50, text: 'Maria: 5 active, 2 overdue' })
  })

  it('does not say overdue when nothing is, and never divides by zero', () => {
    assert.deepEqual(workloadBar({ name: 'Raj', active_tasks: 0, overdue_tasks: 0 }, 0), { now: 0, max: 1, percent: 0, text: 'Raj: 0 active' })
  })
})

describe('meOngoingCount: the Employee dashboard tile', () => {
  it('reads the count the server sent', () => {
    assert.equal(meOngoingCount({ total: 3, ongoing: 21 }), 21)
    assert.equal(meOngoingCount({ ongoing: 0 }), 0)
  })

  it('is null (no tile) when the back end has not sent it yet, rather than a made-up zero', () => {
    assert.equal(meOngoingCount({ total: 3 }), null)
    assert.equal(meOngoingCount(null), null)
    assert.equal(meOngoingCount(undefined), null)
    assert.equal(meOngoingCount({ ongoing: '21' }), null)
    assert.equal(meOngoingCount({ ongoing: -1 }), null)
    assert.equal(meOngoingCount({ ongoing: Number.NaN }), null)
  })
})

describe('formatDueDay: "What is due next" shows a date like every other screen', () => {
  it('formats a YYYY-MM-DD day as that day in the viewer\'s calendar, with no zone shift', () => {
    assert.equal(formatDueDay('2026-12-08', 'en-GB'), '8 Dec 2026')
    assert.equal(formatDueDay('2026-01-01', 'en-GB'), '1 Jan 2026')
  })

  it('accepts a timestamp and reads only its day', () => {
    assert.equal(formatDueDay('2026-12-08 07:54:49', 'en-GB'), '8 Dec 2026')
  })

  it('shows a dash for no date and the original text for something that is not a date', () => {
    assert.equal(formatDueDay(null, 'en-GB'), '—')
    assert.equal(formatDueDay('', 'en-GB'), '—')
    assert.equal(formatDueDay('soon', 'en-GB'), 'soon')
  })
})

describe('notificationDestination: the bell only goes to a page on this site', () => {
  it('lets a path on this site through', () => {
    assert.equal(notificationDestination('/module/task-management/my-tasks'), '/module/task-management/my-tasks')
  })

  it('refuses another site, a script, a protocol-relative address and nothing', () => {
    assert.equal(notificationDestination('https://evil.example/x'), null)
    assert.equal(notificationDestination('//evil.example'), null)
    assert.equal(notificationDestination('javascript:alert(1)'), null)
    assert.equal(notificationDestination(''), null)
    assert.equal(notificationDestination(null), null)
  })
})

describe('openTaskChoices: the assistant\'s list of tasks to update', () => {
  const rows = [
    { id: '1', title: 'Write report', status: 'PENDING', status_label: null, source: null },
    { id: '2', title: 'Look after ABC', status: 'PENDING', status_label: null, source: { type: 'organization', id: 7, label: 'x', url: null, kind: 'ongoing' } },
    { id: '3', title: 'Old', status: 'COMPLETED', status_label: null, source: null },
    { id: '4', title: 'Call lead', status: 'ON HOLD', status_label: 'Awaiting client', source: { type: 'lead', id: 4, label: 'Lead', url: null, kind: 'action' } },
  ]

  it('leaves out finished tasks and ongoing responsibilities, and names a custom status by its label', () => {
    assert.deepEqual(openTaskChoices(rows), [
      { id: '1', title: 'Write report', status: 'PENDING' },
      { id: '4', title: 'Call lead', status: 'Awaiting client' },
    ])
  })
})
