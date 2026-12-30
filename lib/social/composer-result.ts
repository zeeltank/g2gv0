/**
 * What the composer tells the person after the big button worked: what happened, in the server's own terms. A post sent "now" comes back from the server already tried, so the answer can be
 * "published", "failed on one account" or "still being sent"; it is read from the targets, never assumed. Pure.
 */
import type { SocialErrorCode, SocialPlatform, SocialPost, SocialTarget } from '@/services/social'
import { formatWhen } from '@/components/domain/crm/social/social-platform'
import type { PrimaryKind } from './composer-actions'

export type ResultTone = 'success' | 'warning' | 'error' | 'info'
export type TrackState = 'waiting' | 'sending' | 'live' | 'failed' | 'check' | 'removed'
/** What the person can do about a failed account. */
export type TrackFix = 'connectors' | 'media' | 'text' | 'later' | 'look' | null

export interface ResultTrack {
  id: number
  platform: SocialPlatform
  name: string
  state: TrackState
  /** What happened, in plain words. */
  text: string
  /** The server's own sentence for a failure, shown small under the plain words. */
  detail: string | null
  permalink: string | null
  fix: TrackFix
}

export interface ResultSummary {
  tone: ResultTone
  title: string
  detail: string
  tracks: ResultTrack[]
}

/** The plain next step for a failed account, chosen from the failure code (contract, section 6). */
export function failureAdvice(code: SocialErrorCode | null): { text: string; fix: TrackFix } {
  switch (code) {
    case 'token_expired':
    case 'permission':
    case 'not_enabled':
      return { text: 'An administrator must renew publishing for this account on the Connectors screen.', fix: 'connectors' }
    case 'media_rejected':
      return { text: 'The network refused the picture or video. Replace it, then try again.', fix: 'media' }
    case 'content_rejected':
      return { text: 'The network refused the words, for example a repeat of an earlier post. Change the text, then try again.', fix: 'text' }
    case 'rate_limited':
      return { text: 'The network was busy. Try again in a few minutes.', fix: 'later' }
    case 'interrupted':
      return { text: 'We could not tell whether it was posted. Open the account and look before trying again.', fix: 'look' }
    default:
      return { text: 'It did not go out. Try again.', fix: 'later' }
  }
}

const STATE: Record<SocialTarget['status'], TrackState> = { pending: 'waiting', publishing: 'sending', published: 'live', failed: 'failed', needs_check: 'check', removed: 'removed' }

export function trackOf(target: SocialTarget): ResultTrack {
  const state = STATE[target.status]
  const base = { id: target.id, platform: target.platform, name: target.account_name ?? '', state, permalink: target.permalink, detail: null as string | null, fix: null as TrackFix }
  switch (state) {
    case 'live':
      return { ...base, text: 'Live' }
    case 'removed':
      return { ...base, text: 'Deleted from the account' }
    case 'sending':
      return { ...base, text: 'Being sent now' }
    case 'waiting':
      return { ...base, text: target.next_attempt_at ? `Will try again at ${formatWhen(target.next_attempt_at)}.` : 'Waiting to go out' }
    case 'check':
      return { ...base, text: 'We could not tell whether it was posted. Open the account and look before trying again.', fix: 'look' }
    default: {
      const advice = failureAdvice(target.error_code)
      return { ...base, text: advice.text, fix: advice.fix, detail: target.error }
    }
  }
}

