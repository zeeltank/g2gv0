import { strict as assert } from 'node:assert'
import { describe, it } from 'node:test'
import type { SocialAccount, SocialViewer } from '@/services/social'
import { checksSummary, evaluateChecks, plainLength, type CheckInput } from './composer-checks'
import type { ComposerForm, PickedMedia } from './composer-state'
import { DEFAULT_CAPABILITIES } from './content-rules'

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
const linkedin = account(3, 'linkedin')
const expired = account(4, 'linkedin', { ready: false, publish_status: 'expired', needs_reconnect: true })
const youtube = account(5, 'youtube')

const form = (patch: Partial<ComposerForm> = {}): ComposerForm => ({
  message: 'Open day on Saturday', linkUrl: '', connectorIds: [1], picked: null, saved: null, mode: 'schedule', whenLocal: '2027-01-12T10:30', title: '', madeForKids: false, ...patch,
})
const check = (patch: Partial<CheckInput> = {}) => evaluateChecks({ form: form(), accounts: [facebook, instagram, linkedin, expired, youtube], viewer: admin, now: NOW, needsOtherApprover: false, ...patch })
const photo = (type: string, patch: Partial<PickedMedia> = {}): PickedMedia => ({ file: new File(['x'], 'p', { type }), kind: 'image', mime: type, previewUrl: 'blob:x', width: 1, height: 1, durationMs: null, reading: 'ready', ...patch })
const clip = (seconds: number | null, patch: Partial<PickedMedia> = {}): PickedMedia => ({ file: new File(['x'], 'c.mp4', { type: 'video/mp4' }), kind: 'video', mime: 'video/mp4', previewUrl: 'blob:y', width: 1, height: 1, durationMs: seconds === null ? null : seconds * 1000, reading: 'ready', ...patch })
const MB = 1024 * 1024
/** A file that claims to be this big (a real 350 MB file in a test would only use memory). */
const sized = (file: File, bytes: number): File => Object.defineProperty(file, 'size', { value: bytes })
const bigClip = (megabytes: number, patch: Partial<PickedMedia> = {}): PickedMedia => clip(30, { file: sized(new File(['x'], 'big.mp4', { type: 'video/mp4' }), megabytes * MB), ...patch })
const texts = (checks: ReturnType<typeof check>, level: 'blocker' | 'advice' | 'ok') => checks.lines.filter((line) => line.level === level).map((line) => line.text)

describe('a post that is ready', () => {
  it('everything ticked reads "Ready to send"', () => {
    const checks = check()
    assert.equal(checks.ready, true)
    assert.equal(checksSummary(checks), 'Ready to send')
    assert.deepEqual(texts(checks, 'blocker'), [])
    assert.deepEqual(texts(checks, 'ok').slice(0, 2), ['Posting to Acme 1.', 'Facebook will accept this post.'])
    assert.match(texts(checks, 'ok')[2], /^It goes out on \w{3} \d{1,2} \w{3} 2027, 10:30 (am|AM)/)
  })

  it('names every network that accepts it', () => {
    const checks = check({ form: form({ connectorIds: [1, 2, 3], picked: photo('image/jpeg') }) })
    assert.ok(texts(checks, 'ok').includes('Facebook, Instagram and LinkedIn will accept this post.'))
    assert.ok(texts(checks, 'ok').includes('Posting to Acme 1, Acme 2 and Acme 3.'))
  })

  it('"publish now" needs no date', () => {
    const checks = check({ form: form({ mode: 'now', whenLocal: '' }) })
    assert.equal(checks.ready, true)
    assert.ok(texts(checks, 'ok').includes('It goes out as soon as you publish.'))
  })
})

