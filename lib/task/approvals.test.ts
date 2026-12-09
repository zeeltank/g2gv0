import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import type { ApprovalCounts, ApprovalFilters, WorkspaceTask } from '../../types/task-management'
import {
  APPROVAL_PAGE_SIZE, DEFAULT_APPROVAL_FILTERS,
  adjustCounts, approvalsSummaryLine, bulkOutcome, clampPage, countActiveFilters, departmentOptions, describeApprovalFilters, employeeOptions,
  isSelectable, membership, nextFocusId, patchRow, pruneSelection, readApprovalFilters, settleKind, stripApprovalKeys, toWorkspaceParams, withFilters, writeApprovalFilters,
} from './approvals'

/**
 * The rules behind the Approvals tab (Track AP-LOGIC, 9 Dec 2026, APPROVALS-CONTRACT.md "Pure module").
 *
 * Everything here is a plain function: the screen only wires state to it. The one rule that is easy to get wrong is `membership`, which must say exactly what the back end's
 * `quickFilter` says, because the tab counts come from the server and the local adjustment after a decision has to land on the same numbers the next refetch brings.
 */

const f = (over: Partial<ApprovalFilters> = {}): ApprovalFilters => ({ ...DEFAULT_APPROVAL_FILTERS, ...over })

/** A list row with every required field, so a test names only what it cares about. */
const BASE: WorkspaceTask = {
  id: '1', title: 'Quarterly report', description: '', project_id: null, project: '', department_id: '4', department: 'Finance',
  assignee_id: '12', assignee: 'Ritu Shah', owner_id: null, owner: '', status: 'COMPLETED', status_label: null, priority: null,
  due_date: null, time_start: null, time_end: null, remarks: null, recurrence_id: null,
  approved: false, approved_on: null, approve_status: null, approve_remarks: null, created_at: null, updated_at: null, attachment: null,
}
const row = (over: Partial<WorkspaceTask> = {}): WorkspaceTask => ({ ...BASE, ...over })

const waiting = (id: string, over: Partial<WorkspaceTask> = {}) => row({ id, ...over })
const approvedRow = (id: string) => row({ id, approved: true, approve_status: 'approved' })
const sentBackRow = (id: string) => row({ id, status: 'ON HOLD', approve_status: 'rejected' })

const counts = (pending: number, approved: number, sentBack: number): ApprovalCounts => ({ pending, approved, sentBack })

describe('the defaults', () => {
  it('open on Awaiting approval, with no filter, on page 1, 25 to a page', () => {
    assert.deepEqual(DEFAULT_APPROVAL_FILTERS, { view: 'pending', employee: '', department: '', q: '', page: 1 })
    assert.equal(APPROVAL_PAGE_SIZE, 25)
  })
})

