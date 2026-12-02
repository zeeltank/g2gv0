import { changeGeo, geoFilterFromParams, geoFilterFromRecord, geoFilterToRecord, GEO_LEVELS, parseGeoList, type GeoFilter, type GeoLevel } from '@/lib/geo/geo-model'
import type {
  ConsentStatus, NewCompanyBody, NewPersonBody, OutreachFacets, OutreachFilterQuery, OutreachFilters, OutreachListQuery, OutreachPerson, OutreachReach, OutreachReachFilter,
  OutreachSource, OutreachSummary,
} from '@/services/signals/outreach-types'

/**
 * The words and small rules of the Outreach tab (Market Signals). Pure, so each is proved without a browser. The server decides a row's reach (it holds the consent flags and the
 * rules); this file only names it, colours it, turns a chip into the query it means, and checks a form before it is sent. Plain words on purpose: nobody should have to guess.
 */

export const OUTREACH_PAGE_SIZE = 20

// ── The three views of the tab ───────────────────────────────────────────────────

export const OUTREACH_VIEW_IDS = ['companies', 'people', 'messages'] as const
export type OutreachView = (typeof OUTREACH_VIEW_IDS)[number]
export const OUTREACH_VIEW_PARAM = 'view'

export const OUTREACH_VIEWS: ReadonlyArray<{ id: OutreachView; label: string }> = [
  { id: 'companies', label: 'Companies' },
  { id: 'people', label: 'All people' },
  { id: 'messages', label: 'Messages' },
]

/** The Messages view's own sections (`?section=`): the queue, the do-not-contact list, the SMS log. */
export const MESSAGE_SECTION_IDS = ['queue', 'suppressions', 'sms'] as const
export type MessageSection = (typeof MESSAGE_SECTION_IDS)[number]
export const MESSAGE_SECTION_PARAM = 'section'

export function toOutreachView(value: string | null | undefined): OutreachView {
  return (OUTREACH_VIEW_IDS as readonly string[]).includes(value ?? '') ? (value as OutreachView) : OUTREACH_VIEW_IDS[0]
}

export function toMessageSection(value: string | null | undefined): MessageSection {
  return (MESSAGE_SECTION_IDS as readonly string[]).includes(value ?? '') ? (value as MessageSection) : MESSAGE_SECTION_IDS[0]
}

/** Where the retired Outreach, Outreach Approvals and SMS Notifier addresses lead. */
export const OUTREACH_PATH = '/signals/outreach'
export const outreachHref = (view?: OutreachView, section?: MessageSection): string => {
  const params: string[] = []
  if (view && view !== 'companies') params.push(`${OUTREACH_VIEW_PARAM}=${view}`)
  if (view === 'messages' && section && section !== 'queue') params.push(`${MESSAGE_SECTION_PARAM}=${section}`)
  return params.length ? `${OUTREACH_PATH}?${params.join('&')}` : OUTREACH_PATH
}
export const outreachCompanyHref = (id: number, tab?: 'people'): string => `${OUTREACH_PATH}/${encodeURIComponent(String(id))}${tab ? `?tab=${tab}` : ''}`

/** The company page has exactly two tabs. */
export const COMPANY_TAB_IDS = ['details', 'people'] as const
export type CompanyTab = (typeof COMPANY_TAB_IDS)[number]
export const COMPANY_TABS: ReadonlyArray<{ id: CompanyTab; label: string }> = [
  { id: 'details', label: 'Details' },
  { id: 'people', label: 'People' },
]

// ── Reach: what can be done with a row ───────────────────────────────────────────

export type Tone = 'success' | 'info' | 'warning' | 'danger' | 'neutral'

export const REACH_LABEL: Readonly<Record<OutreachReach, string>> = {
  ready: 'Email and phone',
  email_only: 'Email only',
  phone_only: 'Phone only',
  needs_details: 'Needs details',
  blocked: 'Do not contact',
}

export const REACH_TONE: Readonly<Record<OutreachReach, Tone>> = {
  ready: 'success',
  email_only: 'info',
  phone_only: 'info',
  needs_details: 'warning',
  blocked: 'danger',
}

