/**
 * COMPETENCY CSV IMPORT / EXPORT - THE RULES (QF26, 5 Dec 2026; gap GAP15).
 *
 * Three things were wrong on screen:
 *   1. THE RESULT DIALOG CRASHED. It read `importResult.details.map(...)` and `importResult.imported`, but the server answers `{created, skipped, errors}`, so "imported"
 *      always read 0 and the first skipped row threw "cannot read properties of undefined" and blanked the page. The hook passed the server's object straight through under a
 *      type (`CompetencyImportResult`) that described something else. `normalizeImportResult` is the one place that turns the server's answer into what the dialog shows.
 *   2. COLUMNS WERE DROPPED WITHOUT A WORD. Sub Category, Proficiency Scale and anything unrecognised were read and discarded, so a person re-importing their own export
 *      thought it had all gone in. The columns that were not used are now named.
 *   3. THE HEADINGS WERE STALE. After QF1 the library calls the free-text `competency_type` "Category", the framework it is filed under "Framework" and the criticality
 *      "Criticality"; the file still said "Type (KASA)", "Category" (really the framework) and "Proficiency Scale", and "Sub Category" is empty for every competency.
 *
 * What the server stores on import: name, code (made from the name when blank), description and category (`competency_type`). Imported rows are drafts.
 * The old headings are still READ (so an old file still imports) - they are just no longer WRITTEN.
 *
 * Pure, so every rule is tested without mounting the screen.
 */

export interface ImportRow {
  name: string
  code?: string
  description?: string
  competency_type?: string
}

type ImportKey = keyof ImportRow

/** Lower-cased header -> the field it fills, and (for the category) how it ranks when a file has more than one candidate. */
const HEADERS: Record<string, { key: ImportKey; rank: number }> = {
  name: { key: 'name', rank: 0 },
  'competency name': { key: 'name', rank: 1 },
  competency: { key: 'name', rank: 2 },
  title: { key: 'name', rank: 3 },
  code: { key: 'code', rank: 0 },
  'competency code': { key: 'code', rank: 1 },
  description: { key: 'description', rank: 0 },
  // The library calls the free-text `competency_type` "Category" (QF1). The old words still work, after it.
  category: { key: 'competency_type', rank: 0 },
  competency_type: { key: 'competency_type', rank: 1 },
  type: { key: 'competency_type', rank: 2 },
  'type (kasa)': { key: 'competency_type', rank: 3 },
  kasa: { key: 'competency_type', rank: 4 },
}

/** The columns of the exported file and of the template, in order. The export carries more than the import can read back; `import` names the difference. */
export const EXPORT_COLUMNS = ['Name', 'Code', 'Description', 'Framework', 'Category', 'Criticality', 'Status', 'Owner', 'Created On'] as const
export const TEMPLATE_COLUMNS = ['Name', 'Code', 'Description', 'Category'] as const
export const TEMPLATE_SAMPLE = ['Stakeholder Management', '', 'Builds and maintains stakeholder relationships.', 'Soft Skills'] as const

/** What the library stores from an import, as a sentence for the dialog. */
export const IMPORT_STORES = 'name, code, description and category'

/** Minimal RFC-4180 reader: quoted fields, escaped quotes, newlines inside quotes, \r\n. Blank lines are dropped. */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = []
  let row: string[] = []
  let field = ''
  let quoted = false

  for (let i = 0; i < text.length; i++) {
    const char = text[i]

    if (quoted) {
      if (char === '"') {
        if (text[i + 1] === '"') {
          field += '"'
          i++
        } else {
          quoted = false
        }
      } else {
        field += char
      }
      continue
    }

    if (char === '"') {
      quoted = true
    } else if (char === ',') {
      row.push(field)
      field = ''
    } else if (char === '\n' || char === '\r') {
      if (char === '\r' && text[i + 1] === '\n') i++
      row.push(field)
      field = ''
      if (row.some((cell) => cell.trim() !== '')) rows.push(row)
      row = []
    } else {
      field += char
    }
  }

  row.push(field)
  if (row.some((cell) => cell.trim() !== '')) rows.push(row)

  return rows
}

export interface ParsedImport {
  rows: ImportRow[]
  /** The headers (as written in the file) that were not used, so the dialog can name them. */
  ignoredColumns: string[]
  error: string | null
}

