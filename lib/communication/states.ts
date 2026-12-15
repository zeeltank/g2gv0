/**
 * How a message state and an account state are drawn.
 *
 * ── THE HONESTY RULE (CONTRACT section 4) ───────────────────────────────────
 *
 * A mail server, an SMS gateway and the push service say "I took it" and nothing later: no delivery report is wired for them, and a bounce goes to a mailbox we
 * never read. So "Delivered" and "Read" are NEVER drawn for an e-mail, SMS or push row, even if the API sent one; the row is drawn as "handed over" instead. Only
 * WhatsApp (through its signed status reports) and the in-app inbox can honestly say delivered or read. The other direction is the dangerous one: a failure, a
 * bounce or an unknown outcome is never softened or hidden, whatever the channel.
 */

import type { AccountState, MessageChannel, MessageState } from './types'

export type BadgeTone = 'default' | 'success' | 'warning' | 'error' | 'processing' | 'inactive'

export type StateIcon = 'clock' | 'send' | 'help' | 'handed' | 'delivered' | 'read' | 'failed' | 'blocked' | 'ready' | 'attention' | 'reconnect' | 'off'

export interface StatePresentation {
  /** The state actually drawn. It differs from the row's own when the honesty rule rewrote it. */
  state: MessageState
  label: string
  tone: BadgeTone
  icon: StateIcon
  /** True when the API's state was not drawn as it came. */
  rewritten: boolean
}

/** Channels that can report nothing beyond "the provider took it". */
const HANDOVER_ONLY: ReadonlySet<MessageChannel> = new Set(['email', 'sms', 'push'])

const HANDED_OVER_LABEL: Record<MessageChannel, string> = {
  email: 'Handed to the mail server',
  sms: 'Handed to the SMS gateway',
  whatsapp: 'Handed to WhatsApp',
  push: 'Handed to the push service',
  inapp: 'In the inbox',
}

const DEFAULT_LABEL: Record<MessageState, string> = {
  waiting: 'Waiting to be sent',
  sending: 'Sending',
  unknown: 'Not sure it arrived',
  accepted: 'Handed over',
  delivered: 'Delivered',
  read: 'Read',
  failed: 'Failed',
  bounced: 'Bounced',
  not_sent: 'Not sent',
}

const TONE: Record<MessageState, BadgeTone> = {
  waiting: 'inactive',
  sending: 'processing',
  unknown: 'warning',
  accepted: 'processing',
  delivered: 'success',
  read: 'success',
  failed: 'error',
  bounced: 'error',
  not_sent: 'warning',
}

const ICON: Record<MessageState, StateIcon> = {
  waiting: 'clock',
  sending: 'send',
  unknown: 'help',
  accepted: 'handed',
  delivered: 'delivered',
  read: 'read',
  failed: 'failed',
  bounced: 'failed',
  not_sent: 'blocked',
}

export function handedOverLabel(channel: MessageChannel): string {
  return HANDED_OVER_LABEL[channel]
}

/**
 * The chip of one message row: the text the API sent (`state_label`), unless the honesty rule says the channel cannot know it.
 */
export function presentMessageState(row: { state: MessageState; channel: MessageChannel; state_label?: string | null }): StatePresentation {
  const claimsMore = (row.state === 'delivered' || row.state === 'read') && HANDOVER_ONLY.has(row.channel)

  if (claimsMore) {
    return { state: 'accepted', label: HANDED_OVER_LABEL[row.channel], tone: TONE.accepted, icon: ICON.accepted, rewritten: true }
  }

  const sent = (row.state_label ?? '').trim()

  return {
    state: row.state,
    label: sent !== '' ? sent : DEFAULT_LABEL[row.state],
    tone: TONE[row.state],
    icon: ICON[row.state],
    rewritten: false,
  }
}

/** The states a person can filter Activity by, in the order a message moves through them. */
export const STATE_FILTER_OPTIONS: ReadonlyArray<{ value: MessageState; label: string }> = [
  { value: 'waiting', label: DEFAULT_LABEL.waiting },
  { value: 'sending', label: DEFAULT_LABEL.sending },
  { value: 'accepted', label: DEFAULT_LABEL.accepted },
  { value: 'delivered', label: DEFAULT_LABEL.delivered },
  { value: 'read', label: DEFAULT_LABEL.read },
  { value: 'unknown', label: DEFAULT_LABEL.unknown },
  { value: 'failed', label: DEFAULT_LABEL.failed },
  { value: 'bounced', label: DEFAULT_LABEL.bounced },
  { value: 'not_sent', label: DEFAULT_LABEL.not_sent },
]

export const CHANNEL_LABEL: Record<MessageChannel, string> = {
  email: 'E-mail',
  sms: 'SMS',
  whatsapp: 'WhatsApp',
  push: 'Push',
  inapp: 'In the app',
}

export function channelLabel(channel: string): string {
  return (CHANNEL_LABEL as Record<string, string>)[channel] ?? channel
}

/** The way of sending as the end of a sentence ("Send this message by e-mail"), where the capitalised label would read wrongly ("on In the app"). */
const CHANNEL_PHRASE: Record<MessageChannel, string> = {
  email: 'by e-mail',
  sms: 'by text message',
  whatsapp: 'on WhatsApp',
  push: 'as a push notification',
  inapp: 'in the app',
}

export function channelPhrase(channel: string): string {
  return (CHANNEL_PHRASE as Record<string, string>)[channel] ?? `on ${channel}`
}

// ── Accounts ─────────────────────────────────────────────────────────────────

const ACCOUNT_LABEL: Record<AccountState, string> = {
  connected: 'Ready',
  needs_attention: 'Needs attention',
  needs_reconnect: 'Reconnect needed',
  disabled: 'Switched off',
}

const ACCOUNT_TONE: Record<AccountState, BadgeTone> = {
  connected: 'success',
  needs_attention: 'warning',
  needs_reconnect: 'warning',
  disabled: 'inactive',
}

const ACCOUNT_ICON: Record<AccountState, StateIcon> = {
  connected: 'ready',
  needs_attention: 'attention',
  needs_reconnect: 'reconnect',
  disabled: 'off',
}

export interface AccountPresentation {
  label: string
  tone: BadgeTone
  icon: StateIcon
}

/** An account state outside the closed list of four is drawn as "needs attention" rather than as nothing. */
export function presentAccountState(account: { state: AccountState | string; state_label?: string | null }): AccountPresentation {
  const known = (account.state in ACCOUNT_LABEL ? account.state : 'needs_attention') as AccountState
  const sent = (account.state_label ?? '').trim()

  return { label: sent !== '' ? sent : ACCOUNT_LABEL[known], tone: ACCOUNT_TONE[known], icon: ACCOUNT_ICON[known] }
}
