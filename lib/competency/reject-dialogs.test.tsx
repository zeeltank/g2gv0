import assert from 'node:assert/strict'
import { afterEach, describe, it } from 'node:test'
import { disposeAll, kit } from '../scaffolds/dom-test-kit'
import type { PlanApprovalFacts, PlanViewer } from './plan-approval'

/**
 * REJECT ALREADY ASKS, AND THE QUESTION IS SAFE (UI-1, 7 Dec 2026; owner decision 6).
 *
 * Rejecting a plan and rejecting a credential each open a dialog that names what will happen, asks for the reason and has a Cancel. What these cases pin down is the part the owner asked for
 * in every confirmation: the destructive button is not the default focus, Cancel sends nothing, and a rejection without a reason sends nothing either.
 */

afterEach(disposeAll)

const PLAN: PlanApprovalFacts = { user_id: 63, approver_id: 28, owner_name: 'Scholar Clone', approval_status: 'pending_approval', decision: null }
const ADMIN: PlanViewer = { id: 28, role: 'administrator' }

describe('rejecting a plan', () => {
  it('opens a dialog that names the plan decision, keeps the focus off the destructive button, and Cancel sends nothing', async () => {
    const k = await kit()
    const { PlanApprovalBlock } = await import('../../components/domain/competency/plan-approval-block')
    const sent: unknown[] = []
    await k.render(k.h(PlanApprovalBlock, { plan: PLAN, viewer: ADMIN, saving: false, onDecide: async (payload: unknown) => { sent.push(payload); return { ok: true, message: 'saved' } } }))

    await k.click(k.withText('Reject')!)
    await k.tick(40)
    assert.match(k.one('[role="dialog"]')?.textContent ?? '', /Reject this plan/)
    assert.notEqual((k.w.document.activeElement as HTMLElement | null)?.textContent?.trim(), 'Reject plan', 'the destructive button does not hold the focus')

    await k.click(k.withText('Reject plan')!)
    await k.tick(20)
    assert.deepEqual(sent, [], 'a rejection without a reason sends nothing')
    await k.click(k.withText('Cancel')!)
    await k.tick(40)
    assert.deepEqual(sent, [], 'Cancel sends nothing')
    assert.equal(k.one('[role="dialog"]'), null, 'and the dialog closes')
  })
})

describe('rejecting a credential', () => {
  it('asks why, keeps the focus off the destructive button, and sends nothing on Cancel or without a reason', async () => {
    const k = await kit()
    const { CredentialRejectDialog } = await import('../../components/domain/competency/credential-reject-dialog')
    const sent: string[] = []
    const closed: boolean[] = []
    await k.render(k.h(CredentialRejectDialog, {
      open: true,
      onOpenChange: (open: boolean) => closed.push(open),
      count: 1,
      saving: false,
      onSubmit: async (reason: string) => { sent.push(reason); return { ok: true, message: 'saved' } },
    }))
    await k.tick(40)
    assert.match(k.one('[role="dialog"]')?.textContent ?? '', /Reject this credential/)
    assert.notEqual((k.w.document.activeElement as HTMLElement | null)?.textContent?.trim(), 'Reject', 'the destructive button does not hold the focus')

    await k.click(k.withText('Reject', '[role="dialog"] button')!)
    await k.tick(20)
    assert.deepEqual(sent, [], 'a rejection without a reason sends nothing')
    assert.match(k.bodyText(), /Say why, so the person can fix it\./)

    await k.click(k.withText('Cancel')!)
    await k.tick(20)
    assert.deepEqual(sent, [], 'Cancel sends nothing')
    assert.deepEqual(closed, [false], 'Cancel closes the dialog')
  })
})
