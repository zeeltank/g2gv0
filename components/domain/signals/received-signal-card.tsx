'use client'

import { useState } from 'react'
import Link from 'next/link'
import { Bot, CalendarDays, ChevronDown, Download, ExternalLink, FileText, MapPin } from 'lucide-react'
import { PlatformFacebookIcon, PlatformInstagramIcon, PlatformLinkedInIcon, PlatformPinterestIcon, PlatformRedditIcon, PlatformTelegramIcon, PlatformWebIcon, PlatformWhatsAppIcon, PlatformXIcon, PlatformYouTubeIcon } from '@/components/domain/signals/platform-icons'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { calendarDay, istDateTime, NOT_AVAILABLE, str } from '@/lib/signals/signal-card-model'
import { safeHttpUrl } from '@/lib/signals/signal-display'
import type { Opportunity } from '@/services/signals/opportunities'
import type { ReceivedSignal, ReceivedStatus } from '@/services/signals/signals-received'

const STATUS_TONE: Record<ReceivedStatus, string> = {
  imported: 'border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300',
  duplicate: 'border-border bg-muted text-muted-foreground',
  rejected: 'border-destructive/30 bg-destructive/10 text-destructive',
  needs_review: 'border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-300',
}

const PROVIDER_ICON: Record<string, React.ComponentType<{ className?: string }>> = {
  linkedin: PlatformLinkedInIcon, youtube: PlatformYouTubeIcon, facebook: PlatformFacebookIcon, instagram: PlatformInstagramIcon, x: PlatformXIcon, reddit: PlatformRedditIcon, pinterest: PlatformPinterestIcon, telegram: PlatformTelegramIcon, whatsapp: PlatformWhatsAppIcon, website: PlatformWebIcon,
}

function Meta({ icon: Icon, label, children }: { icon: React.ComponentType<{ className?: string }>; label: string; children: React.ReactNode }) {
  return (
    <div className="flex min-w-0 items-start gap-2 text-xs">
      <Icon className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden />
      <div className="min-w-0">
        <dt className="text-muted-foreground">{label}</dt>
        <dd className="break-words font-medium text-foreground">{children}</dd>
      </div>
    </div>
  )
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="grid grid-cols-[8.5rem_1fr] gap-2 text-xs">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="min-w-0 break-words text-foreground">{children}</dd>
    </div>
  )
}

/**
 * ONE signal card for "Signals Received", used by the LLM and the Social workspaces alike: the same layout, the same dates, the same evidence line. Only
 * the badge (LLM · Claude, Social · LinkedIn, ...) and the reason differ. A field the signal does not have is hidden or says "Not available"; nothing is
 * made up. The full detail of a saved signal is read when the card is opened, from the one signals API.
 */
