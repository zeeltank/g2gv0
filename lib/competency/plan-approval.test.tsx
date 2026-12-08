import assert from 'node:assert/strict'
import { afterEach, describe, it } from 'node:test'
import { disposeAll, kit } from '../scaffolds/dom-test-kit'
import type { DevelopmentPlan, DevelopmentPlanPayload } from '../../services/competency/development-career'
import {
  REASON_MAX,
  TICK_NOT_YOURS,
  TICK_REJECTED,
  TICK_WAITING,
  approvalChip,
  approvalState,
  approverChoices,
  approverForSave,
  decisionButtons,
  decisionPayload,
  reasonProblem,
  tickRule,
  type PlanApprovalFacts,
  type PlanViewer,
} from './plan-approval'

/**
 * A plan has a real approval step, and the person ticks their own actions (PL2a; owner decision DEC20), from the screen's side.
 *
 * The screen used to call the approver "Plan Owner", say nothing about whether a plan had been decided, and offer the actions' checkboxes to everybody (the server refused all but
 * managers). What must never go wrong: a button drawn for somebody the server would refuse, or a refusal that vanishes without a word. The rules are pure (lib/competency/plan-approval.ts,
 * a mirror of App\Support\Competency\PlanApproval); the rendered cases prove the real components obey them with the SHAPE OF EMPLOYEE 63'S PLAN on dev tenant 6 (plan for 63, Scholar
 * Clone (28, administrator) named as the approver, waiting; employee 42 is a colleague).
 */

afterEach(disposeAll)

const EMPLOYEE_63: PlanViewer = { id: 63, role: 'employee' }
const ADMIN_28: PlanViewer = { id: 28, role: 'administrator' }
const COLLEAGUE_42: PlanViewer = { id: 42, role: 'employee' }
const MANAGER: PlanViewer = { id: 77, role: 'reporting_manager' }
const HR: PlanViewer = { id: 78, role: 'hr_manager' }

/** Employee 63's plan, waiting for Scholar Clone. */
const waiting = (over: Partial<PlanApprovalFacts> = {}): PlanApprovalFacts => ({
  user_id: 63,
  approver_id: 28,
  owner_name: 'Scholar Clone',
  approval_status: 'pending_approval',
  decision: null,
  ...over,
})

describe('the words on the approval chip', () => {
  it('says each state in the owner\'s words', () => {
    assert.deepEqual(approvalChip(waiting({ approver_id: null, owner_name: null, approval_status: null })), { tone: 'default', label: 'No approver named' })
    assert.deepEqual(approvalChip(waiting()), { tone: 'pending', label: 'Waiting for Scholar Clone' })
    assert.deepEqual(
      approvalChip(waiting({ approval_status: 'approved', decision: { by_id: 28, by_name: 'Scholar Clone', at: '2026-12-07 10:00:00', at_label: '07 Dec 2026', reason: null } })),
      { tone: 'success', label: 'Approved by Scholar Clone on 07 Dec 2026' },
    )
    assert.deepEqual(
      approvalChip(waiting({ approval_status: 'rejected', decision: { by_id: 28, by_name: 'Scholar Clone', at: null, at_label: null, reason: 'Too broad.' } })),
      { tone: 'error', label: 'Rejected: Too broad.' },
    )
  })

  it('never invents who or when: a decision the server could not name still reads, and an unknown word is shown readable', () => {
    assert.equal(approvalChip(waiting({ approval_status: 'approved', decision: null })).label, 'Approved')
    assert.equal(approvalChip(waiting({ approval_status: 'rejected', decision: null })).label, 'Rejected')
    assert.equal(approvalChip(waiting({ owner_name: null })).label, 'Waiting for the approver')
    assert.equal(approvalChip(waiting({ approval_status: 'on_hold_review' })).label, 'Approval: on hold review')
    assert.equal(approvalState('all'), 'none')
    assert.equal(approvalState('  '), 'none')
    assert.equal(approvalState('on_hold_review'), 'unknown')
  })
})

