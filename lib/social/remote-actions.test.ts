import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import type { SocialEditResult, SocialRemote } from '@/services/social'
import {
  canEditPublished, canRemoveFrom, editBlock, editReadings, editResultRows, editSummary, editTone, editableTargets, networkNames, remoteOf, removeConfirm, removedMessage, updateLabel, whyNotSentence,
} from './remote-actions'
import { makeAccount, makePost, makeTarget, makeViewer } from './workspace-test-kit'

const CAN: SocialRemote = { can_remove: true, can_edit: true, why_not: null }
const INSTAGRAM_WHY = 'Instagram does not let other apps change or delete a post. Open it in Instagram.'
const CANNOT: SocialRemote = { can_remove: false, can_edit: false, why_not: INSTAGRAM_WHY }

const admin = makeViewer({ userId: 1, canDecide: true })
const writer = makeViewer({ userId: 9, canDecide: false })

const linkedin = makeTarget({ id: 11, connector_id: 3, platform: 'linkedin', account_name: 'Triz Ltd', status: 'published', permalink: 'https://linkedin.example/p/1', remote: CAN })
const facebook = makeTarget({ id: 12, connector_id: 1, platform: 'facebook_page', account_name: 'Triz Academy', status: 'published', remote: CAN })
const instagram = makeTarget({ id: 13, connector_id: 2, platform: 'instagram_business', account_name: 'trizacademy', status: 'published', permalink: 'https://instagram.example/p/1', remote: CANNOT })

describe('what may be done to a live account', () => {
  it('offers delete to an administrator on a live account the network allows, and to nobody else', () => {
    assert.equal(canRemoveFrom(linkedin, admin), true)
    assert.equal(canRemoveFrom(linkedin, writer), false, 'a writer is not offered it')
    assert.equal(canRemoveFrom(instagram, admin), false, 'the network does not allow it')
    assert.equal(canRemoveFrom({ ...linkedin, status: 'failed' }, admin), false, 'only an account where the post is live')
    assert.equal(canRemoveFrom({ ...linkedin, status: 'removed' }, admin), false, 'not twice')
  })

  it('offers nothing when the server sent no answer (an older server)', () => {
    const { remote: _remote, ...bare } = linkedin
    void _remote
    assert.deepEqual(remoteOf({}), { can_remove: false, can_edit: false, why_not: null })
    assert.equal(canRemoveFrom(bare, admin), false)
    assert.equal(canEditPublished(makePost({ status: 'published', targets: [bare] }), admin), false)
  })

  it('says why a live account cannot be changed, and says nothing for an account that is not live', () => {
    assert.equal(whyNotSentence(instagram), INSTAGRAM_WHY)
    assert.equal(whyNotSentence(linkedin), null)
    assert.equal(whyNotSentence({ ...instagram, status: 'failed' }), null)
  })

  it('asks the question the owner wrote, naming the network and the account', () => {
    assert.deepEqual(removeConfirm(linkedin), {
      title: 'Delete this post from LinkedIn?',
      description: 'It is removed from Triz Ltd for everyone. This cannot be undone from here; our history keeps a record. To post it again, use Duplicate.',
      label: 'Delete from LinkedIn',
    })
    assert.equal(removeConfirm({ platform: 'facebook_page', account_name: null }).description.slice(0, 40), 'It is removed from Facebook for everyone')
    assert.equal(removedMessage(facebook), 'Deleted from Facebook.')
  })
})