/** One short sentence for a tooltip or the row's detail, saying what the label means. */
export const REACH_HELP: Readonly<Record<OutreachReach, string>> = {
  ready: 'An email address and a phone number were found, and nothing blocks contacting them.',
  email_only: 'An email address was found. No usable phone number.',
  phone_only: 'A phone number was found. No usable email address.',
  needs_details: 'No email address or phone number yet. Run Find contacts, or add one by hand.',
  blocked: 'They opted out, were suppressed, or are marked do not contact. No message can be written.',
}

export const isReachable = (reach: OutreachReach): boolean => reach === 'ready' || reach === 'email_only' || reach === 'phone_only'

export const SOURCE_LABEL: Readonly<Record<OutreachSource, string>> = { found: 'Found from signals', manual: 'Added by hand' }

export const CONSENT_LABEL: Readonly<Record<ConsentStatus, string>> = {
  unknown: 'No answer yet',
  opted_in: 'Agreed to hear from us',
  opted_out: 'Opted out',
  suppressed: 'Suppressed',
}

export const CONSENT_TONE: Readonly<Record<ConsentStatus, Tone>> = { unknown: 'neutral', opted_in: 'success', opted_out: 'danger', suppressed: 'danger' }

// ── The four filters: Product, Sub-product, ICP, Region ──────────────────────────
//
// They sit in the ADDRESS (`?product=&subProduct=&icp=&region=`), so Companies, All people and Messages share them: the same four values narrow whichever of the three is open, and a
// link or a reload opens the same narrowed list. The server decides what a value means and counts the options (`facets`); this part only reads and writes the address, turns it
// into the query, words the options, and keeps the one rule the server leaves to the screen: the Sub-product list follows the Product.

/** "Not recorded": the value that picks the rows that have nothing recorded for a filter. */
export const NOT_RECORDED = 'none'
export const NOT_RECORDED_LABEL = 'Not recorded'

export const FILTER_KEYS = ['product', 'subProduct', 'icp', 'region'] as const
export type FilterKey = (typeof FILTER_KEYS)[number]

/** The name of each filter in the address. */
export const FILTER_PARAM: Readonly<Record<FilterKey, string>> = { product: 'product', subProduct: 'subProduct', icp: 'icp', region: 'region' }
/** The name of each filter in the request the server reads. */
export const FILTER_QUERY_NAME: Readonly<Record<FilterKey, keyof OutreachFilterQuery>> = { product: 'product', subProduct: 'sub_product', icp: 'icp', region: 'region' }
export const FILTER_LABEL: Readonly<Record<FilterKey, string>> = { product: 'Product', subProduct: 'Sub-product', icp: 'ICP', region: 'Region' }
export const FILTER_ALL_LABEL: Readonly<Record<FilterKey, string>> = { product: 'All products', subProduct: 'All sub-products', icp: 'All ICPs', region: 'All regions' }
/** The one line that explains why some rows sit under Not recorded, so nobody reads a short list as a broken filter. */
export const FILTER_NOTE = 'Some signals have no product, sub-product, ICP or region recorded: they appear under Not recorded.'

export const ICP_LABEL: Readonly<Record<string, string>> = { b2b: 'B2B: Private organisations', b2c: 'B2C: Consumers', b2g: 'B2G: Government and tenders' }

/** An address value longer than this is not a value the server could have offered; it is dropped instead of being sent. */
const FILTER_VALUE_MAX = 120

/**
 * The place filter (Region, State, City) is three more values of the same address, `?zone=&state=&city=`, kept with the four above and shared by the same three views. It is not one of the four
 * selects (`FILTER_KEYS`): the bar draws it as its own three selects when the server sends place options, and falls back to the older text Region when it does not.
 */
export type FilterPatch = Partial<Record<FilterKey | GeoLevel, string>>

type ParamReader = { get(name: string): string | null }

/** The filters the address holds. A missing, empty or absurdly long value is no filter; the ICP is lower-cased because the server's values are. The place values are read as the server reads them (a stale or foreign value is dropped). */
export function readFilters(params: ParamReader): OutreachFilters {
  const filters: OutreachFilters = {}
  for (const key of FILTER_KEYS) {
    const raw = (params.get(FILTER_PARAM[key]) ?? '').trim()
    if (raw === '' || raw.length > FILTER_VALUE_MAX) continue
    filters[key] = key === 'icp' ? raw.toLowerCase() : raw
  }
  const place = geoFilterToRecord(geoFilterFromParams(params))
  for (const level of GEO_LEVELS) if (place[level]) filters[level] = place[level]

  return filters
}

