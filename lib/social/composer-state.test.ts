import { strict as assert } from 'node:assert'
import { describe, it } from 'node:test'
import type { SocialAccount, SocialMedia, SocialPost, SocialViewer } from '@/services/social'
import { DEFAULT_CAPABILITIES } from './content-rules'
import {
  accountState, buildInput, changesOf, initialForm, mediaFacts, plannedFor, platformsOf, sentenceList, toggleAccount, type ComposerForm, type PickedMedia,
} from './composer-state'

const local = (y: number, m: number, d: number, h = 0, mi = 0) => new Date(y, m - 1, d, h, mi, 0, 0)
const NOW = local(2026, 12, 29, 15, 20)

const admin: SocialViewer = { userId: 7, canDecide: true, requireSecondApprover: false }
const writer: SocialViewer = { userId: 9, canDecide: false, requireSecondApprover: false }

const account = (id: number, platform: SocialAccount['platform'], patch: Partial<SocialAccount> = {}): SocialAccount => ({
  id, platform, name: `Account ${id}`, account_name: `Acme ${id}`, ready: true, publish_status: 'granted', publish_error: null, publish_expires_at: null, needs_reconnect: false,
  capabilities: DEFAULT_CAPABILITIES[platform], ...patch,
})
const facebook = account(1, 'facebook_page')
const instagram = account(2, 'instagram_business')
const linkedin = account(3, 'linkedin', { ready: false, publish_status: 'expired', needs_reconnect: true })
const accounts = [facebook, instagram, linkedin]

const media = (patch: Partial<SocialMedia> = {}): SocialMedia => ({ kind: 'image', url: 'https://cdn.example/a.jpg', mime: 'image/jpeg', size: 1000, width: 800, height: 800, duration_ms: null, ...patch })

const post = (patch: Partial<SocialPost> = {}): SocialPost => ({
  id: 11, message: 'Open day on Saturday', link_url: 'https://example.com/open-day', image_url: null, media: null, title: null, made_for_kids: false, status: 'draft', content_hash: 'h', decision_note: null, created_by: 9,
  created_by_name: 'Maya', approved_by_name: null, approved_at: null, scheduled_for: null, planned_for: null, created_at: null, updated_at: null,
  targets: [{ id: 1, connector_id: 1, platform: 'facebook_page', account_name: 'Acme 1', status: 'pending', permalink: null, published_at: null, error: null, error_code: null, attempts: 0, next_attempt_at: null }],
  deletable: true, locked: false, ...patch,
})

const picked = (patch: Partial<PickedMedia> = {}): PickedMedia => ({
  file: new File(['x'], 'photo.jpg', { type: 'image/jpeg', lastModified: 5 }), kind: 'image', mime: 'image/jpeg', previewUrl: 'blob:x', width: 100, height: 100, durationMs: null, reading: 'ready', ...patch,
})