describe('readApprovalFilters / writeApprovalFilters: the address is the state', () => {
  it('reads an empty address as the defaults', () => {
    assert.deepEqual(readApprovalFilters(''), DEFAULT_APPROVAL_FILTERS)
    assert.deepEqual(readApprovalFilters('?'), DEFAULT_APPROVAL_FILTERS)
    assert.deepEqual(readApprovalFilters('tab=approvals&layout=list'), DEFAULT_APPROVAL_FILTERS)
  })

  it('round-trips every field, with or without a leading ?', () => {
    const all = f({ view: 'sent_back', employee: '12', department: '4', q: 'quarterly report', page: 3 })
    const written = writeApprovalFilters(all, '')
    assert.deepEqual(readApprovalFilters(written), all)
    assert.deepEqual(readApprovalFilters('?' + written), all)
    assert.deepEqual(readApprovalFilters(writeApprovalFilters(f({ view: 'approved' }), '')), f({ view: 'approved' }))
  })

  it('writes nothing for a default, so the plain address stays plain', () => {
    assert.equal(writeApprovalFilters(DEFAULT_APPROVAL_FILTERS, ''), '')
    assert.equal(writeApprovalFilters(f({ page: 1 }), 'tab=approvals'), 'tab=approvals')
    assert.equal(writeApprovalFilters(f({ view: 'pending', q: '' }), ''), '')
    assert.equal(writeApprovalFilters(f({ q: '   ' }), ''), '', 'a blank search is no search')
  })

  it('writes the five keys by their names', () => {
    const params = new URLSearchParams(writeApprovalFilters(f({ view: 'approved', employee: '12', department: '4', q: 'x', page: 2 }), ''))
    assert.equal(params.get('a_view'), 'approved')
    assert.equal(params.get('a_emp'), '12')
    assert.equal(params.get('a_dept'), '4')
    assert.equal(params.get('a_q'), 'x')
    assert.equal(params.get('a_page'), '2')
  })

  it('keeps the dashboard\'s own tab and layout, and anything else it does not own', () => {
    const written = writeApprovalFilters(f({ employee: '12', page: 2 }), 'tab=approvals&layout=board&syear=2026')
    const params = new URLSearchParams(written)
    assert.equal(params.get('tab'), 'approvals')
    assert.equal(params.get('layout'), 'board')
    assert.equal(params.get('syear'), '2026')
    assert.equal(params.get('a_emp'), '12')
    assert.equal(params.get('a_page'), '2')
  })

  it('replaces the old values instead of stacking them, and drops a key that went back to its default', () => {
    const first = writeApprovalFilters(f({ employee: '12', department: '4', page: 5 }), 'tab=approvals')
    const second = writeApprovalFilters(f({ employee: '', department: '9', page: 1 }), first)
    const params = new URLSearchParams(second)
    assert.equal(params.get('a_dept'), '9')
    assert.equal(params.has('a_emp'), false)
    assert.equal(params.has('a_page'), false)
    assert.equal(params.getAll('a_dept').length, 1)
    assert.equal(params.get('tab'), 'approvals')
  })

  it('falls back to the default for junk, never throwing', () => {
    assert.equal(readApprovalFilters('a_view=everything').view, 'pending')
    assert.equal(readApprovalFilters('a_view=').view, 'pending')
    assert.equal(readApprovalFilters('a_view=APPROVED').view, 'pending', 'the view names are exact')
    assert.equal(readApprovalFilters('a_emp=abc').employee, '')
    assert.equal(readApprovalFilters('a_emp=12abc').employee, '')
    assert.equal(readApprovalFilters('a_emp=-3').employee, '')
    assert.equal(readApprovalFilters('a_emp=1.5').employee, '')
    assert.equal(readApprovalFilters('a_dept=%3Cscript%3E').department, '')
    assert.equal(readApprovalFilters('a_emp=12').employee, '12')
    assert.equal(readApprovalFilters('a_dept=4').department, '4')
  })

  it('reads a page below 1, a negative page, a fraction and text as page 1', () => {
    for (const bad of ['0', '-1', '-25', '2.5', 'abc', '', '1e3', ' ', '99999999999999999999']) {
      assert.equal(readApprovalFilters('a_page=' + encodeURIComponent(bad)).page, 1, `a_page=${bad}`)
    }
    assert.equal(readApprovalFilters('a_page=1').page, 1)
    assert.equal(readApprovalFilters('a_page=7').page, 7)
  })

  it('treats a search made only of spaces as no search', () => {
    assert.equal(readApprovalFilters('a_q=%20%20').q, '')
    assert.equal(readApprovalFilters('a_q=invoice').q, 'invoice')
  })
})

describe('stripApprovalKeys: leaving the tab', () => {
  it('removes every a_ key and keeps the rest exactly', () => {
    assert.equal(stripApprovalKeys('tab=approvals&a_view=sent_back&a_emp=12&a_dept=4&a_q=x&a_page=3&layout=list'), 'tab=approvals&layout=list')
    assert.equal(stripApprovalKeys('a_future=1&tab=tasks'), 'tab=tasks')
  })

  it('leaves an address with none of them alone, and an empty one empty', () => {
    assert.equal(stripApprovalKeys('tab=tasks&layout=board'), 'tab=tasks&layout=board')
    assert.equal(stripApprovalKeys(''), '')
    assert.equal(stripApprovalKeys('a_page=2'), '')
    assert.equal(stripApprovalKeys('?a_page=2&tab=x'), 'tab=x')
  })

  it('does not touch a key that only looks similar', () => {
    assert.equal(stripApprovalKeys('assignee=1&a=2&x_view=all'), 'assignee=1&a=2&x_view=all')
  })
})

describe('countActiveFilters: the number on "Clear filters"', () => {
  it('counts employee, department and search, and nothing else', () => {
    assert.equal(countActiveFilters(DEFAULT_APPROVAL_FILTERS), 0)
    assert.equal(countActiveFilters(f({ view: 'sent_back', page: 4 })), 0)
    assert.equal(countActiveFilters(f({ employee: '12' })), 1)
    assert.equal(countActiveFilters(f({ employee: '12', department: '4' })), 2)
    assert.equal(countActiveFilters(f({ employee: '12', department: '4', q: 'x' })), 3)
  })

  it('does not count a search of spaces', () => {
    assert.equal(countActiveFilters(f({ q: '   ' })), 0)
  })
})

