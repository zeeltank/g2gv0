/**
 * How the customer implementation screens word and colour what the server sends. Pure, so it can be tested without a browser.
 */

import { ApiError } from '@/services/core'
import { formatDayFull } from '@/lib/master-setup/dates'
import type { CustomerProductStatus, ImplementationItemState, PortalAccountStatus, ProgressCount } from '@/types/customer-products'

type BadgeVariant = 'inactive' | 'processing' | 'warning' | 'success' | 'error'

export const PRODUCT_STATUS: Record<CustomerProductStatus, { label: string; variant: BadgeVariant }> = {
  not_started: { label: 'Not started', variant: 'inactive' },
  in_progress: { label: 'Being set up', variant: 'processing' },
  on_hold: { label: 'On hold', variant: 'warning' },
  live: { label: 'Live', variant: 'success' },
  cancelled: { label: 'Cancelled', variant: 'error' },
}

export const PRODUCT_STATUS_OPTIONS = (Object.keys(PRODUCT_STATUS) as CustomerProductStatus[]).map((value) => ({ value, label: PRODUCT_STATUS[value].label }))

export const ITEM_STATE: Record<ImplementationItemState, { label: string; variant: BadgeVariant }> = {
  upcoming: { label: 'Not started', variant: 'inactive' },
  in_progress: { label: 'In progress', variant: 'processing' },
  on_hold: { label: 'On hold', variant: 'warning' },
  done: { label: 'Done', variant: 'success' },
}

export const ITEM_STATE_OPTIONS = (Object.keys(ITEM_STATE) as ImplementationItemState[]).map((value) => ({ value, label: ITEM_STATE[value].label }))

export const ACCESS_STATUS: Record<PortalAccountStatus, { label: string; variant: BadgeVariant }> = {
  invited: { label: 'Invited', variant: 'processing' },
  active: { label: 'Active', variant: 'success' },
  suspended: { label: 'Suspended', variant: 'warning' },
  revoked: { label: 'Removed', variant: 'error' },
}

export const productLabel = (name: string | null | undefined): string => name?.trim() || 'Unnamed product'

/** "4 Jan 2027" for a day or a database stamp; a dash when there is none. */
export function shownDay(value: string | null | undefined): string {
  return value ? formatDayFull(value.slice(0, 10)) : '—'
}

/** An ISO stamp with an offset (the portal account's own), in the reader's own time zone. */
export function shownMoment(value: string | null | undefined): string {
  if (!value) return '—'
  const when = new Date(value)
  if (Number.isNaN(when.getTime())) return value
  return new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }).format(when)
}

/** Today on the person's own calendar, for a date field's default. */
export function localToday(now: Date = new Date()): string {
  const two = (n: number) => String(n).padStart(2, '0')
  return `${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())}`
}

export function progressText(progress: ProgressCount): string {
  return progress.total === 0 ? 'No steps yet' : `${progress.done} of ${progress.total} steps done`
}

export function errorMessage(error: unknown, fallback: string): string {
  return error instanceof Error && error.message ? error.message : fallback
}

/** The server refused because of the person's role: not an outage, and not an empty list. */
export function isForbidden(error: unknown): boolean {
  return error instanceof ApiError && error.status === 403
}

export const SESSION_GONE = 'Your ERP session is unavailable. Please sign in again.'
