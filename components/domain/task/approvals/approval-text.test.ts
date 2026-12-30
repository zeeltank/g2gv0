import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { bulkNotice, contextLine, decisionAnnouncement, rowStatus, signedLine, waitingFor } from './approval-text'

const chain = (step: number | null, of: number | null, name: string | null = null, role: string | null = null) => ({ pending: true, step_name: name, approver_role: role, step, of })

describe('rowStatus', () => {
  it('lets a decision made here win over the sub-tab', () => {
    assert.equal(rowStatus('pending', 'approved'), 'approved')
    assert.equal(rowStatus('pending', 'sent_back'), 'sent_back')
    assert.equal(rowStatus('pending', 'step'), 'awaiting')
  })
  it('otherwise follows the sub-tab the row is listed under', () => {
    assert.equal(rowStatus('pending', null), 'awaiting')
    assert.equal(rowStatus('approved', null), 'approved')
    assert.equal(rowStatus('sent_back', null), 'sent_back')
  })
})

describe('signedLine', () => {
  it('names who signed and when', () => {
    assert.equal(signedLine({ approved_by_name: 'Ritu Shah' }, null, '8 Dec'), 'Approved by Ritu Shah, 8 Dec')
  })
  it('degrades without inventing a name or a date', () => {
    assert.equal(signedLine({ approved_by_name: 'Ritu Shah' }, null, ''), 'Approved by Ritu Shah')
    assert.equal(signedLine({ approved_by_name: null }, null, '8 Dec'), 'Approved 8 Dec')
    assert.equal(signedLine({}, null, ''), 'Approved')
  })
  it('tells an approval by the agent from one by the person', () => {
    assert.equal(signedLine({ approved_by_name: 'Ritu Shah', approve_remarks: 'AI agent: the note shows the work' }, null, '8 Dec'), 'Approved by AI agent for Ritu Shah, 8 Dec')
  })
  it('says "you, just now" for a row signed on this screen', () => {
    assert.equal(signedLine({ approved_by_name: 'Ritu Shah' }, 'approved', '9 Dec'), 'Approved by you, just now')
  })
})

describe('contextLine', () => {
  it('shows the reason of a sent-back task in quotes, or says none was recorded', () => {
    assert.deepEqual(contextLine({ approve_status: 'rejected', approve_remarks: ' Numbers do not add up ', approval: null }, 'sent_back', null), { kind: 'reason', text: '“Numbers do not add up”' })
    assert.deepEqual(contextLine({ approve_status: 'rejected', approve_remarks: null, approval: null }, 'sent_back', null), { kind: 'no_reason', text: 'Sent back before a reason was recorded.' })
  })
  it('marks a task that was sent back and finished again, with the old reason', () => {
    assert.equal(contextLine({ approve_status: 'rejected', approve_remarks: 'Add the invoice', approval: null }, 'pending', null)?.text, 'Resubmitted after rework. Earlier reason: “Add the invoice”')
    assert.equal(contextLine({ approve_status: 'rejected', approve_remarks: null, approval: null }, 'pending', null)?.text, 'Resubmitted after rework.')
  })
  it('names the step of a chain, and what a recorded step now waits for', () => {
    assert.equal(contextLine({ approve_status: 'pending', approve_remarks: null, approval: chain(2, 3, 'Finance head') }, 'pending', null)?.text, 'Step 2 of 3 · Finance head')
    assert.equal(contextLine({ approve_status: 'pending', approve_remarks: null, approval: chain(2, 3, 'Finance head') }, 'pending', 'step')?.text, 'Step 1 of 3 recorded. Now waiting for Finance head.')
    assert.equal(contextLine({ approve_status: 'pending', approve_remarks: null, approval: chain(null, null) }, 'pending', 'step')?.text, 'Your step is recorded. Now waiting for the next approver.')
  })
  it('has nothing to say about a plain awaiting row or an approved one', () => {
    assert.equal(contextLine({ approve_status: 'pending', approve_remarks: null, approval: null }, 'pending', null), null)
    assert.equal(contextLine({ approve_status: 'approved', approve_remarks: null, approval: null }, 'approved', null), null)
    assert.equal(contextLine({ approve_status: 'approved', approve_remarks: null, approval: null }, 'pending', 'approved'), null)
  })
})

describe('waitingFor', () => {
  it('prefers the step name, then the role, then a plain phrase', () => {
    assert.equal(waitingFor({ approval: chain(1, 2, 'Finance head', 'finance') }), 'Finance head')
    assert.equal(waitingFor({ approval: chain(1, 2, null, 'finance') }), 'finance')
    assert.equal(waitingFor({ approval: null }), 'the next approver')
  })
})

describe('bulkNotice', () => {
  it('counts each kind of answer with singular and plural agreeing', () => {
    assert.equal(bulkNotice({ approved: ['1', '2', '3'], steps: [], already: [], failed: [] }), 'Approved 3 tasks.')
    assert.equal(bulkNotice({ approved: ['1'], steps: ['2'], already: ['3', '4'], failed: [{}] }),
      'Approved 1 task. 1 task recorded as one step of a longer approval and still waits for the next approver. 2 tasks were already approved. 1 task could not be approved.')
  })
  it('says so when nothing happened', () => {
    assert.equal(bulkNotice({ approved: [], steps: [], already: [], failed: [] }), 'Nothing was approved.')
  })
})

describe('decisionAnnouncement', () => {
  it('says what was decided and how many still wait', () => {
    assert.equal(decisionAnnouncement('approved', 'Close the books', 11), 'Approved: Close the books. 11 waiting.')
    assert.equal(decisionAnnouncement('sent_back', 'Close the books', null), 'Sent back: Close the books.')
    assert.equal(decisionAnnouncement('already', 'Close the books', 0), 'Already approved: Close the books. 0 waiting.')
    assert.match(decisionAnnouncement('step', 'Close the books', 5), /^Step recorded for Close the books\./)
  })
})
