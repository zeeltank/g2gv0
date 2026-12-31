import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import {
  ACTIONS,
  ACTION_LABEL,
  NOTHING_WAITING_AT_ALL,
  NO_PERMISSION_PRESS,
  SHOWN_ITEMS,
  UNREACHABLE,
  accessLines,
  actionState,
  confirmWords,
  failureLine,
  failureView,
  handOverWords,
  handoverView,
  itemLine,
  loginDoorLine,
  payrollNote,
  personName,
  reportsOutcome,
  restoredLine,
  rowView,
  ruleLine,
  serverWords,
  taskOutcome,
  workDoorLine,
} from './exit-access'
import type { ExitAccess, ExitHandover, HandoverRow } from '../../services/talent/exit-access'

/**
 * "Exit closes the doors" on an exit case, as plain functions: the three plain lines of the card, what each button asks, how a refusal is told, and how the handover list is read. The
 * sample answers are the ones the contract shows (Docs/week-2026-12-28/evidence-s2/e-contract.md, sections 1 and 2).
 */

const CARD: ExitAccess = {
  case_id: 3,
  available: true,
  person: { id: 98, name: 'Asha Patel' },
  exit_status: 'Notice Period',
  withdrawn: false,
  last_working_day: '2026-08-30',
  grace_days: 30,
  work_access: { state: 'closed', enforced: true, closes_after: '2026-08-30', closed_at: '2026-08-31 07:00:12', closed_by: 'the daily job' },
  login: { state: 'on', enforced: false, switches_off_after: '2026-09-29', closed_at: null, closed_by: null },
  restored_at: null,
  can: { close_work: false, switch_off_login: true, restore: false },
  why_not: { close_work: 'Work access is already closed.', restore: 'The exit has not been withdrawn.' },
}

const PLAIN = /\b(api|token|endpoint|tenant|scheduler|sanctum)\b/i
const GENDERED = /\b(he|she|his|hers?|him)\b/i

describe('the first door, "Work access"', () => {
  it('says an open door closes after the last working day, written the way a person reads it', () => {
    const line = workDoorLine({ state: 'open', enforced: false, closes_after: '2026-12-28', closed_at: null, closed_by: null })
    assert.deepEqual(line, { key: 'work', title: 'Work access', word: 'Open', tone: 'neutral', sentence: 'Closes after 28 Dec 2026' })
  })

  it('says a door that is due is ready to close, because the last working day has passed', () => {
    const line = workDoorLine({ state: 'due', enforced: true, closes_after: '2026-12-28', closed_at: null, closed_by: null })
    assert.equal(line.sentence, 'The last working day has passed. Close it when you are ready.')
    assert.equal(line.word, 'Ready to close')
    assert.equal(line.tone, 'warning')
  })

  it('says a closed door was closed on a day, by a person or by the daily job', () => {
    const byPerson = workDoorLine({ state: 'closed', enforced: true, closes_after: '2026-12-28', closed_at: '2026-12-31 09:15:00', closed_by: 'Hema Rao' })
    assert.equal(byPerson.sentence, 'Closed on 31 Dec 2026 by Hema Rao')
    assert.equal(byPerson.tone, 'quiet')

    const byJob = workDoorLine(CARD.work_access!)
    assert.equal(byJob.sentence, 'Closed on 31 Aug 2026 by the daily job')
  })

  it('says only what it knows about a closed door', () => {
    assert.equal(workDoorLine({ state: 'closed', enforced: true, closes_after: null, closed_at: null, closed_by: null }).sentence, 'Closed')
    assert.equal(workDoorLine({ state: 'closed', enforced: true, closes_after: null, closed_at: '2026-08-31', closed_by: null }).sentence, 'Closed on 31 Aug 2026')
    assert.equal(workDoorLine({ state: 'closed', enforced: true, closes_after: null, closed_at: null, closed_by: 'Hema Rao' }).sentence, 'Closed by Hema Rao')
  })

  it('does not make up a day for an open door that has none', () => {
    assert.equal(workDoorLine({ state: 'open', enforced: false, closes_after: null, closed_at: null, closed_by: null }).sentence, 'Open until a last working day is set')
  })

  it('shows a state it does not know as the server wrote it, so a new state never vanishes', () => {
    const line = workDoorLine({ state: 'pending_review' as never, enforced: false, closes_after: null, closed_at: null, closed_by: null })
    assert.equal(line.word, 'Pending review')
    assert.equal(line.sentence, '')
  })
})