describe('what an account can be used for', () => {
  it('a ready account is usable, with a warning when its permission ends within a week', () => {
    assert.deepEqual(accountState(facebook, NOW), { selectable: true, reason: null, warning: null, fixOnConnectors: false })
    const soon = accountState(account(4, 'facebook_page', { publish_expires_at: local(2027, 1, 3, 12).toISOString(), needs_reconnect: true }), NOW)
    assert.equal(soon.selectable, true)
    // 29 Dec 15:20 to 3 Jan 12:00 is 4 days 20 hours: shown as 5 days (rounded up, so the warning is never late)
    assert.equal(soon.warning, 'Publishing ends in 5 days. An administrator should renew it on the Connectors screen.')
    const tomorrow = accountState(account(4, 'facebook_page', { publish_expires_at: local(2026, 12, 30, 9).toISOString() }), NOW)
    assert.match(tomorrow.warning ?? '', /ends tomorrow/)
    const later = accountState(account(4, 'facebook_page', { publish_expires_at: local(2027, 2, 1).toISOString() }), NOW)
    assert.equal(later.warning, null)
  })

  it('an account that cannot publish is disabled with ONE plain sentence', () => {
    const never = accountState(account(5, 'linkedin', { ready: false, publish_status: null }), NOW)
    assert.equal(never.selectable, false)
    assert.equal(never.reason, 'Publishing is not switched on. An administrator does this on the Connectors screen.')
    for (const status of ['expired', 'refused']) {
      assert.equal(accountState(account(5, 'linkedin', { ready: false, publish_status: status }), NOW).reason, 'Publishing needs renewing on the Connectors screen.', status)
    }
    assert.equal(accountState(linkedin, NOW).reason, 'Publishing needs renewing on the Connectors screen.')
    assert.equal(accountState(linkedin, NOW).fixOnConnectors, true)
  })

  it('is chosen and un-chosen one at a time, never past the limit, never when it cannot publish', () => {
    assert.deepEqual(toggleAccount([], 1, accounts, 10, NOW), [1])
    assert.deepEqual(toggleAccount([1], 2, accounts, 10, NOW), [1, 2])
    assert.deepEqual(toggleAccount([1, 2], 1, accounts, 10, NOW), [2])
    assert.deepEqual(toggleAccount([1], 3, accounts, 10, NOW), [1], 'LinkedIn cannot publish')
    assert.deepEqual(toggleAccount([1], 2, accounts, 1, NOW), [1], 'only one account allowed')
    assert.deepEqual(toggleAccount([3], 3, accounts, 10, NOW), [], 'an account that cannot publish can still be taken off')
    assert.deepEqual(platformsOf([1, 3], accounts), ['facebook_page', 'linkedin'])
    assert.equal(sentenceList(['A']), 'A')
    assert.equal(sentenceList(['A', 'B', 'C']), 'A, B and C')
  })
})

describe('how a post starts', () => {
  it('a new post is empty, with the account filter that was already chosen', () => {
    const start = initialForm({ post: null, accounts, viewer: admin, now: NOW, initialConnectorIds: [2] })
    assert.equal(start.form.message, '')
    assert.deepEqual(start.form.connectorIds, [2])
    assert.equal(start.form.whenLocal, '')
    assert.equal(start.form.mode, 'schedule')
  })

  it('falls back to what was chosen last time, then to the only account that can publish, and never to one that cannot', () => {
    assert.deepEqual(initialForm({ post: null, accounts, viewer: admin, now: NOW, remembered: [1, 2] }).form.connectorIds, [1, 2])
    assert.deepEqual(initialForm({ post: null, accounts, viewer: admin, now: NOW, remembered: [3] }).form.connectorIds, [], 'the remembered account cannot publish now, and two others can')
    assert.deepEqual(initialForm({ post: null, accounts: [facebook, linkedin], viewer: admin, now: NOW }).form.connectorIds, [1], 'one account can publish: it is chosen')
    assert.deepEqual(initialForm({ post: null, accounts, viewer: admin, now: NOW }).form.connectorIds, [], 'two can publish: the person chooses')
    assert.deepEqual(initialForm({ post: null, accounts, viewer: admin, now: NOW, initialConnectorIds: [9], remembered: [1] }).form.connectorIds, [1], 'an unknown account is ignored')
  })

  it('a post started from the calendar carries the time that was clicked', () => {
    const start = initialForm({ post: null, accounts, viewer: admin, now: NOW, initialPlannedFor: local(2027, 1, 12, 9) })
    assert.equal(start.form.whenLocal, '2027-01-12T09:00')
  })

  it('an existing post opens as saved', () => {
    const saved = post({ media: media(), planned_for: local(2027, 1, 12, 10, 30).toISOString() })
    const start = initialForm({ post: saved, accounts, viewer: admin, now: NOW })
    assert.equal(start.form.message, 'Open day on Saturday')
    assert.equal(start.form.linkUrl, 'https://example.com/open-day')
    assert.deepEqual(start.form.connectorIds, [1])
    assert.equal(start.form.whenLocal, '2027-01-12T10:30')
    assert.equal(start.form.saved?.media.url, 'https://cdn.example/a.jpg')
    assert.deepEqual(changesOf(start.form, admin, start.baseline), { any: false, content: false })
  })

  it('a scheduled post opens on its scheduled time; a time that has passed is cleared so a new one is chosen', () => {
    const scheduled = post({ status: 'scheduled', scheduled_for: local(2027, 1, 12, 10, 30).toISOString() })
    assert.equal(initialForm({ post: scheduled, accounts, viewer: admin, now: NOW }).form.whenLocal, '2027-01-12T10:30')
    const failed = post({ status: 'failed', scheduled_for: local(2026, 12, 20, 10, 30).toISOString() })
    assert.equal(initialForm({ post: failed, accounts, viewer: admin, now: NOW }).form.whenLocal, '')
  })

  it('an account that is no longer connected is reported, left out of the form, and counts as a change', () => {
    const gone = post({ targets: [...post().targets, { id: 2, connector_id: 99, platform: 'linkedin', account_name: 'Old page', status: 'pending', permalink: null, published_at: null, error: null, error_code: null, attempts: 0, next_attempt_at: null }] })
    const start = initialForm({ post: gone, accounts, viewer: admin, now: NOW })
    assert.deepEqual(start.form.connectorIds, [1])
    assert.deepEqual(start.removedAccounts.map((target) => target.account_name), ['Old page'])
    assert.deepEqual(changesOf(start.form, admin, start.baseline), { any: true, content: true })
  })
})

