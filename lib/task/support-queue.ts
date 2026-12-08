/**
 * The "Support tickets waiting for someone" panel inside My Tasks (Track F, 8 Dec 2026).
 *
 * Any employee may pick up a support ticket nobody holds; it becomes a task of theirs, linked to the ticket. This panel is a secondary strip on a screen people open all day, so
 * the decisions here keep it quiet when there is nothing to do, honest when a pick-up is refused, and readable ("2 h ago" in the viewer's own zone). Everything is pure.
 */

import { reasonText, statusOf } from './project-link'
import { parseTaskTime, relativeAgo } from './server-time'

export interface SupportTicket {
  id: number
  ticket_no: string
  title: string
  priority: string | null
  status: string
  organization: string | null
  /** ISO-8601 with an offset (`2026-12-08T07:54:49+00:00`). */
  created_at: string | null
}

/** `GET /task-management/support-queue`: `data`. */
export interface SupportQueue {
  /** False when the switch is off or the Support tables are missing: the panel then renders nothing. */
  enabled: boolean
  tickets: SupportTicket[]
  meta: { total: number; page: number; per_page: number }
}

/** `POST /task-management/support-queue/{id}/claim`: `data`. */
export interface SupportClaim {
  task_id: number
  ticket_id: number
}

/** The panel is there only when the feature is on AND somebody is waiting. Anything else (no answer yet, an answer of the wrong shape) is nothing on screen, never a half-drawn panel. */
export function shouldShowSupportQueue(queue: SupportQueue | null | undefined): boolean {
  return queue?.enabled === true && Array.isArray(queue.tickets) && queue.tickets.length > 0
}

/** `5 min ago`, `2 h ago`, `yesterday`, else the date. Nothing for a ticket with no time (or text that is not one), rather than printing the text. */
export function ticketAge(createdAt: string | null | undefined, now: Date = new Date()): string {
  return parseTaskTime(createdAt) ? relativeAgo(createdAt, now) : ''
}

/** The number a person knows the ticket by; its id when it has none. */
export function ticketNumber(ticket: Pick<SupportTicket, 'id' | 'ticket_no'>): string {
  const number = typeof ticket.ticket_no === 'string' ? ticket.ticket_no.trim() : ''
  return number || `Ticket ${ticket.id}`
}

/** What the panel says after a successful pick-up. */
export function claimedMessage(ticket: Pick<SupportTicket, 'id' | 'ticket_no'>): string {
  return `Picked up ${ticketNumber(ticket)}. It is now in your tasks.`
}

const STILL_WAITING = 'The list now shows what is still waiting.'

/** What a refused pick-up says, and whether the list is out of date and must be fetched again. */
export function claimFailure(reason: unknown): { message: string; refreshQueue: boolean } {
  switch (statusOf(reason)) {
    case 409:
      return { message: `This ticket was already taken by someone else, or it is closed. ${STILL_WAITING}`, refreshQueue: true }
    case 404:
      return { message: `This ticket is no longer available. ${STILL_WAITING}`, refreshQueue: true }
    case 503:
      return { message: 'Picking up support tickets is not switched on yet.', refreshQueue: false }
    case 403:
      return { message: 'You are not allowed to pick up support tickets.', refreshQueue: false }
    case 401:
      return { message: 'Your session has ended. Please sign in again.', refreshQueue: false }
    default:
      return { message: `The ticket could not be picked up: ${reasonText(reason)}.`, refreshQueue: false }
  }
}

/** After the last ticket on a page is picked up that page is gone: the page to show is the last one that still exists, and page 1 for an empty queue. */
export function pageAfterRefresh(page: number, perPage: number, total: number): number {
  if (!(page >= 1) || !(perPage > 0) || !(total > 0)) return 1
  return Math.min(page, Math.ceil(total / perPage))
}