describe('the second door, "Login"', () => {
  it('says an open login switches off after a day', () => {
    assert.equal(loginDoorLine(CARD.login!).sentence, 'Switches off after 29 Sep 2026')
    assert.equal(loginDoorLine({ ...CARD.login!, switches_off_after: '2027-01-27' }).sentence, 'Switches off after 27 Jan 2027')
    assert.equal(loginDoorLine(CARD.login!).word, 'On')
  })

  it('says a login that is due is ready to switch off', () => {
    const line = loginDoorLine({ state: 'due', enforced: true, switches_off_after: '2026-09-29', closed_at: null, closed_by: null })
    assert.equal(line.sentence, 'The days after the last working day are over. Switch the login off when you are ready.')
    assert.equal(line.tone, 'warning')
  })

  it('says who switched a login off and when', () => {
    const line = loginDoorLine({ state: 'off', enforced: true, switches_off_after: '2026-09-29', closed_at: '2026-09-30 07:00:03', closed_by: 'Hema Rao' })
    assert.equal(line.sentence, 'Switched off on 30 Sep 2026 by Hema Rao')
    assert.equal(line.word, 'Off')
    assert.equal(loginDoorLine({ state: 'off', enforced: true, switches_off_after: null, closed_at: '2026-09-30 07:00:03', closed_by: 'the daily job' }).sentence, 'Switched off on 30 Sep 2026 by the daily job')
  })

  it('does not make up a day for a login that has none', () => {
    assert.equal(loginDoorLine({ state: 'on', enforced: false, switches_off_after: null, closed_at: null, closed_by: null }).sentence, 'Stays on')
  })
})

describe('the line under both doors', () => {
  it('says what a person can still open, and for how long', () => {
    assert.equal(ruleLine(30), 'After the last working day, a person can only open their own payslips and documents, for 30 days. After that their login is switched off.')
    assert.equal(ruleLine(1), 'After the last working day, a person can only open their own payslips and documents, for 1 day. After that their login is switched off.')
  })

  it('says a person cannot sign in at all when there are no days', () => {
    assert.equal(ruleLine(0), 'After the last working day, a person cannot sign in.')
  })

  it('says only the rule when the server sent no days', () => {
    for (const none of [null, undefined, Number.NaN]) assert.equal(ruleLine(none), 'After the last working day, a person can only open their own payslips and documents.')
  })

  it('puts the card in three plain lines: the first door, the second door, the rule', () => {
    const lines = accessLines(CARD)
    assert.equal(lines.work?.sentence, 'Closed on 31 Aug 2026 by the daily job')
    assert.equal(lines.login?.sentence, 'Switches off after 29 Sep 2026')
    assert.match(lines.rule, /for 30 days/)
  })

  it('leaves out a door the server did not send, and does not make one up', () => {
    const lines = accessLines({ case_id: 3, available: true })
    assert.equal(lines.work, null)
    assert.equal(lines.login, null)
  })

  it('has no note on either door when the server sent none: the lines are exactly what they were', () => {
    assert.deepEqual(accessLines(CARD).login, loginDoorLine(CARD.login!))
    assert.deepEqual(accessLines(CARD).work, workDoorLine(CARD.work_access!))
    assert.equal('note' in accessLines(CARD).login!, false, 'not even an empty one')
    assert.equal('note' in accessLines({ ...CARD, payroll_note: null }).login!, false)
  })

  it('puts the server’s sentence about payroll on the Login door, and only there', () => {
    const lines = accessLines({ ...CARD, payroll_note: 'Payroll for December 2026 is generated by 10 Jan 2027, so the login stays on until then.' })

    assert.equal(lines.login?.note, 'Payroll for December 2026 is generated by 10 Jan 2027, so the login stays on until then.')
    assert.equal(lines.login?.sentence, 'Switches off after 29 Sep 2026', 'under the door’s own sentence, which is not changed')
    assert.equal('note' in lines.work!, false, 'the first door has none')
  })

  it('has nowhere to put the note when the server sent no Login door, and does not make a door up for it', () => {
    const lines = accessLines({ case_id: 3, available: true, payroll_note: 'Payroll for December 2026 is generated by 10 Jan 2027, so the login stays on until then.' })

    assert.equal(lines.login, null)
  })

  it('says the server’s sentence about payroll as it came, trimmed, and nothing when it sent none', () => {
    assert.equal(payrollNote({ payroll_note: '  Payroll for December 2026 is generated by 10 Jan 2027, so the login stays on until then.  ' }), 'Payroll for December 2026 is generated by 10 Jan 2027, so the login stays on until then.')

    for (const none of [null, undefined, '', '   ', '\n', 5, true, {}, ['Payroll is generated.']]) assert.equal(payrollNote({ payroll_note: none as never }), null, JSON.stringify(none))
    assert.equal(payrollNote({}), null, 'an older server sends no such member')
  })

  it('says the day access was given back, only when it was', () => {
    assert.equal(restoredLine(CARD), null)
    assert.equal(restoredLine({ ...CARD, restored_at: '2026-09-05 10:00:00' }), 'Access was restored on 5 Sep 2026.')
  })
})

