import { strict as assert } from 'node:assert'
import { describe, it } from 'node:test'
import type { SocialPost, SocialTarget } from '@/services/social'
import { describeRefusal, failureAdvice, refusalLines, summariseResult, trackOf } from './composer-result'

const target = (id: number, patch: Partial<SocialTarget> = {}): SocialTarget => ({
  id, connector_id: id, platform: 'facebook_page', account_name: `Acme ${id}`, status: 'pending', permalink: null, published_at: null, error: null, error_code: null, attempts: 0, next_attempt_at: null, ...patch,
})
const post = (status: SocialPost['status'], targets: SocialTarget[], patch: Partial<SocialPost> = {}): SocialPost => ({
  id: 1, message: 'Hello', link_url: null, image_url: null, media: null, title: null, made_for_kids: false, status, content_hash: null, decision_note: null, created_by: 1, created_by_name: null, approved_by_name: null, approved_at: null,
  scheduled_for: null, planned_for: null, created_at: null, updated_at: null, targets, deletable: null, locked: false, ...patch,
})

describe('what a failed account is told', () => {
  it('an expired or missing permission is fixed by an administrator on the Connectors screen', () => {
    for (const code of ['token_expired', 'permission', 'not_enabled'] as const) assert.deepEqual(failureAdvice(code), { text: 'An administrator must renew publishing for this account on the Connectors screen.', fix: 'connectors' }, code)
  })

  it('every other code has its own plain step', () => {
    assert.equal(failureAdvice('media_rejected').fix, 'media')
    assert.equal(failureAdvice('content_rejected').fix, 'text')
    assert.equal(failureAdvice('rate_limited').text, 'The network was busy. Try again in a few minutes.')
    assert.equal(failureAdvice('interrupted').fix, 'look')
    assert.equal(failureAdvice(null).text, 'It did not go out. Try again.')
    assert.equal(failureAdvice('other').fix, 'later')
  })

  it('a failed track keeps the server\'s sentence as detail', () => {
    const track = trackOf(target(1, { status: 'failed', error_code: 'token_expired', error: 'Error validating access token' }))
    assert.equal(track.state, 'failed')
    assert.equal(track.detail, 'Error validating access token')
    assert.equal(track.fix, 'connectors')
  })
})

describe('after a submit and after a schedule', () => {
  it('a submit says it went to an administrator and shows no tracks', () => {
    const summary = summariseResult(post('pending_approval', [target(1)]), 'submit')
    assert.equal(summary.title, 'Sent for approval')
    assert.equal(summary.tone, 'success')
    assert.deepEqual(summary.tracks, [])
    assert.equal(summariseResult(post('pending_approval', [target(1)]), 'resubmit').title, 'Sent for approval')
  })

  it('a schedule says when, from what the server holds', () => {
    const summary = summariseResult(post('scheduled', [target(1), target(2)], { scheduled_for: new Date(2027, 0, 12, 10, 30).toISOString() }), 'schedule')
    assert.match(summary.title, /^Scheduled for \w{3} 12 Jan 2027, 10:30 (am|AM)/)
    assert.equal(summary.tracks.length, 2)
    assert.equal(summary.tracks[0].state, 'waiting')
    assert.equal(summariseResult(post('scheduled', [target(1)], { scheduled_for: new Date(2027, 0, 12, 10, 30).toISOString() }), 'update_schedule').tone, 'success')
  })
})