describe('toWorkspaceParams: what the list call sends', () => {
  it('asks for the quick filter of the sub-tab, 25 a page, with the approval counts', () => {
    assert.deepEqual(toWorkspaceParams(f()), { quick: 'needs_review', page: 1, perPage: 25, with: 'approvals' })
    assert.equal(toWorkspaceParams(f({ view: 'approved' })).quick, 'approved_review')
    assert.equal(toWorkspaceParams(f({ view: 'sent_back' })).quick, 'sent_back')
  })

  it('sends only the filters that are set, trimmed', () => {
    assert.deepEqual(
      toWorkspaceParams(f({ employee: '12', department: '4', q: '  invoice ', page: 3 })),
      { quick: 'needs_review', assigneeId: '12', departmentId: '4', search: 'invoice', page: 3, perPage: 25, with: 'approvals' },
    )
    const bare = toWorkspaceParams(f({ q: '   ' }))
    assert.equal('search' in bare, false)
    assert.equal('assigneeId' in bare, false)
    assert.equal('departmentId' in bare, false)
  })

  it('never asks for a page below 1', () => {
    assert.equal(toWorkspaceParams(f({ page: 0 })).page, 1)
    assert.equal(toWorkspaceParams(f({ page: -4 })).page, 1)
  })
})

describe('membership: the back end\'s quickFilter, row by row', () => {
  it('a finished task nobody has decided is awaiting approval, and nothing else', () => {
    assert.deepEqual(membership(waiting('1')), { pending: true, approved: false, sentBack: false })
    assert.deepEqual(membership(waiting('1', { approve_status: 'pending' })), { pending: true, approved: false, sentBack: false })
  })

  it('an approved task is approved and not awaiting', () => {
    assert.deepEqual(membership(approvedRow('1')), { pending: false, approved: true, sentBack: false })
  })

  it('reads the values the back end treats as approved: approved, 1 and yes, in any case', () => {
    for (const value of ['approved', 'APPROVED', 'Approved', '1', 'yes', 'YES', ' yes ']) {
      const m = membership({ status: 'COMPLETED', approve_status: value as WorkspaceTask['approve_status'] })
      assert.deepEqual(m, { pending: false, approved: true, sentBack: false }, value)
    }
    for (const value of ['0', 'no', 'maybe', '']) {
      const m = membership({ status: 'COMPLETED', approve_status: value as WorkspaceTask['approve_status'] })
      assert.deepEqual(m, { pending: true, approved: false, sentBack: false }, `"${value}" is not an approval`)
    }
  })

  it('a task sent back is sent back, and not awaiting while it is not finished again', () => {
    assert.deepEqual(membership(sentBackRow('1')), { pending: false, approved: false, sentBack: true })
  })

  it('a task sent back and then finished again is awaiting AND sent back (the back end counts it in both)', () => {
    assert.deepEqual(membership(row({ approve_status: 'rejected' })), { pending: true, approved: false, sentBack: true })
    assert.deepEqual(membership({ status: 'COMPLETED', approve_status: 'REJECTED' as WorkspaceTask['approve_status'] }), { pending: true, approved: false, sentBack: true })
  })

  it('a task that is not finished is not awaiting, whatever its approval says', () => {
    assert.deepEqual(membership(row({ status: 'IN-PROGRESS' })), { pending: false, approved: false, sentBack: false })
    assert.deepEqual(membership(row({ status: 'PENDING', approve_status: 'pending' })), { pending: false, approved: false, sentBack: false })
  })

  it('reads the status the way the back end does: any case, spaces ignored', () => {
    assert.equal(membership({ status: 'completed' as WorkspaceTask['status'], approve_status: null }).pending, true)
    assert.equal(membership({ status: ' Completed ' as WorkspaceTask['status'], approve_status: null }).pending, true)
  })

  it('counts an approval whatever the status (approved_review does not look at it)', () => {
    assert.equal(membership(row({ status: 'ON HOLD', approve_status: 'approved' })).approved, true)
  })

  it('uses the boolean only when the row carries no decision at all', () => {
    assert.deepEqual(membership({ status: 'COMPLETED', approve_status: null, approved: true }), { pending: false, approved: true, sentBack: false })
    assert.deepEqual(membership({ status: 'COMPLETED', approve_status: 'rejected', approved: true }), { pending: true, approved: false, sentBack: true }, 'the decision wins')
  })
})

