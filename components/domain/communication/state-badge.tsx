'use client'

import {
  AlertTriangle,
  Ban,
  Check,
  CheckCheck,
  Clock,
  Eye,
  HelpCircle,
  Link2Off,
  Power,
  Send,
  XCircle,
} from 'lucide-react'

import { StatusBadge } from '@/components/ui/status-badge'
import { presentAccountState, presentMessageState, type StateIcon } from '@/lib/communication/states'
import type { CommunicationAccount, MessageChannel, MessageState } from '@/lib/communication/types'

const ICONS: Record<StateIcon, React.ComponentType<{ className?: string; 'aria-hidden'?: boolean }>> = {
  clock: Clock,
  send: Send,
  help: HelpCircle,
  handed: Check,
  delivered: CheckCheck,
  read: Eye,
  failed: XCircle,
  blocked: Ban,
  ready: Check,
  attention: AlertTriangle,
  reconnect: Link2Off,
  off: Power,
}

/**
 * The chip of a message row. Status is never colour alone: the chip always carries an icon and its words, and the words come from `presentMessageState`, which applies
 * the rule that "Delivered" and "Read" are never drawn for an e-mail, SMS or push row.
 */
export function MessageStateBadge({ state, channel, label }: { state: MessageState; channel: MessageChannel; label?: string | null }) {
  const view = presentMessageState({ state, channel, state_label: label })
  const Icon = ICONS[view.icon]

  return (
    <StatusBadge variant={view.tone} icon={<Icon className="size-3.5" aria-hidden />}>
      {view.label}
    </StatusBadge>
  )
}

/** The chip of an account: the four words of 9b answer 1, with an icon. */
export function AccountStateBadge({ account }: { account: Pick<CommunicationAccount, 'state' | 'state_label'> }) {
  const view = presentAccountState(account)
  const Icon = ICONS[view.icon]

  return (
    <StatusBadge variant={view.tone} icon={<Icon className="size-3.5" aria-hidden />}>
      {view.label}
    </StatusBadge>
  )
}