describe('the three buttons', () => {
  it('are named in plain words, in the order the card lists them', () => {
    assert.deepEqual([...ACTIONS], ['close_work', 'switch_off_login', 'restore'])
    assert.deepEqual(ACTION_LABEL, { close_work: 'Close work access', switch_off_login: 'Switch off login', restore: 'Restore access' })
  })

  it('show only when the server allows them, and give its own sentence when it does not', () => {
    assert.deepEqual(actionState(CARD, 'close_work'), { allowed: false, why: 'Work access is already closed.' })
    assert.deepEqual(actionState(CARD, 'switch_off_login'), { allowed: true, why: null })
    assert.deepEqual(actionState(CARD, 'restore'), { allowed: false, why: 'The exit has not been withdrawn.' })
  })

  it('are not allowed when the server says nothing about them, and say nothing for that', () => {
    assert.deepEqual(actionState({ case_id: 3, available: true }, 'close_work'), { allowed: false, why: null })
    assert.deepEqual(actionState({ ...CARD, can: { close_work: true }, why_not: { close_work: 'ignored' } }, 'close_work'), { allowed: true, why: null }, 'a sentence for a button that works is not shown')
    assert.deepEqual(actionState({ ...CARD, can: { close_work: false }, why_not: { close_work: '   ' } }, 'close_work'), { allowed: false, why: null })
  })

  it('call the person by name, or "this person"', () => {
    assert.equal(personName(CARD), 'Asha Patel')
    assert.equal(personName({}), 'this person')
    assert.equal(personName({ person: { id: 1, name: '  ' } }), 'this person')
  })

  it('ask one plain question each, naming the person and saying what happens to them', () => {
    assert.deepEqual(confirmWords('close_work', 'Asha Patel'), {
      title: 'Close work access for Asha Patel?',
      description: 'They will keep only their own payslips and documents.',
      confirmLabel: 'Close work access',
      tone: 'destructive',
    })
    assert.deepEqual(confirmWords('switch_off_login', 'Asha Patel'), {
      title: 'Switch off the login of Asha Patel?',
      description: 'They will not be able to sign in. Nothing is deleted.',
      confirmLabel: 'Switch off login',
      tone: 'destructive',
    })
    assert.deepEqual(confirmWords('restore', 'Asha Patel'), {
      title: 'Restore access for Asha Patel?',
      description: 'They will be able to sign in again.',
      confirmLabel: 'Restore access',
      tone: 'default',
    })
  })
})