export function summariseResult(post: SocialPost, did: PrimaryKind): ResultSummary {
  const tracks = post.targets.map(trackOf)
  if (did === 'submit' || did === 'resubmit') {
    return { tone: 'success', title: 'Sent for approval', detail: 'An administrator will read it and decide. You can follow it in the Posts list.', tracks: [] }
  }
  if (did === 'schedule' || did === 'update_schedule') {
    if (post.status === 'scheduled' && post.scheduled_for) {
      return { tone: 'success', title: `Scheduled for ${formatWhen(post.scheduled_for, { zone: true, year: true })}`, detail: 'It goes out by itself at that time. You can change or cancel it from the calendar.', tracks }
    }
  }
  // A video is never sent inside the request (a LinkedIn video goes up in as many as fifty parts): "now" comes back as scheduled for this very moment, and the server's clock, which runs
  // every minute, sends it. That is a success. The same is true of a failed video sent again.
  if (did === 'publish_now' && post.status === 'scheduled') {
    return { tone: 'success', title: 'Queued', detail: 'It goes out within a minute. You can leave this page; the calendar shows when it is live.', tracks }
  }
  const total = tracks.length
  const count = (state: TrackState) => tracks.filter((track) => track.state === state).length
  const live = count('live')
  if (count('sending') + count('waiting') > 0) {
    return { tone: 'info', title: 'Publishing now', detail: 'It is still being sent. A video can take a few minutes. You do not have to wait here: the calendar shows when it is live.', tracks }
  }
  if (count('check') > 0) {
    return { tone: 'warning', title: 'Check the account', detail: 'The network did not say whether it posted. Open the account and look before trying again.', tracks }
  }
  if (count('failed') > 0 && live > 0) {
    return { tone: 'warning', title: `Published to ${live} of ${total} accounts`, detail: 'The others did not go out. Find the post under Failed in the Posts list to try again.', tracks }
  }
  if (count('failed') > 0) {
    return { tone: 'error', title: 'It did not go out', detail: 'Nothing was posted. Find the post under Failed in the Posts list to see why and try again.', tracks }
  }
  if (live > 0 && live === total) {
    return { tone: 'success', title: 'Published', detail: total === 1 ? 'It is live on the account.' : `It is live on all ${total} accounts.`, tracks }
  }
  return { tone: 'info', title: 'Saved', detail: 'The post is saved.', tracks }
}

// ── a refusal from the server ─────────────────────────────────────────────────

/** What the bar at the bottom of the composer shows after a refusal: a sentence, and every rule that was broken when the server lists more than one. */
export interface ComposerError {
  message: string
  /** Where "Go to the file" takes the person; null when the refusal is not about the file. */
  target: 'media' | null
  /** One sentence per broken rule, in the server's words and order, when it listed more than one. */
  lines?: readonly string[]
}

/**
 * The sentences of a refusal that lists every rule a post breaks (the server's `violations`, which `ApiError` keeps): its own words, in its order, each once. Fewer than two means the
 * refusal's own message already says it all, so the list is empty and the screen shows that message alone.
 */
export function refusalLines(violations: ReadonlyArray<{ message: string }> | undefined): string[] {
  const lines: string[] = []
  for (const violation of violations ?? []) {
    const sentence = violation.message.trim()
    if (sentence !== '' && !lines.includes(sentence)) lines.push(sentence)
  }
  return lines.length > 1 ? lines : []
}

const SAVED_NOT_SENT = 'Your changes are saved, but it was not sent.'

/**
 * What to say when a save or a send is refused. The server's own sentence (or `fallback` when it gave none); after a save that worked, the person is told the changes are kept. When
 * the server lists several broken rules, the line says how many things stop the post and each one follows, so nobody has to fix one, send again and meet the next.
 */
export function describeRefusal(reason: unknown, fallback: string, where: { savedFirst: boolean; withFile: boolean }): ComposerError {
  const lines = refusalLines((reason as { violations?: ReadonlyArray<{ message: string }> } | null | undefined)?.violations)
  if (lines.length > 0) return { message: `${where.savedFirst ? SAVED_NOT_SENT : fallback} ${lines.length} things stop it:`, target: null, lines }
  const sentence = reason instanceof Error && reason.message ? reason.message : fallback
  return { message: where.savedFirst ? `${SAVED_NOT_SENT} ${sentence}` : sentence, target: where.withFile && !where.savedFirst ? 'media' : null }
}