export function ReceivedSignalCard({ signal, loadDetail }: { signal: ReceivedSignal; loadDetail?: (id: number) => Promise<Opportunity> }) {
  const [open, setOpen] = useState(false)
  const [detail, setDetail] = useState<Opportunity | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const toggle = async () => {
    const next = !open
    setOpen(next)
    if (next && signal.opportunity_id && loadDetail && !detail && !loading) {
      setLoading(true)
      setError(null)
      try {
        setDetail(await loadDetail(signal.opportunity_id))
      } catch {
        setError('The full signal could not be loaded. The summary above is what was stored.')
      } finally {
        setLoading(false)
      }
    }
  }

  const published = calendarDay(signal.published_at) ?? istDateTime(signal.published_at)
  const received = istDateTime(signal.received_at)
  const url = safeHttpUrl(signal.source_url)
  const title = signal.title ?? signal.summary
  const contacts = detail?.contact?.contacts ?? []

  return (
    <article className="rounded-2xl border border-border bg-card p-4 shadow-xs transition-shadow hover:shadow-sm" data-testid={`received-${signal.key}`}>
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:gap-6">
        <div className="min-w-0 flex-1">
        <div className="flex items-start gap-3">
          <div className="grid size-11 shrink-0 place-items-center rounded-xl border border-border/60 bg-white shadow-xs">
            {(() => { const Icon = signal.workspace === 'social' ? PROVIDER_ICON[signal.provider ?? ''] : undefined; return Icon ? <Icon className="size-6" /> : <Bot className="size-5 text-primary" aria-hidden /> })()}
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-1.5">
              <Badge variant="outline" className="border-primary/20 bg-primary/5 px-2 py-0.5 text-[11px] font-medium text-primary" data-testid="received-badge">{signal.badge}</Badge>
              <Badge variant="outline" className={`px-2 py-0.5 text-[11px] ${STATUS_TONE[signal.status]}`} data-testid="received-status">{signal.status_label}</Badge>
              {signal.score !== null && <Badge variant="outline" className="px-2 py-0.5 text-[11px]">Score {signal.score}</Badge>}
            </div>
            <p className="mt-1.5 truncate text-sm font-semibold text-foreground" data-testid="received-company">{signal.company ?? 'Organisation not named'}</p>
            {title && <p className="text-sm font-medium text-foreground/90">{title}</p>}
            {signal.summary && signal.summary !== title && <p className="mt-0.5 line-clamp-2 text-xs text-muted-foreground">{signal.summary}</p>}
          </div>
        </div>
        </div>
        <dl className="grid grid-cols-1 gap-x-6 gap-y-2 border-t border-border/60 pt-3 sm:grid-cols-2 lg:flex lg:shrink-0 lg:gap-7 lg:border-l lg:border-t-0 lg:pl-6 lg:pt-0">
          <Meta icon={CalendarDays} label="Published">{published ?? NOT_AVAILABLE}</Meta>
          <Meta icon={Download} label="Received">{received ?? NOT_AVAILABLE}</Meta>
          {signal.location && <Meta icon={MapPin} label="Location">{signal.location}</Meta>}
          <Meta icon={FileText} label="Evidence">{signal.evidence.available ? (signal.evidence.level ? signal.evidence.level.replace(/_/g, ' ') : 'Source link kept') : 'None kept'}</Meta>
        </dl>
        <Button type="button" size="sm" variant="outline" className="h-9 shrink-0 gap-1 self-start rounded-xl px-3.5 text-xs lg:self-center" aria-expanded={open} onClick={toggle} data-testid="received-toggle">
    View details<ChevronDown className={`size-3.5 transition-transform ${open ? 'rotate-180' : ''}`} aria-hidden="true" />
    </Button>
      </div>

      {signal.reason && signal.status !== 'imported' && (
        <p className={`mt-2 rounded-md px-2 py-1 text-[11px] ${signal.status === 'rejected' ? 'bg-destructive/5 text-destructive' : 'bg-muted/60 text-muted-foreground'}`} data-testid="received-reason">
          {signal.reason.text}{signal.reason.hint ? ` How to fix: ${signal.reason.hint}` : ''}
        </p>
      )}


      {open && (
        <div className="mt-2 space-y-3 border-t border-border/60 pt-3" data-testid="received-details">
          {loading && <p className="text-xs text-muted-foreground">Loading the full signal…</p>}
          {error && <p role="alert" className="text-xs text-destructive">{error}</p>}
          <dl className="space-y-1.5">
            <Row label="Description">{str(detail?.observed_event) ?? signal.summary ?? NOT_AVAILABLE}</Row>
            {detail && <Row label="Why it matters">{str(detail.why_indicates_need) ?? NOT_AVAILABLE}</Row>}
            {detail && <Row label="Recommended action">{str(detail.recommended_action) ?? str(detail.card?.what_to_do) ?? NOT_AVAILABLE}</Row>}
            <Row label="Evidence">
              {str(detail?.primary_source?.excerpt) ?? (signal.evidence.available ? 'The source link is kept below.' : NOT_AVAILABLE)}
              {signal.evidence.claim ? ` (claim: ${signal.evidence.claim})` : ''}
            </Row>
            <Row label="Original source">
              {url ? <a href={url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-primary underline underline-offset-2">Open original<ExternalLink className="size-3" aria-hidden="true" /></a> : NOT_AVAILABLE}
            </Row>
            {detail && (
              <Row label="Company">
                {[detail.company_name, str(detail.industry), str(detail.location)].filter(Boolean).join(' · ') || NOT_AVAILABLE}
                {safeHttpUrl(detail.website) ? <> · <a href={safeHttpUrl(detail.website)!} target="_blank" rel="noreferrer" className="text-primary underline underline-offset-2">website</a></> : null}
              </Row>
            )}
            {detail && (
              <Row label="Contacts">
                {contacts.length === 0 ? 'None found' : contacts.slice(0, 5).map((c, i) => (
                  <span key={i} className="block">{[c.name, c.designation, c.email, c.phone].filter(Boolean).join(' · ')}</span>
                ))}
              </Row>
            )}
            <Row label="Market context">{signal.context_status === 'assigned' ? (detail?.context?.customer_model ? `Assigned · ${detail.context.customer_model.toUpperCase()}` : 'Assigned') : signal.context_status === 'unassigned' ? 'Unassigned (needs classification)' : NOT_AVAILABLE}</Row>
            {detail && <Row label="Qualification">{[detail.qualification, detail.confidence ? `${detail.confidence} confidence` : null].filter(Boolean).join(' · ')}</Row>}
            <Row label="Origin">
              {signal.badge}
              {signal.delivery_ref ? <> · <FileText className="inline size-3" aria-hidden="true" /> {signal.delivery_ref}</> : null}
              {signal.delivery_id ? ` (delivery #${signal.delivery_id})` : ''}
              {signal.sync_id ? ` (sync #${signal.sync_id})` : ''}
            </Row>
          </dl>
          {signal.opportunity_id && (
            <Link href={`/signals?product=all&signalSource=${signal.workspace === 'llm' ? 'llm' : 'connectors'}`} className="inline-flex text-xs font-medium text-primary underline underline-offset-2">
              Open in Market Signals
            </Link>
          )}
        </div>
      )}
    </article>
  )
}