describe('who is offered Approve and Reject (a mirror of the server rule)', () => {
  it('offers both to the named approver who is a plain employee and to HR, and nothing to the person, a colleague or a manager who does not approve it', () => {
    const both = { approve: true, reject: true }
    const none = { approve: false, reject: false }
    assert.deepEqual(decisionButtons(waiting(), ADMIN_28), both, 'the named approver, who is also an administrator')
    assert.deepEqual(decisionButtons(waiting({ approver_id: 55 }), { id: 55, role: 'employee' }), both, 'a plain employee who is the named approver')
    assert.deepEqual(decisionButtons(waiting(), HR), both, 'HR decides any plan')
    assert.deepEqual(decisionButtons(waiting(), EMPLOYEE_63), none, 'the plan\'s own person never decides it')
    assert.deepEqual(decisionButtons(waiting(), COLLEAGUE_42), none)
    assert.deepEqual(decisionButtons(waiting(), MANAGER), none, 'a manager who is not the approver')
    assert.deepEqual(decisionButtons(waiting(), { id: null, role: null }), none, 'an unknown viewer')
  })

  it('refuses a person who is named their own approver (8 of the 25 waiting plans on live) unless they are HR', () => {
    const own = waiting({ user_id: 63, approver_id: 63, owner_name: 'Milan Baldaniya' })
    assert.deepEqual(decisionButtons(own, EMPLOYEE_63), { approve: false, reject: false })
    assert.deepEqual(decisionButtons(own, HR), { approve: true, reject: true })
  })

  it('offers only the other word once a plan is decided, and nothing when no approver was ever named', () => {
    assert.deepEqual(decisionButtons(waiting({ approval_status: 'approved' }), ADMIN_28), { approve: false, reject: true })
    assert.deepEqual(decisionButtons(waiting({ approval_status: 'rejected' }), ADMIN_28), { approve: true, reject: false })
    assert.deepEqual(decisionButtons(waiting({ approval_status: null, approver_id: null }), HR), { approve: false, reject: false })
  })
})

describe('who may tick an action, and the one sentence when nobody may', () => {
  it('lets a people-manager change everything in every state, as before', () => {
    for (const viewer of [MANAGER, HR, ADMIN_28, { id: 9, role: 'department_head' as const }]) {
      for (const status of ['pending_approval', 'approved', 'rejected', null]) {
        assert.deepEqual(tickRule(waiting({ approval_status: status }), viewer), { mode: 'manager', allowed: true, reason: null })
      }
    }
  })

  it('lets the plan\'s own person tick only while the plan is approved or has no approver', () => {
    assert.deepEqual(tickRule(waiting({ approval_status: 'approved' }), EMPLOYEE_63), { mode: 'own', allowed: true, reason: null })
    assert.deepEqual(tickRule(waiting({ approval_status: null, approver_id: null }), EMPLOYEE_63), { mode: 'own', allowed: true, reason: null })
    assert.deepEqual(tickRule(waiting(), EMPLOYEE_63), { mode: 'own', allowed: false, reason: TICK_WAITING })
    assert.deepEqual(tickRule(waiting({ approval_status: 'rejected' }), EMPLOYEE_63), { mode: 'own', allowed: false, reason: TICK_REJECTED })
    assert.equal(TICK_WAITING, 'This plan is waiting for approval.', 'the server\'s own sentence')
    assert.equal(TICK_REJECTED, 'This plan was not approved.', 'the server\'s own sentence')
  })

  it('lets nobody else change anything, the named approver included when they are a plain employee', () => {
    assert.deepEqual(tickRule(waiting({ approval_status: 'approved' }), COLLEAGUE_42), { mode: 'none', allowed: false, reason: TICK_NOT_YOURS })
    assert.deepEqual(tickRule(waiting({ approval_status: 'approved', approver_id: 55 }), { id: 55, role: 'employee' }).mode, 'none')
    assert.equal(tickRule(waiting(), { id: null, role: null }).mode, 'none')
  })
})

