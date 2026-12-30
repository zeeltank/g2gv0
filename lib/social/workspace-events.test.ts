import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import type { SocialEvent } from '@/services/social'
import { historyLines, targetLabel } from './workspace-events'
import { makePost, makeTarget } from './workspace-test-kit'

const event = (action: string, extra: Partial<SocialEvent> = {}): SocialEvent => ({ action, detail: null, by: 'Maya', at: '2027-01-08T05:00:00+00:00', target_id: null, ...extra })

describe('naming the account an event is about', () => {
  const targets = [makeTarget({ id: 1, platform: 'facebook_page', account_name: 'Acme Academy' }), makeTarget({ id: 2, platform: 'linkedin', account_name: 'Acme Learning' }), makeTarget({ id: 3, platform: 'linkedin', account_name: 'Acme Careers' })]

  it('says just the network when only one account of it is on the post', () => {
    assert.equal(targetLabel(1, targets), 'Facebook')
  })

  it('adds the account name when two accounts of one network are on the post', () => {
    assert.equal(targetLabel(2, targets), 'LinkedIn Acme Learning')
    assert.equal(targetLabel(3, targets), 'LinkedIn Acme Careers')
  })

  it('has a word for an account that is gone from the post', () => {
    assert.equal(targetLabel(99, targets), 'An account')
    assert.equal(targetLabel(null, targets), 'The account')
  })
})

describe('the history of a post in plain sentences', () => {
  const post = makePost({ targets: [makeTarget({ id: 4, platform: 'facebook_page' })] })
  const lines = (events: SocialEvent[]) => historyLines({ ...post, events })

  it('keeps the server\'s order, so the newest line is last', () => {
    const result = lines([event('created'), event('submitted'), event('approved', { by: 'Alex' })])
    assert.deepEqual(result.map((line) => line.sentence), ['Maya created the post', 'Maya sent it for approval', 'Alex approved it'])
  })

  it('writes the one-step approval as it happened', () => {
    const [line] = lines([event('approved', { by: 'Alex', detail: 'Approved while scheduling' })])
    assert.equal(line.sentence, 'Alex approved it')
    assert.equal(line.note, 'Approved while scheduling')
    assert.equal(line.tone, 'good')
  })

  it('says a time in the viewer\'s own zone, not as the server wrote it', () => {
    const [line] = lines([event('scheduled', { by: 'Alex', detail: '2027-01-12T05:00:00+00:00' })])
    assert.match(line.sentence, /^Alex scheduled it for \w{3} \d{1,2} Jan, \d{1,2}:\d{2} (AM|PM)/)
    assert.doesNotMatch(line.sentence, /2027-01-12T/)
  })

  it('keeps a reason, and names the account for an account\'s own events', () => {
    const rejected = lines([event('rejected', { by: 'Alex', detail: 'Wrong date' })])[0]
    assert.equal(rejected.sentence, 'Alex sent it back')
    assert.equal(rejected.note, 'Reason: Wrong date')
    const published = lines([event('published', { by: null, target_id: 4 })])[0]
    assert.equal(published.sentence, 'Facebook: published')
    assert.equal(published.tone, 'good')
    const failed = lines([event('failed', { by: null, target_id: 4, detail: 'The permission ended.' })])[0]
    assert.deepEqual([failed.sentence, failed.note, failed.tone], ['Facebook: failed', 'The permission ended.', 'bad'])
  })

  it('does not invent a person: an event with no author says Someone, and a system event names none', () => {
    assert.equal(lines([event('edited', { by: null })])[0].sentence, 'Someone edited the post')
    assert.equal(lines([event('publish_started', { by: null, target_id: 4 })])[0].sentence, 'Facebook: publishing started')
  })

  it('has words for every action the server can record', () => {
    const actions = ['created', 'edited', 'submitted', 'approved', 'rejected', 'planned', 'scheduled', 'unscheduled', 'publish_now', 'publish_started', 'published', 'failed', 'retry', 'retry_later',
      'needs_check', 'approval_invalidated', 'confirmed_published', 'confirmed_not_published', 'duplicated', 'removed', 'remove_failed', 'edited_remote', 'remote_text_changed', 'edit_remote_failed']
    for (const action of actions) {
      const [line] = lines([event(action, { target_id: 4 })])
      assert.ok(line.sentence.length > 8, action)
      assert.doesNotMatch(line.sentence, /_/, `${action} reads as a sentence, not a code`)
    }
  })

  it('shows an unknown action as readable words rather than hiding it', () => {
    assert.equal(lines([event('some_new_thing')])[0].sentence, 'Some new thing')
  })

  it('has an empty history for a post opened from a list', () => {
    assert.deepEqual(historyLines({ targets: [], events: undefined }), [])
  })
})
