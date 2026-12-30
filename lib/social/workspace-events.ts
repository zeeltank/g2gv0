/**
 * The history of a post as sentences a person reads, one per recorded event. Pure.
 *
 * The server records short action words (`submitted`, `publish_started`...) with an optional detail and, for the events of one account, that account's id. Here they become
 * "Maya sent it for approval", "Facebook: published", "Scheduled for Tue 12 Jan, 10:30 AM IST".
 */
import { formatWhen, platformLabel } from '@/components/domain/crm/social/social-platform'
import type { SocialEvent, SocialPost, SocialTarget } from '@/services/social'

export type HistoryTone = 'neutral' | 'good' | 'bad' | 'warn'

export interface HistoryLine {
  key: string
  sentence: string
  /** A second, quieter line: the reason given, the note the server kept. */
  note: string | null
  at: string
  tone: HistoryTone
}

/** "Facebook" for the account an event is about, "Facebook Acme" when two accounts of one network are on the post. */
export function targetLabel(targetId: number | null, targets: readonly Pick<SocialTarget, 'id' | 'platform' | 'account_name'>[]): string {
  if (targetId === null) return 'The account'
  const target = targets.find((entry) => entry.id === targetId)
  if (!target) return 'An account'
  const sameNetwork = targets.filter((entry) => entry.platform === target.platform).length > 1
  return sameNetwork && target.account_name ? `${platformLabel(target.platform)} ${target.account_name}` : platformLabel(target.platform)
}

/** A detail that is a moment ("2027-01-12T05:00:00+00:00") as the viewer's own time; anything else is returned as it was written. */
function whenOrText(detail: string | null): string | null {
  if (!detail) return null
  const looksLikeTime = /^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}/.test(detail)
  return looksLikeTime && !Number.isNaN(new Date(detail).getTime()) ? formatWhen(detail, { zone: true }) : detail
}

function sentenceFor(event: SocialEvent, who: string, account: string): { sentence: string; note: string | null; tone: HistoryTone } {
  const detail = event.detail?.trim() || null
  switch (event.action) {
    case 'created': return { sentence: `${who} created the post`, note: null, tone: 'neutral' }
    case 'edited': return { sentence: `${who} edited the post`, note: detail, tone: 'neutral' }
    case 'submitted': return { sentence: `${who} sent it for approval`, note: null, tone: 'neutral' }
    case 'approved': return { sentence: `${who} approved it`, note: detail, tone: 'good' }
    case 'rejected': return { sentence: `${who} sent it back`, note: detail ? `Reason: ${detail}` : null, tone: 'warn' }
    case 'planned': {
      const when = whenOrText(detail)
      return { sentence: when ? `${who} planned it for ${when}` : `${who} took the planned time off it`, note: null, tone: 'neutral' }
    }
    case 'scheduled': {
      const when = whenOrText(detail)
      return { sentence: when ? `${who} scheduled it for ${when}` : `${who} scheduled it`, note: null, tone: 'good' }
    }
    case 'unscheduled': return { sentence: `${who} cancelled the schedule`, note: null, tone: 'neutral' }
    case 'publish_now': return { sentence: `${who} chose to publish it now`, note: null, tone: 'neutral' }
    case 'publish_started': return { sentence: `${account}: publishing started`, note: null, tone: 'neutral' }
    case 'published': return { sentence: `${account}: published`, note: null, tone: 'good' }
    case 'failed': return { sentence: `${account}: failed`, note: detail, tone: 'bad' }
    case 'retry': return { sentence: `${who} tried ${account} again`, note: null, tone: 'neutral' }
    case 'retry_later': return { sentence: `${account}: the network was busy, it will try again`, note: detail, tone: 'warn' }
    case 'needs_check': return { sentence: `${account}: the network did not say whether it posted`, note: detail, tone: 'warn' }
    case 'approval_invalidated': return { sentence: 'The approval was withdrawn because the post changed', note: detail, tone: 'warn' }
    case 'confirmed_published': return { sentence: `${who} confirmed it is live on ${account}`, note: null, tone: 'good' }
    case 'confirmed_not_published': return { sentence: `${who} confirmed it is not on ${account}`, note: null, tone: 'warn' }
    case 'duplicated': return { sentence: `${who} made this as a copy`, note: detail, tone: 'neutral' }
    case 'removed': return { sentence: `${who} deleted it from ${account}`, note: null, tone: 'neutral' }
    case 'remove_failed': return { sentence: `${account}: it could not be deleted`, note: detail, tone: 'bad' }
    case 'edited_remote': return { sentence: `${who} changed the words of the post`, note: detail, tone: 'neutral' }
    case 'remote_text_changed': return { sentence: `${account}: the words were changed`, note: null, tone: 'good' }
    case 'edit_remote_failed': return { sentence: `${account}: the words could not be changed`, note: detail, tone: 'bad' }
    case 'agent_created': return { sentence: 'Written by the agent', note: detail, tone: 'neutral' }
    default: {
      const words = event.action.replace(/_/g, ' ')
      return { sentence: `${words.charAt(0).toUpperCase()}${words.slice(1)}`, note: detail, tone: 'neutral' }
    }
  }
}

/** Oldest first, as the server records them: the newest event is the last line. */
export function historyLines(post: Pick<SocialPost, 'events' | 'targets'>): HistoryLine[] {
  return (post.events ?? []).map((event, index) => {
    const who = event.by?.trim() || 'Someone'
    const built = sentenceFor(event, who, targetLabel(event.target_id, post.targets))
    return { key: `${index}-${event.action}-${event.at}`, sentence: built.sentence, note: built.note, at: event.at, tone: built.tone }
  })
}