describe('what stops the big button', () => {
  it('no account, no words', () => {
    const checks = check({ form: form({ connectorIds: [], message: '  \n ' }) })
    assert.deepEqual(texts(checks, 'blocker'), ['Choose at least one account to post to.', 'Write the words for your post.'])
    assert.equal(checksSummary(checks), '2 things to fix')
    assert.equal(checks.ready, false)
    assert.deepEqual(checks.saveBlockers.map((line) => line.id), ['text'], 'a draft needs words, not accounts')
  })

  it('Instagram without a file is blocked, with the server\'s sentence, and the Instagram tab carries the warning', () => {
    const checks = check({ form: form({ connectorIds: [1, 2] }) })
    assert.deepEqual(texts(checks, 'blocker'), ['Instagram needs an image or a video.'])
    assert.deepEqual(checks.platformsWithProblems, ['instagram_business'])
    assert.ok(texts(checks, 'ok').includes('Facebook will accept this post.'))
    assert.equal(checks.blockers[0].target, 'media')
  })

  it('a PNG on Instagram', () => {
    const checks = check({ form: form({ connectorIds: [2], picked: photo('image/png') }) })
    assert.deepEqual(texts(checks, 'blocker'), ['Instagram needs a JPEG image.'])
  })

  it('a text of 2,400 characters on Instagram and LinkedIn: only Instagram is over', () => {
    const checks = check({ form: form({ connectorIds: [2, 3], message: 'a'.repeat(2400), picked: photo('image/jpeg') }) })
    assert.deepEqual(texts(checks, 'blocker'), ['Instagram allows 2,200 characters; this is 2,400.'])
    assert.equal(checks.blockers[0].target, 'text')
    assert.deepEqual(checks.platformsWithProblems, ['instagram_business'])
    assert.ok(texts(checks, 'ok').includes('LinkedIn will accept this post.'))
  })

  it('says the link is part of the count when there is one', () => {
    const checks = check({ form: form({ connectorIds: [2], message: 'a'.repeat(2200), linkUrl: 'https://example.com', picked: photo('image/jpeg') }) })
    assert.match(texts(checks, 'blocker')[0], /^Instagram allows 2,200 characters; this is 2,221\. The link is part of it\.$/)
  })

  it('a video that is too long for one network', () => {
    const checks = check({ form: form({ connectorIds: [1, 2, 3], picked: clip(17 * 60) }) })
    assert.deepEqual(texts(checks, 'blocker'), ['Instagram takes videos up to 15 minutes. This one is 17 minutes.'])
  })

  it('a MOV video on LinkedIn, and a video over a network\'s size limit, in the server\'s words, pointing at the file', () => {
    const mov = check({ form: form({ connectorIds: [1, 3], picked: clip(10, { mime: 'video/quicktime', file: new File(['x'], 'holiday.mov', { type: 'video/quicktime' }) }) }), accounts: [facebook, linkedin] })
    assert.deepEqual(texts(mov, 'blocker'), ['LinkedIn takes MP4 videos only. Save the video as an MP4 and try again.'])
    assert.equal(mov.blockers[0].target, 'media')
    assert.deepEqual(mov.platformsWithProblems, ['linkedin'])
    const big = check({ form: form({ connectorIds: [1, 2], picked: bigClip(350) }), accounts: [facebook, instagram] })
    assert.deepEqual(texts(big, 'blocker'), ['Instagram takes videos up to 300 MB. This one is 350 MB.'])
    assert.equal(big.blockers[0].target, 'media')
    assert.ok(texts(big, 'ok').includes('Facebook will accept this post.'), 'Facebook has no size limit of its own')
  })

  it('a video still being read cannot be sent yet, one that cannot be read is only advice', () => {
    const reading = check({ form: form({ connectorIds: [1], picked: clip(null, { reading: 'reading' }) }) })
    assert.deepEqual(texts(reading, 'blocker'), ['Checking the file…'])
    assert.equal(reading.saveBlockers.length, 0, 'a draft can be saved while the file is read')
    const unreadable = check({ form: form({ connectorIds: [1], picked: clip(null, { reading: 'unreadable' }) }) })
    assert.equal(unreadable.ready, true)
    assert.match(texts(unreadable, 'advice')[0], /could not read the length of the video/)
  })

  it('an account that cannot publish, said differently to an administrator and to a writer', () => {
    const asAdmin = check({ form: form({ connectorIds: [1, 4] }) })
    assert.match(texts(asAdmin, 'blocker')[0], /^Acme 4 cannot publish right now\. Renew publishing on the Connectors screen/)
    const asWriter = check({ form: form({ connectorIds: [1, 4] }), viewer: writer })
    assert.match(texts(asWriter, 'blocker')[0], /ask an administrator to renew publishing/)
    assert.deepEqual(asAdmin.platformsWithProblems, ['linkedin'])
  })

  it('a text with many line breaks counts as the person sees it (a line break is one character); only a text that is really too long is stopped by the most a post may hold', () => {
    const many = `${'x\n'.repeat(1499)}x`                            // 1,500 characters and 1,499 line breaks: 2,999 as seen, 4,498 if every break counted twice
    const fits = check({ form: form({ connectorIds: [1], message: many }), maxChars: 3000 })
    assert.equal(fits.ready, true, 'well inside the limit even with all its line breaks')
    assert.equal(fits.lines.some((line) => line.id === 'text-cap'), false)
    const mixed = `${'x'.repeat(40)}\n`.repeat(70).concat('x'.repeat(100)) // 70 x 41 + 100 = 2,970 as seen (the old rule counted 3,040 and refused it)
    assert.equal(check({ form: form({ connectorIds: [1], message: mixed }), maxChars: 3000 }).ready, true)
    const tight = 'x'.repeat(48).concat('\n').repeat(62).concat('x'.repeat(6)) // 62 x 49 + 6 = 3,044: too many for Facebook already
    const caught = check({ form: form({ connectorIds: [1], message: tight }), maxChars: 3000 })
    assert.deepEqual(texts(caught, 'blocker'), ['Facebook allows 3,000 characters; this is 3,044.'], 'the network line says it; the cap line stays quiet')
    const plain = check({ form: form({ connectorIds: [], message: 'x'.repeat(3100) }), maxChars: 3000 })
    assert.ok(texts(plain, 'blocker').includes('The text is 3,100 characters; a post can hold at most 3,000.'))
    assert.deepEqual(plain.saveBlockers.map((line) => line.id), ['text-cap'], 'the server refuses even the draft')
    const justOver = check({ form: form({ connectorIds: [], message: `${many}xx` }), maxChars: 3000 }) // 3,001 as seen
    assert.ok(texts(justOver, 'blocker').includes('The text is 3,001 characters; a post can hold at most 3,000.'))
    const noLimit = check({ form: form({ connectorIds: [], message: 'x'.repeat(3100) }) })
    assert.equal(noLimit.lines.some((line) => line.id === 'text-cap'), false, 'without the limit the check does not run')
  })

  it('a link that is not a web address stops even a draft', () => {
    const checks = check({ form: form({ linkUrl: 'example.com' }) })
    assert.deepEqual(texts(checks, 'blocker'), ['The link must be a full web address, like https://example.com/page.'])
    assert.deepEqual(checks.saveBlockers.map((line) => line.id), ['link'])
  })
})

