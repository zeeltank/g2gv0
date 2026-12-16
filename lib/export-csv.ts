/**
 * Shared CSV export — there wasn't one. `components/domain/competency/
 * cm-audit.tsx` has its own private `csvCell`/`downloadCsv` pair (and isn't
 * the only screen that does), each screen re-inventing the same escaping
 * and blob-download dance. This is that logic, extracted once, generic over
 * any row shape via a `columns` map instead of a hardcoded field list.
 */

export type CsvColumn<T> = {
  /** Header cell text. */
  label: string
  /** Pulls this column's value out of one row. */
  value: (row: T) => string | number | null | undefined
}

/** A cell that starts with one of these is read by Excel and Google Sheets as a formula, whatever quotes surround it (OWASP "CSV injection"). */
const FORMULA_START = /^[=+\-@\t\r]/

/**
 * Text written by somebody else (a name, a free-text answer to a custom field) can start with anything. A leading apostrophe makes a spreadsheet show the text
 * as it is instead of running it. The price: a value that really starts with one of these characters (a phone number written `+91 ...`, a negative number)
 * reaches a program that is not a spreadsheet with the apostrophe in front of it. That is the accepted trade for a file a person opens in Excel.
 */
export function neutraliseFormula(text: string): string {
  return FORMULA_START.test(text) ? `'${text}` : text
}

function csvCell(value: string | number | null | undefined): string {
  const text = neutraliseFormula(value === null || value === undefined ? '' : String(value))

  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text
}

/**
 * Every cell made safe and quoted, a header line first, lines ended by CRLF as the CSV standard says: the shape the Employee Directory's file has always had
 * (so a script that reads it keeps working), now with the one thing it lacked.
 */
export function toQuotedCsv(headers: readonly string[], rows: ReadonlyArray<ReadonlyArray<unknown>>): string {
  const quoted = (value: unknown) => `"${neutraliseFormula(value === null || value === undefined ? '' : String(value)).replace(/"/g, '""')}"`

  return [headers, ...rows].map((cells) => cells.map(quoted).join(',')).join('\r\n')
}

export function toCsv<T>(rows: T[], columns: CsvColumn<T>[]): string {
  const header = columns.map((c) => csvCell(c.label)).join(',')
  const body = rows.map((row) => columns.map((c) => csvCell(c.value(row))).join(','))

  return [header, ...body].join('\n')
}

/** Builds the CSV and triggers a browser download — same blob/anchor/revoke shape every existing inline implementation already used. */
export function downloadCsv<T>(filename: string, rows: T[], columns: CsvColumn<T>[]): void {
  const csv = toCsv(rows, columns)
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')

  link.href = url
  link.download = filename.endsWith('.csv') ? filename : `${filename}.csv`
  link.click()

  URL.revokeObjectURL(url)
}
