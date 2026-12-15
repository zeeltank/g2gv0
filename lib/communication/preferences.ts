/**
 * My Profile > Notifications, the channel dimension: categories by channels, each cell `{on, locked, reason}`.
 *
 * The master e-mail switch and the ten event switches keep their own calls and their own meaning (`services/account`'s `notify_email` and `notify_events`); this file
 * covers only the grid the new endpoint returns.
 */

import type { CommunicationPreferences, PreferenceCategory, PreferenceCell, PreferenceChannel } from './types'

export const PREFERENCE_CHANNELS: ReadonlyArray<{ id: PreferenceChannel; label: string }> = [
  { id: 'email', label: 'E-mail' },
  { id: 'sms', label: 'SMS' },
  { id: 'whatsapp', label: 'WhatsApp' },
  { id: 'inapp', label: 'In the app' },
]

/** What the organisation says when it fixes a cell and the server sent no reason of its own. */
export const LOCKED_FALLBACK = 'Your organisation requires this message.'

/** The channels at least one category offers, in the order of the columns. A channel nobody offers is not a column. */
export function visibleChannels(categories: readonly PreferenceCategory[]): Array<{ id: PreferenceChannel; label: string }> {
  return PREFERENCE_CHANNELS.filter((channel) => categories.some((category) => category.channels[channel.id] !== undefined))
}

export interface CellView {
  checked: boolean
  /** A locked cell cannot be changed (the server would answer 409 with the reason). */
  disabled: boolean
  /** The reason for the lock, shown beside the switch. Null when the cell is free. */
  reason: string | null
}

export function describeCell(cell: PreferenceCell | undefined): CellView | null {
  if (!cell) return null

  if (cell.locked) {
    const reason = (cell.reason ?? '').trim()

    return { checked: cell.on, disabled: true, reason: reason !== '' ? reason : LOCKED_FALLBACK }
  }

  return { checked: cell.on, disabled: false, reason: null }
}

/** A copy of the grid with one cell set. A cell that does not exist is left as it is: the screen never invents a channel for a category. */
export function withCell(
  data: CommunicationPreferences,
  category: string,
  channel: PreferenceChannel,
  on: boolean,
): CommunicationPreferences {
  return {
    ...data,
    categories: data.categories.map((row) => {
      const cell = row.channels[channel]

      if (row.key !== category || !cell) return row

      return { ...row, channels: { ...row.channels, [channel]: { ...cell, on } } }
    }),
  }
}
