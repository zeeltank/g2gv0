'use client'

import { ChevronDown, ExternalLink } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { AiUnclassifiedNote } from '@/components/domain/signals/ai-unclassified-note'
import { ProductMatchPanel } from '@/components/domain/signals/product-match-panel'
import { OpportunityIcpComparison } from '@/components/domain/signals/opportunity-icp-comparison'
import { SignalCardDetails, type SignalCardState } from '@/components/domain/signals/signal-card-actions'
import { discoveryLabel } from '@/lib/signal-run-notice'
import { summariseEvidence, type EvidenceSummary } from '@/lib/evidence-summary'
import { sourcePlatform } from '@/lib/source-link'
import type { ProductFilterOption } from '@/services/signal-review/signal-types'
import type { Opportunity, SignalAssessment } from '@/services/signals/opportunities'
import { calendarDay, istDateTime, NOT_AVAILABLE } from '@/lib/signals/signal-card-model'

const INDICATOR_WORDS: Record<string, string> = {
  open_tender: 'An open tender', vendor_selection: 'Asking for vendor recommendations', demo_or_proposal_request: 'Asking for demos or proposals',
  procurement_notice: 'A procurement notice', implementation_project: 'A stated implementation project', system_role_hiring: 'Hiring for a school-system role',
  partner_search: 'Looking for a technology partner', stated_problem: 'The school states a problem with its system', expansion: 'A new campus or branch',
  leadership_change: 'New leadership', academic_hiring: 'Hiring academic or career staff',
}

const SOURCE_WORDS: Record<string, string> = {
  official: 'Official or the school’s own site', job_post: 'A job post', social_post: 'A social post', third_party: 'A news or third-party page',
}

const PROVENANCE_WORDS: Record<string, string> = {
  structured_data: 'from the page’s data', meta_tag: 'from the page’s metadata', time_element: 'from the page',
  visible_absolute: 'from the page text', visible_relative: 'worked out from “posted N days ago”', search_provider: 'from the search provider',
}

const fmtDay = (iso?: string | null) => {
  if (!iso) return null
  const d = new Date(`${iso.slice(0, 10)}T00:00:00`)
  return Number.isNaN(d.getTime()) ? null : d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })
}

/** What the card says about when the source was published. An unknown date says so; it never shows today's date. */
function dateLabel(e?: SignalAssessment['evidence']): string {
  const day = fmtDay(e?.source_published_at)
  if (!day) return 'No publication date on the source'
  return `Published ${day}${e?.date_provenance ? ` (${PROVENANCE_WORDS[e.date_provenance] ?? e.date_provenance})` : ''}`
}

function IdentityLine({ id }: { id?: SignalAssessment['identity'] }) {
  if (!id) return null
  if (id.status === 'target_exact') {
    return <p className="text-xs text-emerald-700 dark:text-emerald-400">Target school{id.crm_ref ? ` · CRM lead ${id.crm_ref}` : ''}: name and place match.</p>
  }
  if (id.status === 'target_possible') {
    return <p className="text-xs text-amber-700 dark:text-amber-400">Possibly {id.account_name ?? 'a target school'}{id.crm_ref ? ` (${id.crm_ref})` : ''}: please confirm. {id.reasons[0]}</p>
  }
  return (
    <p className="text-xs text-muted-foreground">
      {id.for_scan_target === false ? `Not the school you searched for (${id.scan_target}): a different organisation.` : 'Not on your target list.'}
    </p>
  )
}

function EvidencePanel({ summary }: { summary: EvidenceSummary }) {
  const columns = [
    { key: 'verified', title: 'Verified in the source', dot: 'bg-emerald-500', lines: summary.verified, empty: 'Nothing could be confirmed directly.' },
    { key: 'inferred', title: 'Our reading', dot: 'bg-amber-500', lines: summary.inferred, empty: 'No inference was needed.' },
    { key: 'missing', title: 'Not established', dot: 'bg-slate-400', lines: summary.missing, empty: 'No gaps recorded.' },
  ] as const

  return (
    <details className="group rounded-xl bg-muted/40 text-xs">
      <summary className="flex cursor-pointer select-none items-center justify-between gap-2 px-3 py-2 font-medium text-foreground">
        <span>Evidence at a glance <span className="font-normal text-muted-foreground">· {summary.verified.length} verified · {summary.inferred.length} our reading · {summary.missing.length} not established</span></span>
        <ChevronDown className="size-3.5 transition-transform group-open:rotate-180" />
      </summary>
      <div className="grid gap-3 px-3 pb-3 sm:grid-cols-3">
        {columns.map((col) => (
          <div key={col.key} className="space-y-1">
            <p className="flex items-center gap-1.5 font-medium text-foreground"><span className={`size-2 rounded-full ${col.dot}`} aria-hidden="true" />{col.title}</p>
            {col.lines.length === 0
              ? <p className="text-muted-foreground">{col.empty}</p>
              : <ul className="list-disc space-y-0.5 pl-4 text-muted-foreground">{col.lines.map((l) => <li key={l}>{l}</li>)}</ul>}
          </div>
        ))}
      </div>
    </details>
  )
}