describe('adjustCounts: the numbers move the way the next refetch will', () => {
  const start = counts(12, 340, 3)

  it('approving the last step takes one from awaiting and gives one to approved', () => {
    assert.deepEqual(adjustCounts(start, waiting('1'), approvedRow('1')), counts(11, 341, 3))
  })

  it('sending back takes one from awaiting and gives one to sent back', () => {
    assert.deepEqual(adjustCounts(start, waiting('1'), sentBackRow('1')), counts(11, 340, 4))
  })

  it('a step of a chain that is not the last changes nothing', () => {
    const afterStep = waiting('1', { approval: { pending: true, step_name: 'Finance head', approver_role: 'Head', step: 2, of: 3 } })
    assert.deepEqual(adjustCounts(start, waiting('1', { approval: { pending: true, step_name: 'Manager', approver_role: 'Manager', step: 1, of: 3 } }), afterStep), start)
  })

  it('answers the very same object when nothing moved, so a screen does not redraw for nothing', () => {
    assert.equal(adjustCounts(start, waiting('1'), waiting('1')), start)
  })

  it('approving a task that was sent back and finished again moves it out of both awaiting and sent back', () => {
    const resubmitted = row({ id: '1', approve_status: 'rejected' })
    assert.deepEqual(adjustCounts(start, resubmitted, approvedRow('1')), counts(11, 341, 2))
  })

  it('sending back a task that was already sent back once leaves sent back where it was', () => {
    const resubmitted = row({ id: '1', approve_status: 'rejected' })
    assert.deepEqual(adjustCounts(start, resubmitted, sentBackRow('1')), counts(11, 340, 3))
  })

  it('a task that was already approved changes nothing (the back end answers already_approved)', () => {
    assert.deepEqual(adjustCounts(start, approvedRow('1'), approvedRow('1')), start)
  })

  it('never goes below zero when the screen was already out of step with the server', () => {
    assert.deepEqual(adjustCounts(counts(0, 0, 0), waiting('1'), approvedRow('1')), counts(0, 1, 0))
    assert.deepEqual(adjustCounts(counts(0, 5, 0), approvedRow('1'), waiting('1')), counts(1, 4, 0))
    assert.deepEqual(adjustCounts(counts(0, 0, 0), sentBackRow('1'), waiting('1')), counts(1, 0, 0))
  })

  it('does not change the object it was given', () => {
    const before = counts(12, 340, 3)
    adjustCounts(before, waiting('1'), approvedRow('1'))
    assert.deepEqual(before, counts(12, 340, 3))
  })
})

describe('patchRow: a decided row is replaced where it stands', () => {
  const rows = [waiting('1'), waiting('2', { title: 'Two' }), waiting('3')]

  it('merges the new row over the old one and leaves every other row where it was', () => {
    const next = patchRow(rows, approvedRow('2'))
    assert.equal(next.length, 3)
    assert.equal(next[0], rows[0])
    assert.equal(next[2], rows[2])
    assert.equal(next[1].approve_status, 'approved')
    assert.equal(next[1].approved, true)
    assert.equal(next[1].title, 'Quarterly report', 'the new row says what the title is now')
    assert.equal(next[1].id, '2')
  })

  it('keeps the old row\'s source (the decision answer does not repeat it)', () => {
    const source = { type: 'lead', id: 4, label: 'Lead', url: null, kind: 'action' } as const
    const old = [waiting('1', { source })]
    const next = patchRow(old, approvedRow('1'))
    assert.deepEqual(next[0].source, source)
    assert.equal(next[0].approve_status, 'approved')

    const withNewSource = patchRow(old, { ...approvedRow('1'), source: null })
    assert.deepEqual(withNewSource[0].source, source, 'the old source wins even over a null')
  })

  it('takes the source of the new row when the old one never had one', () => {
    const source = { type: 'lead', id: 4, label: 'Lead', url: null, kind: 'action' } as const
    assert.deepEqual(patchRow([waiting('1')], { ...approvedRow('1'), source })[0].source, source)
  })

  it('keeps fields the new row does not carry', () => {
    const old = [waiting('1', { description: 'long text', approved_by_name: 'Old Name' })]
    const slim = { id: '1', approve_status: 'approved', approved: true } as WorkspaceTask
    const next = patchRow(old, slim)
    assert.equal(next[0].description, 'long text')
    assert.equal(next[0].approve_status, 'approved')
  })

  it('answers the same array when the id is not on the page', () => {
    assert.equal(patchRow(rows, approvedRow('99')), rows)
    assert.equal(patchRow([], approvedRow('1')).length, 0)
  })

  it('does not change the array it was given', () => {
    const copy = rows.slice()
    patchRow(rows, approvedRow('1'))
    assert.deepEqual(rows, copy)
    assert.equal(rows[0].approve_status, null)
  })
})