/** The place filter inside a set of filters, as the geo model holds it. */
export const geoOf = (filters: OutreachFilters): GeoFilter => geoFilterFromRecord(filters)

/** What a place chosen in the geo bar changes: all three levels, '' clearing one. The cascade was applied by the bar. */
export const geoPatch = (next: GeoFilter): FilterPatch => geoFilterToRecord(next)

/** `base` with the four filters set to `filters`: a filter that is not set is removed, every other parameter (view, section, person, tab) is kept. */
export function writeFilters(base: URLSearchParams, filters: OutreachFilters): URLSearchParams {
  const out = new URLSearchParams(base)
  for (const key of FILTER_KEYS) {
    const value = filters[key]
    if (value) out.set(FILTER_PARAM[key], value)
    else out.delete(FILTER_PARAM[key])
  }
  for (const level of GEO_LEVELS) {
    const value = filters[level]
    if (value) out.set(level, value)
    else out.delete(level)
  }

  return out
}

export const filtersActive = (filters: OutreachFilters): boolean => FILTER_KEYS.some((key) => Boolean(filters[key])) || GEO_LEVELS.some((level) => Boolean(filters[level]))

/** One string for a set of filters: two sets are the same filters exactly when their keys are equal. */
export const filtersKey = (filters: OutreachFilters): string => [...FILTER_KEYS, ...GEO_LEVELS].map((key) => `${key}=${filters[key] ?? ''}`).join('&')

/** The filters as the request the server reads; only the ones that are set. */
export function filterQuery(filters: OutreachFilters): OutreachFilterQuery {
  const query: OutreachFilterQuery = {}
  for (const key of FILTER_KEYS) {
    const value = filters[key]
    if (value) query[FILTER_QUERY_NAME[key]] = value
  }
  for (const level of GEO_LEVELS) {
    const value = filters[level]
    if (value) query[level] = value
  }

  return query
}

const NOT_RECORDED_COUNT: Readonly<Record<FilterKey, keyof OutreachFacets['notRecorded']>> = { product: 'products', subProduct: 'subProducts', icp: 'icps', region: 'regions' }
const same = (a: string | number | null | undefined, b: string | number | null | undefined): boolean => a !== null && a !== undefined && b !== null && b !== undefined && String(a) === String(b)

/** A real product is one a person can have picked from the list: not "all" and not "Not recorded". */
const isRealProduct = (product: string | undefined): product is string => Boolean(product) && product !== NOT_RECORDED

/**
 * Does the chosen sub-product still belong when the product becomes `product`? Any product keeps a sub-product that is Not recorded; "all products" keeps every sub-product; a real
 * product keeps only its own; Not recorded keeps one that no product holds (a code). A sub-product the options do not list cannot be told, so it does not belong.
 */
function subProductBelongs(subProduct: string, product: string | undefined, facets: OutreachFacets | null | undefined): boolean {
  if (subProduct === NOT_RECORDED || !product) return true
  const entry = facets?.subProducts.find((option) => same(option.value, subProduct))
  if (!entry) return false
  if (product === NOT_RECORDED) return entry.productId === null || entry.productId === undefined

  return same(entry.productId, product)
}

/**
 * The filters after one change. `patch` names the filter or filters that changed (an empty string clears one). THE CASCADE: choosing another product clears a sub-product that does
 * not belong to it, so the list never sits on a pair that cannot match. A patch that names the sub-product itself is taken as it is.
 */
export function changeFilters(current: OutreachFilters, patch: FilterPatch, facets: OutreachFacets | null | undefined): OutreachFilters {
  const next: OutreachFilters = { ...current }
  for (const key of FILTER_KEYS) {
    if (!(key in patch)) continue
    const value = patch[key]
    if (value) next[key] = value
    else delete next[key]
  }
  // The place filter has its own cascade (a region clears its state and city, a state its city): apply it, then write the three levels back as the address holds them.
  if (GEO_LEVELS.some((level) => level in patch)) {
    const asked: Partial<GeoFilter> = {}
    for (const level of GEO_LEVELS) if (level in patch) asked[level] = parseGeoList(level, patch[level])
    const place = geoFilterToRecord(changeGeo(geoFilterFromRecord(current), asked))
    for (const level of GEO_LEVELS) {
      if (place[level]) next[level] = place[level]
      else delete next[level]
    }
  }
  const productChanged = 'product' in patch && (patch.product || undefined) !== current.product
  if (productChanged && !('subProduct' in patch) && next.subProduct && !subProductBelongs(next.subProduct, next.product, facets)) delete next.subProduct

  return next
}