describe('YouTube (a channel is an account like the others; the title and a video are what it adds)', () => {
  const onChannel = (patch: Partial<ComposerForm> = {}) => form({ connectorIds: [5], picked: clip(30), title: 'Open day 2027', ...patch })

  it('a video and a title are needed, said in the server\'s words, each pointing at its own part; a draft needs neither', () => {
    const empty = check({ form: form({ connectorIds: [5] }) })
    assert.deepEqual(texts(empty, 'blocker'), ['YouTube needs a video.', 'YouTube needs a title.'])
    assert.deepEqual(empty.blockers.map((line) => line.target), ['media', 'youtube'])
    assert.deepEqual(empty.platformsWithProblems, ['youtube'])
    assert.equal(empty.saveBlockers.length, 0, 'a draft can be saved without a video or a title')
    assert.equal(check({ form: onChannel() }).ready, true)
    assert.ok(texts(check({ form: onChannel() }), 'ok').includes('YouTube will accept this post.'))
  })

  it('a photo is refused like no file at all, even when other networks take it', () => {
    const checks = check({ form: form({ connectorIds: [1, 5], picked: photo('image/jpeg'), title: 'Open day' }) })
    assert.deepEqual(texts(checks, 'blocker'), ['YouTube needs a video.'])
    assert.ok(texts(checks, 'ok').includes('Facebook will accept this post.'))
    assert.deepEqual(check({ form: form({ connectorIds: [1, 2, 3, 5], picked: clip(30), title: 'Open day' }) }).blockers, [], 'a video may go to every network at once')
  })

  it('a MOV video is refused: YouTube takes MP4 only', () => {
    const mov = clip(30, { mime: 'video/quicktime', file: new File(['x'], 'holiday.mov', { type: 'video/quicktime' }) })
    assert.deepEqual(texts(check({ form: onChannel({ picked: mov }) }), 'blocker'), ['YouTube takes MP4 videos only. Save the video as an MP4 and try again.'])
  })

  it('a title of 100 characters is fine; one of 101 stops even a draft, with the server\'s sentence', () => {
    assert.equal(check({ form: onChannel({ title: 'x'.repeat(100) }) }).ready, true)
    const long = check({ form: onChannel({ title: ` ${'x'.repeat(101)} ` }) })
    assert.deepEqual(texts(long, 'blocker'), ['The YouTube title is 101 characters; YouTube allows 100.'])
    assert.deepEqual(long.saveBlockers.map((line) => line.id), ['youtube_title_long'])
    assert.equal(long.blockers[0].target, 'youtube')
    assert.deepEqual(texts(check({ form: onChannel({ title: '   ' }) }), 'blocker'), ['YouTube needs a title.'], 'spaces are no title')
  })

  it('< or > in the title stops even a draft; in the description it stops the send only and points at the words', () => {
    const inTitle = check({ form: onChannel({ title: 'Open <day>' }) })
    assert.deepEqual(texts(inTitle, 'blocker'), ['YouTube does not accept < or > in the title or the description.'])
    assert.deepEqual(inTitle.saveBlockers.map((line) => line.id), ['youtube_bad_characters'])
    assert.equal(inTitle.blockers[0].target, 'youtube')
    const inWords = check({ form: onChannel({ message: 'Come <now>' }) })
    assert.deepEqual(texts(inWords, 'blocker'), ['YouTube does not accept < or > in the title or the description.'])
    assert.equal(inWords.saveBlockers.length, 0)
    assert.equal(inWords.blockers[0].target, 'text')
  })

  it('the title is not judged when no YouTube account is chosen, even if one was typed earlier', () => {
    assert.equal(check({ form: form({ connectorIds: [1], title: 'x'.repeat(300) }) }).ready, true)
  })

  it('says that the link goes to the end of the description', () => {
    const checks = check({ form: onChannel({ linkUrl: 'https://example.com/open-day' }) })
    assert.ok(texts(checks, 'advice').includes('YouTube has no link field, so the link is added to the end of the description.'))
    assert.equal(texts(check({ form: onChannel() }), 'advice').some((line) => line.includes('YouTube has no link field')), false)
  })
})