function LeadQualificationPanel({ q }: { q?: Opportunity['crm_qualification'] }) {
  if (!q) return null

  const isComplete = q.enrichment_status === 'Complete'
  const isPartial = q.enrichment_status === 'Partially Complete'

  return (
    <div className="rounded-xl border border-border/70 bg-muted/20 p-3 text-xs space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/50 pb-2">
        <span className="font-semibold text-foreground flex items-center gap-1.5">
          <span className={`size-2 rounded-full ${q.outreach_ready ? 'bg-emerald-500' : 'bg-amber-500'}`} />
          Lead Qualification &amp; Required Information
        </span>
        <div className="flex items-center gap-1.5">
          <Badge variant="outline" className={`text-[10px] px-2 py-0.5 ${
            isComplete ? 'bg-emerald-500/10 text-emerald-600 border-emerald-500/30' :
            isPartial ? 'bg-blue-500/10 text-blue-600 border-blue-500/30' :
            'bg-amber-500/10 text-amber-600 border-amber-500/30'
          }`}>
            Enrichment: {q.enrichment_status}
          </Badge>
          <Badge variant="secondary" className="text-[10px] px-2 py-0.5">
            {q.can_promote ? 'Ready for CRM Promotion' : 'Incomplete'}
          </Badge>
        </div>
      </div>

      <div className="grid gap-2 sm:grid-cols-2">
        <div>
          <p className="text-[11px] font-medium text-emerald-600 dark:text-emerald-400">
            ✓ Verified in research (Ready to promote):
          </p>
          <ul className="mt-1 list-disc pl-4 space-y-0.5 text-muted-foreground">
            {q.verified_fields.map((f, i) => (
              <li key={i}>{f}</li>
            ))}
          </ul>
        </div>
        <div>
          <p className="text-[11px] font-medium text-amber-600 dark:text-amber-400">
            ⚠ Missing before outreach (Needs CRM Enrichment):
          </p>
          <ul className="mt-1 list-disc pl-4 space-y-0.5 text-muted-foreground">
            {q.missing_for_outreach.map((f, i) => (
              <li key={i}>{f}</li>
            ))}
          </ul>
        </div>
      </div>

      <p className="text-[10px] text-muted-foreground italic pt-1">
        * Company name and research signal are sufficient to promote to CRM Intake. Surnames, phone numbers, and emails are never guessed or hardcoded; missing fields will be enriched safely via CRM automation.
      </p>
    </div>
  )
}

/**
 * The card's "Evidence and details", exactly as it was: a native `<details>` (its own disclosure triangle, no arrow on the right) that reads the decision
 * history when it is opened. The source line that used to sit in the card's footer (the source link, its reliability, the publication date, how it was found)
 * is the first thing inside, so the source and when it was published are never lost.
 */
