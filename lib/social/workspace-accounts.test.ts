import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { accountHealth, accountName, accountsNeedingAttention, attentionSentence, expiresIn, publishingState } from './workspace-accounts'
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
    assert.deepEqual([health.kind, health.label], ['renew', 'Renew publishing'])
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