describe('the reason for a rejection, and the approver picker', () => {
  it('needs a reason, at most 500 characters, and sends it trimmed - and none for an approval without one', () => {
    assert.equal(reasonProblem(''), 'Say why you are rejecting this plan.')
    assert.equal(reasonProblem('   '), 'Say why you are rejecting this plan.')
    assert.equal(reasonProblem('a'.repeat(REASON_MAX)), null, 'exactly 500 is allowed')
    assert.equal(reasonProblem('a'.repeat(REASON_MAX + 1)), 'The reason can be at most 500 characters.')
    assert.deepEqual(decisionPayload('reject', '  Too broad.  '), { decision: 'reject', reason: 'Too broad.' })
    assert.deepEqual(decisionPayload('approve', ''), { decision: 'approve' })
  })

  it('offers everybody as the approver - not only people who already approve a plan - and keeps a current approver the list did not carry', () => {
    const options = approverChoices(
      [{ id: 28, name: 'Scholar Clone' }, { id: 42, name: 'Rajesh Rafaliya' }],
      [{ value: '28', label: 'Scholar Clone' }, { value: '900', label: 'Beyond The List' }],
    )
    assert.deepEqual(options.map((o) => o.label), ['No approver named', 'Scholar Clone', 'Rajesh Rafaliya', 'Beyond The List'])
    assert.deepEqual(options.map((o) => o.value), ['', '28', '42', '900'])
    assert.deepEqual(approverChoices([], []).map((o) => o.label), ['No approver named'], 'nobody listed: the picker still opens and says so')
  })

  it('says nothing about the approver unless it was chosen, and clears it only on purpose', () => {
    assert.deepEqual(approverForSave(null, ''), {}, 'a new plan with no approver')
    assert.deepEqual(approverForSave(null, '28'), { approver_id: '28' })
    assert.deepEqual(approverForSave({ approver_id: null }, ''), {}, 'an untouched save of a plan that never had one')
    assert.deepEqual(approverForSave({ approver_id: 28 }, '28'), { approver_id: '28' }, 'the same person re-sent: the server treats it as no change')
    assert.deepEqual(approverForSave({ approver_id: 28 }, ''), { approver_id: '' }, 'cleared on purpose')
  })
})

/* -------------------------------------------------------------------- *
 * Rendered: the approval block, the status control and the plan form
 * -------------------------------------------------------------------- */

const wait = async (k: Awaited<ReturnType<typeof kit>>, ms = 10) => k.tick(ms)

async function mountBlock(plan: PlanApprovalFacts, viewer: PlanViewer, result = { ok: true, message: 'saved' }) {
  const k = await kit()
  const { PlanApprovalBlock } = await import('../../components/domain/competency/plan-approval-block')
  const sent: Array<{ decision: string; reason?: string }> = []
  await k.render(
    k.h(PlanApprovalBlock, {
      plan,
      viewer,
      saving: false,
      onDecide: async (payload: { decision: 'approve' | 'reject'; reason?: string }) => {
        sent.push(payload)
        return result
      },
    }),
  )
  await wait(k)

  const typeReason = async (text: string) => {
    const el = k.one('textarea') as HTMLTextAreaElement | null
    assert.ok(el, 'the reason box exists')
    const set = Object.getOwnPropertyDescriptor(k.w.HTMLTextAreaElement.prototype, 'value')!.set!
    await k.act(async () => { set.call(el, text); el.dispatchEvent(new k.w.Event('input', { bubbles: true })) })
    await wait(k, 5)
  }
  const press = async (text: string) => {
    const button = k.withText(text)
    assert.ok(button, `the "${text}" button exists`)
    await k.click(button)
    await wait(k)
  }
  const text = () => k.bodyText().toLowerCase()

  return { k, sent, typeReason, press, text }
}