describe('what has changed', () => {
  const start = initialForm({ post: post({ planned_for: local(2027, 1, 12, 10, 30).toISOString() }), accounts, viewer: writer, now: NOW })
  const edit = (patch: Partial<ComposerForm>): ComposerForm => ({ ...start.form, ...patch })

  it('typing, a link, an account or a file changes the content; a date alone does not', () => {
    assert.deepEqual(changesOf(edit({ message: 'Open day on Sunday' }), writer, start.baseline), { any: true, content: true })
    assert.deepEqual(changesOf(edit({ linkUrl: ' https://example.com/open-day ' }), writer, start.baseline), { any: false, content: false }, 'spaces around a link are not a change')
    assert.deepEqual(changesOf(edit({ connectorIds: [1, 2] }), writer, start.baseline), { any: true, content: true })
    assert.deepEqual(changesOf(edit({ picked: picked() }), writer, start.baseline), { any: true, content: true })
    assert.deepEqual(changesOf(edit({ whenLocal: '2027-01-13T10:30' }), writer, start.baseline), { any: true, content: false })
    assert.deepEqual(changesOf(edit({ whenLocal: '' }), writer, start.baseline), { any: true, content: false })
  })

  it('the title and the "made for kids" answer are part of what an approval covers; spaces around the title are not a change', () => {
    assert.deepEqual(changesOf(edit({ title: 'Open day' }), writer, start.baseline), { any: true, content: true })
    assert.deepEqual(changesOf(edit({ madeForKids: true }), writer, start.baseline), { any: true, content: true })
    assert.deepEqual(changesOf(edit({ title: '   ' }), writer, start.baseline), { any: false, content: false })
    const youtubePost = initialForm({ post: post({ title: 'Open day', made_for_kids: true }), accounts, viewer: writer, now: NOW })
    assert.equal(youtubePost.form.title, 'Open day')
    assert.equal(youtubePost.form.madeForKids, true)
    assert.deepEqual(changesOf(youtubePost.form, writer, youtubePost.baseline), { any: false, content: false })
    assert.deepEqual(changesOf({ ...youtubePost.form, title: ' Open day ' }, writer, youtubePost.baseline), { any: false, content: false })
    assert.deepEqual(changesOf({ ...youtubePost.form, title: 'Open day 2027' }, writer, youtubePost.baseline), { any: true, content: true })
    assert.deepEqual(changesOf({ ...youtubePost.form, madeForKids: false }, writer, youtubePost.baseline), { any: true, content: true })
  })

  it('a post with no title and no answer opens with an empty title and "No"', () => {
    assert.equal(start.form.title, '')
    assert.equal(start.form.madeForKids, false)
  })

  it('the order of the accounts does not matter', () => {
    const two = initialForm({ post: post({ targets: [1, 2].map((id) => ({ ...post().targets[0], id, connector_id: id })) }), accounts, viewer: writer, now: NOW })
    assert.deepEqual(changesOf({ ...two.form, connectorIds: [2, 1] }, writer, two.baseline), { any: false, content: false })
  })

  it('for an administrator the mode decides whether the time is part of the post', () => {
    const adminStart = initialForm({ post: post({ planned_for: local(2027, 1, 12, 10, 30).toISOString() }), accounts, viewer: admin, now: NOW })
    assert.deepEqual(changesOf({ ...adminStart.form, mode: 'now' }, admin, adminStart.baseline), { any: true, content: false })
  })
})

