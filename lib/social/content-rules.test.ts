import { strict as assert } from 'node:assert'
import { describe, it } from 'node:test'
import type { SocialPlatform } from '@/services/social'
import {
  DEFAULT_CAPABILITIES, NO_MEDIA, capabilitiesFor, characterCount, counterReadings, counterState, durationText, isValidLink, limitSentence, normaliseNewlines, numberFormat, phpTrim, sentText,
  textLength, titleRule, violations, type MediaFacts, type RuleInput,
} from './content-rules'

const FB: SocialPlatform = 'facebook_page'
const IG: SocialPlatform = 'instagram_business'
const LI: SocialPlatform = 'linkedin'
const YT: SocialPlatform = 'youtube'

const MB = 1024 * 1024
const image = (mime: string): MediaFacts => ({ kind: 'image', mime, durationMs: null, sizeBytes: 1000 })
const video = (seconds: number | null, patch: Partial<MediaFacts> = {}): MediaFacts => ({ kind: 'video', mime: 'video/mp4', durationMs: seconds === null ? null : Math.round(seconds * 1000), sizeBytes: 5 * MB, ...patch })
const input = (patch: Partial<RuleInput> & { platforms: SocialPlatform[] }): RuleInput => ({ message: 'Hello', linkUrl: null, media: NO_MEDIA, ...patch })
const codes = (rule: RuleInput) => violations(rule).map((violation) => violation.code)
const messages = (rule: RuleInput) => violations(rule).map((violation) => violation.message)

describe('counting the way the server counts', () => {
  it('trims only what PHP trims and counts characters, not UTF-16 units', () => {
    assert.equal(phpTrim(' \t\r\n hello \n\0'), 'hello')
    // a no-break space is not trimmed by PHP's trim(), but JavaScript's trim() would remove it
    assert.equal(phpTrim(' hi '), ' hi ')
    assert.equal(characterCount('😀😀'), 2)
    assert.equal('😀😀'.length, 4)
    assert.equal(characterCount('हिन्दी'), 6)
    assert.equal(normaliseNewlines('a\r\nb\rc'), 'a\nb\nc', 'the server turns "\\r\\n" and a lone "\\r" into "\\n"')
  })

  it('adds the link to the words where the network has no link field, exactly as SocialPlatforms::text()', () => {
    const words = { message: '  Open day  ', linkUrl: 'https://example.com/a' }
    assert.equal(sentText(words, FB, false), 'Open day')
    assert.equal(sentText(words, LI, false), 'Open day')
    assert.equal(sentText(words, FB, true), 'Open day\n\nhttps://example.com/a')
    assert.equal(sentText(words, LI, true), 'Open day\n\nhttps://example.com/a')
    assert.equal(sentText(words, IG, false), 'Open day\n\nhttps://example.com/a', 'Instagram always carries the link inside the caption')
    assert.equal(sentText({ message: 'Open day', linkUrl: '   ' }, IG, false), 'Open day')
    assert.equal(sentText({ message: 'Open day', linkUrl: null }, IG, true), 'Open day')
    assert.equal(textLength(words, IG, false), characterCount('Open day') + 2 + characterCount('https://example.com/a'))
  })

  it('counts a line break as ONE character, as the person sees it, whether it was typed as "\\n" or arrived as "\\r\\n"', () => {
    const count = (message: string) => textLength({ message, linkUrl: null }, FB, false)
    assert.equal(count('one\ntwo'), 7)
    assert.equal(count('one\r\ntwo'), 7, 'the same text typed with Windows line breaks')
    assert.equal(count('  one\n\ntwo \n'), 8, 'the ends are trimmed, the blank line inside counts as two line breaks')
    assert.equal(count('😀\n😀'), 3)
    assert.equal(count(''), 0)
    const many = `${'x\n'.repeat(1499)}x` // 1,500 visible characters and 1,499 line breaks
    assert.equal(count(many), 2999)
    assert.deepEqual(codes(input({ platforms: [FB], message: many })), [], '2,999 characters with 1,499 line breaks fit the 3,000 of Facebook')
    assert.deepEqual(codes(input({ platforms: [FB], message: `${many}xx` })), ['facebook_text_long'], '3,001 do not')
  })

  it('formats numbers and durations like the server', () => {
    assert.equal(numberFormat(3000), '3,000')
    assert.equal(numberFormat(2200), '2,200')
    assert.equal(durationText(1), '1 seconds', 'the server does not make it singular')
    assert.equal(durationText(119), '119 seconds')
    assert.equal(durationText(120), '2 minutes')
    assert.equal(durationText(121), '2 minutes 1 seconds')
    assert.equal(durationText(1800), '30 minutes')
    assert.equal(durationText(2400), '40 minutes')
    assert.equal(durationText(2430), '40 minutes 30 seconds', 'the seconds left over are said, not dropped')
    assert.equal(durationText(2459), '40 minutes 59 seconds')
  })
})

