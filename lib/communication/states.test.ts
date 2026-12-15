import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

import { groupAccounts, groupIdOf, connectionStatusWord } from './accounts'
import { channelPhrase, presentAccountState, presentMessageState, STATE_FILTER_OPTIONS } from './states'
import { clockLine, stripNotices } from './strip'
import type { CommunicationAccount, CommunicationOverview } from './types'

/** Fixtures live here only: no component holds data of its own. Every address and number is fake. */
function account(overrides: Partial<CommunicationAccount>): CommunicationAccount {
  return {
    key: 'smtp:1',
    channel: 'email',
    driver: 'smtp',
    label: 'HR mailbox',
    owner: { kind: 'organisation', ref: 1, label: 'Test Org' },
    identity: 'hr@example.test',
    state: 'connected',
    state_sentence: 'It can send.',
    last_error_sentence: null,
    sent_7d: 0,
    used_by: [],
    can: { edit: true, test: true, disable: false, delete: true },
    ...overrides,
  }
}

describe('the chip of a message row', () => {
  it('never draws Delivered or Read for an e-mail, SMS or push row, even when the API sent it', () => {
    for (const channel of ['email', 'sms', 'push'] as const) {
      for (const state of ['delivered', 'read'] as const) {
        const view = presentMessageState({ state, channel, state_label: state === 'read' ? 'Read' : 'Delivered' })

        assert.equal(view.state, 'accepted')
        assert.equal(view.rewritten, true)
        assert.ok(!/delivered|read/i.test(view.label), `${channel}/${state} drew "${view.label}"`)
        assert.ok(/handed/i.test(view.label))
      }
    }
  })

  it('draws Delivered and Read for WhatsApp and the in-app inbox, which can report them', () => {
    assert.equal(presentMessageState({ state: 'delivered', channel: 'whatsapp', state_label: 'Delivered' }).label, 'Delivered')
    assert.equal(presentMessageState({ state: 'read', channel: 'whatsapp', state_label: 'Read' }).label, 'Read')
    assert.equal(presentMessageState({ state: 'delivered', channel: 'inapp', state_label: 'In the inbox' }).label, 'In the inbox')
  })

  it('never softens or hides a failure, a bounce, an unknown outcome or a refusal, on any channel', () => {
    for (const channel of ['email', 'sms', 'whatsapp', 'push', 'inapp'] as const) {
      for (const [state, tone] of [['failed', 'error'], ['bounced', 'error'], ['unknown', 'warning'], ['not_sent', 'warning']] as const) {
        const view = presentMessageState({ state, channel, state_label: null })

        assert.equal(view.state, state)
        assert.equal(view.tone, tone)
        assert.equal(view.rewritten, false)
      }
    }
  })

  it("uses the API's own words, and its own default when the API sent none", () => {
    assert.equal(presentMessageState({ state: 'waiting', channel: 'email', state_label: 'Waiting for 09:00' }).label, 'Waiting for 09:00')
    assert.equal(presentMessageState({ state: 'waiting', channel: 'email', state_label: '  ' }).label, 'Waiting to be sent')
  })

  it('offers every one of the nine states as a filter, once', () => {
    assert.deepEqual([...STATE_FILTER_OPTIONS.map((option) => option.value)].sort(), ['accepted', 'bounced', 'delivered', 'failed', 'not_sent', 'read', 'sending', 'unknown', 'waiting'])
  })
})

describe('the chip of an account', () => {
  it('uses the four words of the closed list and an icon for each, so it is never colour alone', () => {
    const words = (['connected', 'needs_attention', 'needs_reconnect', 'disabled'] as const).map((state) => presentAccountState({ state }).label)
    assert.deepEqual(words, ['Ready', 'Needs attention', 'Reconnect needed', 'Switched off'])
  })

  it('draws a state outside the list as needing attention, not as nothing', () => {
    assert.equal(presentAccountState({ state: 'something_new' }).label, 'Needs attention')
  })
})

describe('the accounts list', () => {
  it('recognises the Google card by its driver, whatever its channel', () => {
    assert.equal(groupIdOf({ channel: 'email', driver: 'google_send' }), 'google')
    assert.equal(groupIdOf({ channel: 'email', driver: 'smtp' }), 'email')
    assert.equal(groupIdOf({ channel: 'push', driver: 'fcm' }), 'push')
  })

  it('always lists the three channels a person can add to, and lists push and Google only when an account exists', () => {
    const empty = groupAccounts([], ['email', 'sms', 'whatsapp']).map((group) => group.id)
    assert.deepEqual(empty, ['email', 'sms', 'whatsapp'])

    const full = groupAccounts(
      [account({}), account({ key: 'push:platform', channel: 'push', driver: 'fcm' }), account({ key: 'google:3', driver: 'google_send' })],
      ['email', 'sms', 'whatsapp'],
    ).map((group) => group.id)
    assert.deepEqual(full, ['email', 'sms', 'whatsapp', 'push', 'google'])
  })

  it('has no add action for push or Google', () => {
    const groups = groupAccounts([account({ key: 'push:platform', channel: 'push', driver: 'fcm' })], ['email', 'sms', 'whatsapp'])

    assert.equal(groups.find((group) => group.id === 'push')?.addChannel, null)
  })

  it('says the status of another connection in plain words', () => {
    assert.equal(connectionStatusWord('configured'), 'Connected')
    assert.equal(connectionStatusWord('not_configured'), 'Not set up')
    assert.equal(connectionStatusWord('something_else'), 'something_else')
  })
})

describe('the strip above the tabs', () => {
  const overview = (over: Partial<CommunicationOverview>): CommunicationOverview => ({
    clock: { state: 'running', last_tick_at: null, seconds_since: 12, sentence: 'The delivery clock is running; it last ran 12 seconds ago.' },
    floor: { state: 'shadow', why: 'Not enforcing here.' },
    mode: { value: 'live', sentence: 'Messages are sent for real.' },
    accounts: { connected: 1, needs_attention: 0 },
    messages_7d: {},
    can: { view: true, add: true, edit: true, delete: true },
    ...over,
  })

  it("shows the clock in the API's own sentence and never words it itself", () => {
    assert.equal(clockLine(overview({})).text, 'The delivery clock is running; it last ran 12 seconds ago.')
    assert.equal(clockLine(overview({ clock: { state: 'stopped', last_tick_at: null, seconds_since: 9000, sentence: 'The delivery clock has stopped.' } })).tone, 'bad')
  })

  it('shows no banner when the floor is not enforcing and the organisation is live', () => {
    assert.deepEqual(stripNotices(overview({})), [])
  })

  it('shows the floor when it enforces and the mode when the organisation is not live, each as one sentence', () => {
    const notices = stripNotices(
      overview({
        floor: { state: 'enforce', why: 'This server only sends to the two test recipients.' },
        mode: { value: 'observe', sentence: 'Messages created here are captured, not sent.' },
      }),
    )

    assert.deepEqual(notices.map((notice) => [notice.id, notice.text]), [
      ['floor', 'This server only sends to the two test recipients.'],
      ['mode', 'Messages created here are captured, not sent.'],
    ])
  })
})


describe('the way of sending in a sentence', () => {
  it('reads as the end of a sentence, never as a capitalised label', () => {
    assert.equal(channelPhrase('inapp'), 'in the app')
    assert.equal(channelPhrase('email'), 'by e-mail')
    assert.equal(channelPhrase('whatsapp'), 'on WhatsApp')
    assert.equal(channelPhrase('carrier-pigeon'), 'on carrier-pigeon')
  })
})
