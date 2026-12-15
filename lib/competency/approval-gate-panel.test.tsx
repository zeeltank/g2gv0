import assert from 'node:assert/strict'
import { afterEach, describe, it } from 'node:test'
import { disposeAll, kit } from '../scaffolds/dom-test-kit'

/**
 * The approval switches in the Approvals tab, and the reject dialog that now asks for a reason (FO10, DEC6 = A, 5 Dec 2026).
 *
 * Both are props-only views, so the REAL components are rendered with the shapes the back end sends (`GET /competency/approvals/settings`, `GET .../approve-existing`). What is pinned:
 *  - the two switches show today's state (gate off, self-approval allowed), say in words what they do, and report WHICH switch moved and to what;
 *  - a person who may only read sees them disabled and is told who can change them - no button that would come back 403;
 *  - "Approve existing" shows how many competencies it would approve, asks before it does, names a few of them, and says what it leaves alone;
 *  - nothing waiting = no button, an honest sentence;
 *  - a rejection cannot be sent without a reason: the Send back button stays disabled for empty and whitespace-only text.
 */

afterEach(async () => {
  await disposeAll()
})

const OFF = { gate_on: false, self_approval_allowed: true }
const PREVIEW = {
  would_approve: 22,
  never_submitted: 19,
  waiting: 3,
  held_back_own: 0,
  left_alone: { rejected: 1, archived: 2 },
  sample: ['Stakeholder Management', 'Secure Software Engineering'],
}

async function mountPanel(overrides: Record<string, unknown> = {}) {
  const k = await kit()
  const { ApprovalGatePanel } = await import('../../components/domain/competency/audit/approval-gate-panel')
  const switches: Array<[string, boolean]> = []
  let approved = 0
  const props = {
    settings: OFF,
    canEdit: true,
    saving: false,
    preview: PREVIEW,
    message: null,
    error: null,
    onSetSwitch: (key: string, value: boolean) => switches.push([key, value]),
    onApproveExisting: () => { approved += 1 },
    ...overrides,
  }
  await k.render(k.h(ApprovalGatePanel, props))
  await k.tick(10)
  return { k, switches, approvedCount: () => approved }
}