describe('the built-in rules are the server\'s table', () => {
  it('Facebook 40 minutes and no size limit of its own; Instagram Reels MP4 or MOV, 3 s to 15 min, 300 MB; LinkedIn MP4 only, 3 s to 30 min, 500 MB', () => {
    assert.deepEqual(
      [DEFAULT_CAPABILITIES.facebook_page.max_video_seconds, DEFAULT_CAPABILITIES.facebook_page.min_video_seconds, DEFAULT_CAPABILITIES.facebook_page.max_video_mb],
      [2400, null, null],
    )
    assert.deepEqual(
      [DEFAULT_CAPABILITIES.instagram_business.min_video_seconds, DEFAULT_CAPABILITIES.instagram_business.max_video_seconds, DEFAULT_CAPABILITIES.instagram_business.max_video_mb],
      [3, 900, 300],
    )
    assert.deepEqual(
      [DEFAULT_CAPABILITIES.linkedin.min_video_seconds, DEFAULT_CAPABILITIES.linkedin.max_video_seconds, DEFAULT_CAPABILITIES.linkedin.max_video_mb],
      [3, 1800, 500],
    )
    assert.deepEqual(DEFAULT_CAPABILITIES.linkedin.video_types, ['video/mp4'])
    assert.deepEqual(DEFAULT_CAPABILITIES.facebook_page.video_types, ['video/mp4', 'video/quicktime'])
    assert.deepEqual(DEFAULT_CAPABILITIES.instagram_business.video_types, ['video/mp4', 'video/quicktime'])
    assert.equal(DEFAULT_CAPABILITIES.instagram_business.text, false)
    assert.deepEqual(DEFAULT_CAPABILITIES.instagram_business.image_types, ['image/jpeg'])
    assert.deepEqual([DEFAULT_CAPABILITIES.facebook_page.max_chars, DEFAULT_CAPABILITIES.instagram_business.max_chars, DEFAULT_CAPABILITIES.linkedin.max_chars], [3000, 2200, 3000])
  })
})

