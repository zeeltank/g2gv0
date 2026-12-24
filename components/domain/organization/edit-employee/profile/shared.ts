/**
 * Small pure helpers the employee drawer's tabs share: how a date, a time and a size are written, how a failed request is turned into a sentence, and how a
 * downloaded file reaches the person. Nothing here touches a screen, so each rule is proved on its own (lib/organization/employee-drawer-shared.test.ts).
 */
import { dateText } from '@/lib/competency/date-text'
import { ApiError } from '@/services/core'

/** "23 Dec 2026" from "2026-12-23", "2026-12-23 09:30:00" or an ISO time; '' when it is not a date. */
export function dayText(value: string | null | undefined): string {
  return dateText(value) ?? ''
}

/** "14:05", 24-hour, from an ISO time or "2026-12-23 14:05:00" as written (in the server's own offset, the same one the date is read in); '' when there is no time in it. */
export function timeText(value: string | null | undefined): string {
  const match = /[T ](\d{2}):(\d{2})/.exec(String(value ?? ''))
  return match ? `${match[1]}:${match[2]}` : ''
}

/** "23 Dec 2026, 14:05" — the day, and the time when the value has one. */
export function dayTimeText(value: string | null | undefined): string {
  const day = dayText(value)
  const time = timeText(value)
  return day && time ? `${day}, ${time}` : day
}

/** "340 KB", "1.2 MB": a file's size in the units a person reads; '' when it is not known. */
export function sizeText(bytes: number | null | undefined): string {
  if (bytes === null || bytes === undefined || !Number.isFinite(bytes) || bytes < 0) return ''
  if (bytes < 1024) return `${Math.round(bytes)} B`
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`
  const megabytes = bytes / (1024 * 1024)
  return `${megabytes >= 10 ? Math.round(megabytes) : Math.round(megabytes * 10) / 10} MB`
}

/** The HTTP status of a failed request, or null when it was not one the server answered. */
export function statusOf(cause: unknown): number | null {
  return cause instanceof ApiError ? cause.status : null
}

/** What a screen says when one of the new routes answers 404 on a server that does not have it yet. */
export const NOT_ON_THIS_SERVER = 'This part is not available on this server yet.'

/** The answer of a read, or the sentence the server gave when it refused with a 200 (`status: 0`). */
export function dataOf<T>(response: { status?: number | string; message?: string; data: T }): T {
  if (String(response.status) === '0') throw new Error(response.message || 'The server did not answer this request.')
  return response.data
}

/** One sentence for a failed request: the server's own words when it gave any, else `fallback`. */
export function sentenceOf(cause: unknown, fallback: string): string {
  if (cause instanceof Error && cause.message.trim() !== '' && !/^API Error: \d+/.test(cause.message)) return cause.message
  return fallback
}

/**
 * The sentence for a read that failed. A 404 is a server that does not have the route yet, unless it says the PERSON was not found (which is a real answer about this record);
 * every other failure says what the server said, or `fallback`.
 */
export function readProblem(cause: unknown, fallback: string): string {
  if (statusOf(cause) === 404) return cause instanceof Error && /person was not found/i.test(cause.message) ? 'The person was not found.' : NOT_ON_THIS_SERVER
  return sentenceOf(cause, fallback)
}

/** The server's per-field messages of a refused save, one sentence each, keyed by the name the server used. */
export function fieldMessagesOf(cause: unknown): Record<string, string> {
  const out: Record<string, string> = {}
  if (!(cause instanceof ApiError) || !cause.errors) return out
  for (const [key, list] of Object.entries(cause.errors)) {
    const first = Array.isArray(list) ? list.find((entry) => typeof entry === 'string' && entry.trim() !== '') : undefined
    if (first) out[key] = first
  }
  return out
}

/** Hands a downloaded file to the browser under its own name. The bytes were fetched with the bearer header, so no token is ever in an address. */
export function saveBlob(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = fileName
  document.body.appendChild(link)
  link.click()
  document.body.removeChild(link)
  URL.revokeObjectURL(url)
}

/** The month and year of today as "YYYY-MM", for the attendance month a drawer opens on. */
export function currentMonth(now: Date = new Date()): string {
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`
}

/** Today as "YYYY-MM-DD" in the browser's own calendar, for "today or earlier" checks on a date-only value. */
export function todayDateOnly(now: Date = new Date()): string {
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`
}
