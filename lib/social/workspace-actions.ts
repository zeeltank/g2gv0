/**
 * What the post drawer offers, by the post's status and by who is looking, and how each account's delivery reads. Pure.
 *
 * The server is the authority (it refuses anything not allowed); this only decides which buttons are worth showing, so nobody is offered a step that cannot work.
 */
import type { SocialErrorCode, SocialPost, SocialTarget, SocialTargetStatus, SocialViewer } from '@/services/social'
import { canEditPublished } from './remote-actions'

export interface DrawerOffer {
  /** Edit opens the composer. Not offered once the post has reached an account. */
  edit: boolean
  /** Saving an edit of an approved or scheduled post sends it back to a draft: said beside the button. */
  editWithdrawsApproval: boolean
  /** The writer's step: ask an administrator to approve. */
  submit: boolean
  approve: boolean
  reject: boolean
  /** Put it on the calendar at a time. `release` is the one-step for a draft or a post waiting for approval; `schedule` is the plain call for an approved post. */
  schedule: 'release' | 'schedule' | null
  reschedule: boolean
  unschedule: boolean
  /** Send it now. `release` for a draft or a waiting post, `publish` for an approved or scheduled one. */
  publishNow: 'release' | 'publish' | null
  /** Anyone who may edit can set the date the author wants it out. */
  plan: boolean
  duplicate: boolean
  remove: boolean
  /** Change the words of a post that is live (an administrator; LinkedIn and Facebook): the drawer's "Edit published text". */
  editLive: boolean
  /** An administrator who wrote this post may not approve it when a second approver is required. */
  needsAnotherApprover: boolean
  /** Something that stops submit / schedule / publish whatever the role: "Choose at least one account." */
  blocker: string | null
}

const WAITING_FOR_A_DECISION = ['draft', 'pending_approval'] as const

export function drawerOffer(post: Pick<SocialPost, 'status' | 'locked' | 'deletable' | 'created_by' | 'targets'>, viewer: Pick<SocialViewer, 'canDecide' | 'userId' | 'requireSecondApprover'>): DrawerOffer {
  const status = post.status
  const admin = viewer.canDecide
  const undecided = (WAITING_FOR_A_DECISION as readonly string[]).includes(status)
  const needsAnotherApprover = viewer.requireSecondApprover && post.created_by === viewer.userId && undecided
  const blocker = post.targets.length === 0 && (undecided || status === 'approved') ? 'Choose at least one account first. Open Edit to pick where it goes.' : null
  const canRelease = admin && undecided && !needsAnotherApprover && !blocker
  const plannable = status === 'draft' || status === 'pending_approval' || status === 'approved'

  return {
    edit: !post.locked && status !== 'publishing' && status !== 'published' && status !== 'removed',
    editWithdrawsApproval: status === 'approved' || status === 'scheduled',
    submit: status === 'draft' && !post.locked && !blocker && (!admin || needsAnotherApprover),
    approve: admin && status === 'pending_approval' && !needsAnotherApprover && !blocker,
    reject: admin && status === 'pending_approval',
    schedule: canRelease ? 'release' : admin && status === 'approved' && !blocker ? 'schedule' : null,
    reschedule: admin && status === 'scheduled',
    unschedule: admin && status === 'scheduled',
    publishNow: canRelease ? 'release' : admin && (status === 'approved' || status === 'scheduled') && !blocker ? 'publish' : null,
    plan: plannable && !post.locked,
    duplicate: true,
    remove: post.deletable !== false && !post.locked && status !== 'publishing' && status !== 'removed',
    editLive: canEditPublished(post, viewer),
    needsAnotherApprover,
    blocker,
  }
}

// ── one account's delivery ────────────────────────────────────────────────────

export type StepKey = 'waiting' | 'publishing' | 'live' | 'failed' | 'check' | 'removed'
export type StepState = 'done' | 'current' | 'upcoming' | 'failed' | 'check' | 'removed'

export interface TrackStep {
  key: StepKey
  label: string
  state: StepState
}