export function EvidenceAndDetails({ o, card, products, runDateLabel, strengthLabel }: {
  o: Opportunity
  card: SignalCardState
  products?: readonly ProductFilterOption[]
  runDateLabel?: string | null
  strengthLabel: string
}) {
  const c = o.card
  const a = o.assessment
  const src = c?.source ?? (o.source_url ? { text: 'Source', url: o.source_url } : null)
  const evidence = summariseEvidence(o)
  const strength = { label: strengthLabel }

  return (
      <details className="group rounded-xl border border-border/60 px-3 py-2" onToggle={(e) => { if ((e.currentTarget as HTMLDetailsElement).open) card.openHistory() }}>
        <summary className="cursor-pointer text-xs font-medium text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">Evidence and details</summary>
        <div className="mt-2 space-y-3">
        <ConnectorOriginPanel o={o} />
        <ProductMatchPanel o={o} products={products} />
      {/* 2. Where did it come from? (this line used to sit in the card footer) */}
        <div className="text-xs text-muted-foreground">
            {src?.url ? (
              <a href={src.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 underline-offset-2 hover:underline">
                {src.text} <ExternalLink className="size-3" />
              </a>
            ) : src?.text}
            {a?.source_reliability && <span className="ml-2">· {SOURCE_WORDS[a.source_reliability.class] ?? 'Source'} ({a.source_reliability.reliability} reliability)</span>}
            {a?.evidence ? <span className="ml-2">· {dateLabel(a.evidence)} · {a.evidence.read_as === 'page_text' ? 'page read' : 'snippet only'}</span>
              : <span className="ml-2">· {o.source_published_at ? `Published ${fmtDay(o.source_published_at)}` : 'No publication date on the source'}</span>}
            {discoveryLabel(o.discovered_on_report_date, runDateLabel) && <span className="ml-2">· {discoveryLabel(o.discovered_on_report_date, runDateLabel)}</span>}
            {o.found_via && <span className="ml-2 inline-flex items-center rounded-full border border-primary/30 bg-primary/10 px-2 py-0.5 text-[10px] font-semibold text-primary">{o.found_via.kind === 'connector' ? `From ${o.found_via.label} connector` : `From ${o.found_via.label.toLowerCase()} analysis`}</span>}
            <AiUnclassifiedNote signal={o} />
            {o.entered_manually && <span className="ml-2">· Added by hand{o.captured_on ? ` on ${fmtDay(o.captured_on)}` : ''}{sourcePlatform(o.source_url) ? ` · from ${sourcePlatform(o.source_url)}` : ''}</span>}
            {typeof o.days_left === 'number' && <span className="ml-2">· {o.days_left < 0 ? 'Past its closing date' : o.days_left === 0 ? 'Closes today' : `${o.days_left} day${o.days_left === 1 ? '' : 's'} left`}</span>}
        </div>
      {/* 5. Is there evidence of buying intent? */}
      {a?.buying_intent && (
        <p className="text-xs text-muted-foreground">
          <span className="font-medium text-foreground">Buying evidence:</span>{' '}
          {a.buying_intent.indicators.length > 0
            ? a.buying_intent.indicators.map((i) => INDICATOR_WORDS[i.indicator] ?? i.indicator).join('; ') + '.'
            : 'None found in the source. This is a possible need, not a purchase process.'}
        </p>
      )}
      {o.strength_reason && <p className="text-xs text-muted-foreground">Why {strength.label.toLowerCase()}: {o.strength_reason}</p>}

      {/* Lead Qualification & Enrichment Panel */}
      <LeadQualificationPanel q={o.crm_qualification} />

      {/* 8. What is verified, what is our reading, and what is not established */}
      <EvidencePanel summary={evidence} />

      <IdentityLine id={a?.identity} />

      <OpportunityIcpComparison opportunityId={o.id} />

      {c?.account && (
        <p className="text-xs text-muted-foreground">
          On the target list{c.account.crm_ref ? ` · CRM lead ${c.account.crm_ref}` : ''}{c.account.crm_owner ? ` · owner ${c.account.crm_owner}` : ''}
        </p>
      )}

      {/* The Signal Review's own: the source's wording and date, how the signal fits the product and scored, and every decision made on it. */}
      <SignalCardDetails card={card} signal={o} products={products} />

        </div>
      </details>
  )
}

/**
 * Where a connector signal came from, with its three dates kept apart: PUBLISHED (the source's own date), RECEIVED (when G2G stored it) and SYNCED
 * (when the connector fetched it). A value the server did not store reads "Not available"; nothing is guessed. A signal with no source says so.
 */
export function ConnectorOriginPanel({ o }: { o: Opportunity }) {
  const c = o.connector
  if (!c) {
    return o.source_label ? null : <p className="text-xs text-muted-foreground" data-testid="origin-unknown">Source: Unknown source. It was saved without a source, so it needs classification.</p>
  }
  const rows: [string, React.ReactNode][] = [
    ['Connector', c.name ?? NOT_AVAILABLE],
    ['Source platform', c.platform_label ?? NOT_AVAILABLE],
    ['Account', c.account ?? NOT_AVAILABLE],
    ['Original post', c.original_url ? <a href={c.original_url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 break-all underline-offset-2 hover:underline">{c.original_url} <ExternalLink className="size-3 shrink-0" /></a> : NOT_AVAILABLE],
    ['Published', (calendarDay(c.published_at) ?? istDateTime(c.published_at)) ?? NOT_AVAILABLE],
    ['Received', istDateTime(c.received_at) ?? NOT_AVAILABLE],
    ['Last synced', istDateTime(c.synced_at) ?? NOT_AVAILABLE],
    ['Status', o.qualification ? String(o.qualification).replace(/_/g, ' ') : NOT_AVAILABLE],
  ]
  return (
    <dl className="grid grid-cols-1 gap-x-4 gap-y-1 rounded-lg border border-border/60 bg-muted/30 px-3 py-2 text-xs sm:grid-cols-[auto_1fr]" data-testid="connector-origin">
      {rows.map(([k, v]) => (<div key={k} className="contents"><dt className="font-medium text-foreground">{k}</dt><dd className="text-muted-foreground">{v}</dd></div>))}
    </dl>
  )
}