describe('settleKind: what the decision did to the row', () => {
  it('says approved when the row is now approved', () => {
    assert.equal(settleKind(waiting('1'), approvedRow('1')), 'approved')
  })

  it('says sent_back when the row went back into the working pile', () => {
    assert.equal(settleKind(waiting('1'), sentBackRow('1')), 'sent_back')
  })

  it('says step when the row is still awaiting, because a chain has more steps', () => {
    const stepped = waiting('1', { approval: { pending: true, step_name: 'Finance head', approver_role: 'Head', step: 2, of: 3 } })
    assert.equal(settleKind(waiting('1'), stepped), 'step')
  })

  it('says step for a task sent back and finished again that is still waiting', () => {
    const resubmitted = row({ id: '1', approve_status: 'rejected' })
    assert.equal(settleKind(resubmitted, resubmitted), 'step')
  })

  it('says approved for a row that was already approved', () => {
    assert.equal(settleKind(approvedRow('1'), approvedRow('1')), 'approved')
  })

  it('says sent_back for a task that left the waiting list without being approved', () => {
    assert.equal(settleKind(waiting('1'), row({ id: '1', status: 'ON HOLD', approve_status: null })), 'sent_back')
  })

  it('says step when nothing at all happened to a row that was not waiting', () => {
    assert.equal(settleKind(row({ status: 'IN-PROGRESS' }), row({ status: 'IN-PROGRESS' })), 'step')
  })
})

describe('clampPage: a page that no longer exists', () => {
  it('stays inside 1 and the last page', () => {
    assert.equal(clampPage(3, 5), 3)
    assert.equal(clampPage(5, 5), 5)
    assert.equal(clampPage(6, 5), 5)
    assert.equal(clampPage(1, 5), 1)
  })

  it('goes to page 1 for anything below it', () => {
    assert.equal(clampPage(0, 5), 1)
    assert.equal(clampPage(-3, 5), 1)
  })

  it('treats a list with no pages as one page', () => {
    assert.equal(clampPage(4, 0), 1)
    assert.equal(clampPage(1, 0), 1)
    assert.equal(clampPage(4, -2), 1)
  })

  it('survives text that is not a number', () => {
    assert.equal(clampPage(Number.NaN, 5), 1)
    assert.equal(clampPage(2, Number.NaN), 1)
    assert.equal(clampPage(2.9, 5), 2)
  })
})

describe('nextFocusId: where the cursor goes after a decision', () => {
  const rows = [waiting('1'), waiting('2'), waiting('3'), waiting('4')]
  const none = new Set<string>()

  it('goes to the next row down', () => {
    assert.equal(nextFocusId(rows, none, '2'), '3')
    assert.equal(nextFocusId(rows, none, '1'), '2')
  })

  it('skips rows that are already decided', () => {
    assert.equal(nextFocusId(rows, new Set(['3']), '2'), '4')
    assert.equal(nextFocusId(rows, new Set(['2', '3']), '1'), '4')
  })

  it('does not count the row just decided, whether or not it is in the settled set yet', () => {
    assert.equal(nextFocusId(rows, new Set(['2']), '2'), '3')
  })

  it('goes back to the nearest undecided row above when there is none below', () => {
    assert.equal(nextFocusId(rows, none, '4'), '3')
    assert.equal(nextFocusId(rows, new Set(['3', '4']), '4'), '2')
    assert.equal(nextFocusId(rows, new Set(['4', '3', '2']), '4'), '1')
  })

  it('answers null when every row on the page is decided, or the row is alone, or it is not there', () => {
    assert.equal(nextFocusId(rows, new Set(['1', '2', '3', '4']), '2'), null)
    assert.equal(nextFocusId([waiting('1')], none, '1'), null)
    assert.equal(nextFocusId(rows, none, '99'), null)
    assert.equal(nextFocusId([], none, '1'), null)
  })
})