describe('changing the words of a live post', () => {
  it('names the button after the accounts that will take the words, each network once', () => {
    const post = makePost({ status: 'published', targets: [linkedin, facebook, instagram] })
    assert.deepEqual(editableTargets(post).map((target) => target.id), [11, 12])
    assert.equal(updateLabel(post), 'Update on LinkedIn and Facebook')
    assert.equal(updateLabel(makePost({ status: 'published', targets: [linkedin, { ...linkedin, id: 14, account_name: 'Other page' }] })), 'Update on LinkedIn')
    assert.equal(networkNames([{ platform: 'linkedin' }, { platform: 'facebook_page' }, { platform: 'youtube' }]), 'LinkedIn, Facebook and YouTube')
    assert.equal(networkNames([]), '')
  })

  it('is offered to an administrator for a post with a live editable account, never while it is being sent, and not for an account already removed', () => {
    assert.equal(canEditPublished(makePost({ status: 'published', targets: [linkedin] }), admin), true)
    assert.equal(canEditPublished(makePost({ status: 'published', targets: [linkedin] }), writer), false)
    assert.equal(canEditPublished(makePost({ status: 'publishing', targets: [linkedin] }), admin), false)
    assert.equal(canEditPublished(makePost({ status: 'published', targets: [instagram] }), admin), false, 'Instagram cannot be edited')
    assert.equal(canEditPublished(makePost({ status: 'published', targets: [{ ...linkedin, status: 'removed' }, instagram] }), admin), false)
    assert.equal(canEditPublished(makePost({ status: 'failed', targets: [linkedin, makeTarget({ id: 20, status: 'failed' })] }), admin), true, 'one account live, another failed')
  })

  it('counts against the limit that account carries', () => {
    const small = makeAccount({ id: 3, platform: 'linkedin', capabilities: { ...makeAccount().capabilities, max_chars: 10 } })
    const post = makePost({ status: 'published', targets: [linkedin, facebook] })
    const readings = editReadings('Twelve chars', post, [small, makeAccount({ id: 1, platform: 'facebook_page' })])
    assert.deepEqual(readings.map((reading) => [reading.platform, reading.length, reading.limit, reading.state]), [['facebook_page', 12, 3000, 'ok'], ['linkedin', 12, 10, 'over']])
  })

  it('says why the words cannot be sent yet: empty, the same as now, or over a limit', () => {
    const post = makePost({ status: 'published', message: 'Admissions are open.', targets: [linkedin] })
    const small = makeAccount({ id: 3, platform: 'linkedin', capabilities: { ...makeAccount().capabilities, max_chars: 10 } })
    const block = (text: string, accounts = [makeAccount({ id: 3, platform: 'linkedin' })]) => editBlock(text, post.message, editReadings(text, post, accounts))
    assert.equal(block('  \n ')?.kind, 'empty')
    assert.equal(block('Admissions are open.\r\n')?.kind, 'same', 'a trailing line break is not a change')
    assert.equal(block('Admissions are open!'), null)
    const over = block('Twelve chars', [small])
    assert.equal(over?.kind, 'over')
    assert.equal(over?.sentence, 'LinkedIn allows 10 characters; this is 12. Shorten it by 2.')
  })
})

describe('what the server says after the words were sent', () => {
  const result = (target_id: number, platform: SocialEditResult['platform'], outcome: SocialEditResult['outcome'], message: string | null = null, account_name: string | null = 'Acct'): SocialEditResult =>
    ({ target_id, platform, account_name, outcome, message })

  it('lists each account with a word and, when it did not change, the reason', () => {
    const rows = editResultRows([
      result(11, 'linkedin', 'updated'),
      result(12, 'facebook_page', 'failed', 'The permission to publish ended.'),
      result(13, 'instagram_business', 'skipped', INSTAGRAM_WHY, null),
    ])
    assert.deepEqual(rows.map((row) => [row.name, row.word, row.reason]), [
      ['LinkedIn Acct', 'Updated', null],
      ['Facebook Acct', 'Not updated', 'The permission to publish ended.'],
      ['Instagram', 'Skipped', INSTAGRAM_WHY],
    ])
  })

  it('never leaves a failure without a sentence', () => {
    const [failed, skipped] = editResultRows([result(1, 'linkedin', 'failed', null), result(2, 'youtube', 'skipped', '  ')])
    assert.equal(failed.reason, 'The network did not accept the new words.')
    assert.equal(skipped.reason, 'This account does not allow its words to be changed here.')
  })

  it('sums it up: where the words are now, and how many accounts did not change', () => {
    assert.equal(editSummary([result(1, 'linkedin', 'updated'), result(2, 'facebook_page', 'updated')]), 'The new words are live on LinkedIn and Facebook.')
    assert.equal(editSummary([result(1, 'linkedin', 'updated'), result(2, 'facebook_page', 'failed', 'x'), result(3, 'youtube', 'skipped', 'y')]), 'The new words are live on LinkedIn. 2 accounts were not changed.')
    assert.equal(editSummary([result(1, 'linkedin', 'updated'), result(3, 'youtube', 'skipped', 'y')]), 'The new words are live on LinkedIn. 1 account was not changed.')
    assert.equal(editSummary([result(2, 'facebook_page', 'failed', 'x')]), 'No account took the new words. The post keeps the words it had.')
  })

  it('colours the summary by how it went', () => {
    assert.equal(editTone([result(1, 'linkedin', 'updated')]), 'success')
    assert.equal(editTone([result(1, 'linkedin', 'updated'), result(2, 'facebook_page', 'failed', 'x')]), 'warning')
    assert.equal(editTone([result(2, 'facebook_page', 'failed', 'x')]), 'error')
    assert.equal(editTone([result(3, 'youtube', 'skipped', 'y')]), 'neutral')
  })
})
