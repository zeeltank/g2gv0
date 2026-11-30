import { formatDay, safeHttpUrl } from '@/lib/signals/signal-display'
import { fitModel } from '@/lib/signals/fit-score'
import { sourcePlatform } from '@/lib/source-link'
import type { FetchLevel, Opportunity } from '@/services/signals/opportunities'

/**
 * What the canonical signal card shows, worked out from the fields the server already sends: one place, so every source (a connector, an AI delivery, an
 * ingested page or document, web research, an API or CSV import, a person) is read the same way. Pure and defensive: a missing, empty or malformed
 * field is `null` (the card then says "Not available" or "Not verified"); nothing is guessed, merged or invented.
 */

export const NOT_AVAILABLE = 'Not available'
export const NOT_VERIFIED = 'Not verified'

/** The signals timezone every date on the card is shown in. */
export const IST = 'Asia/Kolkata'

/** A trimmed, non-empty string, or null (a number, an object, an empty or blank string is "not recorded"). */
export function str(value: unknown): string | null {
  return typeof value === 'string' && value.trim() !== '' ? value.trim() : null
}

/** A moment (an ISO timestamp) as "2 Nov 2026, 1:42 pm IST". Anything that is not a real moment is null: never "Invalid Date", never today's date. */
export function istDateTime(value: unknown): string | null {
  const text = str(value)
  if (!text) return null
  const at = new Date(text)
  if (Number.isNaN(at.getTime())) return null
  const parts = new Intl.DateTimeFormat('en-GB', { timeZone: IST, day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit', hour12: true }).formatToParts(at)
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? ''

  return `${get('day')} ${get('month')} ${get('year')}, ${get('hour')}:${get('minute')} ${get('dayPeriod').toLowerCase()} IST`
}

/** A calendar day with no time of day (an event date, a publication date) as "12 Oct 2026". It is a day, not a moment, so no timezone moves it. */
export function calendarDay(value: unknown): string | null {
  return formatDay(str(value))
}

export type SourceKind = 'linkedin' | 'facebook' | 'instagram' | 'youtube' | 'web_page' | 'ai' | 'url' | 'document' | 'research' | 'import' | 'manual' | 'unknown'

export interface SourceIdentity {
  kind: SourceKind
  /** The source's name as a person knows it: "LinkedIn", "Claude", "Document", "Web research"... */
  name: string
}

const CONNECTOR_KIND: Record<string, SourceKind> = {
  linkedin: 'linkedin', facebook_page: 'facebook', facebook: 'facebook', instagram_business: 'instagram', instagram: 'instagram', youtube: 'youtube', public_web_page: 'web_page',
}

/** Where a signal came from, from the fields every source sets (found_via, ai_source, entered_manually, research_run_id, import_source). */
export function sourceIdentity(o: Partial<Opportunity>): SourceIdentity {
  const via = o.found_via
  const platform = str(via?.platform)
  const label = str(via?.label)
  if (via && (platform?.startsWith('ai_') || o.ai_source)) return { kind: 'ai', name: label ?? 'AI source' }
  if (via?.kind === 'connector') {
    const kind = (platform && CONNECTOR_KIND[platform]) || 'web_page'
    return { kind, name: label ?? 'Connector' }
  }
  if (via?.kind === 'ingestion') return label === 'Document' ? { kind: 'document', name: 'Document' } : { kind: 'url', name: label ?? 'Web page' }
  if (o.ai_source) return { kind: 'ai', name: String(o.ai_source) }
  if (o.entered_manually) return { kind: 'manual', name: 'Added by hand' }
  if (o.research_run_id) return { kind: 'research', name: 'Web research' }
  const imported = str(o.import_source)
  if (imported) return { kind: 'import', name: imported }

  return { kind: 'unknown', name: 'Source not recorded' }
}

/** How the signal got into the system, in words (the "ingestion method"). Null when nothing records it. */
export function ingestionMethod(o: Partial<Opportunity>): string | null {
  const id = sourceIdentity(o)
  switch (id.kind) {
    case 'linkedin': case 'facebook': case 'instagram': case 'youtube': case 'web_page': return `Connector: ${id.name}`
    case 'ai': return `AI delivery: ${id.name}`
    case 'document': return 'Ingestion Engine: uploaded document'
    case 'url': return 'Ingestion Engine: web page link'
    case 'research': return `Research run${o.research_run_id ? ` #${o.research_run_id}` : ''}`
    case 'manual': return 'Entered by hand'
    case 'import': return `Imported (${id.name})`
    default: return null
  }
}

export type PriorityLevel = 'High' | 'Medium' | 'Low'

/** The priority, only when the server sent one of the three levels. */
export function priorityOf(o: Partial<Opportunity>): PriorityLevel | null {
  return o.priority === 'High' || o.priority === 'Medium' || o.priority === 'Low' ? o.priority : null
}

export interface CompactModel {
  organisation: string
  headline: string
  /** Two or three lines at most (the card clamps it); null when the signal has no summary beyond its headline. */
  summary: string | null
  priority: PriorityLevel | null
  product: string | null
  location: string | null
  buyerType: string | null
  source: SourceIdentity
  eventDate: string | null
}

/** The few things the compact card shows. Every one is the signal's own field; the first that is really there wins. */
export function compactModel(o: Partial<Opportunity>): CompactModel {
  const c = o.card
  const headline = str(c?.needs_line) ?? str(c?.headline) ?? str(o.title) ?? 'Untitled signal'
  const summary = [str(c?.context), str(c?.so_what), str(o.why_indicates_need), str(o.likely_problem), str(o.observed_event)].find((s) => s && s !== headline) ?? null

  return {
    organisation: str(c?.organisation_line) ?? str(o.company_name) ?? 'Organisation not named',
    headline,
    summary,
    priority: priorityOf(o),
    product: str(o.product_master_name) ?? str(o.relevant_offer_name) ?? str(o.product_name),
    location: str(o.location) ?? str(o.buyer_state),
    buyerType: str(o.buyer_type) ?? str(o.buyer_segment),
    source: sourceIdentity(o),
    eventDate: calendarDay(o.event_date),
  }
}

const FETCH_LEVEL_WORDS: Record<string, string> = {
  full_document: 'Full document read',
  page_text: 'Page text read',
  search_snippet: 'Search snippet only',
  blocked: 'Blocked: the page could not be read',
}

/** What was actually read, from the stored fetch level, else from what the assessment says it read. Null when neither says. */
export function evidenceLevelText(o: Partial<Opportunity>): string | null {
  const level: FetchLevel | string | null | undefined = o.fetch_level
  if (level && FETCH_LEVEL_WORDS[level]) return FETCH_LEVEL_WORDS[level]
  const read = o.assessment?.evidence?.read_as
  if (read === 'page_text') return FETCH_LEVEL_WORDS.page_text
  if (read === 'search_snippet') return FETCH_LEVEL_WORDS.search_snippet

  return null
}

/** The source's address, only when it is a real http(s) link (a stored `javascript:` address is never made clickable). */
export function sourceUrlOf(o: Partial<Opportunity>): string | null {
  return safeHttpUrl(o.source_url) ?? safeHttpUrl(o.primary_source?.url) ?? safeHttpUrl(o.card?.source?.url) ?? safeHttpUrl(o.assessment?.provenance?.public_fact?.source_url)
}

/** The kept wording from the source, else the imported excerpt. Null when none was kept. */
export function quoteOf(o: Partial<Opportunity>): string | null {
  return str(o.assessment?.provenance?.public_fact?.quote) ?? str(o.primary_source?.excerpt)
}

export interface DateRow {
  key: string
  label: string
  /** null = the signal does not record it; the card says "Not available". */
  value: string | null
}

/**
 * The dates, each on its own row and from its own field: the day the signal was generated (never moved by a re-import), the day the source says the event
 * happens, when it was first ingested, when it was last seen again, and the current status. Moments are in IST; event and publication days are plain days.
 */
export function dateRows(o: Partial<Opportunity>): DateRow[] {
  return [
    { key: 'generated', label: 'Signal generated', value: istDateTime(o.first_discovered_at) ?? istDateTime(o.created_at) },
    { key: 'event', label: 'Source event date', value: calendarDay(o.event_date) },
    { key: 'published', label: 'Source published', value: calendarDay(o.source_published_at) },
    { key: 'ingested', label: 'First ingested', value: istDateTime(o.created_at) },
    { key: 'last_verified', label: 'Last verified / last seen', value: istDateTime(o.last_verified_at) },
    { key: 'expires', label: 'Closing date', value: calendarDay(o.expires_at) },
  ]
}

/** The CRM and contact tracking facts that exist on the signal. */
export function trackingRows(o: Partial<Opportunity>): DateRow[] {
  const status = str(o.review_status)
  return [
    { key: 'status', label: 'Current status', value: status === 'Follow-up' ? 'Contacted' : status },
    { key: 'lead', label: 'Lead', value: str(o.promoted_lead_no) ?? (str(o.promoted_lead_id) ? `Lead ${o.promoted_lead_id}` : null) },
    { key: 'lead_status', label: 'Lead status', value: str(o.promoted_lead_status) },
    { key: 'opportunity', label: 'CRM opportunity', value: str(o.converted_opportunity?.name) },
    { key: 'reference', label: 'Source reference', value: str(o.reference_no) },
    { key: 'pipeline', label: 'Pipeline stage', value: str(o.pipeline_status) },
  ]
}

/** Consent words for one found contact. A contact with no stored consent is "Not recorded": never read as consent given. */
export function consentText(p: { consent_status?: string | null; email_opt_out?: boolean | null; do_not_call?: boolean | null }, hideEmpty = false): string[] {
  const out: string[] = []
  const status = str(p.consent_status)
  if (status && status !== 'unknown') out.push(`Consent: ${status.replace(/_/g, ' ')}`)
  else if (!hideEmpty) out.push('Consent: Not recorded')
  if (p.email_opt_out) out.push('Opted out of email')
  if (p.do_not_call) out.push('Do not call')

  return out
}

/** Whether the signal came through a platform link, for "from LinkedIn" style notes (a person's own link). */
export function linkPlatform(o: Partial<Opportunity>): string | null {
  return sourcePlatform(o.source_url)
}

export interface ProductMatch {
  name: string
  /** The recorded match percentage (matched_offers[0].match_score); null when none is recorded: it is never estimated. */
  percent: number | null
  /** The fit total the server recorded, when there is no percent (a score, not a percentage). */
  fitTotal: number | null
  fitMax: number | null
  fitBand: string | null
}

/** Which product matches and by how much, only from recorded numbers. Null when no product is named. */
export function productMatch(o: Partial<Opportunity>): ProductMatch | null {
  const offer = Array.isArray(o.matched_offers) ? o.matched_offers[0] : null
  const name = str(offer?.offer_name) ?? compactModel(o).product
  if (!name) return null
  const score = offer?.match_score
  const percent = typeof score === 'number' && Number.isFinite(score) ? score : null
  const fit = percent === null ? fitModel(o.assessment as never) : null

  return { name, percent, fitTotal: fit?.total ?? null, fitMax: fit?.max ?? null, fitBand: fit?.band ?? null }
}

export interface CardEvidence {
  url: string | null
  /** The event day, else the source's publication day; null when neither is recorded. */
  date: string | null
  source: SourceIdentity | null
}

/** The only evidence the short card shows: the source link, one date and the platform. */
export function cardEvidence(o: Partial<Opportunity>): CardEvidence {
  const source = sourceIdentity(o)

  return { url: sourceUrlOf(o), date: calendarDay(o.event_date) ?? calendarDay(o.source_published_at), source: source.kind === 'unknown' ? null : source }
}

/** The next step: what to do, else the soft angle, else the recommended action. */
export function nextStepOf(o: Partial<Opportunity>): string | null {
  return str(o.card?.what_to_do) ?? str(o.soft_marketing_angle) ?? str(o.recommended_action)
}
