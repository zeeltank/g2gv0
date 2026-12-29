/**
 * The composer's form as plain data: what a post is made of while it is being written, how it starts, how it is told apart from the saved one (is there anything to lose?), and how it
 * becomes the `SocialPostInput` that is sent. No React, no DOM: `composer-state.test.ts` covers it.
 */
import type { SocialAccount, SocialMedia, SocialMediaKind, SocialPlatform, SocialPost, SocialPostInput, SocialTarget, SocialViewer } from '@/services/social'
import { NO_MEDIA, type MediaFacts } from './content-rules'
import { isFarEnough, toInstant, toLocalValue } from './composer-dates'

/** An administrator either sends the post at once or gives it a time. (A writer only has an optional preferred date, kept as 'schedule' + a date.) */
export type SendMode = 'now' | 'schedule'

/** A file chosen in this session that has not been sent yet. */
export interface PickedMedia {
  file: File
  kind: SocialMediaKind
  /** The file's type as the check of the file found it (from the name when the browser gave none). */
  mime: string
  /** An address the browser made for this file, for the preview only. The code that made it revokes it when the file is replaced or the composer goes. */
  previewUrl: string
  width: number | null
  height: number | null
  durationMs: number | null
  /** A video's length is read by the browser a moment after it is chosen; until then the length rules cannot be judged. */
  reading: 'reading' | 'ready' | 'unreadable'
}

/** The file already on the saved post. `localUrl` is the address of the very file that was just sent, shown instead of the server's address until the composer closes (no second download). */
export interface SavedMedia {
  media: SocialMedia
  localUrl?: string
}

export interface ComposerForm {
  message: string
  linkUrl: string
  connectorIds: number[]
  picked: PickedMedia | null
  saved: SavedMedia | null
  mode: SendMode
  /** `YYYY-MM-DDTHH:mm` in the viewer's zone, or ''. For an administrator: when it goes out. For a writer: the preferred date. */
  whenLocal: string
  /** The video's title (YouTube). Kept while no YouTube account is chosen, so choosing one later finds it; it is sent only when one is chosen. */
  title: string
  /** The answer to "Is this video made for kids?" (YouTube). The server holds `false` until a person says yes. */
  madeForKids: boolean
}

export const accountLabel = (account: Pick<SocialAccount, 'account_name' | 'name'>): string => account.account_name || account.name

/** "A", "A and B", "A, B and C". */
export function sentenceList(items: readonly string[]): string {
  if (items.length <= 1) return items[0] ?? ''
  return `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}`
}

// ── accounts ──────────────────────────────────────────────────────────────────

export interface AccountState {
  selectable: boolean
  /** Why it cannot be chosen, as one plain sentence. */
  reason: string | null
  /** A warning on an account that can still be chosen. */
  warning: string | null
  /** The fix is on the Connectors screen (an administrator does it). */
  fixOnConnectors: boolean
}

const DAY_MS = 86_400_000

/** What the person is told about one account: usable, usable with a warning, or not usable and why. `warnDays` follows the server's `token_warn_days` (a week). */
export function accountState(account: SocialAccount, now: Date, warnDays = 7): AccountState {
  if (!account.ready) {
    const notSwitchedOn = account.publish_status === null || account.publish_status === ''
    return {
      selectable: false,
      reason: notSwitchedOn
        ? 'Publishing is not switched on. An administrator does this on the Connectors screen.'
        : 'Publishing needs renewing on the Connectors screen.',
      warning: null,
      fixOnConnectors: true,
    }
  }
  const ends = account.publish_expires_at ? new Date(account.publish_expires_at) : null
  const endsSoon = ends !== null && !Number.isNaN(ends.getTime()) && ends.getTime() - now.getTime() <= warnDays * DAY_MS
  if (endsSoon || account.needs_reconnect) {
    const days = ends ? Math.max(0, Math.ceil((ends.getTime() - now.getTime()) / DAY_MS)) : null
    const when = days === null ? 'soon' : days === 0 ? 'today' : days === 1 ? 'tomorrow' : `in ${days} days`
    return { selectable: true, reason: null, warning: `Publishing ends ${when}. An administrator should renew it on the Connectors screen.`, fixOnConnectors: true }
  }
  return { selectable: true, reason: null, warning: null, fixOnConnectors: false }
}

/** Add or take off one account; an account that cannot publish, or one over the limit, is not added. */
export function toggleAccount(ids: readonly number[], id: number, accounts: readonly SocialAccount[], max: number, now: Date): number[] {
  if (ids.includes(id)) return ids.filter((existing) => existing !== id)
  const account = accounts.find((candidate) => candidate.id === id)
  if (!account || !accountState(account, now).selectable || ids.length >= max) return [...ids]
  return [...ids, id]
}

export function platformsOf(ids: readonly number[], accounts: readonly SocialAccount[]): SocialPlatform[] {
  return accounts.filter((account) => ids.includes(account.id)).map((account) => account.platform)
}

// ── the starting point ────────────────────────────────────────────────────────

export interface StartArgs {
  post: SocialPost | null
  accounts: readonly SocialAccount[]
  viewer: SocialViewer
  now: Date
  initialPlannedFor?: Date | null
  initialConnectorIds?: readonly number[]
  /** The accounts the person chose last time (new posts only). */
  remembered?: readonly number[]
}