export interface FilterOption {
  value: string
  label: string
}

/** "Name (12)": an option with the number of rows it picks. */
export const optionText = (label: string, count: number): string => `${label} (${count})`

/** What a chosen value is called when the server did not list it (an address typed by hand, or the options not read yet), so the box never shows a blank. */
function unlistedLabel(key: FilterKey, value: string): string {
  if (key === 'icp') return ICP_LABEL[value] ?? value
  if (key === 'subProduct') return value.startsWith('offer:') ? value.slice('offer:'.length) : 'Unknown sub-product'
  if (key === 'product') return 'Unknown product'

  return value
}

/**
 * The options of one filter, in the order they are drawn: "All ...", the options the server counted as "Name (count)", then "Not recorded (count)". An option with no rows is left out
 * unless it is the chosen one, which always stays so a person can see (and undo) what is applied. The Sub-product options are the ones of the chosen product when a real product is
 * chosen. The server's order is kept: names for Product and Sub-product, B2B then B2C then B2G, the most common first for Region.
 */
export function filterOptions(key: FilterKey, facets: OutreachFacets | null | undefined, filters: OutreachFilters): FilterOption[] {
  const chosen = filters[key] ?? ''
  const listed = !facets ? [] : key === 'product' ? facets.products : key === 'icp' ? facets.icps : key === 'region' ? facets.regions : facets.subProducts
  const own = key === 'subProduct' && isRealProduct(filters.product)
    ? facets?.subProducts.filter((option) => same(option.productId, filters.product) || same(option.value, chosen)) ?? []
    : listed
  const options: FilterOption[] = [{ value: '', label: FILTER_ALL_LABEL[key] }]
  for (const option of own) {
    if (option.count > 0 || same(option.value, chosen)) options.push({ value: String(option.value), label: optionText(option.label, option.count) })
  }
  if (chosen && chosen !== NOT_RECORDED && !options.some((option) => option.value === chosen)) options.push({ value: chosen, label: optionText(unlistedLabel(key, chosen), 0) })
  const none = facets?.notRecorded[NOT_RECORDED_COUNT[key]] ?? 0
  if (none > 0 || chosen === NOT_RECORDED) options.push({ value: NOT_RECORDED, label: optionText(NOT_RECORDED_LABEL, none) })

  return options
}

// ── The chips ────────────────────────────────────────────────────────────────────

export type OutreachChip = 'all' | 'reachable' | 'needs_details' | 'found' | 'manual' | 'mine' | 'blocked'

export const OUTREACH_CHIPS: ReadonlyArray<{ id: OutreachChip; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'reachable', label: 'Ready to contact' },
  { id: 'needs_details', label: 'Needs details' },
  { id: 'found', label: 'Found from signals' },
  { id: 'manual', label: 'Added by hand' },
  { id: 'mine', label: 'Mine' },
  { id: 'blocked', label: 'Do not contact' },
]

/** The number printed on a chip, from the summary the server sends for the whole list. */
export function chipCount(chip: OutreachChip, summary: OutreachSummary | null | undefined): number | null {
  if (!summary) return null
  switch (chip) {
    case 'all': return summary.all
    case 'reachable': return summary.reachable
    case 'needs_details': return summary.needs_details
    case 'found': return summary.found
    case 'manual': return summary.manual
    case 'mine': return summary.mine
    case 'blocked': return summary.blocked
  }
}

export type OutreachSortKey = 'name' | 'industry' | 'location' | 'signals' | 'people' | 'created' | 'last_contacted' | 'company'

export interface OutreachListState {
  page: number
  search: string
  chip: OutreachChip
  sortKey: OutreachSortKey
  sortAsc: boolean
  /** The four filters (`filtersKey`) the page number was chosen under. A page chosen under other filters is not this list's page any more, so it counts as page one. */
  filtersKey: string
}