describe('the time', () => {
  it('an administrator who schedules needs a time in the future', () => {
    assert.deepEqual(texts(check({ form: form({ whenLocal: '' }) }), 'blocker'), ['Choose a date and time, or switch to Publish now.'])
    const past = check({ form: form({ whenLocal: '2026-12-29T15:20' }) })
    assert.deepEqual(texts(past, 'blocker'), ['Choose a time in the future.'])
    assert.deepEqual(past.saveBlockers.map((line) => line.id), ['when'])
    assert.equal(check({ form: form({ whenLocal: '2026-12-29T15:21' }) }).ready, true)
  })

  it('a writer\'s preferred date is optional, and refused only when it is in the past', () => {
    const none = check({ viewer: writer, form: form({ whenLocal: '' }) })
    assert.equal(none.ready, true)
    assert.ok(texts(none, 'ok').includes('No preferred date. An administrator chooses the time.'))
    assert.match(texts(check({ viewer: writer }), 'ok')[2], /^Preferred date: .* An administrator confirms it\.$/)
    assert.deepEqual(texts(check({ viewer: writer, form: form({ whenLocal: '2026-12-01T10:00' }) }), 'blocker'), ['Choose a date in the future, or clear it.'])
  })
})

describe('advice does not stop anything', () => {
  it('an account whose permission ends soon', () => {
    const ending = account(5, 'facebook_page', { publish_expires_at: local(2027, 1, 1, 12).toISOString(), needs_reconnect: true })
    const checks = check({ form: form({ connectorIds: [5] }), accounts: [ending] })
    assert.equal(checks.ready, true)
    assert.match(texts(checks, 'advice')[0], /^Acme 5: Publishing ends in 3 days\./)
  })

  it('links: Instagram carries the link in the caption, a file moves it into the text elsewhere', () => {
    const instagramLink = check({ form: form({ connectorIds: [2], linkUrl: 'https://example.com', picked: photo('image/jpeg') }) })
    assert.ok(texts(instagramLink, 'advice').includes('Instagram does not make links clickable, so the link is added to the end of the caption.'))
    const withFile = check({ form: form({ connectorIds: [1], linkUrl: 'https://example.com', picked: photo('image/png') }) })
    assert.ok(texts(withFile, 'advice').includes('With a picture or video attached, the link is added to the end of the text on Facebook and LinkedIn.'))
    const textOnly = check({ form: form({ connectorIds: [1], linkUrl: 'https://example.com' }) })
    assert.deepEqual(texts(textOnly, 'advice'), [])
  })

  it('a second approver is needed', () => {
    const checks = check({ needsOtherApprover: true })
    assert.equal(checks.ready, true)
    assert.deepEqual(texts(checks, 'advice'), ['Another administrator must approve this before it goes out.'])
  })

  it('an administrator who must submit like a writer only suggests a date, so none is needed', () => {
    const noDate = check({ form: form({ whenLocal: '' }), needsOtherApprover: true })
    assert.equal(noDate.ready, true)
    assert.ok(texts(noDate, 'ok').includes('No preferred date. Another administrator chooses the time.'))
    const withDate = check({ needsOtherApprover: true })
    assert.match(texts(withDate, 'ok').at(-1) ?? '', /^Preferred date: .* Another administrator confirms it\.$/)
    const past = check({ form: form({ whenLocal: '2026-12-01T10:00' }), needsOtherApprover: true })
    assert.deepEqual(texts(past, 'blocker'), ['Choose a date in the future, or clear it.'])
  })
})

describe('plain counting', () => {
  it('counts the words without the spaces around them', () => {
    assert.equal(plainLength('  hello  '), 5)
    assert.equal(plainLength('😀'), 1)
  })
})