export interface Start {
  form: ComposerForm
  /** Accounts of the post that are no longer connected. */
  removedAccounts: SocialTarget[]
  /** What the saved post looks like as a form, for telling changes from no changes. */
  baseline: Baseline
}

export interface Baseline {
  all: string
  content: string
}

/** A time from the server as a local value, or '' when it has already passed (a new time has to be chosen). */
function futureLocal(value: string | null | undefined, now: Date): string {
  if (!value) return ''
  const date = new Date(value)
  const local = toLocalValue(date)
  return local !== '' && isFarEnough(local, now) ? local : ''
}

export function initialForm({ post, accounts, viewer, now, initialPlannedFor, initialConnectorIds, remembered }: StartArgs): Start {
  const exists = (id: number) => accounts.some((account) => account.id === id)
  const usable = (id: number) => accounts.some((account) => account.id === id && accountState(account, now).selectable)
  let connectorIds: number[]
  let removedAccounts: SocialTarget[] = []
  if (post) {
    connectorIds = post.targets.map((target) => target.connector_id).filter(exists)
    removedAccounts = post.targets.filter((target) => !exists(target.connector_id))
  } else {
    const wanted = (initialConnectorIds ?? []).filter(usable)
    const earlier = (remembered ?? []).filter(usable)
    const usableAll = accounts.filter((account) => accountState(account, now).selectable)
    connectorIds = wanted.length > 0 ? [...wanted] : earlier.length > 0 ? [...earlier] : usableAll.length === 1 ? [usableAll[0].id] : []
  }

  const whenLocal = post
    ? futureLocal(post.status === 'scheduled' ? post.scheduled_for ?? post.planned_for : post.planned_for, now)
    : initialPlannedFor ? toLocalValue(initialPlannedFor) : ''

  const form: ComposerForm = {
    message: post?.message ?? '',
    linkUrl: post?.link_url ?? '',
    connectorIds,
    picked: null,
    saved: post?.media ? { media: post.media } : null,
    mode: 'schedule',
    whenLocal,
    title: post?.title ?? '',
    madeForKids: post?.made_for_kids ?? false,
  }
  const serverForm: ComposerForm = post ? { ...form, connectorIds: post.targets.map((target) => target.connector_id) } : form
  return { form, removedAccounts, baseline: snapshot(serverForm, viewer) }
}

// ── changes ───────────────────────────────────────────────────────────────────

/** When it is to go out, as an instant: an administrator's chosen time (only in 'schedule' mode), or a writer's preferred date. */
export function plannedFor(form: Pick<ComposerForm, 'mode' | 'whenLocal'>, viewer: Pick<SocialViewer, 'canDecide'>): string | null {
  if (viewer.canDecide && form.mode !== 'schedule') return null
  return toInstant(form.whenLocal)
}

function mediaKey(form: Pick<ComposerForm, 'picked' | 'saved'>): string {
  if (form.picked) return `picked:${form.picked.file.name}:${form.picked.file.size}:${form.picked.file.lastModified}`
  return form.saved ? `saved:${form.saved.media.url}` : 'none'
}

/** Everything that makes the post what it is, as text, so two forms can be compared. `content` leaves the date out: it is what an approval covers. */
export function snapshot(form: ComposerForm, viewer: Pick<SocialViewer, 'canDecide'>): Baseline {
  const content = JSON.stringify([form.message, form.linkUrl.trim(), [...form.connectorIds].sort((a, b) => a - b), mediaKey(form), form.title.trim(), form.madeForKids])
  return { content, all: JSON.stringify([content, plannedFor(form, viewer)]) }
}

export interface Changes {
  /** Anything differs from the saved post: there is something to save. */
  any: boolean
  /** The words, link, file or accounts differ: an approval no longer covers the post. */
  content: boolean
}

export function changesOf(form: ComposerForm, viewer: Pick<SocialViewer, 'canDecide'>, baseline: Baseline): Changes {
  const now = snapshot(form, viewer)
  return { any: now.all !== baseline.all, content: now.content !== baseline.content }
}

/** What the rules judge: the file that would be on the post. */
export function mediaFacts(form: Pick<ComposerForm, 'picked' | 'saved'>): MediaFacts {
  if (form.picked) return { kind: form.picked.kind, mime: form.picked.mime, durationMs: form.picked.durationMs, sizeBytes: form.picked.file.size }
  if (form.saved) return { kind: form.saved.media.kind, mime: form.saved.media.mime, durationMs: form.saved.media.duration_ms, sizeBytes: form.saved.media.size }
  return NO_MEDIA
}

/**
 * What the call sends. `hadSavedFile`: the saved post holds a file now (so an emptied slot means "take it off"). `videoFields`: a chosen network asks for a title and the "made for
 * kids" answer (YouTube), so they travel with the post; otherwise they are left out and the server holds an empty title and `false`.
 */
export function buildInput(form: ComposerForm, viewer: Pick<SocialViewer, 'canDecide'>, hadSavedFile: boolean, videoFields = false): SocialPostInput {
  const file = form.picked?.file ?? null
  return {
    message: form.message,
    linkUrl: form.linkUrl.trim(),
    connectorIds: [...form.connectorIds],
    image: form.picked?.kind === 'image' ? file : null,
    video: form.picked?.kind === 'video' ? file : null,
    removeMedia: !form.picked && !form.saved && hadSavedFile,
    plannedFor: plannedFor(form, viewer),
    ...(videoFields ? { title: form.title.trim(), madeForKids: form.madeForKids } : {}),
  }
}