describe('isSelectable: who gets a tick box', () => {
  const none = new Set<string>()
  const yes = { can_approve: true }

  it('is true for an undecided row the viewer may decide', () => {
    assert.equal(isSelectable(waiting('1'), yes, none, none), true)
  })

  it('is true when the back end says nothing about the viewer or the step (an older back end)', () => {
    assert.equal(isSelectable(waiting('1'), undefined, none, none), true)
    assert.equal(isSelectable(waiting('1'), {}, none, none), true)
  })

  it('is false when the viewer may not approve', () => {
    assert.equal(isSelectable(waiting('1'), { can_approve: false }, none, none), false)
  })

  it('is false while the chain step is waiting on somebody else', () => {
    const theirs = waiting('1', { approval: { pending: true, step_name: 'Finance head', approver_role: 'Head', step: 2, of: 3, can_decide: false } })
    assert.equal(isSelectable(theirs, yes, none, none), false)
    const mine = waiting('1', { approval: { pending: true, step_name: 'Manager', approver_role: 'Manager', step: 1, of: 3, can_decide: true } })
    assert.equal(isSelectable(mine, yes, none, none), true)
  })

  it('is false for a row that is not waiting', () => {
    assert.equal(isSelectable(approvedRow('1'), yes, none, none), false)
    assert.equal(isSelectable(sentBackRow('1'), yes, none, none), false)
    assert.equal(isSelectable(row({ status: 'IN-PROGRESS' }), yes, none, none), false)
  })

  it('is false while a decision on the row is in flight, and once it is settled', () => {
    assert.equal(isSelectable(waiting('1'), yes, new Set(['1']), none), false)
    assert.equal(isSelectable(waiting('1'), yes, none, new Set(['1'])), false)
    assert.equal(isSelectable(waiting('1'), yes, new Set(['2']), new Set(['3'])), true)
  })
})

describe('pruneSelection: the ticks that still mean something', () => {
  const rows = [waiting('1'), waiting('2'), approvedRow('3'), waiting('4', { approval: { pending: true, step_name: null, approver_role: null, step: 2, of: 3, can_decide: false } })]

  it('keeps ticks on rows that are still on the page and still waiting', () => {
    assert.deepEqual([...pruneSelection(new Set(['1', '2']), rows, new Set())], ['1', '2'])
  })

  it('drops ids that are no longer on the page', () => {
    assert.deepEqual([...pruneSelection(new Set(['1', '99']), rows, new Set())], ['1'])
  })

  it('drops rows that are settled, and rows that are not waiting any more', () => {
    assert.deepEqual([...pruneSelection(new Set(['1', '2', '3']), rows, new Set(['2']))], ['1'])
  })

  it('drops a row whose chain step the viewer cannot decide', () => {
    assert.deepEqual([...pruneSelection(new Set(['1', '4']), rows, new Set())], ['1'])
  })

  it('answers a new set and leaves the one it was given alone', () => {
    const selected = new Set(['1', '99'])
    const pruned = pruneSelection(selected, rows, new Set())
    assert.notEqual(pruned, selected)
    assert.deepEqual([...selected], ['1', '99'])
  })

  it('answers an empty set for an empty selection', () => {
    assert.equal(pruneSelection(new Set(), rows, new Set()).size, 0)
  })
})

describe('bulkOutcome: the answer to "Approve selected", sorted', () => {
  it('sorts each row by what happened to it', () => {
    const out = bulkOutcome([
      { task_id: '1', ok: true, outcome: 'approved', reason: null },
      { task_id: '2', ok: true, outcome: 'step_recorded', reason: null },
      { task_id: '3', ok: true, outcome: 'already_approved', reason: null },
      { task_id: '4', ok: false, outcome: 'failed', reason: 'You are not the approver for this step.' },
      { task_id: '5', ok: true, outcome: 'approved', reason: null },
    ])
    assert.deepEqual(out, {
      approved: ['1', '5'], steps: ['2'], already: ['3'],
      failed: [{ id: '4', reason: 'You are not the approver for this step.' }],
    })
  })

  it('keeps the server\'s words for a failure and says something plain when it sent none', () => {
    const out = bulkOutcome([
      { task_id: '1', ok: false, outcome: 'failed', reason: 'Only completed tasks can be reviewed.' },
      { task_id: '2', ok: false, outcome: 'failed', reason: null },
      { task_id: '3', ok: false, outcome: 'failed', reason: '' },
    ])
    assert.equal(out.failed[0].reason, 'Only completed tasks can be reviewed.')
    assert.ok(out.failed[1].reason.length > 0)
    assert.ok(out.failed[2].reason.length > 0)
  })

  it('treats ok:false as a failure whatever the outcome word says', () => {
    const out = bulkOutcome([{ task_id: '1', ok: false, outcome: 'approved', reason: 'Someone else decided this task.' }])
    assert.deepEqual(out.approved, [])
    assert.deepEqual(out.failed, [{ id: '1', reason: 'Someone else decided this task.' }])
  })

  it('does not call an answer it does not know an approval', () => {
    const out = bulkOutcome([{ task_id: '1', ok: true, outcome: 'something_new', reason: null }])
    assert.deepEqual(out.approved, [])
    assert.equal(out.failed.length, 1)
    assert.equal(out.failed[0].id, '1')
  })

  it('answers four empty lists for no results', () => {
    assert.deepEqual(bulkOutcome([]), { approved: [], steps: [], already: [], failed: [] })
  })
})

