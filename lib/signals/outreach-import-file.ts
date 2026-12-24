import { parseCsv } from './outreach-import-model'

/** What a person may pick: a CSV, or an Excel workbook (.xlsx). The first sheet of a workbook is read. */
export const IMPORT_ACCEPT = '.csv,text/csv,.xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'

export class ImportFileError extends Error {}

/** One spreadsheet cell as the text a CSV would hold: numbers without an exponent or a trailing ".0" (a phone number stays a phone number), dates as YYYY-MM-DD. */
export function cellText(value: unknown): string {
  if (value === null || value === undefined) return ''
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? '' : value.toISOString().slice(0, 10)
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) return ''
    return Number.isInteger(value) ? String(BigInt(value)) : String(value)
  }
  if (typeof value === 'boolean') return value ? 'true' : 'false'
  return String(value).replace(/\r?\n/g, ' ').trim()
}

/** The rows of a sheet as a table of text, with blank rows dropped (as the CSV reader does) and every row as wide as the widest. */
export function sheetToTable(rows: ReadonlyArray<ReadonlyArray<unknown>>): string[][] {
  const table = rows.map((row) => row.map(cellText)).filter((row) => row.some((cell) => cell !== ''))
  const width = table.reduce((max, row) => Math.max(max, row.length), 0)
  return table.map((row) => (row.length < width ? [...row, ...Array<string>(width - row.length).fill('')] : row))
}

/** The file as a table of text: header row first. Throws an ImportFileError whose message says what to do. */
export async function readCustomerFile(file: File): Promise<string[][]> {
  const name = file.name.toLowerCase()
  if (name.endsWith('.xlsx')) {
    try {
      const { readSheet } = await import('read-excel-file/browser')
      return sheetToTable(await readSheet(file))
    } catch {
      throw new ImportFileError('This Excel file could not be read. Open it in Excel, save it again as .xlsx (or as .csv), and try again.')
    }
  }
  if (name.endsWith('.xls')) throw new ImportFileError('Old Excel files (.xls) cannot be read. Open it in Excel and use Save As, then choose Excel Workbook (.xlsx) or CSV.')
  if (name.endsWith('.csv') || file.type === 'text/csv' || name.endsWith('.txt')) return parseCsv(await file.text())
  throw new ImportFileError('Choose a CSV or an Excel (.xlsx) file.')
}