describe('the words of the card', () => {
  it('use no system word and never he or she', () => {
    const words: string[] = [
      workDoorLine(CARD.work_access!).sentence,
      workDoorLine({ state: 'open', enforced: false, closes_after: '2026-12-28', closed_at: null, closed_by: null }).sentence,
      workDoorLine({ state: 'due', enforced: true, closes_after: null, closed_at: null, closed_by: null }).sentence,
      loginDoorLine(CARD.login!).sentence,
      loginDoorLine({ state: 'due', enforced: true, switches_off_after: null, closed_at: null, closed_by: null }).sentence,
      accessLines({ ...CARD, payroll_note: 'Payroll for December 2026 is generated by 10 Jan 2027, so the login stays on until then.' }).login!.note!,
      ruleLine(30),
      ruleLine(0),
      NO_PERMISSION_PRESS,
      UNREACHABLE,
      NOTHING_WAITING_AT_ALL,
      ...ACTIONS.flatMap((action) => {
        const q = confirmWords(action, 'Asha Patel')
        return [q.title, q.description, q.confirmLabel]
      }),
    ]
    for (const sentence of words) {
      assert.doesNotMatch(sentence, PLAIN, sentence)
      assert.doesNotMatch(sentence, GENDERED, sentence)
      assert.doesNotMatch(sentence, /\d{4}-\d{2}-\d{2}/, `${sentence} has a date a person does not read`)
    }
  })
})

describe('a refusal, told to a person', () => {
  it('takes the server’s own sentence from an error', () => {
    assert.equal(serverWords(new Error('The last working day (30 Aug 2026) has not passed yet.')), 'The last working day (30 Aug 2026) has not passed yet.')
  })

  it('does not take the API client’s status line for a sentence', () => {
    assert.equal(serverWords(new Error('API Error: 500 Internal Server Error')), '')
    assert.equal(serverWords(new Error('')), '')
    assert.equal(serverWords('text'), '')
    assert.equal(serverWords(null), '')
  })

  it('tells a refusal for no permission apart, with the server’s sentence or its own', () => {
    const refused = Object.assign(new Error('You do not have permission to perform this action.'), { status: 403 })
    assert.deepEqual(failureView(refused, 'fallback'), { kind: 'permission', sentence: 'You do not have permission to perform this action.' })

    const bare = Object.assign(new Error('API Error: 403 Forbidden'), { status: 403 })
    assert.deepEqual(failureView(bare, 'fallback'), { kind: 'permission', sentence: NO_PERMISSION_PRESS })
  })

  it('tells a case that is not there, and a rule the server refused', () => {
    assert.deepEqual(failureView(Object.assign(new Error('API Error: 404 Not Found'), { status: 404 }), 'x'), { kind: 'missing', sentence: 'This exit case could not be found.' })
    assert.deepEqual(failureView(Object.assign(new Error('You cannot close your own access.'), { status: 422 }), 'x'), { kind: 'other', sentence: 'You cannot close your own access.' })
  })

  it('says the server could not be reached when it could not, and falls back for anything else', () => {
    assert.deepEqual(failureView(new TypeError('Failed to fetch'), 'x'), { kind: 'other', sentence: UNREACHABLE })
    assert.deepEqual(failureView(new Error('API Error: 500 Internal Server Error'), 'The access could not be loaded.'), { kind: 'other', sentence: 'The access could not be loaded.' })
    assert.deepEqual(failureView('what', 'The access could not be loaded.'), { kind: 'other', sentence: 'The access could not be loaded.' })
  })
})

/** The sample answer of the contract, section 2. */
const HANDOVER: ExitHandover = {
  person: { id: 98, name: 'Asha Patel' },
  rows: [
    { key: 'tasks', title: 'Open tasks', count: 12, can_reassign: true, items: [{ id: 5512, title: 'Prepare Q3 hiring plan', due: '2026-09-05' }], ids: [5512, 5513] },
    { key: 'reports', title: 'People who report to them', count: 3, can_reassign: true, items: [{ id: 71, title: 'Ravi Shah' }], ids: [71, 72, 73] },
    { key: 'interviews', title: 'Interviews they sit on', count: 2, can_reassign: false, items: [{ id: 40, title: 'Round 2 interview', when: '2026-09-10' }], note: 'Change the interviewer on each interview, in Interviews.' },
    { key: 'approvals', title: 'Approvals waiting on them', count: 1, can_reassign: false, items: [{ id: 9, title: 'Leave request' }], note: 'They fall to the next approver, or to an administrator, when work access closes.' },
  ],
}

