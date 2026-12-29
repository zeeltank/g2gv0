/**
 * The health of each connected account, in the words the account strip uses. Pure.
 *
 * The server decides (`ready`, `needs_reconnect`, `publish_expires_at`); this only turns its answer into one short word and one plain sentence, and says who fixes it.
 */
import { formatWhen, platformLabel } from '@/components/domain/crm/social/social-platform'
import type { SocialAccount, SocialAccountsResponse, SocialLimits, SocialViewer } from '@/services/social'

/** What the screen needs from the accounts answer, in the shapes the components take. */
export interface SocialBootstrap {
  accounts: SocialAccount[]
  viewer: SocialViewer
  limits: SocialLimits
  timezone: string
  serverTime: string
}

/** Written for a server that is a release behind the screen: a field it does not send yet becomes the quiet default instead of a crash. */
const DEFAULT_LIMITS: SocialLimits = { max_image_mb: 8, max_video_mb: 200, max_accounts: 10, max_chars: 3000 }

export function toBootstrap(response: SocialAccountsResponse): SocialBootstrap {
  return {
    accounts: (response.data ?? []).map((account) => ({
      ...account,
      publish_expires_at: account.publish_expires_at ?? null,
      needs_reconnect: account.needs_reconnect ?? false,
    })),
    viewer: { userId: Number(response.user_id), canDecide: Boolean(response.can_decide), requireSecondApprover: Boolean(response.require_second_approver) },
    limits: { ...DEFAULT_LIMITS, ...(response.limits ?? {}) },
    timezone: response.timezone ?? '',
    serverTime: response.server_time ?? '',
  }
}

export type AccountHealthKind = 'ready' | 'expiring' | 'renew' | 'not_enabled'

export interface AccountHealth {
  kind: AccountHealthKind
  /** The short word beside the account ("Ready", "Expires in 5 days", "Renew publishing", "Not enabled"). */
  label: string
  /** One plain sentence for a tooltip or the attention line. */
  detail: string
}

const HOUR = 60 * 60 * 1000
const DAY = 24 * HOUR

export function accountName(account: Pick<SocialAccount, 'account_name' | 'name'>): string {
  return account.account_name || account.name
}

/** "today", "in 5 hours", "in 3 days": how far away a moment is, rounded up so "in 1 day" never means "already gone". */
export function expiresIn(expiresAt: string | null, now: Date): string | null {
  if (!expiresAt) return null
  const at = new Date(expiresAt).getTime()
  if (Number.isNaN(at)) return null
  const ms = at - now.getTime()
  if (ms <= 0) return null
  if (ms < DAY) {
    const hours = Math.max(1, Math.ceil(ms / HOUR))
    return hours === 1 ? 'in 1 hour' : `in ${hours} hours`
  }
  const days = Math.ceil(ms / DAY)
  return days === 1 ? 'in 1 day' : `in ${days} days`
}

export function accountHealth(account: SocialAccount, now: Date): AccountHealth {
  const name = accountName(account)
  const away = expiresIn(account.publish_expires_at, now)

  if (account.ready && !account.needs_reconnect) {
    return { kind: 'ready', label: 'Ready', detail: `${name} can publish.` }
  }
  if (account.ready) {
    // Still working, but the permission to publish ends soon.
    return {
      kind: 'expiring',
      label: away ? `Expires ${away}` : 'Renew soon',
      detail: `${name} can publish now, but the permission ends ${away ?? 'soon'}${account.publish_expires_at ? ` (${formatWhen(account.publish_expires_at, { year: true })})` : ''}.`,
    }
  }
  if (account.needs_reconnect || account.publish_status !== null) {
    const reason = account.publish_error?.trim()
    return {
      kind: 'renew',
      label: 'Renew publishing',
      detail: reason ? `${name}: ${reason}${/[.!?]$/.test(reason) ? '' : '.'}` : `${name} cannot publish: the permission to publish ended or was refused.`,
    }
  }
  return { kind: 'not_enabled', label: 'Not enabled', detail: `Publishing has not been switched on for ${name}.` }
}

export interface AttentionItem { account: SocialAccount; health: AccountHealth }

/** The accounts that are not simply ready, in the order they are listed. */
export function accountsNeedingAttention(accounts: readonly SocialAccount[], now: Date): AttentionItem[] {
  return accounts.map((account) => ({ account, health: accountHealth(account, now) })).filter((item) => item.health.kind !== 'ready')
}

export type PublishingState = 'no_accounts' | 'none_ready' | 'some_ready'

/** Whether anything can publish at all: "no accounts" and "none ready" get different guidance. */
export function publishingState(accounts: readonly SocialAccount[]): PublishingState {
  if (accounts.length === 0) return 'no_accounts'
  return accounts.some((account) => account.ready) ? 'some_ready' : 'none_ready'
}

/** A sentence for the attention line: "LinkedIn Acme expires in 5 days". */
export function attentionSentence(item: AttentionItem): string {
  const { account, health } = item
  const who = `${platformLabel(account.platform)} ${accountName(account)}`
  if (health.kind === 'expiring') return `${who}: ${health.label.toLowerCase()}`
  if (health.kind === 'renew') return `${who} needs its publishing renewed`
  return `${who} has publishing switched off`
}