describe('platform rules (the cases of the contract, section 5, with the server\'s codes)', () => {
  const cases: { name: string; rule: RuleInput; expected: string[] }[] = [
    { name: 'text only is fine on Facebook and LinkedIn', rule: input({ platforms: [FB, LI] }), expected: [] },
    { name: 'text only is NOT fine on Instagram', rule: input({ platforms: [IG] }), expected: ['instagram_needs_media'] },
    { name: 'Instagram with a JPEG image is fine', rule: input({ platforms: [IG], media: image('image/jpeg') }), expected: [] },
    { name: 'Instagram refuses a PNG image (its own code)', rule: input({ platforms: [IG], media: image('image/png') }), expected: ['instagram_needs_jpeg'] },
    { name: 'Facebook and LinkedIn take PNG', rule: input({ platforms: [FB, LI], media: image('image/png') }), expected: [] },
    { name: 'an image with no recorded type is refused like the server does', rule: input({ platforms: [FB], media: { kind: 'image', mime: null, durationMs: null, sizeBytes: 10 } }), expected: ['facebook_image_type'] },
    { name: 'a GIF is refused on every network', rule: input({ platforms: [FB, IG, LI], media: image('image/gif') }), expected: ['facebook_image_type', 'instagram_needs_jpeg', 'linkedin_image_type'] },
    { name: 'Instagram video of exactly 3 seconds is fine', rule: input({ platforms: [IG], media: video(3) }), expected: [] },
    { name: 'Instagram video 2.9 seconds is too short', rule: input({ platforms: [IG], media: video(2.9) }), expected: ['instagram_video_short'] },
    { name: 'Instagram video of exactly 15 minutes is fine', rule: input({ platforms: [IG], media: video(900) }), expected: [] },
    { name: 'Instagram video just over 15 minutes', rule: input({ platforms: [IG], media: video(900.4) }), expected: ['instagram_video_long'] },
    { name: 'LinkedIn video of exactly 30 minutes is fine', rule: input({ platforms: [LI], media: video(1800) }), expected: [] },
    { name: 'LinkedIn video of 30:01 is too long', rule: input({ platforms: [LI], media: video(1801) }), expected: ['linkedin_video_long'] },
    { name: 'LinkedIn video of 2 seconds', rule: input({ platforms: [LI], media: video(2) }), expected: ['linkedin_video_short'] },
    { name: 'Facebook has no minimum length', rule: input({ platforms: [FB], media: video(1) }), expected: [] },
    { name: 'Facebook video of exactly 40 minutes is fine, 41 is too long', rule: input({ platforms: [FB], media: video(2400) }), expected: [] },
    { name: 'Facebook video of 41 minutes', rule: input({ platforms: [FB], media: video(2460) }), expected: ['facebook_video_long'] },
    { name: 'a video of unknown length is not judged on length', rule: input({ platforms: [FB, IG, LI], media: video(null) }), expected: [] },
    { name: 'a 17 minute video: only Instagram refuses it', rule: input({ platforms: [FB, IG, LI], media: video(17 * 60) }), expected: ['instagram_video_long'] },
    { name: 'a MOV video: LinkedIn takes MP4 only', rule: input({ platforms: [FB, IG, LI], media: video(10, { mime: 'video/quicktime' }) }), expected: ['linkedin_video_type'] },
    { name: 'a WebM video is refused everywhere', rule: input({ platforms: [FB, IG, LI], media: video(10, { mime: 'video/webm' }) }), expected: ['facebook_video_type', 'instagram_video_type', 'linkedin_video_type'] },
    { name: 'a video with no recorded type is refused like an image with none', rule: input({ platforms: [FB], media: video(10, { mime: null }) }), expected: ['facebook_video_type'] },
    { name: 'Instagram video of exactly 300 MB is fine', rule: input({ platforms: [IG], media: video(10, { sizeBytes: 300 * MB }) }), expected: [] },
    { name: 'Instagram video one byte over 300 MB', rule: input({ platforms: [IG], media: video(10, { sizeBytes: 300 * MB + 1 }) }), expected: ['instagram_video_big'] },
    { name: 'LinkedIn takes up to 500 MB', rule: input({ platforms: [LI], media: video(10, { sizeBytes: 500 * MB }) }), expected: [] },
    { name: 'LinkedIn video over 500 MB', rule: input({ platforms: [LI], media: video(10, { sizeBytes: 501 * MB }) }), expected: ['linkedin_video_big'] },
    { name: 'Facebook has no size limit of its own', rule: input({ platforms: [FB], media: video(10, { sizeBytes: 5000 * MB }) }), expected: [] },
    { name: 'a video of unknown size is not judged on size', rule: input({ platforms: [IG, LI], media: video(10, { sizeBytes: null }) }), expected: [] },
    { name: 'only the first video rule that applies is reported (not offered, type, size, short, long)', rule: input({ platforms: [LI], media: video(5000, { mime: 'video/quicktime', sizeBytes: 900 * MB }) }), expected: ['linkedin_video_type'] },
    { name: 'a too big video that is also too long is reported as too big', rule: input({ platforms: [LI], media: video(5000, { sizeBytes: 900 * MB }) }), expected: ['linkedin_video_big'] },
    { name: 'a video problem and a text problem are both reported', rule: input({ platforms: [LI], message: 'a'.repeat(3100), media: video(10, { mime: 'video/quicktime' }) }), expected: ['linkedin_video_type', 'linkedin_text_long'] },
    { name: 'a repeated network is judged once', rule: input({ platforms: [IG, IG, IG] }), expected: ['instagram_needs_media'] },
    { name: 'an unknown network is skipped', rule: input({ platforms: ['tiktok' as SocialPlatform] }), expected: [] },
    { name: 'text of exactly 2,200 is fine on Instagram', rule: input({ platforms: [IG], media: image('image/jpeg'), message: 'a'.repeat(2200) }), expected: [] },
    { name: 'text of 2,201 is too long on Instagram (its own code)', rule: input({ platforms: [IG], media: image('image/jpeg'), message: 'a'.repeat(2201) }), expected: ['caption_too_long'] },
    { name: 'text of 3,000 is fine on Facebook and LinkedIn, 3,001 is not', rule: input({ platforms: [FB, LI], message: 'a'.repeat(3001) }), expected: ['facebook_text_long', 'linkedin_text_long'] },
    { name: 'emoji count once', rule: input({ platforms: [IG], media: image('image/jpeg'), message: '😀'.repeat(2200) }), expected: [] },
    { name: 'the link is part of the Instagram caption', rule: input({ platforms: [IG], media: image('image/jpeg'), message: 'a'.repeat(2190), linkUrl: 'https://example.com/long-address' }), expected: ['caption_too_long'] },
    { name: 'on Facebook the link of a text-only post is a separate field, not text', rule: input({ platforms: [FB], message: 'a'.repeat(2990), linkUrl: 'https://example.com/long-address' }), expected: [] },
    { name: 'on Facebook the link joins the text once a file is attached', rule: input({ platforms: [FB], media: image('image/png'), message: 'a'.repeat(2990), linkUrl: 'https://example.com/long-address' }), expected: ['facebook_text_long'] },
    // YouTube: a video (MP4) and a title; the words are the description
    { name: 'YouTube with no file needs a video, and a title', rule: input({ platforms: [YT] }), expected: ['youtube_needs_video', 'youtube_title_required'] },
    { name: 'YouTube with a video and a title is fine', rule: input({ platforms: [YT], title: 'Open day', media: video(30) }), expected: [] },
    { name: 'YouTube refuses a photo like no file at all', rule: input({ platforms: [YT], title: 'Open day', media: image('image/jpeg') }), expected: ['youtube_needs_video'] },
    { name: 'YouTube takes MP4 only: a MOV video is refused', rule: input({ platforms: [YT], title: 'Open day', media: video(30, { mime: 'video/quicktime' }) }), expected: ['youtube_video_type'] },
    { name: 'YouTube has no length or size limit of its own', rule: input({ platforms: [YT], title: 'Open day', media: video(4 * 3600, { sizeBytes: 9000 * MB }) }), expected: [] },
    { name: 'a title of spaces is no title', rule: input({ platforms: [YT], title: '    ', media: video(30) }), expected: ['youtube_title_required'] },
    { name: 'a title of exactly 100 characters is fine, 101 is too long', rule: input({ platforms: [YT], title: 'a'.repeat(101), media: video(30) }), expected: ['youtube_title_long'] },
    { name: 'a title of exactly 100 characters is fine', rule: input({ platforms: [YT], title: 'a'.repeat(100), media: video(30) }), expected: [] },
    { name: 'emoji in a title count once', rule: input({ platforms: [YT], title: '😀'.repeat(100), media: video(30) }), expected: [] },
    { name: '< in the title is refused', rule: input({ platforms: [YT], title: 'Open <day', media: video(30) }), expected: ['youtube_bad_characters'] },
    { name: '> in the description is refused', rule: input({ platforms: [YT], title: 'Open day', message: 'a > b', media: video(30) }), expected: ['youtube_bad_characters'] },
    { name: 'a link with a < in it is part of the description too', rule: input({ platforms: [YT], title: 'Open day', media: video(30), linkUrl: 'https://example.com/a?x=<1' }), expected: ['youtube_bad_characters'] },
    { name: 'a description of 3,001 characters is too long, 3,000 is fine', rule: input({ platforms: [YT], title: 'Open day', media: video(30), message: 'a'.repeat(3001) }), expected: ['youtube_text_long'] },
    { name: 'a description of exactly 3,000 characters is fine', rule: input({ platforms: [YT], title: 'Open day', media: video(30), message: 'a'.repeat(3000) }), expected: [] },
    { name: 'the title is not asked of the other networks', rule: input({ platforms: [FB, LI], media: video(30) }), expected: [] },
    { name: 'a video may go to every network at once', rule: input({ platforms: [FB, IG, LI, YT], title: 'Open day', media: video(30) }), expected: [] },
    { name: 'a photo for every network but YouTube is refused by YouTube alone', rule: input({ platforms: [FB, IG, LI, YT], title: 'Open day', media: image('image/jpeg') }), expected: ['youtube_needs_video'] },
  ]
  for (const { name, rule, expected } of cases) {
    it(name, () => {
      assert.deepEqual(codes(rule), expected)
    })
  }

  it('names the rule apart from the code, so a screen never has to read a code', () => {
    const found = violations(input({ platforms: [FB, IG, LI], message: 'a'.repeat(3100), media: video(5000, { mime: 'video/webm' }) }))
    assert.deepEqual(found.map((violation) => `${violation.platform}:${violation.rule}`), [
      'facebook_page:video_type', 'facebook_page:text_long', 'instagram_business:video_type', 'instagram_business:text_long', 'linkedin:video_type', 'linkedin:text_long',
    ])
  })

  it('says it in the same sentences as the server', () => {
    assert.deepEqual(messages(input({ platforms: [IG] })), ['Instagram needs an image or a video.'])
    assert.equal(violations(input({ platforms: [IG], media: image('image/png') }))[0].message, 'Instagram needs a JPEG image.')
    assert.equal(violations(input({ platforms: [FB], media: image('image/gif') }))[0].message, 'Facebook accepts only JPEG or PNG images.')
    assert.equal(violations(input({ platforms: [LI], media: video(2) }))[0].message, 'LinkedIn needs a video of at least 3 seconds.')
    assert.equal(violations(input({ platforms: [LI], media: video(1860) }))[0].message, 'LinkedIn takes videos up to 30 minutes. This one is 31 minutes.')
    // 959.2 seconds is rounded UP to 960 seconds = 16 minutes, like the server's ceil()
    assert.equal(violations(input({ platforms: [IG], media: video(959.2) }))[0].message, 'Instagram takes videos up to 15 minutes. This one is 16 minutes.')
    assert.equal(violations(input({ platforms: [IG], media: video(2.9) }))[0].message, 'Instagram needs a video of at least 3 seconds.')
    assert.equal(violations(input({ platforms: [FB], media: video(4 * 3600) }))[0].message, 'Facebook takes videos up to 40 minutes. This one is 240 minutes.')
  })

  it('says the YouTube rules in the server\'s words', () => {
    assert.deepEqual(messages(input({ platforms: [YT] })), ['YouTube needs a video.', 'YouTube needs a title.'])
    assert.deepEqual(messages(input({ platforms: [YT], title: 'Open day', media: image('image/png') })), ['YouTube needs a video.'])
    assert.deepEqual(messages(input({ platforms: [YT], title: 'Open day', media: video(10, { mime: 'video/quicktime' }) })), ['YouTube takes MP4 videos only. Save the video as an MP4 and try again.'])
    assert.deepEqual(messages(input({ platforms: [YT], title: 'a'.repeat(120), media: video(10) })), ['The YouTube title is 120 characters; YouTube allows 100.'])
    assert.deepEqual(messages(input({ platforms: [YT], title: 'Open <day>', media: video(10) })), ['YouTube does not accept < or > in the title or the description.'])
    assert.deepEqual(messages(input({ platforms: [YT], title: 'Open day', media: video(10), message: 'a'.repeat(3100) })), ['The text is 3100 characters; YouTube allows 3,000.'])
    assert.deepEqual(violations(input({ platforms: [YT] })).map((violation) => violation.rule), ['needs_video', 'title_required'])
  })

  it('asks for a title from the capabilities, not from a network\'s name', () => {
    assert.equal(titleRule([FB, IG, LI]), null)
    assert.deepEqual(titleRule([FB, YT]), { required: true, max_chars: 100 })
    assert.deepEqual(titleRule([YT, YT]), { required: true, max_chars: 100 })
    const optionalShort = (platform: SocialPlatform) => (platform === FB ? { ...capabilitiesFor(FB), title: { required: false, max_chars: 40 } } : capabilitiesFor(platform))
    assert.deepEqual(titleRule([FB], optionalShort), { required: false, max_chars: 40 }, 'a network that starts asking for a title is picked up without a code change')
    assert.deepEqual(titleRule([FB, YT], optionalShort), { required: true, max_chars: 40 }, 'required when any asks, and no longer than the shortest limit')
    const noTitle = (platform: SocialPlatform) => ({ ...capabilitiesFor(platform), title: null })
    assert.equal(titleRule([YT], noTitle), null)
    assert.deepEqual(codes(input({ platforms: [FB], title: '', capabilities: optionalShort })), [], 'optional: no title is fine')
    assert.deepEqual(codes(input({ platforms: [FB], title: 'a'.repeat(41), capabilities: optionalShort })), ['facebook_title_long'])
  })

  it('says the video type and size rules in the server\'s words', () => {
    assert.deepEqual(messages(input({ platforms: [LI], media: video(10, { mime: 'video/quicktime' }) })), ['LinkedIn takes MP4 videos only. Save the video as an MP4 and try again.'])
    assert.deepEqual(messages(input({ platforms: [IG], media: video(10, { mime: 'video/webm' }) })), ['Instagram takes MP4 or MOV videos. Save the video as an MP4 and try again.'])
    assert.deepEqual(messages(input({ platforms: [IG], media: video(10, { sizeBytes: 350 * MB }) })), ['Instagram takes videos up to 300 MB. This one is 350 MB.'])
    assert.deepEqual(messages(input({ platforms: [LI], media: video(10, { sizeBytes: Math.round(512.34 * MB) }) })), ['LinkedIn takes videos up to 500 MB. This one is 512.3 MB.'])
  })

  it('says the minutes and the seconds left over, so a video a little over the limit never reads as equal to it', () => {
    assert.equal(violations(input({ platforms: [FB], media: video(2430) }))[0].message, 'Facebook takes videos up to 40 minutes. This one is 40 minutes 30 seconds.')
    // 2,400.2 seconds is rounded UP to 2,401, like the server's ceil()
    assert.equal(violations(input({ platforms: [FB], media: video(2400.2) }))[0].message, 'Facebook takes videos up to 40 minutes. This one is 40 minutes 1 seconds.')
    assert.equal(violations(input({ platforms: [IG], media: video(960) }))[0].message, 'Instagram takes videos up to 15 minutes. This one is 16 minutes.', 'a whole number of minutes has no seconds part')
  })

  it('writes the text-length sentence like the server, with the link note only when there is a link', () => {
    const long = violations(input({ platforms: [IG], media: image('image/jpeg'), message: 'a'.repeat(2317) }))[0]
    assert.equal(long.message, 'The text is 2317 characters; Instagram allows 2,200.')
    const withLink = violations(input({ platforms: [IG], media: image('image/jpeg'), message: 'a'.repeat(2200), linkUrl: 'https://example.com' }))[0]
    assert.equal(withLink.message, `The text is ${2200 + 2 + 'https://example.com'.length} characters; Instagram allows 2,200 (the link is part of it).`)
    assert.equal(long.platform, IG)
  })

  it('follows the capabilities the accounts answer carries, not only the built-in table', () => {
    const stricter = (platform: SocialPlatform) => ({ ...capabilitiesFor(platform), max_chars: 100 })
    assert.deepEqual(codes(input({ platforms: [FB], message: 'a'.repeat(101), capabilities: stricter })), ['facebook_text_long'])
    const noVideo = (platform: SocialPlatform) => ({ ...capabilitiesFor(platform), video: false })
    assert.deepEqual(codes(input({ platforms: [FB], media: video(10), capabilities: noVideo })), ['facebook_no_video'])
    const smallVideos = (platform: SocialPlatform) => ({ ...capabilitiesFor(platform), max_video_mb: 10 })
    assert.deepEqual(codes(input({ platforms: [FB], media: video(10, { sizeBytes: 11 * MB }), capabilities: smallVideos })), ['facebook_video_big'])
    const mp4Only = (platform: SocialPlatform) => ({ ...capabilitiesFor(platform), video_types: ['video/mp4'] })
    assert.deepEqual(codes(input({ platforms: [FB], media: video(10, { mime: 'video/quicktime' }), capabilities: mp4Only })), ['facebook_video_type'])
    const noLimitField = (platform: SocialPlatform) => { const { max_video_mb: _ignored, ...rest } = capabilitiesFor(platform); return rest }
    assert.deepEqual(codes(input({ platforms: [IG], media: video(10, { sizeBytes: 900 * MB }), capabilities: noLimitField })), [], 'an older answer without max_video_mb sets no size limit')
    const account = { platform: FB, capabilities: { ...capabilitiesFor(FB), max_chars: 5 } }
    assert.equal(capabilitiesFor(FB, [{ platform: LI }, account]).max_chars, 5)
    assert.equal(capabilitiesFor(FB, [{ platform: FB }]).max_chars, 3000, 'an account with no capabilities falls back to the table')
  })
})

