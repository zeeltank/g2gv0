/**
 * What each network accepts, mirrored from the server so the composer can warn while a person types.
 *
 * The single source on the server is `SocialPlatforms.php` (`hp_erp/app/Domain/Social/SocialPlatforms.php`): `RULES`, `text()`, `violations()` and `duration()`. Every function below says
 * which PHP function it mirrors, and `content-rules.test.ts` holds a table of cases that match the rules in the contract (section 5). The server stays the judge (it refuses a post that
 * breaks a rule), so a rule that drifts here only makes a screen warn too early or too late; it never lets a bad post through.
 *
 * Pure: no React, no DOM, no clock.
 */
import type { SocialCapabilities, SocialMediaKind, SocialPlatform } from '@/services/social'

export const PLATFORM_IDS: readonly SocialPlatform[] = ['facebook_page', 'instagram_business', 'linkedin', 'youtube']

/** `SocialPlatforms::LABELS`. */
export const PLATFORM_NAME: Record<SocialPlatform, string> = { facebook_page: 'Facebook', instagram_business: 'Instagram', linkedin: 'LinkedIn', youtube: 'YouTube' }

/** `SocialPlatforms::SHORT`: the word the server puts in front of a violation's code. */
const SHORT: Record<SocialPlatform, string> = { facebook_page: 'facebook', instagram_business: 'instagram', linkedin: 'linkedin', youtube: 'youtube' }

const MP4_OR_MOV = ['video/mp4', 'video/quicktime']

/**
 * `SocialPlatforms::RULES`, used only when an account arrives without `capabilities` (an older answer). The accounts answer is the source the screens normally follow.
 * Facebook: 40 minutes (no size limit of its own); Instagram Reels: MP4 or MOV, 3 seconds to 15 minutes, 300 MB; LinkedIn: MP4 only, 3 seconds to 30 minutes, 500 MB;
 * YouTube: a video only (MP4), no length or size limit this module enforces, and a title of at most 100 characters that is required, with the "made for kids" question.
 */
export const DEFAULT_CAPABILITIES: Record<SocialPlatform, SocialCapabilities> = {
  facebook_page: { text: true, image: true, video: true, link: true, max_chars: 3000, image_types: ['image/jpeg', 'image/png'], video_types: MP4_OR_MOV, min_video_seconds: null, max_video_seconds: 2400, max_video_mb: null },
  instagram_business: { text: false, image: true, video: true, link: false, max_chars: 2200, image_types: ['image/jpeg'], video_types: MP4_OR_MOV, min_video_seconds: 3, max_video_seconds: 900, max_video_mb: 300 },
  linkedin: { text: true, image: true, video: true, link: true, max_chars: 3000, image_types: ['image/jpeg', 'image/png'], video_types: ['video/mp4'], min_video_seconds: 3, max_video_seconds: 1800, max_video_mb: 500 },
  youtube: { text: false, image: false, video: true, link: true, max_chars: 3000, image_types: [], video_types: ['video/mp4'], min_video_seconds: null, max_video_seconds: null, max_video_mb: null, title: { required: true, max_chars: 100 }, made_for_kids: true },
}

export function isKnownPlatform(value: string): value is SocialPlatform {
  return (PLATFORM_IDS as readonly string[]).includes(value)
}

/** The capabilities of a network: from the first account of that network that carries them, else the built-in table. */
export function capabilitiesFor(platform: SocialPlatform, accounts: readonly { platform: SocialPlatform; capabilities?: SocialCapabilities | null }[] = []): SocialCapabilities {
  return accounts.find((account) => account.platform === platform && account.capabilities)?.capabilities ?? DEFAULT_CAPABILITIES[platform]
}

/**
 * What the chosen networks ask of a title: required when any of them requires one, and no longer than the shortest limit; null when none of them wants a title. Built from the
 * capabilities (`title`), not from the network's name, so a network that starts asking for a title needs no change here.
 */
