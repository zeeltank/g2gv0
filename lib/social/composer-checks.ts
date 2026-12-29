/**
 * The "Ready to send?" list of the composer: one plain line per thing that matters, with a tick, a warning that stops the send (a blocker) or a warning that does not (advice).
 * The platform rules come from `content-rules.ts` (the mirror of the server's `SocialPlatforms::violations`); everything else is what the server would also refuse: no words, no
 * account, an account that cannot publish, a time that is not in the future. Pure: `now` is passed in.
 */
import type { SocialAccount, SocialPlatform, SocialViewer } from '@/services/social'
import { formatWhen } from '@/components/domain/crm/social/social-platform'
import { isFarEnough, parseLocal } from './composer-dates'
import { accountLabel, accountState, mediaFacts, sentenceList, type ComposerForm } from './composer-state'
import {
  PLATFORM_IDS, PLATFORM_NAME, capabilitiesFor, characterCount, isValidLink, limitSentence, normaliseNewlines, numberFormat, phpTrim, textLength, violations,
} from './content-rules'

export type CheckLevel = 'ok' | 'blocker' | 'advice'
/** Which part of the form a line is about, so a click can take the person there. */
export type CheckTarget = 'accounts' | 'text' | 'link' | 'media' | 'youtube' | 'when'

export interface CheckLine {
  id: string
  level: CheckLevel
  text: string
  target: CheckTarget | null
  platform?: SocialPlatform
  /** The server would refuse even a draft with this problem, so Save draft waits too. */
  blocksSave: boolean
}

export interface Checks {
  lines: CheckLine[]
  /** Stops the big button. */
  blockers: CheckLine[]
  /** Stops Save draft as well. */
  saveBlockers: CheckLine[]
  advice: CheckLine[]
  /** Platforms that have at least one blocker: their preview tab carries a warning. */
  platformsWithProblems: SocialPlatform[]
  ready: boolean
}

export interface CheckInput {
  form: ComposerForm
  accounts: readonly SocialAccount[]
  viewer: SocialViewer
  now: Date
  /** A second approver is required and this person may not approve what they wrote (see `mustHaveSecondApprover`). */
  needsOtherApprover: boolean
  /** The most characters a post may hold whatever the network (`limits.max_chars`): checked as the server checks it, one character per line break, as the person sees it. */
  maxChars?: number
}

function describeAccounts(names: string[]): string {
  return names.length <= 3 ? sentenceList(names) : `${names.length} accounts`
}