describe('counters', () => {
  it('goes amber at 90 % and red above the limit', () => {
    assert.equal(counterState(1979, 2200), 'ok')
    assert.equal(counterState(1980, 2200), 'near')
    assert.equal(counterState(2200, 2200), 'near')
    assert.equal(counterState(2201, 2200), 'over')
  })

  it('reads one counter per chosen network and marks the one closest to its limit', () => {
    const readings = counterReadings({ message: 'a'.repeat(2400), linkUrl: null, platforms: [LI, IG], hasMedia: true })
    assert.deepEqual(readings.map((reading) => reading.platform), [IG, LI], 'in the networks own order')
    const [instagram, linkedin] = readings
    assert.equal(instagram.length, 2400)
    assert.equal(instagram.limit, 2200)
    assert.equal(instagram.state, 'over')
    assert.equal(instagram.limiting, true)
    assert.equal(linkedin.state, 'ok')
    assert.equal(linkedin.limiting, false)
    assert.equal(limitSentence(IG, 2200, 2317), 'Instagram allows 2,200 characters; this is 2,317.')
  })

  it('counts the link for Instagram even with no file, and for the others only with a file', () => {
    const words = { message: 'a'.repeat(10), linkUrl: 'https://example.com' }
    const without = counterReadings({ ...words, platforms: [FB, IG], hasMedia: false })
    assert.equal(without[0].length, 10)
    assert.equal(without[1].length, 10 + 2 + 19)
    const withFile = counterReadings({ ...words, platforms: [FB, IG], hasMedia: true })
    assert.equal(withFile[0].length, 31)
  })

  it('has no readings when no network is chosen', () => {
    assert.deepEqual(counterReadings({ message: 'x', linkUrl: null, platforms: [], hasMedia: false }), [])
  })
})

describe('the link field', () => {
  it('accepts an empty link and a full web address, and refuses the rest', () => {
    for (const ok of ['', '   ', 'https://example.com', 'http://example.co.in/a/b?x=1#top', 'https://sub.example.com:8443/path', 'https://93.184.216.34/a']) assert.equal(isValidLink(ok), true, ok)
    for (const bad of ['example.com', 'ftp://example.com', 'https://', 'https://localhost', 'javascript:alert(1)', 'https://exa mple.com', 'https://example', `https://example.com/${'a'.repeat(2000)}`]) assert.equal(isValidLink(bad), false, bad)
  })
})