describe('employeeOptions: the Employee picker', () => {
  const primary = [{ id: '12', name: 'Ritu Shah' }, { id: '15', name: 'Arjun Mehta' }]
  const fallback = [{ id: '15', name: 'Arjun M.' }, { id: '20', name: 'Neha Rao' }]

  it('puts All employees first, then the main list, then what only the fallback knew', () => {
    assert.deepEqual(employeeOptions(primary, fallback, '', []), [
      { value: '', label: 'All employees' },
      { value: '12', label: 'Ritu Shah' },
      { value: '15', label: 'Arjun Mehta' },
      { value: '20', label: 'Neha Rao' },
    ])
  })

  it('lists a person once, under the name of the main list', () => {
    const options = employeeOptions(primary, fallback, '', [])
    assert.equal(options.filter((o) => o.value === '15').length, 1)
    assert.equal(options.find((o) => o.value === '15')?.label, 'Arjun Mehta')
  })

  it('keeps a selected id that is in neither list, named from a row on the page', () => {
    const options = employeeOptions(primary, fallback, '77', [waiting('1', { assignee_id: '77', assignee: 'Deactivated Dev' })])
    assert.equal(options[0].value, '')
    assert.deepEqual(options.find((o) => o.value === '77'), { value: '77', label: 'Deactivated Dev' })
  })

  it('names a selected id nobody can name Employee #id', () => {
    assert.deepEqual(employeeOptions(primary, fallback, '77', []).find((o) => o.value === '77'), { value: '77', label: 'Employee #77' })
    assert.deepEqual(employeeOptions(primary, fallback, '77', [waiting('1', { assignee_id: '77', assignee: '' })]).find((o) => o.value === '77'), { value: '77', label: 'Employee #77' })
    assert.deepEqual(employeeOptions(primary, fallback, '77', [waiting('1', { assignee_id: '5', assignee: 'Someone Else' })]).find((o) => o.value === '77'), { value: '77', label: 'Employee #77' })
  })

  it('adds nothing for a selected id that is already listed, and nothing when none is selected', () => {
    assert.equal(employeeOptions(primary, fallback, '12', []).length, 4)
    assert.equal(employeeOptions(primary, fallback, '', []).length, 4)
  })

  it('works with no lists at all', () => {
    assert.deepEqual(employeeOptions([], [], '', []), [{ value: '', label: 'All employees' }])
    assert.deepEqual(employeeOptions([], [], '9', []), [{ value: '', label: 'All employees' }, { value: '9', label: 'Employee #9' }])
  })

  it('skips an entry with no id and names an entry with no name', () => {
    const options = employeeOptions([{ id: '', name: 'Ghost' }, { id: '3', name: '' }], [], '', [])
    assert.deepEqual(options, [{ value: '', label: 'All employees' }, { value: '3', label: 'Employee #3' }])
  })
})

describe('departmentOptions: the Department picker', () => {
  const primary = [{ id: '4', name: 'Finance' }, { id: '5', name: 'Sales' }, { id: '4', name: 'Finance again' }]

  it('puts All departments first, then the list once', () => {
    assert.deepEqual(departmentOptions(primary, '', []), [
      { value: '', label: 'All departments' },
      { value: '4', label: 'Finance' },
      { value: '5', label: 'Sales' },
    ])
  })

  it('keeps a selected id that is not listed, named from a row, else Department #id', () => {
    const named = departmentOptions(primary, '9', [waiting('1', { department_id: '9', department: 'Legal' })])
    assert.deepEqual(named.find((o) => o.value === '9'), { value: '9', label: 'Legal' })
    assert.deepEqual(departmentOptions(primary, '9', []).find((o) => o.value === '9'), { value: '9', label: 'Department #9' })
    assert.deepEqual(departmentOptions(primary, '9', [waiting('1', { department_id: '9', department: '' })]).find((o) => o.value === '9'), { value: '9', label: 'Department #9' })
  })

  it('works with no list', () => {
    assert.deepEqual(departmentOptions([], '', []), [{ value: '', label: 'All departments' }])
  })
})