export function parseCompetencyCsv(text: string): ParsedImport {
  const table = parseCsv(text)
  if (table.length < 2) {
    return { rows: [], ignoredColumns: [], error: 'The file needs a header row and at least one competency.' }
  }

  // trim() also removes a byte-order mark (U+FEFF), which Excel puts at the start of a CSV.
  const original = table[0].map((h) => h.trim())
  const known = original.map((h) => HEADERS[h.toLowerCase()] ?? null)

  if (!known.some((k) => k?.key === 'name')) {
    return { rows: [], ignoredColumns: [], error: 'No "Name" column found. Download the template to see the expected columns.' }
  }

  // Blank headers are not "columns" worth naming; everything else that is not used is.
  const ignoredColumns = original.filter((h, i) => h !== '' && known[i] === null)

  const rows = table.slice(1).map((cells) => {
    const row: ImportRow = { name: '' }
    const best: Partial<Record<ImportKey, number>> = {}
    known.forEach((entry, index) => {
      if (!entry) return
      const value = (cells[index] ?? '').trim()
      if (value === '') return
      // When a file has two columns for one field (Category and the old Type (KASA)), the better-ranked heading wins.
      if (best[entry.key] === undefined || entry.rank < (best[entry.key] as number)) {
        row[entry.key] = value
        best[entry.key] = entry.rank
      }
    })
    return row
  })

  return { rows, ignoredColumns, error: null }
}

/* ------------------------------------------------------------------ *
 * The result of an import
 * ------------------------------------------------------------------ */

export interface ImportDetail {
  row: number
  name: string
  reason: string
  kind: 'skipped' | 'rejected'
}

export interface ImportOutcome {
  imported: number
  alreadyPresent: number
  rejected: number
  details: ImportDetail[]
  ignoredColumns: string[]
}

const num = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) ? v : 0)
const list = (v: unknown): Record<string, unknown>[] => (Array.isArray(v) ? (v.filter((x) => x && typeof x === 'object') as Record<string, unknown>[]) : [])

/**
 * The server's answer -> what the dialog shows. Tolerates anything: a missing field is zero or empty, never a thrown error (the dialog used to crash on `details`).
 * `skipped_rows` names the rows already in the library (an older server sends only the count); `errors` are the rejected rows.
 */
export function normalizeImportResult(data: unknown, ignoredColumns: string[] = []): ImportOutcome {
  const d = (data && typeof data === 'object' ? data : {}) as Record<string, unknown>
  const skippedRows = list(d.skipped_rows)
  const errors = list(d.errors)

  const details: ImportDetail[] = [
    ...skippedRows.map((r): ImportDetail => ({ row: num(r.row), name: String(r.name ?? ''), reason: String(r.reason ?? 'Already in the library.'), kind: 'skipped' })),
    ...errors.map((r): ImportDetail => ({ row: num(r.row), name: String(r.name ?? ''), reason: String(r.reason ?? 'Rejected.'), kind: 'rejected' })),
  ].sort((a, b) => a.row - b.row)

  return {
    imported: num(d.created),
    alreadyPresent: Math.max(num(d.skipped), skippedRows.length),
    rejected: errors.length,
    details,
    ignoredColumns,
  }
}

/** Whether there is anything to tell the person beyond the page's own "N imported" banner. */
export const needsResultDialog = (o: ImportOutcome): boolean => o.alreadyPresent > 0 || o.rejected > 0 || o.ignoredColumns.length > 0

export function outcomeSentence(o: ImportOutcome): string {
  const parts = [`${o.imported} imported`]
  if (o.alreadyPresent > 0) parts.push(`${o.alreadyPresent} already in the library`)
  if (o.rejected > 0) parts.push(`${o.rejected} rejected`)
  return `${parts.join(', ')}.`
}

export const MAX_DETAIL_ROWS = 200

/** The rows the dialog lists, capped, with how many are not shown. */
export function visibleDetails(details: ImportDetail[]): { shown: ImportDetail[]; hidden: number } {
  return { shown: details.slice(0, MAX_DETAIL_ROWS), hidden: Math.max(0, details.length - MAX_DETAIL_ROWS) }
}
