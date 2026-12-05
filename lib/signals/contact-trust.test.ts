import test from 'node:test'
import assert from 'node:assert/strict'
import { contactTrustExplanation, contactTrustLabel } from './contact-trust'

test('labels never overclaim', () => {
  assert.equal(contactTrustLabel('verified'), 'Source verified')
  assert.equal(contactTrustLabel('unverified'), 'Unverified')
  assert.equal(contactTrustLabel(undefined), 'Unverified')
  assert.equal(contactTrustLabel('personal_domain'), 'Personal email domain')
})

test('verified email explanation states mailbox is not checked', () => {
  const t = contactTrustExplanation({ verification: 'verified', email: 'a@x.org' })
  assert.match(t, /own website/)
  assert.match(t, /Mailbox not checked/)
  assert.doesNotMatch(t, /deliverable|valid mailbox/i)
})

test('unverified and free-mail explanations', () => {
  assert.match(contactTrustExplanation({ verification: 'unverified', email: 'a@x.org' }), /not confirmed as the organisation's own/)
  assert.match(contactTrustExplanation({ verification: 'personal_domain', email: 'a@gmail.com' }), /may belong to anyone/)
  assert.match(contactTrustExplanation({ verification: 'generic', email: 'info@x.org' }), /Shared inbox/)
})

test('server reasons take precedence', () => {
  assert.equal(contactTrustExplanation({ verification: 'verified', email: 'a@x.org', verification_reasons: ['One.', 'Two.'] }), 'One. Two.')
})