export const INITIAL_OUTREACH_STATE: OutreachListState = { page: 1, search: '', chip: 'all', sortKey: 'name', sortAsc: true, filtersKey: filtersKey({}) }

/**
 * The page a list is on. The filters live in the address and are shared by three lists, so a filter can change while another list is out of sight with its own page number: a page
 * chosen under different filters is dropped here, not remembered, and the list starts again at page one. Without `filters` the page is the state's own.
 */
export function listPage(state: OutreachListState, filters?: OutreachFilters): number {
  return filters === undefined || state.filtersKey === filtersKey(filters) ? state.page : 1
}

/**
 * A chip asks for exactly its own filter, so the chips are exclusive. The default order puts the most reachable rows first (the server knows how). `filters` are the four filters of
 * the address (Product, Sub-product, ICP, Region); each is sent only when it is set.
 */
export function outreachQuery(state: OutreachListState, extra: Pick<OutreachListQuery, 'company_id'> = {}, filters?: OutreachFilters): OutreachListQuery {
  const query: OutreachListQuery = { page: listPage(state, filters), per_page: OUTREACH_PAGE_SIZE, sort: state.sortKey, dir: state.sortAsc ? 'asc' : 'desc', ...extra }
  const search = state.search.trim()
  if (search) query.search = search
  if (filters) Object.assign(query, filterQuery(filters))
  const reach: Partial<Record<OutreachChip, OutreachReachFilter>> = { reachable: 'reachable', needs_details: 'needs_details', blocked: 'blocked' }
  if (reach[state.chip]) query.reach = reach[state.chip]
  if (state.chip === 'found' || state.chip === 'manual') query.source = state.chip
  if (state.chip === 'mine') query.mine = true

  return query
}

/**
 * A new chip, search or sort goes back to page one; the page number alone does not. `filtersKey` is the key of the four filters the change is made under (kept as it was when
 * omitted), so the page that results is remembered against them.
 */
export function withChange(state: OutreachListState, change: Partial<OutreachListState>, filtersKeyNow?: string): OutreachListState {
  const next = { ...state, ...change, filtersKey: filtersKeyNow ?? change.filtersKey ?? state.filtersKey }
  const pageOnly = Object.keys(change).length === 1 && 'page' in change

  return pageOnly ? next : { ...next, page: change.page ?? 1 }
}

// ── Words of a row ───────────────────────────────────────────────────────────────

export const NO_VALUE = '—'

/** The name to show: the person's name, else the organisation's own line. */
export function personLabel(person: Pick<OutreachPerson, 'full_name' | 'company_name'>): string {
  const name = (person.full_name ?? '').trim()

  return name || `${person.company_name} (company line)`
}

export function personInitials(person: Pick<OutreachPerson, 'full_name'>): string {
  const parts = (person.full_name ?? '').trim().split(/\s+/).filter(Boolean)
  if (parts.length === 0) return '?'

  return ((parts[0][0] ?? '') + (parts.length > 1 ? (parts[parts.length - 1][0] ?? '') : '')).toUpperCase()
}

/** "Director · Finance", the title and the department, either or both. */
export function titleLine(person: Pick<OutreachPerson, 'designation' | 'department' | 'contact_role'>): string | null {
  const text = [person.designation, person.department].map((part) => (part ?? '').trim()).filter(Boolean).join(' · ')

  return text || (person.contact_role ?? '').trim() || null
}

/** The line a row's tooltip or the empty state shows when a person cannot be written to, in words. */
export function whyNotReachable(person: Pick<OutreachPerson, 'reach' | 'consent_status' | 'email_opt_out' | 'do_not_call' | 'suppressed_reason'>): string | null {
  if (person.reach !== 'blocked') return null
  if (person.consent_status === 'opted_out') return 'They opted out.'
  if (person.consent_status === 'suppressed') return person.suppressed_reason ? `Suppressed: ${person.suppressed_reason}.` : 'They were suppressed.'
  if (person.email_opt_out && person.do_not_call) return 'They asked for no email and no calls.'
  if (person.email_opt_out) return 'They asked for no email.'
  if (person.do_not_call) return 'They asked for no calls.'

  return REACH_HELP.blocked
}

// ── Forms: checked before anything is sent ───────────────────────────────────────

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/

