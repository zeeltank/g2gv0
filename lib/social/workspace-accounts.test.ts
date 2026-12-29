import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { accountHealth, accountName, accountNotice, accountsNeedingAttention, attentionSentence, expiresIn, publishingState } from './workspace-accounts'
import { makeAccount } from './workspace-test-kit'

const NOW = new Date(2027, 0, 8, 10, 0)
const inDays = (days: number, extraHours = 0) => new Date(NOW.getTime() + days * 86_400_000 + extraHours * 3_600_000).toISOString()

describe('how long until a permission ends', () => {
  it('rounds up, so "in 1 day" never means "already gone"', () => {
    assert.equal(expiresIn(inDays(5), NOW), 'in 5 days')
    assert.equal(expiresIn(inDays(4, 1), NOW), 'in 5 days')
    assert.equal(expiresIn(inDays(1), NOW), 'in 1 day')
    assert.equal(expiresIn(inDays(0, 5), NOW), 'in 5 hours')
    assert.equal(expiresIn(inDays(0, 1), NOW), 'in 1 hour')
  })

  it('says nothing for an end that has passed, is missing, or is not a date', () => {
    assert.equal(expiresIn(inDays(-1), NOW), null)
    assert.equal(expiresIn(null, NOW), null)
    assert.equal(expiresIn('soon', NOW), null)
  })
})

describe('the health word of an account', () => {
  it('says Ready for an account that can publish', () => {
    const health = accountHealth(makeAccount(), NOW)
    assert.deepEqual([health.kind, health.label], ['ready', 'Ready'])
  })

  it('warns, still usable, when the permission ends within the week', () => {
    const health = accountHealth(makeAccount({ platform: 'linkedin', ready: true, needs_reconnect: true, publish_expires_at: inDays(5) }), NOW)
    assert.deepEqual([health.kind, health.label], ['expiring', 'Expires in 5 days'])
    assert.match(health.detail, /can publish now/)
  })

  it('asks for a renewal when the permission ended or was refused', () => {
    const health = accountHealth(makeAccount({ ready: false, needs_reconnect: true, publish_status: 'expired', publish_error: 'The access token expired' }), NOW)
    assert.deepEqual([health.kind, health.label], ['renew', 'Renew'], 'one short word on a tile; the sentence is the detail')
    assert.equal(health.detail, 'Acme Academy: The access token expired.')
  })

  it('says Not enabled when publishing was never switched on, which is a first-time step and not a renewal', () => {
    const health = accountHealth(makeAccount({ ready: false, needs_reconnect: false, publish_status: null }), NOW)
    assert.deepEqual([health.kind, health.label], ['not_enabled', 'Not enabled'])
  })

  it('names an account by what the network calls it, else by what the connector is called', () => {
    assert.equal(accountName({ account_name: 'Acme Academy', name: 'conn-1' }), 'Acme Academy')
    assert.equal(accountName({ account_name: null, name: 'conn-1' }), 'conn-1')
  })
})

describe('what needs an administrator\'s attention', () => {
  const accounts = [
    makeAccount({ id: 1 }),
    makeAccount({ id: 2, platform: 'linkedin', account_name: 'Acme Learning', ready: true, needs_reconnect: true, publish_expires_at: inDays(5) }),
    makeAccount({ id: 3, platform: 'instagram_business', account_name: 'acme.insta', ready: false, needs_reconnect: true, publish_status: 'refused' }),
  ]

  it('lists every account that is not simply ready, in order', () => {
    const list = accountsNeedingAttention(accounts, NOW)
    assert.deepEqual(list.map((item) => item.account.id), [2, 3])
    assert.equal(attentionSentence(list[0]), 'LinkedIn Acme Learning: expires in 5 days')
    assert.equal(attentionSentence(list[1]), 'Instagram acme.insta needs its publishing renewed')
  })

  it('tells "nothing connected" from "nothing can publish yet"', () => {
    assert.equal(publishingState([]), 'no_accounts')
    assert.equal(publishingState([makeAccount({ ready: false })]), 'none_ready')
    assert.equal(publishingState(accounts), 'some_ready')
  })
})

describe('the one line when a person presses an account that cannot publish', () => {
  const off = makeAccount({ id: 4, platform: 'youtube', account_name: 'Scholar clone', ready: false, publish_status: null })
  const renewed = makeAccount({ id: 5, platform: 'linkedin', account_name: 'Acme Page', ready: false, needs_reconnect: true, publish_status: 'expired' })

  it('says publishing is off for the account, and tells an administrator where to switch it on', () => {
    assert.deepEqual(accountNotice(off, NOW, true), { lead: 'Publishing is off for Scholar clone.', follow: 'Switch it on in Connectors.', canFix: true })
  })

  it('tells everyone else whom to ask, and offers no way to the Connectors screen', () => {
    assert.deepEqual(accountNotice(off, NOW, false), { lead: 'Publishing is off for Scholar clone.', follow: 'Ask an administrator to switch it on.', canFix: false })
  })

  it('asks for a renewal, not a first switch-on, when the permission ended', () => {
    assert.equal(accountNotice(renewed, NOW, true)?.follow, 'Renew it in Connectors.')
    assert.equal(accountNotice(renewed, NOW, false)?.follow, 'Ask an administrator to renew it.')
  })

  it('names a long address by its short label, never by the whole address', () => {
    const url = makeAccount({ ready: false, publish_status: null, account_name: 'https://www.linkedin.com/in/kalpesh-sheth-3882234/' })
    const notice = accountNotice(url, NOW, true)
    assert.ok(notice && notice.lead.startsWith('Publishing is off for linkedin.com'), notice?.lead)
    assert.ok(!notice.lead.includes('https://'), notice.lead)
  })

  it('has nothing to say about an account that can publish, even one whose permission ends soon', () => {
    assert.equal(accountNotice(makeAccount(), NOW, true), null)
    assert.equal(accountNotice(makeAccount({ ready: true, needs_reconnect: true, publish_expires_at: inDays(5) }), NOW, true), null)
  })
})