export function titleRule(platforms: readonly SocialPlatform[], capabilities?: (platform: SocialPlatform) => SocialCapabilities): { required: boolean; max_chars: number } | null {
  let found: { required: boolean; max_chars: number } | null = null
  for (const platform of new Set(platforms)) {
    if (!isKnownPlatform(platform)) continue
    const rule = (capabilities ? capabilities(platform) : DEFAULT_CAPABILITIES[platform]).title
    if (!rule) continue
    found = found ? { required: found.required || rule.required, max_chars: Math.min(found.max_chars, rule.max_chars) } : { required: rule.required, max_chars: rule.max_chars }
  }
  return found
}

/** What is known about the one file of a post (an image or a video), or nothing when the post is text only. */
export interface MediaFacts {
  kind: SocialMediaKind | null
  mime: string | null
  /** Video length in milliseconds; null while unknown (a file the browser could not read, or an image). */
  durationMs: number | null
  /** The file's size in bytes; null when unknown. */
  sizeBytes: number | null
}

export const NO_MEDIA: MediaFacts = { kind: null, mime: null, durationMs: null, sizeBytes: null }

/** Which rule a violation is about, so a screen can tell a text problem from a file problem without reading a code. */
export type RuleName =
  | 'needs_media' | 'needs_video' | 'image_type' | 'no_video' | 'video_type' | 'video_big' | 'video_short' | 'video_long' | 'title_required' | 'title_long' | 'bad_characters' | 'text_long'

export interface RuleViolation {
  /** The code the server answers with: `<facebook|instagram|linkedin|youtube>_<rule>`, except `instagram_needs_jpeg` and `caption_too_long` (Instagram's two own words for `image_type` and `text_long`). */
  code: string
  rule: RuleName
  platform: SocialPlatform
  message: string
}

// ── text ──────────────────────────────────────────────────────────────────────

const PHP_TRIM_CHARACTERS = ' \t\n\r\0\x0B'

/** PHP `trim()`: only space, tab, newline, carriage return, NUL and vertical tab (JavaScript's own trim also removes no-break spaces and more, which would count differently). */
export function phpTrim(value: string): string {
  let start = 0
  let end = value.length
  while (start < end && PHP_TRIM_CHARACTERS.includes(value[start])) start += 1
  while (end > start && PHP_TRIM_CHARACTERS.includes(value[end - 1])) end -= 1
  return value.slice(start, end)
}

/**
 * A browser sends every line break of a form field as "\r\n", and the server turns "\r\n" and a lone "\r" into "\n" BEFORE it counts the words and stores them
 * (`SocialPostController::validated()`), so a line break counts as ONE character on the server exactly as on the screen.
 */
export function normaliseNewlines(value: string): string {
  return value.replace(/\r\n?/g, '\n')
}

/** PHP `mb_strlen`: characters (code points), so an emoji counts once. JavaScript's `length` counts it twice. */
export function characterCount(value: string): number {
  return Array.from(value).length
}

/** PHP `number_format($n)` with the default separators: 3000 becomes "3,000". */
export function numberFormat(value: number): string {
  return Math.round(value).toLocaleString('en-US')
}

/** PHP `SocialPlatforms::duration()`: under two minutes in seconds; from two minutes up whole minutes, then the seconds left over only when there are some ("40 minutes 30 seconds"). */
export function durationText(seconds: number): string {
  if (seconds < 120) return `${seconds} seconds`
  const rest = seconds % 60
  return `${Math.floor(seconds / 60)} minutes${rest > 0 ? ` ${rest} seconds` : ''}`
}

export interface PostWords {
  message: string
  /** The link field, or null/empty when there is none. */
  linkUrl: string | null
}

/**
 * `SocialPlatforms::text()`: the text as it is sent. Where the network has no link field (Instagram always, the others when a file is attached) the link goes at the end of the words.
 */
