'use client'

import { useId, useState, type ReactNode } from 'react'
import { ChevronDown } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { ContactSection, contactStatusLook } from '@/components/domain/signals/signal-contact-section'
import type { SignalContactSearch } from '@/components/domain/signals/signal-contact-panel'
import { fitHeading } from '@/lib/signal-evidence'
import { cn } from '@/lib/utils'
import type { Opportunity } from '@/services/signals/opportunities'

/** The small down arrow that opens and closes one section. Its own button, so keyboard and screen-reader users can use it; the turn respects reduced motion. */
function ChevronToggle({ open, onToggle, panelId, label, testId }: { open: boolean; onToggle: () => void; panelId: string; label: string; testId: string }) {
  return (
    <button
      type="button"
      aria-expanded={open}
      aria-controls={panelId}
      aria-label={`${open ? 'Hide' : 'Show'} ${label}`}
      onClick={onToggle}
      className="ml-auto inline-flex size-7 shrink-0 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      data-testid={testId}
    >
      <ChevronDown className={cn('size-4 transition-transform duration-200 motion-reduce:transition-none', open && 'rotate-180')} aria-hidden="true" />
    </button>
  )
}

/** One of the two boxes: what is always shown, and (only when there is more) a chevron that opens the rest. Each box keeps its own state. */
function ExpandBox({ title, tone, children, more }: { title: string; tone: string; children: ReactNode; more: ReactNode | null }) {
  const [open, setOpen] = useState(false)
  const panelId = useId()
  return (
    <div className={cn('min-w-0 space-y-2 rounded-xl p-3', tone)} data-testid={`box-${title.toLowerCase().replace(/\s+/g, '-')}`}>
      <div className="flex items-center gap-2">
        <p className="text-xs font-medium text-muted-foreground">{title}</p>
        {more !== null && <ChevronToggle open={open} onToggle={() => setOpen((v) => !v)} panelId={panelId} label={`more about ${title.toLowerCase()}`} testId={`toggle-${title.toLowerCase().replace(/\s+/g, '-')}`} />}
      </div>
      {children}
      {more !== null && <div id={panelId} hidden={!open} className="min-w-0 space-y-2">{more}</div>}
    </div>
  )
}

const nonEmpty = (s: string | null | undefined) => (typeof s === 'string' && s.trim() !== '' ? s : null)

/** LEFT box. Always: why it matters, the product fit and its matching percent. Opened: the matched offers, what is pulling, the matched product. */
export function WhyItMattersBox({ o }: { o: Opportunity }) {
  const c = o.card
  const a = o.assessment
  const offers = Array.isArray(o.matched_offers) ? o.matched_offers.filter((m) => m && typeof m === 'object') : []
  const percent = typeof offers[0]?.match_score === 'number' ? offers[0].match_score : null
  const pull = Array.isArray(a?.sales_pull) ? a.sales_pull : []
  const matchedProduct = o.relevant_offer_name && !a?.product_fit ? o.relevant_offer_name : null
  const hasMore = offers.length > 0 || pull.length > 0 || Boolean(matchedProduct)

  return (
    <ExpandBox title="Why it matters" tone="bg-muted/40" more={hasMore ? (
      <>
        {matchedProduct && (
          <p className="text-xs text-muted-foreground"><span className="font-medium text-foreground">Matched product:</span> {matchedProduct}</p>
        )}
        {offers.length > 0 && (
          <div className="space-y-1.5 pt-1">
            {offers.slice(0, 3).map((mo) => (
              <div key={mo.offer_id} className="rounded border border-border/40 bg-background/50 p-1.5 text-xs">
                <div className="flex items-center justify-between gap-2 font-medium">
                  <span className="min-w-0 break-words text-foreground">{mo.offer_name ?? mo.offer_id}</span>
                  {mo.match_score !== null && mo.match_score !== undefined && <span className="shrink-0 font-semibold text-primary">{mo.match_score}% fit</span>}
                </div>
                {mo.rationale && <p className="mt-0.5 text-xs text-muted-foreground">{mo.rationale}</p>}
              </div>
            ))}
          </div>
        )}
        {pull.length > 0 && (
          <div className="flex flex-wrap gap-1.5 pt-1">
            {pull.map((p) => (
              <Badge key={p.category} variant="secondary" className="font-normal" title={`${p.rationale} (${p.basis === 'observed' ? 'shown in the source' : 'our reading, not stated'})`}>
                {p.label}{p.basis === 'inferred' ? ' · our reading' : ''}
              </Badge>
            ))}
          </div>
        )}
      </>
    ) : null}>
      <p className="text-sm">{c?.so_what ?? o.likely_problem}</p>
      {a?.product_fit && (
        <p className="text-xs text-muted-foreground">
          <span className="font-medium text-foreground">Fits:</span> {fitHeading(a.product_fit) ? `${fitHeading(a.product_fit)} — ` : ''}{a.product_fit.what_it_does}. {a.product_fit.reason}
          {percent !== null && <span className="ml-2 font-semibold text-primary" data-testid="card-match-percent">{percent}% fit</span>}
        </p>
      )}
      {!a?.product_fit && percent !== null && (
        <p className="text-xs"><span className="font-semibold text-primary" data-testid="card-match-percent">{percent}% fit</span></p>
      )}
    </ExpandBox>
  )
}

