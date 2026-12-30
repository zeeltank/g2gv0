/**
 * What the drawer offers for a post that is already live on a network: delete it from one account, change its words. Pure.
 *
 * The network decides what is possible (`target.remote`, read from its own rules on the server); this only decides which buttons are worth showing and which sentences to say, so
 * nobody is offered a step that cannot work. The server stays the judge and refuses everyone who may not.
 */
import type { SocialAccount, SocialEditOutcome, SocialEditResult, SocialPlatform, SocialPost, SocialRemote, SocialTarget, SocialViewer } from '@/services/social'
import { PLATFORM_NAME, capabilitiesFor, counterReadings, limitSentence, numberFormat, phpTrim, normaliseNewlines, type CounterReading } from './content-rules'

const NOTHING: SocialRemote = { can_remove: false, can_edit: false, why_not: null }

/** What the network allows for this account. An older server sends nothing, which reads as "nothing is offered". */
export function remoteOf(target: Pick<SocialTarget, 'remote'>): SocialRemote {
  return target.remote ?? NOTHING
}

function nameOf(platform: SocialPlatform): string {
  return PLATFORM_NAME[platform] ?? platform
}

/** "LinkedIn", "LinkedIn and Facebook", "LinkedIn, Facebook and YouTube": each network once, in the order the accounts come. */
export function networkNames(targets: readonly Pick<SocialTarget, 'platform'>[]): string {
  const names = [...new Set(targets.map((target) => nameOf(target.platform)))]
  if (names.length <= 1) return names[0] ?? ''
  return `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`
}

// ── delete from one account ───────────────────────────────────────────────────

/** Only an administrator may delete, only from an account where the post is live, and only where the network allows it. */
export function canRemoveFrom(target: Pick<SocialTarget, 'status' | 'remote'>, viewer: Pick<SocialViewer, 'canDecide'>): boolean {
  return viewer.canDecide && target.status === 'published' && remoteOf(target).can_remove
}

/** The sentence that says why a LIVE account cannot be changed here; null for every other account. */
export function whyNotSentence(target: Pick<SocialTarget, 'status' | 'remote'>): string | null {
  return target.status === 'published' ? remoteOf(target).why_not : null
}

/** The question asked before a post is taken off an account: it cannot be undone on the network, so it says what stays and how to post it again. */
export function removeConfirm(target: Pick<SocialTarget, 'platform' | 'account_name'>): { title: string; description: string; label: string } {
  const network = nameOf(target.platform)
  return {
    title: `Delete this post from ${network}?`,
    description: `It is removed from ${target.account_name || network} for everyone. This cannot be undone from here; our history keeps a record. To post it again, use Duplicate.`,
    label: `Delete from ${network}`,
  }
}

export function removedMessage(target: Pick<SocialTarget, 'platform'>): string {
  return `Deleted from ${nameOf(target.platform)}.`
}

// ── change the words of a live post ───────────────────────────────────────────

/** The accounts whose words can be changed now: live, and the network allows it. */
export function editableTargets(post: Pick<SocialPost, 'targets'>): SocialTarget[] {
  return post.targets.filter((target) => target.status === 'published' && remoteOf(target).can_edit)
}

/** An administrator may change the words of a post that has at least one editable account, unless it is still being sent. */
export function canEditPublished(post: Pick<SocialPost, 'status' | 'targets'>, viewer: Pick<SocialViewer, 'canDecide'>): boolean {
  return viewer.canDecide && post.status !== 'publishing' && editableTargets(post).length > 0
}

/** "Update on LinkedIn and Facebook": the button is named after the accounts it will change. */
export function updateLabel(post: Pick<SocialPost, 'targets'>): string {
  return `Update on ${networkNames(editableTargets(post))}`
}

/** One counter per network that will get the new words, against the limit that network's account carries. */
export function editReadings(message: string, post: Pick<SocialPost, 'targets'>, accounts: readonly Pick<SocialAccount, 'platform' | 'capabilities'>[]): CounterReading[] {
  const platforms = editableTargets(post).map((target) => target.platform)
  return counterReadings({ message, linkUrl: null, platforms, hasMedia: false, capabilities: (platform) => capabilitiesFor(platform, accounts) })
}

export type EditBlock = { kind: 'empty' | 'same' | 'over'; sentence: string }

/** Why the new words cannot be sent yet, in a sentence; null when they can. */
export function editBlock(message: string, current: string, readings: readonly CounterReading[]): EditBlock | null {
  const words = phpTrim(normaliseNewlines(message))
  if (words === '') return { kind: 'empty', sentence: 'Write the new words first.' }
  if (words === phpTrim(normaliseNewlines(current))) return { kind: 'same', sentence: 'These are the words that are live now. Change them to update.' }
  const over = readings.find((reading) => reading.state === 'over')
  if (over) return { kind: 'over', sentence: `${limitSentence(over.platform, over.limit, over.length)} Shorten it by ${numberFormat(over.length - over.limit)}.` }
  return null
}

// ── what the server said about each account ───────────────────────────────────

export interface EditResultRow {
  key: number
  platform: SocialPlatform
  name: string
  outcome: SocialEditOutcome
  /** The word that stands beside the account, so colour is never the only signal. */
  word: string
  /** Why it did not change; null for an account that did. */
  reason: string | null
}

const WORD: Record<SocialEditOutcome, string> = { updated: 'Updated', failed: 'Not updated', skipped: 'Skipped' }
const FALLBACK_REASON: Record<Exclude<SocialEditOutcome, 'updated'>, string> = {
  failed: 'The network did not accept the new words.',
  skipped: 'This account does not allow its words to be changed here.',
}

export function editResultRows(results: readonly SocialEditResult[]): EditResultRow[] {
  return results.map((result) => ({
    key: result.target_id,
    platform: result.platform,
    name: `${nameOf(result.platform)}${result.account_name ? ` ${result.account_name}` : ''}`,
    outcome: result.outcome,
    word: WORD[result.outcome] ?? result.outcome,
    reason: result.outcome === 'updated' ? null : (result.message?.trim() || FALLBACK_REASON[result.outcome] || null),
  }))
}

/** The one line above the list: where the new words are now, and how many accounts did not take them. */
export function editSummary(results: readonly SocialEditResult[]): string {
  const updated = results.filter((result) => result.outcome === 'updated')
  const rest = results.length - updated.length
  if (updated.length === 0) return 'No account took the new words. The post keeps the words it had.'
  const done = `The new words are live on ${networkNames(updated)}.`
  return rest === 0 ? done : `${done} ${rest === 1 ? '1 account was' : `${rest} accounts were`} not changed.`
}

export type EditTone = 'success' | 'warning' | 'error' | 'neutral'

export function editTone(results: readonly SocialEditResult[]): EditTone {
  const updated = results.some((result) => result.outcome === 'updated')
  const failed = results.some((result) => result.outcome === 'failed')
  if (updated) return failed ? 'warning' : 'success'
  return failed ? 'error' : 'neutral'
}