/** Waiting > Publishing > Live, with the last step turning into Failed, Needs checking or Removed when that is what happened. */
export function trackSteps(status: SocialTargetStatus): TrackStep[] {
  switch (status) {
    case 'pending':
      return [{ key: 'waiting', label: 'Waiting', state: 'current' }, { key: 'publishing', label: 'Publishing', state: 'upcoming' }, { key: 'live', label: 'Live', state: 'upcoming' }]
    case 'publishing':
      return [{ key: 'waiting', label: 'Waiting', state: 'done' }, { key: 'publishing', label: 'Publishing', state: 'current' }, { key: 'live', label: 'Live', state: 'upcoming' }]
    case 'published':
      return [{ key: 'waiting', label: 'Waiting', state: 'done' }, { key: 'publishing', label: 'Publishing', state: 'done' }, { key: 'live', label: 'Live', state: 'done' }]
    case 'failed':
      return [{ key: 'waiting', label: 'Waiting', state: 'done' }, { key: 'publishing', label: 'Publishing', state: 'done' }, { key: 'failed', label: 'Failed', state: 'failed' }]
    case 'removed':
      return [{ key: 'waiting', label: 'Waiting', state: 'done' }, { key: 'publishing', label: 'Publishing', state: 'done' }, { key: 'removed', label: 'Removed', state: 'removed' }]
    case 'needs_check':
    default:
      return [{ key: 'waiting', label: 'Waiting', state: 'done' }, { key: 'publishing', label: 'Publishing', state: 'done' }, { key: 'check', label: 'Needs checking', state: 'check' }]
  }
}

/** What fixes a failed or doubtful account. */
export type FailureFix = 'retry' | 'renew' | 'edit' | 'check' | 'none'

export interface FailureAdvice {
  /** The next step in plain words. */
  sentence: string
  fix: FailureFix
}

/** The plain next step for an account that did not publish, chosen from the server's reason code. */
export function failureAdvice(target: Pick<SocialTarget, 'status' | 'error_code'>): FailureAdvice {
  if (target.status === 'needs_check') {
    return { sentence: 'The network did not say whether it posted. Open the account and look before doing anything else.', fix: 'check' }
  }
  const code: SocialErrorCode | null = target.error_code
  switch (code) {
    case 'token_expired':
    case 'permission':
    case 'not_enabled':
      return { sentence: 'An administrator must renew publishing for this account on the Connectors screen.', fix: 'renew' }
    case 'media_rejected':
      return { sentence: 'Replace the image or video, then try again.', fix: 'edit' }
    case 'content_rejected':
      return { sentence: 'The network did not accept the words. Change the text, then try again.', fix: 'edit' }
    case 'rate_limited':
      return { sentence: 'The network was busy. Try again.', fix: 'retry' }
    case 'interrupted':
      return { sentence: 'The network did not say whether it posted. Open the account and look before doing anything else.', fix: 'check' }
    default:
      return { sentence: 'Try again. If it keeps failing, ask an administrator to check the account.', fix: 'retry' }
  }
}

// ── posts that wait for the server's clock ────────────────────────────────────

/** What is said of a post whose time has come but that the server's clock has not sent yet. A video is ALWAYS sent that way (never inside the web request), so it lands here at once. */
export const QUEUED_SENTENCE = 'Queued: it goes out within a minute.'
const QUEUE_WINDOW_MS = 60 * 1000
const WATCH_AHEAD_MS = 90 * 1000
const WATCH_BEHIND_MS = 10 * 60 * 1000

/** Still scheduled, and due now or within the next minute: waiting for the clock to pick it up. */
export function isQueued(post: Pick<SocialPost, 'status' | 'scheduled_for'>, now: Date): boolean {
  if (post.status !== 'scheduled' || !post.scheduled_for) return false
  const due = new Date(post.scheduled_for).getTime()
  return !Number.isNaN(due) && due <= now.getTime() + QUEUE_WINDOW_MS
}

/**
 * What to tell the person after an action that sends a post (Publish now, Retry), by what the server answered. An image or a text post comes back published at once; a video comes back
 * scheduled (or publishing) because the clock sends it. That is a success, not a problem, and it is said plainly.
 */
export function sentMessage(post: Pick<SocialPost, 'status' | 'media'>, otherwise: string): string {
  if (post.status === 'published') return 'Published.'
  if (post.media?.kind === 'video' && (post.status === 'scheduled' || post.status === 'publishing')) return QUEUED_SENTENCE
  return otherwise
}