describe('the approval switches panel', () => {
  it('shows both switches in today\'s state, says what they do, and reports which one moved', async () => {
    const { k, switches } = await mountPanel()

    const toggles = k.all('[role="switch"]') as HTMLInputElement[]
    assert.equal(toggles.length, 2)
    assert.equal(toggles[0].checked, false, 'the gate is off')
    assert.equal(toggles[1].checked, true, 'self-approval is allowed')
    const text = k.bodyText()
    assert.match(text, /Only approved competencies can be used/)
    assert.match(text, /People may approve what they submitted themselves/)
    assert.match(text, /Requirements already saved stay as they are/, 'it says what the gate does not touch')

    await k.click(toggles[0])
    await k.click(toggles[1])
    assert.deepEqual(switches, [['gate_on', true], ['self_approval_allowed', false]])
  })

  it('shows a person who may only read the switches disabled, says who can change them, and offers no Approve existing', async () => {
    const { k } = await mountPanel({ canEdit: false })

    const toggles = k.all('[role="switch"]') as HTMLInputElement[]
    assert.ok(toggles.every((t) => t.disabled), 'disabled, not hidden')
    assert.match(k.bodyText(), /Only an administrator or HR can change these/)
    assert.equal(k.all('button').find((b) => /Approve existing/.test(b.textContent ?? '')), undefined)
  })

  it('shows the count, asks before approving, names a few, and says what it leaves alone', async () => {
    const { k, approvedCount } = await mountPanel()

    assert.match(k.bodyText(), /22 competencies are not approved yet/)
    assert.match(k.bodyText(), /19 never submitted/)
    assert.match(k.bodyText(), /3 waiting for approval/)

    const open = k.all('button').find((b) => /Approve existing \(22\)/.test(b.textContent ?? ''))
    assert.ok(open, 'the button carries the number')
    await k.click(open)
    await k.tick(10)

    const dialog = k.bodyText()
    assert.match(dialog, /Approve 22 competencies\?/)
    assert.match(dialog, /Stakeholder Management/)
    assert.match(dialog, /Secure Software Engineering/)
    assert.match(dialog, /1 sent back and 2 archived are left alone/)
    assert.equal(approvedCount(), 0, 'opening the question approved nothing')

    const cancel = k.all('button').find((b) => (b.textContent ?? '').trim() === 'Cancel')
    assert.ok(cancel)
    await k.click(cancel)
    await k.tick(200)
    assert.equal(approvedCount(), 0, 'cancel approves nothing')

    await k.click(k.all('button').find((b) => /Approve existing \(22\)/.test(b.textContent ?? '')) as HTMLElement)
    await k.tick(10)
    const confirm = k.all('button').find((b) => (b.textContent ?? '').trim() === 'Approve 22')
    assert.ok(confirm, 'the confirm button repeats the number')
    await k.click(confirm)
    assert.equal(approvedCount(), 1)
  })

  it('says how many of your own submissions are held back, and says so honestly when nothing is waiting', async () => {
    const held = await mountPanel({ preview: { ...PREVIEW, would_approve: 3, never_submitted: 3, waiting: 0, held_back_own: 2 } })
    await held.k.click(held.k.all('button').find((b) => /Approve existing \(3\)/.test(b.textContent ?? '')) as HTMLElement)
    await held.k.tick(10)
    assert.match(held.k.bodyText(), /2 you submitted yourself are left for someone else to approve/)
    await disposeAll()

    const none = await mountPanel({ preview: { ...PREVIEW, would_approve: 0, never_submitted: 0, waiting: 0, sample: [] } })
    assert.match(none.k.bodyText(), /No competencies need approving/)
    assert.equal(none.k.all('button').find((b) => /Approve existing/.test(b.textContent ?? '')), undefined, 'no button for nothing')
  })

  it('shows the answer of the last action, good or bad, where the person is looking', async () => {
    const good = await mountPanel({ message: 'Approved 22 competencies.' })
    assert.match(good.k.bodyText(), /Approved 22 competencies\./)
    await disposeAll()

    const bad = await mountPanel({ error: 'The number changed from 22 to 24 since you looked. Check it again before approving.' })
    assert.match(bad.k.bodyText(), /The number changed from 22 to 24/)
  })
})

describe('the reject dialog', () => {
  async function mountDialog(note: string) {
    const k = await kit()
    const { ApprovalRejectDialog } = await import('../../components/domain/competency/audit/approval-reject-dialog')
    let confirmed = 0
    await k.render(k.h(ApprovalRejectDialog, {
      open: true,
      subjectName: 'Secure Software Engineering',
      note,
      saving: false,
      error: null,
      onNoteChange: () => undefined,
      onCancel: () => undefined,
      onConfirm: () => { confirmed += 1 },
    }))
    await k.tick(10)
    const reject = k.all('button').find((b) => (b.textContent ?? '').trim() === 'Send back') as HTMLButtonElement
    return { k, reject, confirmed: () => confirmed }
  }

  it('cannot be sent without a reason: empty and whitespace-only text keep Send back disabled, and it says a reason is required', async () => {
    for (const note of ['', '   ']) {
      const { k, reject, confirmed } = await mountDialog(note)
      assert.ok(reject, 'the Send back button is there')
      assert.equal(reject.disabled, true, `disabled for ${JSON.stringify(note)}`)
      assert.match(k.bodyText(), /Secure Software Engineering/)
      assert.match(k.bodyText(), /reason is required/i)
      await k.click(reject)
      assert.equal(confirmed(), 0, 'a disabled button sends nothing')
      await disposeAll()
    }
  })

  it('is enabled once there is a reason, and sends', async () => {
    const { k, reject, confirmed } = await mountDialog('The level descriptors are missing')
    assert.equal(reject.disabled, false)
    await k.click(reject)
    assert.equal(confirmed(), 1)
  })
})