describe('what is sent', () => {
  const base: ComposerForm = { message: ' Hello ', linkUrl: ' https://example.com/a ', connectorIds: [2, 1], picked: null, saved: null, mode: 'schedule', whenLocal: '2027-01-12T10:30', title: '  Open day  ', madeForKids: true }

  it('words, link, accounts and the time as an instant', () => {
    assert.deepEqual(buildInput(base, admin, false), {
      message: ' Hello ', linkUrl: 'https://example.com/a', connectorIds: [2, 1], image: null, video: null, removeMedia: false, plannedFor: local(2027, 1, 12, 10, 30).toISOString(),
    })
  })

  it('the title and the "made for kids" answer travel only when a chosen network asks for them (then the title is trimmed)', () => {
    assert.equal('title' in buildInput(base, admin, false), false, 'no YouTube account: nothing about a title is sent')
    assert.equal('madeForKids' in buildInput(base, admin, false), false)
    const withVideoFields = buildInput(base, admin, false, true)
    assert.equal(withVideoFields.title, 'Open day')
    assert.equal(withVideoFields.madeForKids, true)
    assert.equal(buildInput({ ...base, madeForKids: false }, admin, false, true).madeForKids, false)
  })

  it('"publish now" has no date; a writer\'s preferred date is kept whatever the mode says', () => {
    assert.equal(buildInput({ ...base, mode: 'now' }, admin, false).plannedFor, null)
    assert.equal(buildInput({ ...base, mode: 'now' }, writer, false).plannedFor, local(2027, 1, 12, 10, 30).toISOString())
    assert.equal(plannedFor({ mode: 'schedule', whenLocal: '' }, admin), null)
  })

  it('an image goes in image, a video in video, and a picked file replaces the saved one without removing it', () => {
    const photo = picked()
    const sendImage = buildInput({ ...base, picked: photo, saved: { media: media() } }, admin, true)
    assert.equal(sendImage.image, photo.file)
    assert.equal(sendImage.video, null)
    assert.equal(sendImage.removeMedia, false)
    const clip = picked({ kind: 'video', mime: 'video/mp4', file: new File(['v'], 'clip.mp4', { type: 'video/mp4' }), durationMs: 12_000 })
    const sendVideo = buildInput({ ...base, picked: clip }, admin, false)
    assert.equal(sendVideo.video, clip.file)
    assert.equal(sendVideo.image, null)
  })

  it('takes the saved file off only when the post has one and the slot was emptied', () => {
    assert.equal(buildInput(base, admin, true).removeMedia, true)
    assert.equal(buildInput(base, admin, false).removeMedia, false)
    assert.equal(buildInput({ ...base, saved: { media: media() } }, admin, true).removeMedia, false)
  })
})

describe('what the rules judge', () => {
  it('the file that would be on the post: the picked one first, else the saved one, else nothing', () => {
    assert.deepEqual(mediaFacts({ picked: null, saved: null }), { kind: null, mime: null, durationMs: null, sizeBytes: null })
    assert.deepEqual(mediaFacts({ picked: null, saved: { media: media({ kind: 'video', mime: 'video/mp4', duration_ms: 5000, size: 7000 }) } }), { kind: 'video', mime: 'video/mp4', durationMs: 5000, sizeBytes: 7000 })
    assert.deepEqual(mediaFacts({ picked: picked({ mime: 'image/png', file: new File(['xy'], 'a.png', { type: 'image/png' }) }), saved: { media: media() } }), { kind: 'image', mime: 'image/png', durationMs: null, sizeBytes: 2 })
  })

  it('a picked file is judged by the type its check found (from the name when the browser gave none), not by the raw one', () => {
    const mov = picked({ kind: 'video', mime: 'video/quicktime', file: new File(['v'], 'holiday.mov', { type: '' }), durationMs: 9000 })
    assert.equal(mediaFacts({ picked: mov, saved: null }).mime, 'video/quicktime')
  })
})