export function evaluateChecks({ form, accounts, viewer, now, needsOtherApprover, maxChars }: CheckInput): Checks {
  const lines: CheckLine[] = []
  const add = (line: Omit<CheckLine, 'blocksSave'> & { blocksSave?: boolean }) => lines.push({ blocksSave: false, ...line })

  const chosen = accounts.filter((account) => form.connectorIds.includes(account.id))
  const platforms = Array.from(new Set(chosen.map((account) => account.platform)))
  const media = mediaFacts(form)
  const words = { message: form.message, linkUrl: form.linkUrl }
  const hasText = phpTrim(form.message) !== ''

  // accounts
  if (chosen.length === 0) add({ id: 'accounts', level: 'blocker', target: 'accounts', text: 'Choose at least one account to post to.' })
  else add({ id: 'accounts', level: 'ok', target: 'accounts', text: `Posting to ${describeAccounts(chosen.map(accountLabel))}.` })
  for (const account of chosen) {
    const state = accountState(account, now)
    if (!state.selectable) {
      add({
        id: `account-${account.id}`, level: 'blocker', target: 'accounts', platform: account.platform,
        text: `${accountLabel(account)} cannot publish right now. ${viewer.canDecide ? 'Renew publishing on the Connectors screen, or take it off this post.' : 'Take it off this post, or ask an administrator to renew publishing.'}`,
      })
    } else if (state.warning) {
      add({ id: `account-${account.id}-ends`, level: 'advice', target: 'accounts', platform: account.platform, text: `${accountLabel(account)}: ${state.warning}` })
    }
  }

  // words and link
  if (!hasText) add({ id: 'text', level: 'blocker', target: 'text', text: 'Write the words for your post.', blocksSave: true })
  if (!isValidLink(form.linkUrl)) add({ id: 'link', level: 'blocker', target: 'link', text: 'The link must be a full web address, like https://example.com/page.', blocksSave: true })

  // the file
  if (form.picked?.reading === 'reading') add({ id: 'media-reading', level: 'blocker', target: 'media', text: 'Checking the file…' })
  if (form.picked?.reading === 'unreadable' && form.picked.kind === 'video') {
    add({ id: 'media-unreadable', level: 'advice', target: 'media', text: 'This browser could not read the length of the video, so it is not checked here. It is checked when the post is sent.' })
  }

  // each network's rules
  const broken = violations({ ...words, title: form.title, media, platforms, capabilities: (platform) => capabilitiesFor(platform, accounts) })
  const brokenPlatforms = new Set<SocialPlatform>()
  for (const violation of broken) {
    brokenPlatforms.add(violation.platform)
    if (violation.rule === 'text_long') {
      const limit = capabilitiesFor(violation.platform, accounts).max_chars
      const length = textLength(words, violation.platform, media.kind !== null)
      add({
        id: violation.code, level: 'blocker', target: 'text', platform: violation.platform,
        text: `${limitSentence(violation.platform, limit, length)}${form.linkUrl.trim() ? ' The link is part of it.' : ''}`,
      })
    } else if (violation.rule === 'title_required' || violation.rule === 'title_long') {
      // the server refuses even a draft whose title is too long; a title that is missing only stops the send
      add({ id: violation.code, level: 'blocker', target: 'youtube', platform: violation.platform, text: violation.message, blocksSave: violation.rule === 'title_long' })
    } else if (violation.rule === 'bad_characters') {
      // a < or > in the title is refused even in a draft; one in the description stops the send only
      const inTitle = /[<>]/.test(phpTrim(form.title))
      add({ id: violation.code, level: 'blocker', target: inTitle ? 'youtube' : 'text', platform: violation.platform, text: violation.message, blocksSave: inTitle })
    } else {
      add({ id: violation.code, level: 'blocker', target: 'media', platform: violation.platform, text: violation.message })
    }
  }
  // The most any post may hold, whatever the network: the server counts what the person sees (a line break is one character) and refuses even a draft above it. A network's own line
  // above already says it when that network is the limit.
  const plain = characterCount(phpTrim(normaliseNewlines(form.message)))
  if (maxChars !== undefined && plain > maxChars && !broken.some((violation) => violation.rule === 'text_long')) {
    add({
      id: 'text-cap', level: 'blocker', target: 'text', blocksSave: true,
      text: `The text is ${numberFormat(plain)} characters; a post can hold at most ${numberFormat(maxChars)}.`,
    })
  }
  const accepted = PLATFORM_IDS.filter((platform) => platforms.includes(platform) && !brokenPlatforms.has(platform))
  if (hasText && accepted.length > 0) {
    add({ id: 'accepted', level: 'ok', target: null, text: `${sentenceList(accepted.map((platform) => PLATFORM_NAME[platform]))} will accept this post.` })
  }
  if (form.linkUrl.trim() !== '' && isValidLink(form.linkUrl)) {
    if (platforms.includes('instagram_business')) {
      add({ id: 'link-instagram', level: 'advice', target: 'link', platform: 'instagram_business', text: 'Instagram does not make links clickable, so the link is added to the end of the caption.' })
    }
    if (platforms.includes('youtube')) {
      add({ id: 'link-youtube', level: 'advice', target: 'link', platform: 'youtube', text: 'YouTube has no link field, so the link is added to the end of the description.' })
    }
    if (media.kind !== null && (platforms.includes('facebook_page') || platforms.includes('linkedin'))) {
      add({ id: 'link-with-file', level: 'advice', target: 'link', text: 'With a picture or video attached, the link is added to the end of the text on Facebook and LinkedIn.' })
    }
  }

  // when: an administrator who sends gives it a time; everyone else (a writer, or an administrator who may not approve their own post) only suggests a date
  const when = parseLocal(form.whenLocal)
  const decides = viewer.canDecide && !needsOtherApprover
  const approver = viewer.canDecide ? 'Another administrator' : 'An administrator'
  if (decides) {
    if (form.mode === 'now') {
      add({ id: 'when', level: 'ok', target: 'when', text: 'It goes out as soon as you publish.' })
    } else if (!when) {
      add({ id: 'when', level: 'blocker', target: 'when', text: 'Choose a date and time, or switch to Publish now.' })
    } else if (!isFarEnough(form.whenLocal, now)) {
      add({ id: 'when', level: 'blocker', target: 'when', text: 'Choose a time in the future.', blocksSave: true })
    } else {
      add({ id: 'when', level: 'ok', target: 'when', text: `It goes out on ${formatWhen(when, { zone: true, year: true })}.` })
    }
  } else if (!when) {
    add({ id: 'when', level: 'ok', target: 'when', text: `No preferred date. ${approver} chooses the time.` })
  } else if (!isFarEnough(form.whenLocal, now)) {
    add({ id: 'when', level: 'blocker', target: 'when', text: 'Choose a date in the future, or clear it.', blocksSave: true })
  } else {
    add({ id: 'when', level: 'ok', target: 'when', text: `Preferred date: ${formatWhen(when, { zone: true, year: true })}. ${approver} confirms it.` })
  }
  if (needsOtherApprover) add({ id: 'approver', level: 'advice', target: null, text: 'Another administrator must approve this before it goes out.' })

  const blockers = lines.filter((line) => line.level === 'blocker')
  return {
    lines,
    blockers,
    saveBlockers: blockers.filter((line) => line.blocksSave),
    advice: lines.filter((line) => line.level === 'advice'),
    platformsWithProblems: Array.from(new Set(blockers.map((line) => line.platform).filter((platform): platform is SocialPlatform => platform !== undefined))),
    ready: blockers.length === 0,
  }
}

/** "Ready to send", or how many things are left to fix. */
export function checksSummary(checks: Pick<Checks, 'blockers'>): string {
  const count = checks.blockers.length
  return count === 0 ? 'Ready to send' : count === 1 ? '1 thing to fix' : `${count} things to fix`
}

/** The number of characters of the words alone, for a plain counter when no account is chosen yet. */
export function plainLength(message: string): number {
  return characterCount(phpTrim(message))
}