describe('the handover list', () => {
  it('has four rows, each with its real count and its first few items', () => {
    const view = handoverView(HANDOVER)

    assert.equal(view.nothingWaiting, false)
    assert.deepEqual(view.rows.map((row) => [row.key, row.count, row.items.length]), [['tasks', 12, 1], ['reports', 3, 1], ['interviews', 2, 1], ['approvals', 1, 1]])
  })

  it('says the real total beyond the items that are listed ("and 7 more")', () => {
    const items = Array.from({ length: 10 }, (_, index) => ({ id: index + 1, title: `Task ${index + 1}` }))
    const row = rowView({ key: 'tasks', title: 'Open tasks', count: 12, can_reassign: true, items, ids: items.map((item) => item.id) })

    assert.equal(row.items.length, SHOWN_ITEMS)
    assert.equal(row.more, `and ${12 - SHOWN_ITEMS} more`)
    assert.equal(row.count, 12)
  })

  it('says nothing more when the items are all there', () => {
    const row = rowView({ key: 'tasks', title: 'Open tasks', count: 2, can_reassign: true, items: [{ id: 1, title: 'A' }, { id: 2, title: 'B' }], ids: [1, 2] })
    assert.equal(row.more, null)
  })

  it('offers "Hand over" for tasks and for the people who report to them, when there is something to hand over', () => {
    const [tasks, reports, interviews, approvals] = handoverView(HANDOVER).rows
    assert.equal(tasks.canHandOver, true)
    assert.equal(reports.canHandOver, true)
    assert.equal(interviews.canHandOver, false)
    assert.equal(approvals.canHandOver, false)
    assert.deepEqual(tasks.ids, [5512, 5513], 'every id of the row, not only the ones listed')
  })

  it('gives a row nobody can hand over from here its note, and no button', () => {
    const [, , interviews, approvals] = handoverView(HANDOVER).rows
    assert.equal(interviews.note, 'Change the interviewer on each interview, in Interviews.')
    assert.equal(approvals.note, 'They fall to the next approver, or to an administrator, when work access closes.')
    assert.equal(handoverView(HANDOVER).rows[0].note, null, 'a row that can be handed over has no note')
  })

  it('draws an empty row quietly, with no button', () => {
    const row = rowView({ key: 'tasks', title: 'Open tasks', count: 0, can_reassign: true, items: [], ids: [] })
    assert.equal(row.quiet, true)
    assert.equal(row.canHandOver, false)
    assert.equal(row.more, null)
  })

  it('leaves the choice to the server: a row of tasks or of people the server says cannot be reassigned has its note and no button, whatever is in it', () => {
    const tasks = rowView({ key: 'tasks', title: 'Open tasks', count: 3, can_reassign: false, items: [{ id: 1, title: 'A' }], ids: [1, 2, 3], note: 'Ask an administrator to move these tasks.' })
    assert.equal(tasks.canHandOver, false)
    assert.equal(tasks.note, 'Ask an administrator to move these tasks.')

    const reports = rowView({ key: 'reports', title: 'People who report to them', count: 2, can_reassign: false, items: [], ids: [71, 72], note: 'Their manager changes on their records.' })
    assert.equal(reports.canHandOver, false)
    assert.equal(reports.note, 'Their manager changes on their records.')
  })

  it('does not offer a button for a row that says it can be reassigned but has no ids', () => {
    assert.equal(rowView({ key: 'tasks', title: 'Open tasks', count: 3, can_reassign: true, items: [], ids: [] }).canHandOver, false)
    assert.equal(rowView({ key: 'tasks', title: 'Open tasks', count: 3, can_reassign: true, items: [] }).canHandOver, false)
  })

  it('does not offer a button for a kind of row it has no way to hand over', () => {
    assert.equal(rowView({ key: 'interviews', title: 'Interviews they sit on', count: 3, can_reassign: true, items: [], ids: [1, 2, 3] }).canHandOver, false)
  })

  it('says, in one calm sentence, that nothing is waiting when every row is empty or there are none', () => {
    const empty = handoverView({ person: { id: 1, name: 'A' }, rows: HANDOVER.rows.map((row) => ({ ...row, count: 0, items: [], ids: [] })) })
    assert.equal(empty.nothingWaiting, true)
    assert.equal(handoverView({ rows: [] }).nothingWaiting, true)
    assert.equal(NOTHING_WAITING_AT_ALL, 'Nothing is waiting on this person.')
  })

  it('reads an item with its day, the way a person reads it', () => {
    assert.deepEqual(itemLine({ id: 5512, title: 'Prepare Q3 hiring plan', due: '2026-09-05' }), { id: '5512', title: 'Prepare Q3 hiring plan', detail: 'Due 5 Sep 2026' })
    assert.deepEqual(itemLine({ id: 40, title: 'Round 2 interview', when: '2026-09-10' }), { id: '40', title: 'Round 2 interview', detail: 'On 10 Sep 2026' })
    assert.deepEqual(itemLine({ id: 9, title: 'Leave request' }), { id: '9', title: 'Leave request', detail: null })
    assert.equal(itemLine({ id: 1, title: '  ' }).title, 'Untitled')
  })

  it('survives an answer with missing members', () => {
    const row = rowView({ key: 'tasks', title: '', count: 2 } as unknown as HandoverRow)
    assert.equal(row.title, 'tasks')
    assert.deepEqual(row.items, [])
    assert.equal(row.canHandOver, false)
  })
})

