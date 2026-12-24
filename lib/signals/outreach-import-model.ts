/**
 * Import a customer list into Outreach: reading the file, guessing which column is which, and shaping the rows for the server. No browser, no network.
 * The server applies every rule (bad email, duplicates, organisation); this only gets the file into rows.
 */

export type ImportField =
  | 'company' | 'website' | 'industry' | 'state' | 'city' | 'company_phone' | 'company_email'
  | 'name' | 'designation' | 'department' | 'email' | 'phone' | 'linkedin'

export const IMPORT_FIELDS: ReadonlyArray<{ key: ImportField; label: string; words: readonly string[] }> = [
  { key: 'company', label: 'Company', words: ['company', 'company name', 'organisation', 'organization', 'org', 'school', 'institute', 'institution', 'account', 'business'] },
  { key: 'website', label: 'Website', words: ['website', 'web', 'site', 'url', 'domain', 'company website'] },
  { key: 'industry', label: 'Industry', words: ['industry', 'sector', 'category'] },
  { key: 'state', label: 'State', words: ['state', 'province', 'state province'] },
  { key: 'city', label: 'City', words: ['city', 'town', 'location', 'place'] },
  { key: 'company_phone', label: 'Company phone', words: ['company phone', 'office phone', 'landline', 'board line'] },
  { key: 'company_email', label: 'Company email', words: ['company email', 'office email', 'general email', 'info email'] },
  { key: 'name', label: 'Person name', words: ['name', 'full name', 'person', 'person name', 'contact', 'contact name', 'contact person'] },
  { key: 'designation', label: 'Designation', words: ['designation', 'title', 'job title', 'position', 'role'] },
  { key: 'department', label: 'Department', words: ['department', 'dept'] },
  { key: 'email', label: 'Email', words: ['email', 'e mail', 'email id', 'email address', 'mail', 'work email', 'contact email'] },
  { key: 'phone', label: 'Phone', words: ['phone', 'mobile', 'mobile no', 'mobile number', 'phone number', 'contact number', 'contact no', 'cell', 'whatsapp'] },
  { key: 'linkedin', label: 'LinkedIn', words: ['linkedin', 'linkedin url', 'linkedin profile'] },
]

/** One header word, lower-cased with punctuation as spaces ("E-mail ID" -> "e mail id"). */
export const plainHeader = (header: string): string => header.replace(/^\uFEFF/, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()

export const MAX_IMPORT_ROWS = 1000

/** Minimal RFC-4180 reader: quotes, doubled quotes, commas and line breaks inside quotes; blank lines are dropped. */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = []
  let row: string[] = []
  let field = ''
  let quoted = false
  for (let i = 0; i < text.length; i++) {
    const char = text[i]
    if (quoted) {
      if (char === '"') {
        if (text[i + 1] === '"') { field += '"'; i++ } else quoted = false
      } else field += char
      continue
    }
    if (char === '"') quoted = true
    else if (char === ',') { row.push(field); field = '' }
    else if (char === '\n' || char === '\r') {
      if (char === '\r' && text[i + 1] === '\n') i++
      row.push(field); field = ''
      if (row.some((cell) => cell.trim() !== '')) rows.push(row)
      row = []
    } else field += char
  }
  row.push(field)
  if (row.some((cell) => cell.trim() !== '')) rows.push(row)
  return rows
}

/**
 * Which field each header most likely is: an exact word first, then a header that contains a field's word. A field is given to ONE column only (the first that fits), so
 * "Company" and "Company website" never both become the company. null = leave this column out.
 */
export function guessMapping(headers: readonly string[]): Array<ImportField | null> {
  const used = new Set<ImportField>()
  const out: Array<ImportField | null> = headers.map(() => null)
  const plain = headers.map(plainHeader)
  for (const pass of ['exact', 'contains'] as const) {
    plain.forEach((header, index) => {
      if (out[index] !== null || header === '') return
      for (const field of IMPORT_FIELDS) {
        if (used.has(field.key)) continue
        const hit = pass === 'exact' ? field.words.includes(header) : field.words.some((word) => word.length > 3 && header.includes(word))
        if (hit) { out[index] = field.key; used.add(field.key); return }
      }
    })
  }
  return out
}

/** The rows as the server wants them: only mapped columns, only filled cells, trimmed. A row with nothing in it is kept as empty so its number still matches the file. */
export function buildRows(table: readonly (readonly string[])[], mapping: ReadonlyArray<ImportField | null>): Array<Partial<Record<ImportField, string>>> {
  return table.slice(1).map((cells) => {
    const row: Partial<Record<ImportField, string>> = {}
    cells.forEach((cell, index) => {
      const key = mapping[index]
      const value = cell.trim()
      if (key && value !== '' && row[key] === undefined) row[key] = value
    })
    return row
  })
}

export const TEMPLATE_HEADERS = ['Company', 'Website', 'Industry', 'State', 'City', 'Company phone', 'Company email', 'Person name', 'Designation', 'Department', 'Email', 'Phone', 'LinkedIn'] as const

const cell = (value: string) => (/[",\n\r]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value)

/** The blank template: one header line, and one example line that shows the shape (a person at a company). */
export function templateCsv(): string {
  const example = ['Riverdale School', 'https://riverdale.example.org', 'Education', 'Gujarat', 'Surat', '', '', 'Meera Patel', 'Principal', '', 'meera@riverdale.example.org', '9876543210', '']
  return '\uFEFF' + [TEMPLATE_HEADERS.map(cell).join(','), example.map(cell).join(',')].join('\r\n')
}

/** What the server said about each row that did not go through, as a CSV the person can fix and upload again. */
export function failedRowsCsv(
  table: readonly (readonly string[])[],
  results: ReadonlyArray<{ row: number; status: string; reason?: string | null }>,
): string {
  const bad = results.filter((result) => result.status === 'failed')
  const lines = [[...table[0], 'Why it was not imported'].map(cell).join(',')]
  for (const result of bad) {
    const source = table[result.row] ?? []   // result.row is 1 for the first data row, which is table[1]
    lines.push([...table[0].map((_, i) => source[i] ?? ''), result.reason ?? ''].map(cell).join(','))
  }
  return '\uFEFF' + lines.join('\r\n')
}

export interface ImportSummary {
  rows: number
  companies_created: number
  companies_existing: number
  people_created: number
  people_duplicate: number
  skipped: number
  failed: number
}

/** One sentence the person can read at a glance. */
export function summaryLine(summary: ImportSummary, saved: boolean): string {
  const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`
  const parts = [
    plural(summary.companies_created, 'new company', 'new companies'),
    plural(summary.people_created, 'new person', 'new people'),
  ]
  const skipped: string[] = []
  if (summary.companies_existing > 0) skipped.push(`${plural(summary.companies_existing, 'company', 'companies')} already here`)
  if (summary.people_duplicate > 0) skipped.push(`${plural(summary.people_duplicate, 'person', 'people')} already listed`)
  if (summary.failed > 0) skipped.push(`${plural(summary.failed, 'row', 'rows')} need fixing`)
  if (summary.skipped > 0) skipped.push(`${plural(summary.skipped, 'empty row', 'empty rows')}`)
  return `${saved ? 'Added' : 'Ready to add'} ${parts.join(' and ')}${skipped.length ? `. ${skipped.join(', ')}.` : '.'}`
}