describe('describeApprovalFilters: the filters in words', () => {
  it('says nothing when nothing is filtered, and ignores the sub-tab and the page', () => {
    assert.deepEqual(describeApprovalFilters(f(), '', ''), [])
    assert.deepEqual(describeApprovalFilters(f({ view: 'sent_back', page: 3 }), '', ''), [])
  })

  it('names the department, then the employee, then the search', () => {
    assert.deepEqual(describeApprovalFilters(f({ department: '4', employee: '12', q: 'invoice' }), 'Ritu Shah', 'Finance'), ['Finance', 'Ritu Shah', 'matching “invoice”'])
    assert.deepEqual(describeApprovalFilters(f({ employee: '12' }), 'Ritu Shah', ''), ['Ritu Shah'])
    assert.deepEqual(describeApprovalFilters(f({ department: '4' }), '', 'Finance'), ['Finance'])
  })

  it('falls back to the id when the caller has no name, and trims the search', () => {
    assert.deepEqual(describeApprovalFilters(f({ employee: '12', department: '4' }), '', ''), ['Department #4', 'Employee #12'])
    assert.deepEqual(describeApprovalFilters(f({ q: '  x  ' }), '', ''), ['matching “x”'])
    assert.deepEqual(describeApprovalFilters(f({ q: '   ' }), '', ''), [])
  })
})

describe('approvalsSummaryLine: the sentence above the tabs', () => {
  it('says how many are waiting, and how many were sent back', () => {
    assert.equal(approvalsSummaryLine(counts(12, 340, 3), ''), '12 tasks are waiting for approval. 3 were sent back.')
  })

  it('agrees with a count of one', () => {
    assert.equal(approvalsSummaryLine(counts(1, 340, 1), ''), '1 task is waiting for approval. 1 was sent back.')
    assert.equal(approvalsSummaryLine(counts(1, 0, 3), ''), '1 task is waiting for approval. 3 were sent back.')
    assert.equal(approvalsSummaryLine(counts(2, 0, 1), ''), '2 tasks are waiting for approval. 1 was sent back.')
  })

  it('leaves the sent-back part out when none were sent back', () => {
    assert.equal(approvalsSummaryLine(counts(12, 340, 0), ''), '12 tasks are waiting for approval.')
    assert.equal(approvalsSummaryLine(counts(1, 0, 0), ''), '1 task is waiting for approval.')
  })

  it('says nothing is waiting when nothing is', () => {
    assert.equal(approvalsSummaryLine(counts(0, 340, 0), ''), 'Nothing is waiting for approval.')
    assert.equal(approvalsSummaryLine(counts(0, 0, 0), ''), 'Nothing is waiting for approval.')
  })

  it('still says what was sent back when nothing is waiting', () => {
    assert.equal(approvalsSummaryLine(counts(0, 340, 3), ''), 'Nothing is waiting for approval. 3 were sent back.')
  })

  it('names the filters after the first sentence', () => {
    assert.equal(approvalsSummaryLine(counts(12, 340, 3), 'Finance, Ritu Shah'), '12 tasks are waiting for approval for Finance, Ritu Shah. 3 were sent back.')
    assert.equal(approvalsSummaryLine(counts(1, 0, 0), 'Finance'), '1 task is waiting for approval for Finance.')
    assert.equal(approvalsSummaryLine(counts(0, 0, 0), 'Finance, Ritu Shah'), 'Nothing is waiting for approval for Finance, Ritu Shah.')
  })

  it('ignores a filter text of spaces', () => {
    assert.equal(approvalsSummaryLine(counts(2, 0, 0), '   '), '2 tasks are waiting for approval.')
  })

  it('reads a search on its own as "matching", never "for matching"', () => {
    assert.equal(approvalsSummaryLine(counts(32, 2, 5), 'matching “ZZ-AP”'), '32 tasks are waiting for approval matching “ZZ-AP”. 5 were sent back.')
    assert.equal(approvalsSummaryLine(counts(3, 0, 0), 'Finance, matching “ZZ-AP”'), '3 tasks are waiting for approval for Finance, matching “ZZ-AP”.')
    assert.equal(withFilters('No tasks sent back', 'matching “x”'), 'No tasks sent back matching “x”')
    assert.equal(withFilters('No tasks sent back', 'Finance'), 'No tasks sent back for Finance')
    assert.equal(withFilters('No tasks sent back', ''), 'No tasks sent back')
  })
})