describe('the words of a hand over', () => {
  const [tasks, reports] = handoverView(HANDOVER).rows

  it('ask who takes over the tasks, then ask one question naming the person and how many', () => {
    const words = handOverWords(tasks, 'Asha Patel', 'Ravi Shah')

    assert.equal(words.dialogTitle, 'Hand over open tasks')
    assert.equal(words.dialogHelp, 'Asha Patel has 12 open tasks. Choose who takes over.')
    assert.equal(words.pickerLabel, 'Who takes over')
    assert.equal(words.question.title, 'Hand over 2 open tasks to Ravi Shah?')
    assert.match(words.question.description, /^Ravi Shah becomes responsible for each task\./)
    assert.match(words.question.description, /This moves the first 2 of 12\. Do it again for the rest\./, 'says so when only part of the list can go')
    assert.equal(words.question.confirmLabel, 'Hand over')
  })

  it('ask who the people who report to them report to now', () => {
    const words = handOverWords(reports, 'Asha Patel', 'Ravi Shah')

    assert.equal(words.dialogTitle, 'Change who they report to')
    assert.equal(words.dialogHelp, '3 people report to Asha Patel. Choose the manager they report to from now on.')
    assert.equal(words.pickerLabel, 'New manager')
    assert.equal(words.question.title, 'Make Ravi Shah the manager of 3 people?')
    assert.equal(words.question.description, 'Their reporting line changes now. Nothing else about them changes.', 'nothing about "the first n of m" when the ids are all there')
  })

  it('say "task" and "person" for one', () => {
    const one = rowView({ key: 'tasks', title: 'Open tasks', count: 1, can_reassign: true, items: [], ids: [7] })
    assert.equal(handOverWords(one, 'Asha Patel', 'Ravi Shah').question.title, 'Hand over 1 open task to Ravi Shah?')
    assert.equal(handOverWords(one, 'Asha Patel', 'Ravi Shah').dialogHelp, 'Asha Patel has 1 open task. Choose who takes over.')
    assert.match(handOverWords(one, 'Asha Patel', 'Ravi Shah').question.description, /becomes responsible for the task\./)

    const person = rowView({ key: 'reports', title: 'People who report to them', count: 1, can_reassign: true, items: [], ids: [7] })
    assert.equal(handOverWords(person, 'Asha Patel', 'Ravi Shah').question.title, 'Make Ravi Shah the manager of 1 person?')
    assert.equal(handOverWords(person, 'Asha Patel', 'Ravi Shah').dialogHelp, '1 person reports to Asha Patel. Choose the manager they report to from now on.')
  })

  it('use no system word and never he or she', () => {
    for (const row of [tasks, reports]) {
      const words = handOverWords(row, 'Asha Patel', 'Ravi Shah')
      for (const sentence of [words.dialogTitle, words.dialogHelp, words.pickerLabel, words.question.title, words.question.description, words.question.confirmLabel]) {
        assert.doesNotMatch(sentence, PLAIN, sentence)
        assert.doesNotMatch(sentence, GENDERED, sentence)
      }
    }
  })
})

