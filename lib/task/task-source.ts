/**
 * Where a task came from: the chip on a task row and in its detail panel (Track F, 8 Dec 2026).
 *
 * `GET /task-management/my-tasks[/{id}]` carries `source: null | {type, id, label, url}` for a task that came from a CRM record, a support ticket or a calendar event. `url` is a
 * front-end address and arrives from the server, then becomes a link on a page that holds a login, so only a path on THIS site is ever a link. Everything is pure.
 */

export interface TaskSource {
  /** `ticket`, `calendar_event`, `lead`, ... */
  type: string
  id: number | string
  /** `Support ticket`, `Lead`, `CRM follow-up on lead`, ... */
  label: string
  /** A path on this site, or null when the record has no page of its own (or the address was not safe). */
  url: string | null
}

const MAX_HREF = 2000
/** Whitespace, control characters and backslashes: what browsers quietly strip or turn into slashes (`/\evil`, `/<TAB>/evil`). */
const FORGIVEN_BY_BROWSERS = /[\u0000- \u007f\\]/

/** A same-site path (`/module/crm/leads/4`) or null. Never a full address, a protocol-relative one (`//host`), a script or anything a browser would read as one. */
export function safeInternalHref(value: unknown): string | null {
  if (typeof value !== 'string') return null
  const text = value.trim()
  if (!text || text.length > MAX_HREF || !text.startsWith('/')) return null
  if (text[1] === '/' || text[1] === '\\') return null
  if (FORGIVEN_BY_BROWSERS.test(text)) return null
  return text
}

/** The `source` of a task, checked: null for no source or for something that is not one. An unsafe `url` is dropped and the source kept, so the chip still says where the task came from. */
export function readTaskSource(value: unknown): TaskSource | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null
  const raw = value as Record<string, unknown>
  const type = typeof raw.type === 'string' ? raw.type.trim() : ''
  if (!type) return null
  const id = typeof raw.id === 'number' && Number.isFinite(raw.id) ? raw.id : typeof raw.id === 'string' && raw.id.trim() ? raw.id : null
  if (id === null) return null
  return { type, id, label: typeof raw.label === 'string' ? raw.label.trim() : '', url: safeInternalHref(raw.url) }
}

/** `Support ticket` -> `support ticket` for the middle of a sentence; an acronym (`CRM follow-up`) keeps its capitals. */
function lowerFirst(text: string): string {
  return /^[A-Z]{2}/.test(text) ? text : text.charAt(0).toLowerCase() + text.slice(1)
}

export interface SourceChip {
  /** `From support ticket` */
  text: string
  /** The word on the link. */
  linkText: string
  /** Where it goes, or null when the chip is text only. */
  href: string | null
  /** What a screen reader says for the link: the word "Open" alone says nothing. */
  ariaLabel: string
}

/** The chip for a task's source: nothing for a task that came from nowhere. */
export function sourceChip(value: unknown): SourceChip | null {
  const source = readTaskSource(value)
  if (!source) return null
  const label = lowerFirst(source.label || source.type.replace(/_/g, ' '))
  return { text: `From ${label}`, linkText: 'Open', href: source.url, ariaLabel: `Open ${label}` }
}