describe('the approval block, as employee 63 and as the administrator who approves the plan', () => {
  it('shows employee 63 who the plan waits for and no decision button at all', async () => {
    const { k, text } = await mountBlock(waiting(), EMPLOYEE_63)

    assert.ok(text().includes('approval'), 'the block is there')
    assert.ok(text().includes('waiting for scholar clone'))
    assert.equal(k.withText('Approve'), null, 'the person never sees Approve on their own plan')
    assert.equal(k.withText('Reject'), null)
  })

  it('shows the administrator both buttons; Approve sends the decision with no reason', async () => {
    const { sent, press, k } = await mountBlock(waiting(), ADMIN_28)

    assert.ok(k.withText('Approve') && k.withText('Reject'))
    await press('Approve')

    assert.deepEqual(sent, [{ decision: 'approve' }])
  })

  it('will not send a rejection without a reason, says so, and then sends it trimmed once there is one', async () => {
    const { sent, press, typeReason, text, k } = await mountBlock(waiting(), ADMIN_28)

    await press('Reject')
    await press('Reject plan')
    assert.deepEqual(sent, [], 'nothing was sent without a reason')
    assert.ok(text().includes('say why you are rejecting this plan'), 'the screen says why it did nothing')

    await typeReason('  Narrow it to one competency.  ')
    await press('Reject plan')
    assert.deepEqual(sent, [{ decision: 'reject', reason: 'Narrow it to one competency.' }])
    assert.equal(k.one('textarea'), null, 'the dialog closes once the server accepted it')
  })

  it('shows the server\'s own sentence when it refuses, instead of closing in silence', async () => {
    const { press, typeReason, text, k } = await mountBlock(waiting(), ADMIN_28, { ok: false, message: 'This plan is already rejected.' })

    await press('Reject')
    await typeReason('No.')
    await press('Reject plan')

    assert.ok(text().includes('this plan is already rejected.'))
    assert.ok(k.one('textarea'), 'the dialog stays open so the person can read it')
  })

  it('shows an approved plan with who and when, offers only Reject, and a rejected plan with its reason, offers only Approve', async () => {
    const approved = await mountBlock(
      waiting({ approval_status: 'approved', decision: { by_id: 28, by_name: 'Scholar Clone', at: null, at_label: '07 Dec 2026', reason: null } }),
      ADMIN_28,
    )
    assert.ok(approved.text().includes('approved by scholar clone on 07 dec 2026'))
    assert.equal(approved.k.withText('Approve'), null)
    assert.ok(approved.k.withText('Reject'))
    await disposeAll()

    const rejected = await mountBlock(
      waiting({ approval_status: 'rejected', decision: { by_id: 28, by_name: 'Scholar Clone', at: null, at_label: null, reason: 'Too broad.' } }),
      ADMIN_28,
    )
    assert.ok(rejected.text().includes('rejected: too broad.'))
    assert.ok(rejected.k.withText('Approve'))
    assert.equal(rejected.k.withText('Reject'), null)
  })

  it('draws a plan with no approver as "No approver named" with no buttons even for HR', async () => {
    const { k, text } = await mountBlock(waiting({ approver_id: null, owner_name: null, approval_status: null }), HR)

    assert.ok(text().includes('no approver named'))
    assert.equal(k.withText('Approve'), null)
    assert.equal(k.withText('Reject'), null)
  })
})

async function mountStatus(rule: ReturnType<typeof tickRule>, status = 'pending') {
  const k = await kit()
  const { PlanActionStatus } = await import('../../components/domain/competency/plan-approval-block')
  const sent: string[] = []
  await k.render(k.h(PlanActionStatus, { title: 'Secure coding standards workshop', status, rule, saving: false, onChange: (next: string) => sent.push(next) }))
  await wait(k)
  return { k, sent }
}

describe('the status control of one action (employee 63\'s first action: "Secure coding standards workshop", pending)', () => {
  it('lets the person choose a status when the server would allow it, and says which action it is for', async () => {
    const { k, sent } = await mountStatus(tickRule(waiting({ approval_status: 'approved' }), EMPLOYEE_63))

    const trigger = k.one('button[role="combobox"][aria-label="Status of Secure coding standards workshop"]') as HTMLButtonElement | null
    assert.ok(trigger, 'the control is named for its action')
    assert.equal(trigger.disabled, false)
    await k.click(trigger)
    await wait(k)
    const option = k.all('[role="option"]').find((el) => (el.textContent ?? '').trim() === 'Completed')
    assert.ok(option, 'Completed is offered')
    await k.act(async () => { option.dispatchEvent(new k.w.Event('pointerdown', { bubbles: true, cancelable: true })) })
    await wait(k)

    assert.deepEqual(sent, ['completed'])
  })

  it('is disabled, and carries the sentence, while the plan waits for approval', async () => {
    const rule = tickRule(waiting(), EMPLOYEE_63)
    const { k } = await mountStatus(rule)

    const trigger = k.one('button[role="combobox"][aria-label="Status of Secure coding standards workshop"]') as HTMLButtonElement | null
    assert.ok(trigger)
    assert.equal(trigger.disabled, true)
    assert.equal(k.one('[title]')?.getAttribute('title'), 'This plan is waiting for approval.')
  })
})

