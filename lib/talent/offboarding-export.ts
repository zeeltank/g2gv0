import type { CsvColumn } from '@/lib/export-csv'
import type { CaseFilters, ExitCase } from '@/services/talent/offboarding'

/**
 * What the Offboarding screen needs that is not drawing (UI rework of 25 Dec 2026): the CSV of exit cases, the three views of the Exit Cases tab and the `?action=create-case` link
 * of the Talent dashboard. Pure, and tested in `finish-ui-t1-offboarding.test.ts`.
 *
 * The old "Export CSV" built a `data:` address with `encodeURI`, so a `#` in a name ended the file there, a quote in a name broke the row, a cell starting with `=` ran as a formula in
 * Excel, only the ten rows of the page on screen were exported, and a failure said nothing. The file is now made by `downloadCsv` (every cell quoted and formula-neutralised) from every
 * page of the CURRENT filters.
 */

/** The server's own largest page (`ResolvesOffboardingContext` clamps `per_page` to 200): the export asks for whole pages of it, and so do the Board and History views. */
export const EXPORT_PAGE_SIZE = 200

/** The most rows one export holds. More than this and the file says so (and the message with it): a spreadsheet of this size is not what a person opens to read. */
export const EXPORT_ROW_CAP = 2000

/** How many cases the Board and History views load (one page at the server's largest size); they say "Showing N of M" when there are more. */
export const VIEW_FETCH_LIMIT = EXPORT_PAGE_SIZE

/** The file's columns, in the order of the file the old button made (a script that read it keeps working) and two more at the end: when the notice was given and where the person works. */
export const EXIT_CASE_CSV_COLUMNS: CsvColumn<ExitCase>[] = [
  { label: 'Case ID', value: (c) => c.caseId },
  { label: 'Employee Name', value: (c) => c.employee?.name },
  { label: 'Employee ID', value: (c) => c.employee?.id },
  { label: 'Department', value: (c) => c.department },
  { label: 'Last Working Day', value: (c) => c.lastWorkingDay },
  { label: 'Exit Reason', value: (c) => c.exitReason },
  { label: 'Exit Type', value: (c) => c.exitType },
  { label: 'Status', value: (c) => c.status },
  { label: 'Owner', value: (c) => c.owner },
  { label: 'Updated On', value: (c) => c.updatedOn },
  { label: 'Notice Date', value: (c) => c.noticeDate },
  { label: 'Location', value: (c) => c.location },
]

/**
 * The filters of the list on screen as the server's query: an empty box asks for nothing, and the status word `All` is no status. The export and the Board and History views ask
 * for exactly the cases the list shows.
 */
export function currentCaseFilters(filters: { search: string; department: string; reason: string; status: string; exitType: string }): CaseFilters {
  return {
    search: filters.search || undefined,
    department_id: filters.department || undefined,
    exit_reason: filters.reason || undefined,
    status: filters.status === 'All' ? undefined : filters.status || undefined,
    exit_type: filters.exitType || undefined,
  }
}

/** `exit_cases_2026-12-25.csv`, from the person's own calendar day (not UTC: at 1 am in India UTC is still yesterday). */
export function exportFilename(day: Date = new Date()): string {
  const month = `${day.getMonth() + 1}`.padStart(2, '0')
  const date = `${day.getDate()}`.padStart(2, '0')

  return `exit_cases_${day.getFullYear()}-${month}-${date}.csv`
}

export interface ExitPage {
  rows: ExitCase[]
  /** How many cases the filters match in all (the server's `pagination.total`). */
  total: number
}

export interface CollectedCases {
  rows: ExitCase[]
  total: number
  /** More cases match than the cap holds: the file has the first `rows.length` of them. */
  truncated: boolean
}

/**
 * Every page of the current filters, one after the other, until all of them are in (or the cap is reached). `fetchPage(n)` asks the server for page n at `EXPORT_PAGE_SIZE`.
 * Stops on an empty page too, so a server that gives fewer rows than its total says can never keep this asking.
 */
export async function collectExitCases(fetchPage: (page: number) => Promise<ExitPage>, cap: number = EXPORT_ROW_CAP): Promise<CollectedCases> {
  const rows: ExitCase[] = []
  let total = 0
  const mostPages = Math.ceil(cap / EXPORT_PAGE_SIZE) + 1

  for (let page = 1; page <= mostPages; page += 1) {
    const answer = await fetchPage(page)
    total = answer.total
    rows.push(...answer.rows)

    if (answer.rows.length === 0 || rows.length >= total || rows.length >= cap) break
  }

  return { rows: rows.slice(0, cap), total, truncated: total > cap }
}

const numberFormat = new Intl.NumberFormat('en-IN')

/** What the banner says when the file is done: "Exported 12 exit cases", or what was left out when the cap was hit. */
export function exportDoneMessage(result: Pick<CollectedCases, 'rows' | 'total' | 'truncated'>): string {
  const count = result.rows.length
  if (result.truncated) {
    return `Exported the first ${numberFormat.format(count)} of ${numberFormat.format(result.total)} exit cases. Narrow the filters to export the rest.`
  }

  return `Exported ${numberFormat.format(count)} exit ${count === 1 ? 'case' : 'cases'}`
}

export const EXPORT_PREPARING_LABEL = 'Preparing export'
export const EXPORT_FAILED_MESSAGE = 'The export could not be completed. Try again.'

/* ------------------------------------------------------------------ *
 * The three views of the Exit Cases tab
 * ------------------------------------------------------------------ */

export type ExitView = 'list' | 'kanban' | 'history'

/** The switch's words. The value of Board stays `kanban`, the name the screen has always kept it under. */
export const EXIT_VIEW_OPTIONS: { value: ExitView; label: string }[] = [
  { value: 'list', label: 'List' },
  { value: 'kanban', label: 'Board' },
  { value: 'history', label: 'History' },
]

/** Under the Board and History views: how many of the matching cases they hold. A view never pretends to hold more than it loaded. */
export function showingLine(shown: number, total: number): string {
  const line = `Showing ${numberFormat.format(shown)} of ${numberFormat.format(total)} exit ${total === 1 ? 'case' : 'cases'}`

  return shown < total ? `${line}. Narrow the filters to see the rest.` : line
}

/* ------------------------------------------------------------------ *
 * `?action=create-case`: the link of the Talent dashboard's "Record an exit"
 *
 * Read ONCE on mount, then taken out of the address bar (the pattern of onboarding-offer-param.ts). An unknown key is ignored: nothing opens and the address is left alone.
 * ------------------------------------------------------------------ */

export const ACTION_PARAM = 'action'
export const CREATE_CASE_ACTION = 'create-case'

/** The address to replace the current one with: same path and query, minus `action`. */
export function withoutActionParam(pathname: string, search: URLSearchParams | string): string {
  const query = new URLSearchParams(typeof search === 'string' ? search : search.toString())
  query.delete(ACTION_PARAM)
  const rest = query.toString()

  return rest ? `${pathname}?${rest}` : pathname
}
