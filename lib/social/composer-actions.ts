/**
 * What the big button of the composer does, decided from who the person is and where the post stands. One pure function, so the rule is written once and tested as a table:
 *
 * - an administrator sends a post in ONE step (`socialService.release`: submit, approve and schedule or publish), so nobody clicks four times;
 * - a writer submits it for approval (and may suggest a date);
 * - when a second approver is required, the person who wrote the post cannot approve it: an administrator who wrote it submits it like a writer;
 * - any change to the words, link, file or accounts of an approved, scheduled or waiting post sends it back to a draft on the server, so it needs approval again.
 */
import type { SocialStatus, SocialViewer } from '@/services/social'
import type { SendMode } from './composer-state'

export type PrimaryKind = 'publish_now' | 'schedule' | 'update_schedule' | 'submit' | 'resubmit' | 'none'

export interface ActionContext {
  viewer: SocialViewer
  /** null = a post that has not been saved yet. */
  status: SocialStatus | null
  /** Who wrote it; null for a new post (the viewer's own). */
  createdBy: number | null
  mode: SendMode
  /** The words, link, file or accounts differ from the saved post. */
  contentChanged: boolean
  /** Anything at all differs from the saved post, the time included. When it is known to be false, "Update schedule" has nothing to update. */
  changed?: boolean
}

export interface PrimaryAction {
  kind: PrimaryKind
  label: string
  /** The label while it works. */
  busyLabel: string
  /** One plain sentence about what this button does, or why there is none. */
  note: string | null
  /** The button is shown but has nothing to do yet (an unchanged schedule is "updated" by changing something). */
  idle?: boolean
}

/** The statuses in which the server asks "did you write this?" before an administrator sends a post (`assertNotOwnPost` runs for a draft or a waiting post, never for one that is already approved or scheduled). */
const OWN_POST_CHECKED = ['draft', 'pending_approval', 'failed']

/**
 * A second approver is required and this person wrote (or is just changing) the post, so they cannot approve it. A post that is already approved or scheduled was approved by
 * somebody else, so its author may still move its time; changing its words, link, file or accounts makes the person one of its authors again.
 */
export function mustHaveSecondApprover(context: Pick<ActionContext, 'viewer' | 'createdBy' | 'contentChanged'> & { status?: SocialStatus | null }): boolean {
  const { viewer, createdBy, contentChanged, status = null } = context
  if (!viewer.canDecide || !viewer.requireSecondApprover) return false
  return createdBy === null || contentChanged || (createdBy === viewer.userId && (status === null || OWN_POST_CHECKED.includes(status)))
}

export function primaryAction(context: ActionContext): PrimaryAction {
  const { viewer, status, mode, contentChanged } = context
  const isNew = status === null

  const submit = (note: string): PrimaryAction => ({ kind: 'submit', label: 'Submit for approval', busyLabel: 'Submitting…', note })
  const resubmit = (note: string): PrimaryAction => ({ kind: 'resubmit', label: 'Save and resubmit', busyLabel: 'Saving…', note })
  const none = (note: string): PrimaryAction => ({ kind: 'none', label: '', busyLabel: '', note })

  if (status === 'publishing' || status === 'published' || status === 'needs_check' || status === 'removed') return none('This post has reached an account, so it can no longer be changed.')

  // A writer, or an administrator who may not approve their own post.
  if (!viewer.canDecide || mustHaveSecondApprover({ viewer, createdBy: context.createdBy, contentChanged, status })) {
    const own = viewer.canDecide
    const approver = own ? 'Another administrator must approve this.' : 'An administrator approves it before it goes out.'
    if (isNew || status === 'draft') return submit(approver)
    if (contentChanged) return resubmit(approver)
    if (status === 'pending_approval') return none(own ? 'Waiting for another administrator to approve it.' : 'It is waiting for an administrator to approve it.')
    if (status === 'failed') return none('This post did not go out. Change something to send it again.')
    return none('Change something to send it for approval again.')
  }

  // An administrator who may approve it.
  if (status === 'failed' && !contentChanged) return none('This post did not go out. Retry it from the post, or change something to send it again.')
  if (mode === 'now') return { kind: 'publish_now', label: 'Publish now', busyLabel: 'Publishing…', note: null }
  if (status === 'scheduled') {
    const idle = context.changed === false
    return { kind: 'update_schedule', label: 'Update schedule', busyLabel: 'Updating…', note: idle ? 'Change the time, or something in the post, to update the schedule.' : null, idle }
  }
  return { kind: 'schedule', label: 'Schedule post', busyLabel: 'Scheduling…', note: null }
}

/** The plain words above the form when an existing post is opened, or null when there is nothing to say. */
export function openingNote(status: SocialStatus | null, canDecide: boolean): string | null {
  if (status === 'scheduled') {
    return canDecide
      ? 'Changing a scheduled post needs approval again. Update schedule does that for you.'
      : 'Changing a scheduled post needs approval again, so it goes back to an administrator.'
  }
  if (status === 'approved') {
    return canDecide
      ? 'Changing an approved post needs approval again. Sending it does that for you.'
      : 'Changing an approved post needs approval again, so it goes back to an administrator.'
  }
  if (status === 'pending_approval') return 'This post is waiting for approval. Saving a change takes it back to a draft.'
  return null
}
