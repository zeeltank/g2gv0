import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

import { explainView, newIdempotencyKey, outcomeLines, sendAllowed } from './explain'
import type { ExplainOutcome, SendResultRow } from './types'

describe('what the sentence from the server allows', () => {
  it('lets Send be pressed for a send, a captured message and a held one, and not for a refusal', () => {
    const allowed = (['send', 'capture', 'hold', 'refuse'] as ExplainOutcome[]).map((outcome) => explainView({ outcome }).canSend)

    assert.deepEqual(allowed, [true, true, true, false])
  })

  it('gives each outcome its own heading, so a refusal is never headed as ready', () => {
    assert.equal(explainView({ outcome: 'send' }).heading, 'Ready to send')
    assert.equal(explainView({ outcome: 'refuse' }).heading, 'Cannot be sent')
    assert.equal(explainView({ outcome: 'refuse' }).tone, 'bad')
  })

  it('treats an outcome it does not know as a refusal', () => {
    assert.equal(explainView({ outcome: 'something_new' as ExplainOutcome }).canSend, false)
  })

  it('allows Send when at least one of several recipients can be sent, and not before any answer', () => {
    assert.equal(sendAllowed([]), false)
    assert.equal(sendAllowed([null]), false)
    assert.equal(sendAllowed([{ outcome: 'refuse' }, { outcome: 'refuse' }]), false)
    assert.equal(sendAllowed([{ outcome: 'refuse' }, { outcome: 'send' }]), true)
    assert.equal(sendAllowed([null, { outcome: 'hold' }]), true)
  })
})

describe('the outcome of a send, in words', () => {
  const row = (over: Partial<SendResultRow>): SendResultRow => ({
    recipient_label: 'ra***@example.test',
    channel: 'email',
    state: 'accepted',
    state_label: 'Handed to the mail server',
    sentence: 'Sent from the HR mailbox.',
    ...over,
  })

  it("keeps the server's sentence and gives one line per recipient", () => {
    const lines = outcomeLines([row({}), row({ recipient_label: '+1555***0100', channel: 'sms', state: 'not_sent', state_label: 'Not sent', sentence: 'This server only sends to the test recipients.' })])

    assert.equal(lines.length, 2)
    assert.equal(lines[1].sentence, 'This server only sends to the test recipients.')
    assert.equal(lines[1].tone, 'warning')
  })

  it('never reports an e-mail as delivered, even if the result says so', () => {
    const [line] = outcomeLines([row({ state: 'delivered', state_label: 'Delivered' })])

    assert.ok(!/delivered/i.test(line.label))
  })

  it('shows a failure as a failure', () => {
    const [line] = outcomeLines([row({ state: 'failed', state_label: 'Failed', sentence: 'The mail server refused it.' })])

    assert.equal(line.tone, 'error')
    assert.equal(line.label, 'Failed')
  })
})

describe('the key that makes one send one send', () => {
  it('is new for each dialog, and not empty', () => {
    const a = newIdempotencyKey()
    const b = newIdempotencyKey()

    assert.ok(a.length > 4)
    assert.notEqual(a, b)
  })

  it('takes its randomness from the caller, so a test can fix it', () => {
    assert.equal(newIdempotencyKey(() => 'abc'), 'ui-abc')
  })
})