export function sentText(words: PostWords, platform: SocialPlatform, hasMedia: boolean): string {
  const text = phpTrim(normaliseNewlines(words.message))
  const link = (words.linkUrl ?? '').trim()
  return link && (platform === 'instagram_business' || hasMedia) ? `${text}\n\n${link}` : text
}

/** How many characters the network counts for this post. */
export function textLength(words: PostWords, platform: SocialPlatform, hasMedia: boolean): number {
  return characterCount(sentText(words, platform, hasMedia))
}

/** "Instagram allows 2,200 characters; this is 2,317." */
export function limitSentence(platform: SocialPlatform, limit: number, length: number): string {
  return `${PLATFORM_NAME[platform]} allows ${numberFormat(limit)} characters; this is ${numberFormat(length)}.`
}

// ── the rules ─────────────────────────────────────────────────────────────────

export interface RuleInput extends PostWords {
  /** The video's title (YouTube); '' or missing when none was written. */
  title?: string
  media: MediaFacts
  /** The networks of the chosen accounts (repeats are fine). */
  platforms: readonly SocialPlatform[]
  /** The rules to follow per network; defaults to the built-in table. */
  capabilities?: (platform: SocialPlatform) => SocialCapabilities
}

const MB = 1024 * 1024

/** PHP prints `round($bytes / 1048576, 1)` without a trailing ".0": 350 MB reads "350", 312.34 MB reads "312.3". */
function megabytesText(bytes: number): string {
  return String(Math.round((bytes / MB) * 10) / 10)
}

/**
 * `SocialPlatforms::violations()`: everything that would make a network refuse this post, as the same sentences and codes the server uses. Empty = fine to send.
 * The order of the rules and the `elseif` chain for videos (not offered, wrong type, too big, too short, too long: only the first that applies is reported) are the server's.
 */
export function violations(input: RuleInput): RuleViolation[] {
  const found: RuleViolation[] = []
  const { media } = input
  const seconds = media.durationMs !== null ? media.durationMs / 1000 : null
  const hasMedia = media.kind !== null
  const seen = new Set<SocialPlatform>()
  for (const platform of input.platforms) {
    if (!isKnownPlatform(platform) || seen.has(platform)) continue
    seen.add(platform)
    const rules = input.capabilities ? input.capabilities(platform) : DEFAULT_CAPABILITIES[platform]
    const label = PLATFORM_NAME[platform]
    const instagram = platform === 'instagram_business'
    const add = (rule: RuleName, message: string, code = `${SHORT[platform]}_${rule}`) => { found.push({ code, rule, platform, message }) }

    // A network that takes a video and no picture (YouTube) asks for "a video"; one that takes both asks for "an image or a video".
    const videoOnly = rules.video && !rules.image
    if (!rules.text && media.kind === null) {
      if (videoOnly) add('needs_video', `${label} needs a video.`)
      else add('needs_media', `${label} needs an image or a video.`)
    }

    if (media.kind === 'image' && videoOnly) {
      // a picture is refused with the same sentence as no file at all
      add('needs_video', `${label} needs a video.`)
    } else if (media.kind === 'image' && !rules.image_types.includes(media.mime ?? '')) {
      add('image_type', instagram ? 'Instagram needs a JPEG image.' : `${label} accepts only JPEG or PNG images.`, instagram ? 'instagram_needs_jpeg' : undefined)
    }

    if (media.kind === 'video') {
      const maxMb = rules.max_video_mb ?? null
      if (!rules.video) add('no_video', `${label} does not take videos here.`)
      else if (!rules.video_types.includes(media.mime ?? '')) {
        const mp4Only = rules.video_types.length === 1 && rules.video_types[0] === 'video/mp4'
        add('video_type', `${label} takes ${mp4Only ? 'MP4 videos only.' : 'MP4 or MOV videos.'} Save the video as an MP4 and try again.`)
      } else if (maxMb !== null && (media.sizeBytes ?? 0) > maxMb * MB) add('video_big', `${label} takes videos up to ${maxMb} MB. This one is ${megabytesText(media.sizeBytes ?? 0)} MB.`)
      else if (seconds !== null && rules.min_video_seconds !== null && seconds < rules.min_video_seconds) add('video_short', `${label} needs a video of at least ${rules.min_video_seconds} seconds.`)
      else if (seconds !== null && rules.max_video_seconds !== null && seconds > rules.max_video_seconds) {
        add('video_long', `${label} takes videos up to ${durationText(rules.max_video_seconds)}. This one is ${durationText(Math.ceil(seconds))}.`)
      }
    }

    // the title (YouTube): required, at most `max_chars` characters, and neither it nor the description may hold < or >
    if (rules.title) {
      const title = phpTrim(input.title ?? '')
      const titleLength = characterCount(title)
      if (title === '' && rules.title.required) add('title_required', `${label} needs a title.`)
      else if (titleLength > rules.title.max_chars) add('title_long', `The ${label} title is ${titleLength} characters; ${label} allows ${numberFormat(rules.title.max_chars)}.`)
      if (/[<>]/.test(title) || /[<>]/.test(sentText(input, platform, hasMedia))) add('bad_characters', `${label} does not accept < or > in the title or the description.`)
    }

    const length = textLength(input, platform, hasMedia)
    if (length > rules.max_chars) {
      add('text_long', `The text is ${length} characters; ${label} allows ${numberFormat(rules.max_chars)}${(input.linkUrl ?? '').trim() ? ' (the link is part of it)' : ''}.`, instagram ? 'caption_too_long' : undefined)
    }
  }
  return found
}

