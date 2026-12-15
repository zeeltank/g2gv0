import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

import { describeCell, LOCKED_FALLBACK, visibleChannels, withCell } from './preferences'
import { buildRulesBody, draftFromRules, draftProblems, modeNeedsConfirmation, parseCap } from './rules'
import { groupTypesByModule, moduleLabel } from './modules'
import type { CommunicationPreferences, MessageTypeRow, RulesPayload } from './types'

const rules = (): RulesPayload => ({
  mode: {
    value: 'sandbox',
    sentence: 'Only the test recipients receive anything.',
    options: [
      { value: 'observe', label: 'Watching only', sentence: 'Messages are recorded, not sent.' },
      { value: 'sandbox', label: 'Test only', sentence: 'Only the test recipients receive anything.' },
      { value: 'live', label: 'Live', sentence: 'Messages reach real people.' },
    ],
  },
  floor: { state: 'enforce', sentence: 'The floor is on.', why: 'This server only sends to the test recipients.' },
  inherit_from_parent: false,
  caps: { email: { limit: 500, used_today: 12 }, sms: { limit: null, used_today: 0 }, whatsapp: { limit: null, used_today: 0 } },
  quiet: { enabled: false, from: '21:00', to: '07:00' },
  allowlist_masked: { emails: ['ra***@example.test'], phones: ['+1555***0100'] },
  mandatory_types: [{ key: 'rights.changed', label: 'Your access changes', module: 'organization' }],
  can: { view: true, add: true, edit: true, delete: true },
})

describe('the body of Save rules', () => {
  it('is empty when nothing changed, so the button has nothing to save', () => {
    const original = rules()

    assert.equal(buildRulesBody(original, draftFromRules(original), false), null)
  })

  it('carries only what changed', () => {
    const original = rules()
    const draft = { ...draftFromRules(original), inherit: true, caps: { ...draftFromRules(original).caps, sms: '200' } }

    assert.deepEqual(buildRulesBody(original, draft, false), { inherit_from_parent: true, caps: { sms: 200 } })
  })

  it('turns an emptied limit into "no limit" (null), not into zero', () => {
    const original = rules()
    const draft = { ...draftFromRules(original), caps: { ...draftFromRules(original).caps, email: '' } }

    assert.deepEqual(buildRulesBody(original, draft, false), { caps: { email: null } })
  })

  it('sends the confirmation with a change to live, and only with that', () => {
    const original = rules()
    const toLive = { ...draftFromRules(original), mode: 'live' as const }
    const toObserve = { ...draftFromRules(original), mode: 'observe' as const }

    assert.deepEqual(buildRulesBody(original, toLive, true), { mode: 'live', confirm_live: true })
    assert.deepEqual(buildRulesBody(original, toLive, false), { mode: 'live' })
    assert.deepEqual(buildRulesBody(original, toObserve, true), { mode: 'observe' })
  })

  it('asks before going live, and only when it is a change to live', () => {
    assert.equal(modeNeedsConfirmation('sandbox', 'live'), true)
    assert.equal(modeNeedsConfirmation('observe', 'live'), true)
    assert.equal(modeNeedsConfirmation('live', 'live'), false)
    assert.equal(modeNeedsConfirmation('live', 'sandbox'), false)
  })

  it('switches quiet hours off by sending enabled false', () => {
    const original = { ...rules(), quiet: { enabled: true, from: '21:00', to: '07:00' } }
    const draft = { ...draftFromRules(original), quiet: { enabled: false, from: '21:00', to: '07:00' } }

    assert.deepEqual(buildRulesBody(original, draft, false), { quiet: { enabled: false, from: '21:00', to: '07:00' } })
  })

  it('refuses a limit that is not a whole number and a time that is not a time', () => {
    const draft = { ...draftFromRules(rules()), caps: { email: '5x', sms: '', whatsapp: '10' }, quiet: { enabled: true, from: '9pm', to: '07:00' } }

    assert.deepEqual(Object.keys(draftProblems(draft)).sort(), ['caps.email', 'quiet.from'])
    assert.equal(parseCap('5x'), undefined)
    assert.equal(parseCap(' 12 '), 12)
    assert.equal(parseCap(''), null)
  })
})

describe('the message types list', () => {
  const type = (key: string, module: string): MessageTypeRow => ({ key, module, label: key, category: 'x', channels: ['email'], variables: [], customised: {} })

  it('groups types under the name of their module, modules in order of those names', () => {
    const groups = groupTypesByModule([type('a', 'task'), type('b', 'hrms'), type('c', 'task')])

    assert.deepEqual(groups.map((group) => [group.label, group.types.map((row) => row.key)]), [['HRMS', ['b']], ['Task management', ['a', 'c']]])
  })

  it('shows a module it does not know as a readable word rather than dropping it', () => {
    assert.equal(moduleLabel('platform_core'), 'Platform core')
  })
})

describe('My Profile > Notifications by channel', () => {
  const data = (): CommunicationPreferences => ({
    categories: [
      { key: 'leave', label: 'Leave', description: '', channels: { email: { on: true, locked: false, reason: null }, inapp: { on: true, locked: true, reason: null } } },
      { key: 'access', label: 'Access', description: '', channels: { email: { on: true, locked: true, reason: 'Your organisation requires this message.' } } },
    ],
    my_accounts: [],
  })

  it('draws a locked row disabled, with the reason, and a fallback reason when the server sent none', () => {
    const access = describeCell(data().categories[1].channels.email)
    const noReason = describeCell(data().categories[0].channels.inapp)

    assert.deepEqual(access, { checked: true, disabled: true, reason: 'Your organisation requires this message.' })
    assert.equal(noReason?.disabled, true)
    assert.equal(noReason?.reason, LOCKED_FALLBACK)
  })

  it('draws a free row enabled with no reason, and nothing for a channel the category does not offer', () => {
    assert.deepEqual(describeCell({ on: false, locked: false, reason: null }), { checked: false, disabled: false, reason: null })
    assert.equal(describeCell(undefined), null)
  })

  it('has a column only for a channel some category offers', () => {
    assert.deepEqual(visibleChannels(data().categories).map((channel) => channel.id), ['email', 'inapp'])
  })

  it('sets one cell and leaves every other cell, and the original, alone', () => {
    const before = data()
    const after = withCell(before, 'leave', 'email', false)

    assert.equal(after.categories[0].channels.email?.on, false)
    assert.equal(after.categories[1].channels.email?.on, true)
    assert.equal(before.categories[0].channels.email?.on, true)
  })

  it('never invents a channel for a category that does not offer it', () => {
    const after = withCell(data(), 'access', 'sms', true)

    assert.equal(after.categories[1].channels.sms, undefined)
  })
})