const EMPLOYEES = [
  { id: 28, name: 'Scholar Clone', initials: 'SC', employee_no: null, jobrole: null, jobrole_id: null, department_id: null },
  { id: 63, name: 'Milan Baldaniya', initials: 'MB', employee_no: null, jobrole: 'Full Stack Developer', jobrole_id: 4342, department_id: null },
]

const planRow = (over: Partial<DevelopmentPlan> = {}): DevelopmentPlan => ({
  id: 2247,
  title: 'Close the Secure Software Engineering gap',
  user_id: 63,
  employee_name: 'Milan Baldaniya',
  employee_initials: 'MB',
  employee_no: null,
  jobrole: 'Full Stack Developer',
  department_id: null,
  department: null,
  status: 'active',
  status_label: 'In Progress',
  progress: 0,
  start_date: null,
  due_date: null,
  start_date_label: null,
  due_date_label: null,
  approver_id: 28,
  owner_name: 'Scholar Clone',
  owner_initials: 'SC',
  approval_status: 'pending_approval',
  competency_id: null,
  framework_id: null,
  career_path_id: null,
  completed_at: null,
  ...over,
})

async function mountForm(initial: DevelopmentPlan | null, owners: { value: string; label: string }[] = []) {
  const k = await kit()
  const { PlanForm } = await import('../../components/domain/competency/cm-development-career')
  const { Dialog, DialogContent } = await import('../../components/ui/dialog')
  const sent: DevelopmentPlanPayload[] = []
  const form = k.h(PlanForm, {
    initial,
    employees: EMPLOYEES,
    owners,
    departments: [],
    careerPaths: [],
    saving: false,
    onSubmit: async (payload: DevelopmentPlanPayload) => { sent.push(payload); return { ok: true, message: 'saved' } },
    onCancel: () => {},
    onSaved: () => {},
  })
  await k.render(k.h(Dialog, { open: true }, k.h(DialogContent, null, form)))
  await wait(k)

  const choose = async (label: string, optionText: string) => {
    const button = k.one(`button[role="combobox"][aria-label="${label}"]`)
    assert.ok(button, `the picker "${label}" exists`)
    await k.click(button)
    await wait(k)
    const option = k.all('[role="option"]').find((el) => (el.textContent ?? '').trim().startsWith(optionText))
    assert.ok(option, `the option "${optionText}" is offered`)
    await k.act(async () => { option.dispatchEvent(new k.w.Event('pointerdown', { bubbles: true, cancelable: true })) })
    await wait(k)
  }
  const save = async () => {
    const button = k.withText('Save changes')
    assert.ok(button)
    await k.click(button)
    await wait(k)
  }
  return { k, sent, choose, save }
}

describe('the plan form\'s Approver picker', () => {
  it('is called Approver (not Plan Owner), offers people even when nobody approves a plan yet, and a save of an untouched plan sends the same approver', async () => {
    const { k, sent, save } = await mountForm(planRow(), [])

    const picker = k.one('button[role="combobox"][aria-label="Approver"]')
    assert.ok(picker, 'the picker is called Approver')
    assert.equal((picker.textContent ?? '').trim(), 'Scholar Clone', 'the current approver is shown although the "owners" list is empty')
    assert.equal(k.bodyText().toLowerCase().includes('plan owner'), false, 'the old name is gone')

    await save()
    assert.equal(sent.length, 1)
    assert.equal(sent[0].approver_id, '28', 'the same person, re-sent: the server treats it as no change')
    assert.equal('approval_status' in sent[0], false, 'the form never sends the approval word')
  })

  it('names a different approver when one is chosen and clears it with an empty string only when "No approver named" is chosen on purpose', async () => {
    const moved = await mountForm(planRow())
    await moved.choose('Approver', 'Milan Baldaniya')
    await moved.save()
    assert.equal(moved.sent[0].approver_id, '63')
    await disposeAll()

    const cleared = await mountForm(planRow())
    await cleared.choose('Approver', 'No approver named')
    await cleared.save()
    assert.equal(cleared.sent[0].approver_id, '', 'cleared on purpose, so the server removes it')
    await disposeAll()

    // a plan that never had an approver: an untouched save says nothing about it
    const never = await mountForm(planRow({ approver_id: null, owner_name: null, approval_status: null }))
    await never.save()
    assert.equal('approver_id' in never.sent[0], false)
  })
})
