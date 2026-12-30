/**
 * The documents filed on a person's own record, as plain functions (exit closes the doors: what My HR shows to a person who has left).
 *
 * A person whose work access is closed can still open and download what is filed on their record (a relieving letter, an experience letter): the server keeps the list (GET account/documents) and
 * the download of one document (GET account/documents/{id}/download) open for them and keeps everything else about documents closed. So this is a list and a download, and nothing more: no
 * upload, no remove, no share, no rename, no folders.
 *
 * Nothing here calls the network or draws anything, so every sentence can be pinned in a test. A person is spoken to as "you" (My HR is their own page), a date is written the way a person
 * reads it ("18 Dec 2026", never "2026-12-18"), and a kind of document is said in the organisation's own words where the server gave them.
 */

import { UNREACHABLE, serverWords } from '@/lib/talent/exit-access'
import { formatDay } from '@/lib/talent/my-format'
import type { AccountDocument, DocumentTypeChoices } from '@/services/account'

/** The card's name, and the one sentence under it that says what can be done here. */
export const FILED_TITLE = 'Documents filed for you'
export const FILED_INTRO = 'Letters and certificates filed on your record. You can download them here.'

/** Said when nothing is filed. */
export const NOTHING_FILED = 'No documents are filed on your record.'

/** Said to a person the server will not show the list to (403): one plain sentence. */
export const NO_PERMISSION_FILED = 'You do not have permission to see the documents filed on your record.'

/** Said when the list could not be loaded and the server gave no sentence of its own. */
export const COULD_NOT_LOAD_FILED = 'Your filed documents could not be loaded.'

/** Said when one document could not be downloaded and the server gave no sentence of its own. */
export const COULD_NOT_DOWNLOAD = 'That document could not be downloaded.'

/** The name of a document that has no title and no file name. */
export const UNTITLED = 'Untitled document'

/** What a button says while the bytes of its document are on the way. */
export const PREPARING = 'Preparing…'

/** What the list says to a screen reader while it is loading. */
export const LOADING_FILED = 'Loading your filed documents'

/* ------------------------------------------------------------------ *
 * One row
 * ------------------------------------------------------------------ */

export interface FiledRow {
  /** The document's id: the only thing a download is asked with. */
  id: number
  title: string
  /** The kind of document in plain words; null when the server named none, or when it is the title itself. */
  kind: string | null
  /** "Dated 18 Dec 2026"; "Filed on 18 Dec 2026" when the document carries no date of its own; null when neither is usable. */
  when: string | null
  /** The name the downloaded file is saved under: the file's own name, else the title (as Settings > Profile saves it). */
  fileName: string
}

/** What the server calls a kind of document: the organisation's own label for it, else the key made readable ("relieving_letter" is "Relieving letter"). Null when there is no kind. */
export function typeWords(key: string | null | undefined, types: Partial<DocumentTypeChoices> | null | undefined): string | null {
  const type = (key ?? '').trim()

  if (type === '') return null

  // A PHP list with nothing in it is sent as `[]`, not `{}`: only a real map of keys to labels is read.
  for (const group of [types?.personnel, types?.organization]) {
    const label = group !== null && typeof group === 'object' && !Array.isArray(group) ? group[type] : undefined

    if (typeof label === 'string' && label.trim() !== '') return label.trim()
  }

  const words = type.replace(/[_-]+/g, ' ').replace(/\s+/g, ' ').trim()

  return words.charAt(0).toUpperCase() + words.slice(1)
}

export function rowView(row: AccountDocument, types?: Partial<DocumentTypeChoices> | null): FiledRow {
  const named = (row.title ?? '').trim()
  const file = (row.original_file_name ?? '').trim()
  const title = named || file || UNTITLED
  const kind = typeWords(row.document_type, types)
  const dated = formatDay(row.document_date)
  const filed = formatDay(row.created_at)

  return {
    id: row.id,
    title,
    // Said once: a letter titled "Relieving letter" of the kind "Relieving letter" is not said twice.
    kind: kind !== null && kind.toLowerCase() !== title.toLowerCase() ? kind : null,
    when: dated ? `Dated ${dated}` : filed ? `Filed on ${filed}` : null,
    fileName: file || named || 'document',
  }
}

/** The rows of the server's answer, in its order. A row with no id cannot be downloaded and is left out. */
export function rowsOf(response: { data?: AccountDocument[] | null; document_types?: Partial<DocumentTypeChoices> | null } | null | undefined): FiledRow[] {
  const list = response?.data
  const rows: AccountDocument[] = Array.isArray(list) ? list : []

  return rows.filter((row) => typeof row?.id === 'number').map((row) => rowView(row, response?.document_types))
}

/* ------------------------------------------------------------------ *
 * A refusal, told to a person
 * ------------------------------------------------------------------ */

export interface FiledFailure {
  /**
   * `permission`: the server says no (403), said in one plain sentence. `refused`: the server refused with a reason of its own and its own sentence, and trying again cannot change it.
   * `other`: anything else; it can be tried again.
   */
  kind: 'permission' | 'refused' | 'other'
  sentence: string
}

/** What went wrong with the list: the server's own sentence where it gave one, a plain sentence for a refusal of permission, and the card's own for the rest. */
export function filedFailure(error: unknown): FiledFailure {
  const status = typeof (error as { status?: unknown } | null)?.status === 'number' ? (error as { status: number }).status : null
  const code = (error as { refusalCode?: unknown } | null)?.refusalCode
  const words = serverWords(error)

  if (status === 403) return typeof code === 'string' && code !== '' && words !== '' ? { kind: 'refused', sentence: words } : { kind: 'permission', sentence: NO_PERMISSION_FILED }
  if (error instanceof TypeError) return { kind: 'other', sentence: UNREACHABLE }

  return { kind: 'other', sentence: words || COULD_NOT_LOAD_FILED }
}

/** What went wrong with one download: the server's own sentence where it gave one. A browser that got no answer at all says "Failed to fetch", which is not a sentence for a person. */
export function downloadFailure(error: unknown): string {
  if (error instanceof TypeError) return UNREACHABLE

  return serverWords(error) || COULD_NOT_DOWNLOAD
}