describe('after "publish now" the answer is read from the accounts, never assumed', () => {
  it('all live', () => {
    const summary = summariseResult(post('published', [target(1, { status: 'published', permalink: 'https://facebook.com/p/1' }), target(2, { status: 'published' })]), 'publish_now')
    assert.equal(summary.title, 'Published')
    assert.equal(summary.tone, 'success')
    assert.equal(summary.detail, 'It is live on all 2 accounts.')
    assert.equal(summary.tracks[0].permalink, 'https://facebook.com/p/1')
  })

  it('one account failed, one is live', () => {
    const summary = summariseResult(post('failed', [target(1, { status: 'published' }), target(2, { status: 'failed', error_code: 'token_expired' })]), 'publish_now')
    assert.equal(summary.tone, 'warning')
    assert.equal(summary.title, 'Published to 1 of 2 accounts')
    assert.equal(summary.tracks[1].fix, 'connectors')
  })

  it('nothing went out', () => {
    const summary = summariseResult(post('failed', [target(1, { status: 'failed', error_code: 'rate_limited' })]), 'publish_now')
    assert.equal(summary.tone, 'error')
    assert.equal(summary.title, 'It did not go out')
  })

  it('a video sent "now" comes back scheduled for this moment: that is a success, said as queued, with the same next steps as a schedule', () => {
    const queued = summariseResult(post('scheduled', [target(1, { status: 'pending' }), target(2, { status: 'pending' })], { scheduled_for: new Date().toISOString() }), 'publish_now')
    assert.equal(queued.tone, 'success')
    assert.equal(queued.title, 'Queued')
    assert.match(queued.detail, /^It goes out within a minute\. You can leave this page/)
    assert.deepEqual(queued.tracks.map((track) => track.state), ['waiting', 'waiting'])
    assert.notEqual(summariseResult(post('scheduled', [target(1)], { scheduled_for: new Date().toISOString() }), 'publish_now').title, 'Published', 'never called published before it is')
  })

  it('still being sent (an image that took long) is not called published either', () => {
    const summary = summariseResult(post('publishing', [target(1, { status: 'publishing' }), target(2, { status: 'published' })]), 'publish_now')
    assert.equal(summary.tone, 'info')
    assert.equal(summary.title, 'Publishing now')
    const waiting = summariseResult(post('publishing', [target(1, { status: 'pending', next_attempt_at: new Date(2027, 0, 12, 10, 30).toISOString() })]), 'publish_now')
    assert.equal(waiting.title, 'Publishing now')
    assert.match(waiting.tracks[0].text, /^Will try again at /)
  })

  it('an unknown outcome asks a person to look', () => {
    const summary = summariseResult(post('needs_check', [target(1, { status: 'needs_check' })]), 'publish_now')
    assert.equal(summary.tone, 'warning')
    assert.equal(summary.title, 'Check the account')
    assert.equal(summary.tracks[0].fix, 'look')
  })
})

describe('what a refusal says', () => {
  const FB_LONG = 'Facebook takes videos up to 40 minutes. This one is 41 minutes.'
  const IG_LONG = 'Instagram takes videos up to 15 minutes. This one is 41 minutes.'
  const LI_LONG = 'LinkedIn takes videos up to 30 minutes. This one is 41 minutes.'
  const refused = (messages: string[], text = messages[0]) => Object.assign(new Error(text), { violations: messages.map((message) => ({ code: 'x', message })) })

  it('lists the rules the server names in its own words and order, each once, and only when there are at least two', () => {
    assert.deepEqual(refusalLines([{ message: FB_LONG }, { message: IG_LONG }, { message: LI_LONG }]), [FB_LONG, IG_LONG, LI_LONG])
    assert.deepEqual(refusalLines([{ message: IG_LONG }, { message: FB_LONG }]), [IG_LONG, FB_LONG], 'the server\'s order, not alphabetical')
    assert.deepEqual(refusalLines([{ message: FB_LONG }, { message: ` ${FB_LONG} ` }, { message: IG_LONG }]), [FB_LONG, IG_LONG], 'a sentence said twice is said once')
    assert.deepEqual(refusalLines([{ message: FB_LONG }]), [], 'one rule: the message says it')
    assert.deepEqual(refusalLines([{ message: FB_LONG }, { message: '  ' }]), [], 'a blank sentence is no rule')
    assert.deepEqual(refusalLines(undefined), [])
  })

  it('says how many things stop the post, then each one; after a save that worked it says the changes are kept', () => {
    const several = refused([FB_LONG, IG_LONG, LI_LONG])
    assert.deepEqual(describeRefusal(several, 'The post could not be sent.', { savedFirst: true, withFile: false }), {
      message: 'Your changes are saved, but it was not sent. 3 things stop it:', target: null, lines: [FB_LONG, IG_LONG, LI_LONG],
    })
    assert.deepEqual(describeRefusal(refused([FB_LONG, IG_LONG]), 'The post could not be sent.', { savedFirst: false, withFile: false }), {
      message: 'The post could not be sent. 2 things stop it:', target: null, lines: [FB_LONG, IG_LONG],
    })
  })

  it('a refusal of one rule, or of anything else, is the sentence alone, as before', () => {
    assert.deepEqual(describeRefusal(refused([FB_LONG]), 'The post could not be sent.', { savedFirst: false, withFile: false }), { message: FB_LONG, target: null })
    assert.deepEqual(describeRefusal(refused([FB_LONG]), 'The post could not be sent.', { savedFirst: true, withFile: false }), { message: `Your changes are saved, but it was not sent. ${FB_LONG}`, target: null })
    assert.deepEqual(describeRefusal(new Error('The file is larger than this server accepts.'), 'The post could not be saved.', { savedFirst: false, withFile: true }), { message: 'The file is larger than this server accepts.', target: 'media' })
    assert.deepEqual(describeRefusal('nothing useful', 'The post could not be saved.', { savedFirst: false, withFile: false }), { message: 'The post could not be saved.', target: null }, 'no message: the fallback')
    assert.equal(describeRefusal(undefined, 'The post could not be deleted.', { savedFirst: false, withFile: false }).message, 'The post could not be deleted.')
  })
})