// ── the counters ──────────────────────────────────────────────────────────────

export type CounterState = 'ok' | 'near' | 'over'

export interface CounterReading {
  platform: SocialPlatform
  label: string
  length: number
  limit: number
  /** length / limit (can be above 1). */
  ratio: number
  state: CounterState
  /** The one that is closest to its limit: the network that will refuse first. */
  limiting: boolean
}

/** Amber from 90 % of the limit, red above it. */
export function counterState(length: number, limit: number): CounterState {
  if (length > limit) return 'over'
  return length >= limit * 0.9 ? 'near' : 'ok'
}

/** One reading per chosen network, in the networks' own order. */
export function counterReadings(input: PostWords & { platforms: readonly SocialPlatform[]; hasMedia: boolean; capabilities?: (platform: SocialPlatform) => SocialCapabilities }): CounterReading[] {
  const platforms = PLATFORM_IDS.filter((platform) => input.platforms.includes(platform))
  const readings = platforms.map((platform) => {
    const limit = (input.capabilities ? input.capabilities(platform) : DEFAULT_CAPABILITIES[platform]).max_chars
    const length = textLength(input, platform, input.hasMedia)
    return { platform, label: PLATFORM_NAME[platform], length, limit, ratio: limit > 0 ? length / limit : 0, state: counterState(length, limit), limiting: false }
  })
  const tightest = readings.reduce<CounterReading | null>((best, reading) => (!best || reading.ratio > best.ratio || (reading.ratio === best.ratio && reading.limit < best.limit) ? reading : best), null)
  return readings.map((reading) => ({ ...reading, limiting: reading === tightest }))
}

// ── the link ──────────────────────────────────────────────────────────────────

const HOST = /^(?:[\p{L}\p{N}_-]+\.)+[\p{L}\p{N}_-]{2,63}$/u
const IPV4 = /^(?:\d{1,3}\.){3}\d{1,3}$/

/** Laravel's `url:http,https` (and `max:2000`): a full web address with a real host. Empty is allowed (the link is optional). */
export function isValidLink(value: string): boolean {
  const link = value.trim()
  if (link === '') return true
  if (link.length > 2000 || /\s/.test(link)) return false
  let url: URL
  try {
    url = new URL(link)
  } catch {
    return false
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return false
  const host = url.hostname
  return HOST.test(host) || IPV4.test(host) || (host.startsWith('[') && host.endsWith(']'))
}