describe('what a hand over came to', () => {
  const titles = new Map([['5512', 'Prepare Q3 hiring plan']])

  it('says all tasks were handed over when none failed (the answer in `data`, as the task screens read it)', () => {
    const outcome = taskOutcome({ data: { results: [{ task_id: 5512, ok: true, reason: null }, { task_id: 5513, ok: true, reason: null }], summary: { succeeded: 2, failed: 0 } } }, [5512, 5513], titles, 'Ravi Shah')

    assert.equal(outcome.sentence, 'Handed over 2 tasks to Ravi Shah.')
    assert.deepEqual(outcome.failed, [])
    assert.equal(outcome.done, 2)
  })

  it('lists the refused ones by their reason, naming a task the list showed and numbering one it did not', () => {
    const outcome = taskOutcome(
      { data: { results: [{ task_id: 5512, ok: false, reason: 'HR may not hand over this task.' }, { task_id: 5513, ok: true, reason: null }, { task_id: 5514, ok: false, reason: null }], summary: { succeeded: 1, failed: 2 } } },
      [5512, 5513, 5514],
      titles,
      'Ravi Shah',
    )

    assert.equal(outcome.sentence, 'Handed over 1 of 3 tasks to Ravi Shah. 2 could not be handed over.')
    assert.deepEqual(outcome.failed.map((failure) => failureLine(failure)), ['Prepare Q3 hiring plan: HR may not hand over this task.', 'Task 5514: It could not be handed over.'])
  })

  it('reads the answer when it comes at the top, as the contract writes it, and counts from the lines when there is no summary', () => {
    const outcome = taskOutcome({ results: [{ task_id: 5512, ok: true, reason: null }, { task_id: 5513, ok: false, reason: 'Archived.' }] }, [5512, 5513], titles, 'Ravi Shah')

    assert.equal(outcome.done, 1)
    assert.equal(outcome.sentence, 'Handed over 1 of 2 tasks to Ravi Shah. 1 could not be handed over.')
  })

  it('says "task" for one', () => {
    assert.equal(taskOutcome({ data: { results: [{ task_id: 1, ok: true, reason: null }], summary: { succeeded: 1, failed: 0 } } }, [1], new Map(), 'Ravi Shah').sentence, 'Handed over 1 task to Ravi Shah.')
  })

  it('says everyone now reports to the new manager when the answer lists no failure', () => {
    assert.equal(reportsOutcome({ status: 1, message: 'Done.' }, [71, 72, 73], 'Ravi Shah').sentence, '3 people now report to Ravi Shah.')
    assert.equal(reportsOutcome({ status: 1 }, [71], 'Ravi Shah').sentence, '1 person now reports to Ravi Shah.')
  })

  it('lists the people the server could not move, when it says which', () => {
    const outcome = reportsOutcome({ status: 1, data: { results: [{ user_id: 71, ok: true }, { user_id: 72, ok: false, reason: 'They would report to themselves.' }] } }, [71, 72], 'Ravi Shah')

    assert.equal(outcome.sentence, '1 of 2 people now report to Ravi Shah. 1 could not be moved.')
    assert.deepEqual(outcome.failed.map((failure) => failureLine(failure, 'Person')), ['Person 72: They would report to themselves.'])
  })
})