/** RIGHT box. Always: what to do and who to approach. Opened: the entry point, what we could sell, the partner route, what to check first, the recommended action. */
export function WhatToDoBox({ o }: { o: Opportunity }) {
  const c = o.card
  const todo = c?.what_to_do ?? o.soft_marketing_angle
  const checkFirst = [...(Array.isArray(o.assessment?.unverified) ? o.assessment.unverified : []), ...(Array.isArray(o.unverified_claims) ? o.unverified_claims : [])].filter((s) => nonEmpty(s))
  const action = nonEmpty(o.recommended_action) && o.recommended_action !== todo ? o.recommended_action : null
  const rows: Array<[string, string | null]> = [
    ['Entry point', nonEmpty(o.entry_point)],
    ['What we could sell', nonEmpty(o.what_we_could_sell)],
    ['Partner route', nonEmpty(o.partner_route_note)],
    ['Recommended action', action],
  ]
  const shown = rows.filter((r): r is [string, string] => r[1] !== null)
  const hasMore = shown.length > 0 || checkFirst.length > 0

  return (
    <ExpandBox title="What to do" tone="bg-primary/5" more={hasMore ? (
      <>
        {shown.map(([label, text]) => (
          <p key={label} className="text-xs text-muted-foreground"><span className="font-medium text-foreground">{label}:</span> {text}</p>
        ))}
        {checkFirst.length > 0 && (
          <div className="text-xs text-muted-foreground">
            <p className="font-medium text-foreground">Check first</p>
            <ul className="list-disc space-y-0.5 pl-4">{checkFirst.map((s) => <li key={s}>{s}</li>)}</ul>
          </div>
        )}
      </>
    ) : null}>
      <p className="text-sm">{todo}</p>
      {o.likely_stakeholder && <p className="text-xs text-muted-foreground">Approach: {o.likely_stakeholder}</p>}
    </ExpandBox>
  )
}

/**
 * The contact section, folded away until asked for: its own title, status and down arrow in one row, then the whole of the original contact section
 * (every row with "Not Available" where missing, who was found, and the Find contacts / Check for results buttons). A signal with no contact block still shows
 * the row. Whether contacts are known never changes whether the signal is shown or how it is qualified.
 */
export function ContactDetailsSection({ o, controller }: { o: Opportunity; controller: SignalContactSearch }) {
  const [open, setOpen] = useState(false)
  const panelId = useId()
  const c = o.contact
  const look = c ? contactStatusLook(c) : null
  return (
    <section aria-label="Contact details" className="min-w-0 space-y-2 rounded-xl border border-border/70 bg-muted/20 p-3 text-xs" data-testid="contact-details-section">
      <div className="flex items-center gap-2">
        <span className="font-semibold text-foreground">Contact details</span>
        {look && <Badge variant="outline" className={`px-2 py-0.5 text-[10px] ${look.tone}`} data-testid="contact-status">{look.label}</Badge>}
        {c && <ChevronToggle open={open} onToggle={() => setOpen((v) => !v)} panelId={panelId} label="contact details" testId="toggle-contact-details" />}
      </div>
      {c
        ? <div id={panelId} hidden={!open} className="min-w-0"><ContactSection c={c} onSearch={controller.onSearch} onRefresh={controller.onRefresh} busy={controller.busy} notice={controller.notice} embedded /></div>
        : <p className="text-muted-foreground" data-testid="contact-none">Contact details are not available yet.</p>}
    </section>
  )
}