/** Whether the open drawer should keep asking the server about this post: while it is being published, and around the time a scheduled post is due (the clock sends it within a minute). */
export function shouldWatch(post: Pick<SocialPost, 'status' | 'scheduled_for'>, now: Date): boolean {
  if (post.status === 'publishing') return true
  if (post.status !== 'scheduled' || !post.scheduled_for) return false
  const due = new Date(post.scheduled_for).getTime()
  return !Number.isNaN(due) && due >= now.getTime() - WATCH_BEHIND_MS && due <= now.getTime() + WATCH_AHEAD_MS
}

/** What a post shows that can change by itself: its status and the status of each account. Two reads with the same signature need no screen to redraw. */
export function postSignature(post: Pick<SocialPost, 'status' | 'targets'>): string {
  return `${post.status}|${post.targets.map((target) => `${target.id}:${target.status}`).join(',')}`
}

/** The line under an account's track: what is true of it right now. */
export function deliveryCaption(post: Pick<SocialPost, 'status' | 'scheduled_for'>, target: Pick<SocialTarget, 'status' | 'published_at' | 'next_attempt_at'>, now: Date): string {
  if (target.status === 'published') return 'Live'
  if (target.status === 'removed') return 'Deleted from the account. The history below keeps a record.'
  if (target.status === 'publishing') return 'Being sent right now.'
  if (target.status === 'pending' && target.next_attempt_at) return 'The network was busy. It will try again by itself.'
  if (target.status === 'pending') {
    if (post.status === 'draft') return 'Not sent: the post is still a draft.'
    if (post.status === 'pending_approval') return 'Waiting for an administrator to approve the post.'
    if (post.status === 'approved') return 'Approved. It goes out once a time is chosen.'
    if (post.status === 'publishing') return QUEUED_SENTENCE
    if (post.status === 'scheduled') return isQueued(post, now) ? QUEUED_SENTENCE : 'Goes out at the scheduled time.'
  }
  return ''
}

/** The one sentence at the top of the "Next step" panel: what this post needs now, from where this person stands. */
export function nextStepSentence(post: Pick<SocialPost, 'status' | 'scheduled_for'>, offer: Pick<DrawerOffer, 'blocker' | 'needsAnotherApprover'> & Partial<Pick<DrawerOffer, 'editLive'>>, viewer: Pick<SocialViewer, 'canDecide'>, now: Date): string {
  switch (post.status) {
    case 'draft':
      if (offer.blocker) return offer.blocker
      if (offer.needsAnotherApprover) return 'You wrote this post and a second administrator has to approve it. Send it for approval.'
      return viewer.canDecide ? 'Choose when it goes out, or publish it now.' : 'This post is a draft. Send it for approval when it is ready.'
    case 'pending_approval':
      if (offer.blocker && viewer.canDecide) return offer.blocker
      if (!viewer.canDecide) return 'Waiting for an administrator to approve it. Editing it now sends it back to a draft.'
      return offer.needsAnotherApprover ? 'Another administrator must approve a post you wrote.' : 'Read it, then approve it or send it back with a reason.'
    case 'approved':
      return viewer.canDecide ? 'Approved. Choose when it goes out, or publish it now.' : 'Approved. An administrator chooses when it goes out.'
    case 'scheduled':
      if (isQueued(post, now)) return 'It is queued and goes out within a minute. This page updates by itself.'
      return viewer.canDecide ? 'It goes out by itself at its time. You can move it, cancel it, or publish it now.' : 'It goes out by itself at its time. An administrator can change the time.'
    case 'publishing':
      return 'It is being sent to the accounts right now. This page updates by itself.'
    case 'published':
      if (offer.editLive) return 'It is live. You can change its words on the accounts that allow it, or delete it from an account. To change anything else, copy it to start a new post.'
      return 'It is live on every chosen account. A post that is live cannot be changed: copy it to start a new one.'
    case 'removed':
      return 'It was deleted from its accounts. Our history keeps a record. To post it again, use Duplicate.'
    case 'failed':
      return 'Nothing went out twice. Each account below shows what happened and what to do next.'
    case 'needs_check':
    default:
      return 'Look at the account below before doing anything else.'
  }
}
