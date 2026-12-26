/**
 * Import a customer list into Outreach: reading the file, guessing which column is which, and shaping the rows for the server. No browser, no network.
 * The server applies every rule (bad email, duplicates, organisation); this only gets the file into rows.
 */

export type ImportField =
  | 'company' | 'website' | 'industry' | 'state' | 'city' | 'company_phone' | 'company_email'
  | 'name' | 'designation' | 'department' | 'email' | 'phone' | 'linkedin' | 'address'

export const IMPORT_FIELDS: ReadonlyArray<{ key: ImportField; label: string; words: readonly string[] }> = [
  { key: 'company', label: 'Company', words: ['company', 'company name', 'organisation', 'organization', 'organisation name', 'organization name', 'org', 'org name', 'school', 'school name', 'name of school', 'institute', 'institute name', 'institution', 'institution name', 'college', 'college name', 'account', 'account name', 'business', 'business name', 'firm', 'firm name'] },
  { key: 'website', label: 'Website', words: ['website', 'web', 'site', 'url', 'domain', 'company website'] },
  { key: 'industry', label: 'Industry', words: ['industry', 'sector', 'category'] },
  { key: 'state', label: 'State', words: ['state', 'province', 'state province'] },
  { key: 'city', label: 'City', words: ['city', 'town', 'district', 'location', 'place'] },
  { key: 'company_phone', label: 'Company phone', words: ['company phone', 'office phone', 'landline', 'board line'] },
  { key: 'company_email', label: 'Company email', words: ['company email', 'office email', 'general email', 'info email'] },
  { key: 'name', label: 'Person name', words: ['name', 'full name', 'person', 'person name', 'contact', 'contact name', 'contact person', 'principal', 'principal name', 'head', 'head name', 'owner name'] },
  { key: 'designation', label: 'Designation', words: ['designation', 'title', 'job title', 'position', 'role'] },
  { key: 'department', label: 'Department', words: ['department', 'dept'] },
  { key: 'email', label: 'Email', words: ['email', 'e mail', 'email id', 'email address', 'mail', 'work email', 'contact email'] },
  { key: 'phone', label: 'Phone', words: ['phone', 'telephone', 'tel', 'mobile', 'mobile no', 'mobile number', 'phone number', 'phone no', 'contact number', 'contact no', 'cell', 'whatsapp'] },
  { key: 'linkedin', label: 'LinkedIn', words: ['linkedin', 'linkedin url', 'linkedin profile'] },
  // Last, so that an "Email address" or "Website address" column is taken by its own field first.
  { key: 'address', label: 'Address', words: ['address', 'full address', 'school address', 'company address', 'street address'] },
]

/** One header word, lower-cased with punctuation as spaces ("E-mail ID" -> "e mail id"). */
export const plainHeader = (header: string): string => header.replace(/^\uFEFF/, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()

/** The most rows one file may have, and how many go to the server in one request (a bigger file is sent in parts, each saved on its own). */
export const MAX_IMPORT_ROWS = 20000
export const IMPORT_CHUNK = 500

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
/** A header about a code or a number ("School Code", "Affiliation No", "Pin Code") is never a name, however many name-words it holds, so it is only matched when it is exactly a field's word. */
const LOOKS_LIKE_A_NUMBER = /\b(code|no|number|id|sr|sl|pin|pincode|zip|serial)\b/

export function guessMapping(headers: readonly string[]): Array<ImportField | null> {
  const used = new Set<ImportField>()
  const out: Array<ImportField | null> = headers.map(() => null)
  const plain = headers.map(plainHeader)
  for (const pass of ['exact', 'contains'] as const) {
    plain.forEach((header, index) => {
      if (out[index] !== null || header === '') return
      for (const field of IMPORT_FIELDS) {
        if (used.has(field.key)) continue
        const hit = pass === 'exact'
          ? field.words.includes(header)
          : !LOOKS_LIKE_A_NUMBER.test(header) && field.words.some((word) => word.length > 3 && header.includes(word))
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
  const plural = (n: number, one: string, many: string) => `${n.toLocaleString('en-US')} ${n === 1 ? one : many}`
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

// ── What the file is filed under, and sending a big file in parts ─────────────────────────────────────────────────────────────────────────────────

export interface ImportScope {
  product?: string
  sub_product?: string
  icp?: string
  country?: string
  state?: string
  city?: string
}

interface ChosenFilters { product?: string; subProduct?: string; icp?: string; country?: string; state?: string; city?: string }

const NOT_CHOSEN = new Set(['', 'none', 'all'])
const chosen = (value: string | undefined): string | undefined => (value && !NOT_CHOSEN.has(value.trim().toLowerCase()) ? value.trim() : undefined)

/** The filters the person has set on the Outreach screen, as the server wants them. A filter that is not set (or is "Not recorded") is left out. */
export function importScope(filters: ChosenFilters): ImportScope {
  const scope: ImportScope = {}
  const set = (key: keyof ImportScope, value: string | undefined) => { const v = chosen(value); if (v) scope[key] = v }
  set('product', filters.product)
  set('sub_product', filters.subProduct)
  set('icp', filters.icp)
  set('country', filters.country)
  set('state', filters.state)
  set('city', filters.city)
  return scope
}

/** "Scholar K-12 (12)" -> "Scholar K-12": the count that the filter list shows next to a name is not part of the name. */
const bare = (label: string) => label.replace(/\s*\(\d[\d,]*\)\s*$/, '').trim()

interface Option { value: string; label: string }

/** The lines the dialog shows so the person sees, in words, what the file will be filed under. Empty when nothing is chosen. */
export function scopeLines(scope: ImportScope, options: { product?: readonly Option[]; sub_product?: readonly Option[]; icp?: readonly Option[] }): string[] {
  const named = (key: 'product' | 'sub_product' | 'icp') => {
    const value = scope[key]
    if (!value) return null
    return bare(options[key]?.find((option) => option.value === value)?.label ?? value)
  }
  const lines: string[] = []
  const place = [scope.city, scope.state, scope.country].filter(Boolean).join(', ')
  if (place) lines.push(`Place: ${place}`)
  for (const [key, label] of [['product', 'Product'], ['sub_product', 'Sub-product'], ['icp', 'ICP']] as const) {
    const text = named(key)
    if (text) lines.push(`${label}: ${text}`)
  }
  return lines
}

/** The file's data rows in parts of `size`, each with the number of the first row it holds (0-based among the data rows). */
export function chunkRows<T>(rows: readonly T[], size = IMPORT_CHUNK): Array<{ offset: number; rows: T[] }> {
  const parts: Array<{ offset: number; rows: T[] }> = []
  for (let offset = 0; offset < rows.length; offset += size) parts.push({ offset, rows: rows.slice(offset, offset + size) })
  return parts
}

export interface ImportRowAnswer { row: number; status: string; reason?: string | null; field?: string | null }
export interface ImportAnswer { summary: ImportSummary; rows: ImportRowAnswer[] }

/** The answers of the parts as one: the counts added up, and every row numbered by its place in the whole file. */
export function mergeAnswers(parts: ReadonlyArray<{ offset: number; answer: ImportAnswer }>): ImportAnswer {
  const total: ImportSummary = { rows: 0, companies_created: 0, companies_existing: 0, people_created: 0, people_duplicate: 0, skipped: 0, failed: 0 }
  const rows: ImportRowAnswer[] = []
  for (const { offset, answer } of parts) {
    for (const key of Object.keys(total) as Array<keyof ImportSummary>) total[key] += answer.summary[key]
    for (const row of answer.rows) rows.push({ ...row, row: row.row + offset })
  }
  return { summary: total, rows }
}