export const isEmail = (value: string): boolean => EMAIL.test(value.trim())

/** A phone passes with 7 to 15 digits (an Indian mobile has 10; an international number starts with +). The server normalises and has the last word. */
export function isPhone(value: string): boolean {
  const digits = value.replace(/[^\d]/g, '')

  return digits.length >= 7 && digits.length <= 15
}

export type FormErrors<T> = Partial<Record<keyof T, string>>

export function companyFormErrors(body: NewCompanyBody): FormErrors<NewCompanyBody> {
  const errors: FormErrors<NewCompanyBody> = {}
  if (!body.name || !body.name.trim()) errors.name = 'Name the company.'
  if (body.email && body.email.trim() && !isEmail(body.email)) errors.email = 'This does not look like an email address.'
  if (body.phone && body.phone.trim() && !isPhone(body.phone)) errors.phone = 'This does not look like a phone number.'

  return errors
}

/** A person needs a company and at least one way to find them: a name, an email, a phone or a LinkedIn address. */
export function personFormErrors(body: NewPersonBody): FormErrors<NewPersonBody> {
  const errors: FormErrors<NewPersonBody> = {}
  if (!body.company_id) errors.company_id = 'Choose the company.'
  const any = [body.full_name, body.email, body.phone, body.mobile, body.linkedin_url].some((value) => (value ?? '').trim() !== '')
  if (!any) errors.full_name = 'Give a name, an email or a phone number.'
  if (body.email && body.email.trim() && !isEmail(body.email)) errors.email = 'This does not look like an email address.'
  if (body.secondary_email && body.secondary_email.trim() && !isEmail(body.secondary_email)) errors.secondary_email = 'This does not look like an email address.'
  if (body.phone && body.phone.trim() && !isPhone(body.phone)) errors.phone = 'This does not look like a phone number.'
  if (body.mobile && body.mobile.trim() && !isPhone(body.mobile)) errors.mobile = 'This does not look like a phone number.'

  return errors
}

/** The message form: a subject and a body of at least 20 characters (the server's own rule), and someone to write to. */
export const MESSAGE_BODY_MIN = 20
export const MESSAGE_BODY_MAX = 20000
export const MESSAGE_SUBJECT_MAX = 255

export function messageFormErrors(form: { subject: string; body: string; recipients: number }): { subject?: string; body?: string; recipients?: string } {
  const errors: { subject?: string; body?: string; recipients?: string } = {}
  if (form.recipients < 1) errors.recipients = 'Choose at least one person to write to.'
  if (!form.subject.trim()) errors.subject = 'Write a subject.'
  else if (form.subject.length > MESSAGE_SUBJECT_MAX) errors.subject = `Keep the subject under ${MESSAGE_SUBJECT_MAX} characters.`
  if (form.body.trim().length < MESSAGE_BODY_MIN) errors.body = `Write at least ${MESSAGE_BODY_MIN} characters.`
  else if (form.body.length > MESSAGE_BODY_MAX) errors.body = 'This message is too long.'

  return errors
}

/** The words a message may use to address each person; the server fills them in, one draft per person. */
export const MESSAGE_TOKENS: ReadonlyArray<{ token: string; label: string }> = [
  { token: '{{first_name}}', label: 'First name' },
  { token: '{{company}}', label: 'Company' },
]

/** What a token becomes for one person, so the dialog can show a preview. Mirrors the server (first word of the name; the company name). */
export function fillTokens(text: string, person: Pick<OutreachPerson, 'full_name' | 'company_name'>): string {
  const first = (person.full_name ?? '').trim().split(/\s+/)[0] ?? ''

  return text.replace(/\{\{\s*first_name\s*\}\}/gi, first || 'there').replace(/\{\{\s*company\s*\}\}/gi, person.company_name)
}

/** "2 drafts saved, 1 could not be written": the line for the result of writing to several people. */
export function draftSummary(drafted: number, refused: number): string {
  if (drafted === 0 && refused === 0) return 'Nothing was written.'
  const parts: string[] = []
  if (drafted > 0) parts.push(`${drafted} ${drafted === 1 ? 'draft' : 'drafts'} saved`)
  if (refused > 0) parts.push(`${refused} could not be written`)

  return `${parts.join(', ')}.`
}
