'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import {
  AlertCircle,
  CheckCircle2,
  ExternalLink,
  FileUp,
  Link2,
  Loader2,
  Radar,
  RefreshCw,
  Search,
  Trash2,
  XCircle,
} from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { useSignalContactSearch } from '@/components/domain/signals/signal-contact-panel'
import { CompactContacts } from '@/components/domain/signals/signal-contact-section'
import { ClaimTag, SourceIcon } from '@/components/domain/signals/signal-card-parts'
import { cardEvidence, compactModel, nextStepOf, productMatch } from '@/lib/signals/signal-card-model'
import { Button } from '@/components/ui/button'
import { EmptyState } from '@/components/ui/empty-state'
import { ErrorState } from '@/components/ui/error-state'
import { Input } from '@/components/ui/input'
import { Skeleton } from '@/components/ui/skeleton'
import { useAuth } from '@/components/auth/gtg-auth'
import { getLaravelContext, isLaravelContextReady } from '@/lib/laravel-context'
import { replaceRow } from '@/lib/signals/opportunity-row'
import { SignalCardActions, SignalCardHistory, SignalCardMessages, useSignalCard, type SignalCardService } from '@/components/domain/signals/signal-card-actions'
import { SignalStatusChip } from '@/components/domain/signals/signal-parts'
import { ApiError } from '@/services/core'
import { signalReviewService } from '@/services/signal-review/signal-review-service'
import type { ProductFilterOption } from '@/services/signal-review/signal-types'
import type { ReasonOption } from '@/services/signal-review/types'
import {
  opportunitiesService,
  type IngestionSourceInfo,
  type Opportunity,
  type OpportunityListResponse,
  type ResearchStatusResponse,
  type BuyingIntentLevel,
  type SignalStrength,
} from '@/services/signals/opportunities'

/** This view is ScholarClone's: everything it lists, runs or adds is for that product. */
const PRODUCT = 'scholarclone'

const POLL_MS = 3000
const POLL_MAX = 200

type Tab = 'now' | 'later'

const TABS: { key: Tab; label: string; hint: string; section: string }[] = [
  { key: 'now', label: 'Approach now', hint: 'A school is asking for, hiring for, or tendering for what we sell.', section: 'immediate_action' },
  { key: 'later', label: 'This month & watching', hint: 'Events that usually lead to a purchase, and schools worth keeping an eye on.', section: 'watchlist' },
]

const STRENGTH: Record<SignalStrength, { label: string; className: string }> = {
  hot: { label: 'Hot', className: 'bg-red-500/10 text-red-600 border-red-500/30' },
  warm: { label: 'Warm', className: 'bg-amber-500/10 text-amber-600 border-amber-500/30' },
  watch: { label: 'Watch', className: 'bg-muted text-muted-foreground border-border' },
}

const errMsg = (e: unknown, fallback: string) => (e instanceof ApiError || e instanceof Error ? e.message : fallback)

/**
 * ScholarClone Signals: one screen. Schools that show a reason to buy ScholarClone, found from tenders, LinkedIn, job boards and
 * news, and from any file or link you add. Each card says which school, what happened, why it matters and who to approach.
 *
 * `embedded`: just the persisted ScholarClone cards. Running research belongs to the Company opportunities screen around it (Generate Signals),
 * which bumps `refreshKey` after a run so the cards re-read what the backend stored; documents are added in the Ingestion engine.
 */
export function ScholarSignalsView({ embedded = false, refreshKey = 0 }: { embedded?: boolean; refreshKey?: number } = {}) {
  const { user } = useAuth()
  const context = getLaravelContext(user)
  const ready = isLaravelContextReady(context)

  const [tab, setTab] = useState<Tab>('now')
  const [search, setSearch] = useState('')
  const [page, setPage] = useState(1)
  const [data, setData] = useState<OpportunityListResponse | null>(null)
  const [status, setStatus] = useState<ResearchStatusResponse['data'] | null>(null)
  const [sources, setSources] = useState<IngestionSourceInfo[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [message, setMessage] = useState<string | null>(null)
  const [school, setSchool] = useState('')
  const [link, setLink] = useState('')
  const [busy, setBusy] = useState(false)
  const fileRef = useRef<HTMLInputElement>(null)

  const loadFeed = useCallback(async () => {
    if (!ready) return
    try {
      const res = await opportunitiesService.list(context, {
        search: search || undefined,
        feedSection: TABS.find((t) => t.key === tab)!.section,
        product: PRODUCT,
        page,
        perPage: 5,
      })
      setData(res)
      setError(null)
    } catch (e) {
      setError(errMsg(e, 'Unable to load signals'))
    } finally {
      setLoading(false)
    }
  }, [context, ready, search, tab, page])

  const loadStatus = useCallback(async () => {
    if (!ready) return null
    try {
      const res = await opportunitiesService.getStatus(context, PRODUCT)
      setStatus(res.data)
      return res.data
    } catch {
      return null
    }
  }, [context, ready])

  const loadSources = useCallback(async () => {
    if (!ready) return [] as IngestionSourceInfo[]
    try {
      const res = await opportunitiesService.listSources(context)
      // Only ScholarClone's own documents (those added before products were recorded are ScholarClone's too).
      const mine = res.data.filter((x) => !x.product_key || x.product_key === PRODUCT)
      setSources(mine.slice(0, 5))
      return mine
    } catch {
      return [] as IngestionSourceInfo[]
    }
  }, [context, ready])

  // Load on mount and whenever a filter changes (deferred a tick: the loaders set state when they finish).
  useEffect(() => {
    let live = true
    Promise.resolve().then(() => {
      if (live && !embedded) {
        void loadStatus()
        void loadSources()
      }
    })
    return () => { live = false }
  }, [loadStatus, loadSources, embedded])
  useEffect(() => {
    let live = true
    Promise.resolve().then(() => { if (live) void loadFeed() })
    return () => { live = false }
  }, [loadFeed, refreshKey])

  // While research or a document is being worked on, keep looking until it is done.
  const working = Boolean(status?.running) || sources.some((s) => s.processing_status === 'generating')
  useEffect(() => {
    if (!working) return
    let n = 0
    let t: ReturnType<typeof setTimeout>
    const poll = async () => {
      if (n++ > POLL_MAX) return
      const [s, list] = await Promise.all([loadStatus(), loadSources()])
      const still = Boolean(s?.running) || list.some((x) => x.processing_status === 'generating')
      if (!still) {
        loadFeed()
        return
      }
      t = setTimeout(poll, POLL_MS)
    }
    t = setTimeout(poll, POLL_MS)
    return () => clearTimeout(t)
  }, [working, loadStatus, loadSources, loadFeed])

  const findSignals = async (target?: string) => {
    setBusy(true)
    setMessage(null)
    try {
      const res = await opportunitiesService.runResearch(context, target?.trim() ? { company: target.trim() } : undefined, PRODUCT)
      setMessage(res.message)
      setSchool('')
      loadStatus()
    } catch (e) {
      setMessage(errMsg(e, 'Could not start the search'))
    } finally {
      setBusy(false)
    }
  }

  const addFile = async (file: File | undefined) => {
    if (!file) return
    setBusy(true)
    setMessage(null)
    try {
      const res = await opportunitiesService.upload(context, file, PRODUCT)
      setMessage(res.message ?? 'File added.')
      loadSources()
    } catch (e) {
      setMessage(errMsg(e, 'Could not read that file'))
    } finally {
      setBusy(false)
      if (fileRef.current) fileRef.current.value = ''
    }
  }

  const addLink = async () => {
    if (!link.trim()) return
    setBusy(true)
    setMessage(null)
    try {
      const res = await opportunitiesService.addUrl(context, link.trim(), PRODUCT)
      setMessage(res.message ?? 'Link added.')
      setLink('')
      loadSources()
    } catch (e) {
      setMessage(errMsg(e, 'Could not read that link'))
    } finally {
      setBusy(false)
    }
  }

  // A card changed (a decision, a lead): the row is replaced in place, so the cards and the counts agree without a reload.
  const changed = useCallback((next: Opportunity) => setData((current) => (current ? replaceRow(current, next) : current)), [])

  const removeSource = async (id: number) => {
    try {
      await opportunitiesService.deleteSource(context, id)
      loadSources()
    } catch (e) {
      setMessage(errMsg(e, 'Could not delete'))
    }
  }

  const req = status?.requirements
  const items = data?.data ?? []
  const summary = data?.summary

  return (
    <div className={embedded ? 'space-y-6' : 'w-full space-y-6 p-4 sm:p-6 lg:p-8'}>
      {!embedded && (
        <>
      <header className="flex flex-col justify-between gap-4 border-b border-border pb-5 sm:flex-row sm:items-center">
        <div>
          <div className="flex items-center gap-2">
            <span className="flex size-9 items-center justify-center rounded-xl bg-primary/10 text-primary">
              <Radar className="size-5" />
            </span>
            <h2 className="text-2xl font-bold tracking-tight">ScholarClone sales cards</h2>
          </div>
          <p className="mt-1 text-sm text-muted-foreground">
            Schools showing a reason to buy, found from tenders, LinkedIn, job boards, news and anything you add.
          </p>
        </div>
        <Button onClick={() => findSignals()} disabled={!ready || busy || working || !req?.search_configured || !req?.ai_configured} className="gap-2">
          {working ? <Loader2 className="size-4 animate-spin" /> : <RefreshCw className="size-4" />}
          {status?.running ? 'Searching…' : 'Find signals now'}
        </Button>
      </header>

      {req && (!req.search_configured || !req.ai_configured) && (
        <div className="flex items-start gap-2 rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-sm text-amber-700">
          <AlertCircle className="mt-0.5 size-4 shrink-0" />
          <span>
            {!req.search_configured ? 'No web search is set up (an administrator must set SIGNALS_SEARCH_DRIVER and its key). ' : ''}
            {!req.ai_configured ? 'No AI provider is set up for this organisation. ' : ''}
            Nothing can be searched until this is fixed. Nothing is made up in the meantime.
          </span>
        </div>
      )}

      {status?.latest_run && (
        <p className="text-xs text-muted-foreground">
          {status.running ? status.latest_run.stage_message : `Last search: ${status.latest_run.stage_message ?? status.latest_run.status}`}
          {status.daily_time ? ` · runs by itself every day at ${status.daily_time} (${status.timezone})` : ''}
        </p>
      )}

      {/* Add a school, a file or a link */}
      <section className="grid gap-3 rounded-2xl border border-border bg-card p-4 sm:grid-cols-3">
        <div className="space-y-2">
          <p className="text-xs font-medium text-muted-foreground">Check one school</p>
          <div className="flex gap-2">
            <Input value={school} onChange={(e) => setSchool(e.target.value)} placeholder="School name" className="h-9 text-sm"
              onKeyDown={(e) => e.key === 'Enter' && school.trim() && findSignals(school)} />
            <Button size="sm" variant="outline" disabled={!school.trim() || busy || working} onClick={() => findSignals(school)}>
              <Search className="size-4" />
            </Button>
          </div>
        </div>
        <div className="space-y-2">
          <p className="text-xs font-medium text-muted-foreground">Add a file (tender, job post, news, notes)</p>
          <input ref={fileRef} type="file" className="hidden" onChange={(e) => addFile(e.target.files?.[0])} />
          <Button size="sm" variant="outline" className="w-full gap-2" disabled={busy} onClick={() => fileRef.current?.click()}>
            <FileUp className="size-4" /> Choose a file
          </Button>
        </div>
        <div className="space-y-2">
          <p className="text-xs font-medium text-muted-foreground">Add a link (LinkedIn post, job, article)</p>
          <div className="flex gap-2">
            <Input value={link} onChange={(e) => setLink(e.target.value)} placeholder="https://…" className="h-9 text-sm"
              onKeyDown={(e) => e.key === 'Enter' && addLink()} />
            <Button size="sm" variant="outline" disabled={!link.trim() || busy} onClick={addLink}>
              <Link2 className="size-4" />
            </Button>
          </div>
        </div>
        {message && <p className="text-xs text-muted-foreground sm:col-span-3">{message}</p>}
        {sources.length > 0 && (
          <ul className="space-y-1 sm:col-span-3">
            {sources.map((s) => (
              <li key={s.id} className="flex items-center justify-between gap-2 rounded-lg bg-muted/40 px-3 py-1.5 text-xs">
                <span className="truncate">{s.name}</span>
                <span className="flex shrink-0 items-center gap-2 text-muted-foreground">
                  {s.processing_status === 'generating' ? (
                    <><Loader2 className="size-3 animate-spin" /> Looking for signals…</>
                  ) : s.processing_status === 'failed' ? (
                    <><XCircle className="size-3 text-destructive" /> {s.processing_message ?? 'Failed'}
                      {s.can_retry && <button className="underline" onClick={() => opportunitiesService.analyze(context, s.id).then(loadSources)}>Retry</button>}</>
                  ) : (
                    <><CheckCircle2 className="size-3 text-emerald-600" /> {s.findings_count} {s.findings_count === 1 ? 'signal' : 'signals'}{s.processing_message ? ` · ${s.processing_message}` : ''}</>
                  )}
                  <button aria-label="Delete" onClick={() => removeSource(s.id)}><Trash2 className="size-3" /></button>
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>

        </>
      )}

      {/* Feed */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div role="tablist" className="inline-flex gap-1 rounded-lg bg-muted p-1">
          {TABS.map((t) => (
            <button key={t.key} role="tab" aria-selected={tab === t.key} title={t.hint}
              onClick={() => { setTab(t.key); setPage(1) }}
              className={`rounded-md px-3 py-1.5 text-sm font-medium ${tab === t.key ? 'bg-card shadow-sm' : 'text-muted-foreground hover:text-foreground'}`}>
              {t.label}
              {summary && <span className="ml-1.5 text-xs text-muted-foreground">{t.key === 'now' ? summary.immediate ?? 0 : summary.watchlist ?? 0}</span>}
            </button>
          ))}
        </div>
        <Input value={search} onChange={(e) => { setSearch(e.target.value); setPage(1) }} placeholder="Search schools…" className="h-9 w-full text-sm sm:w-64" />
      </div>
      <p className="-mt-3 text-xs text-muted-foreground">{TABS.find((t) => t.key === tab)!.hint}</p>

      {loading ? (
        <div className="space-y-3">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-40 w-full rounded-2xl" />)}</div>
      ) : error ? (
        <ErrorState title="Could not load signals" description={error} retry={loadFeed} />
      ) : items.length === 0 ? (
        <EmptyState title="No signals here yet" description={embedded ? 'No ScholarClone opportunities are stored yet. Press Generate Signals above when you want research to run. Only schools with a real, sourced reason to buy appear.' : 'Press “Find signals now”, check one school, or add a file or link. Only schools with a real, sourced reason to buy appear.'} />
      ) : (
        <div className="space-y-4">
          {items.map((o) => <SignalCard key={o.id} o={o} reasons={data?.filters?.review_reasons ?? []} products={data?.filters?.products} onChanged={changed} />)}
          {data && data.meta.last_page > 1 && (
            <div className="flex items-center justify-center gap-3 text-sm">
              <Button size="sm" variant="outline" disabled={page <= 1} onClick={() => setPage(page - 1)}>Previous</Button>
              <span className="text-muted-foreground">Page {page} of {data.meta.last_page}</span>
              <Button size="sm" variant="outline" disabled={page >= data.meta.last_page} onClick={() => setPage(page + 1)}>Next</Button>
            </div>
          )}
        </div>
      )}
    </div>
  )
}

const INTENT: Record<BuyingIntentLevel, { label: string; className: string }> = {
  explicit: { label: 'Buying: confirmed process', className: 'bg-red-500/10 text-red-600 border-red-500/30' },
  strong: { label: 'Buying: strong signs', className: 'bg-orange-500/10 text-orange-600 border-orange-500/30' },
  moderate: { label: 'Buying: a project is documented', className: 'bg-amber-500/10 text-amber-600 border-amber-500/30' },
  weak: { label: 'Buying: indirect sign only', className: 'bg-muted text-muted-foreground border-border' },
  unconfirmed: { label: 'Buying: not confirmed', className: 'bg-muted text-muted-foreground border-border' },
}

const INDICATOR_WORDS: Record<string, string> = {
  open_tender: 'An open tender', vendor_selection: 'Asking for vendor recommendations', demo_or_proposal_request: 'Asking for demos or proposals',
  procurement_notice: 'A procurement notice', implementation_project: 'A stated implementation project', system_role_hiring: 'Hiring for a school-system role',
  partner_search: 'Looking for a technology partner', stated_problem: 'The school states a problem with its system', expansion: 'A new campus or branch',
  leadership_change: 'New leadership', academic_hiring: 'Hiring academic or career staff',
}

const PRIORITY_LOOK: Record<'High' | 'Medium' | 'Low', string> = {
  High: 'bg-red-500/10 text-red-600 border-red-500/30',
  Medium: 'bg-amber-500/10 text-amber-600 border-amber-500/30',
  Low: 'bg-muted text-muted-foreground border-border',
}


/**
 * One signal as ONE short card, whatever its source (a connector, an AI delivery, an ingested page or document, web research, an API or CSV import, a person).
 * It shows five things and nothing else: the signal's name and a short overview, which product matches (and the recorded percent), the evidence (the source link,
 * one date and the platform), the contact details (two at most), and the next step. Missing items are not rendered. Deciding on a signal (a reason, a note,
 * "someone decided first") and turning it into a lead (asked first, made once) are the Signal Review's own, shared through signal-card-actions; the decision
 * history is one collapsed line, read only when opened. The card never changes itself: a change is handed to `onChanged` as the signal's new version.
 */
export function SignalCard({ o, reasons = [], service = signalReviewService, onChanged }: {
  o: Opportunity
  runDateLabel?: string | null
  /** The reasons a person can give for "Not relevant" (the list's `filters.review_reasons`). */
  reasons?: ReasonOption[]
  products?: readonly ProductFilterOption[]
  service?: SignalCardService
  onChanged: (next: Opportunity) => void
}) {
  const m = compactModel(o)
  const card = useSignalCard({ signal: o, service, onChanged })
  const contactSearch = useSignalContactSearch({ signal: o, service, onChanged })
  const canSearch = Boolean(o.contact) && o.contact?.research?.can_search !== false
  const match = productMatch(o)
  const ev = cardEvidence(o)
  const next = nextStepOf(o)
  const hasEvidence = Boolean(ev.url || ev.date || ev.source)

  return (
    <article className="premium-card space-y-3 rounded-2xl border border-border bg-card p-4 shadow-sm sm:p-5">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-base font-semibold">{m.organisation}</h2>
          {m.location && <p className="text-xs text-muted-foreground" data-testid="card-location">{m.location}</p>}
        </div>
        <div className="flex shrink-0 flex-wrap items-center justify-end gap-1.5">
          {m.priority && <Badge variant="outline" className={PRIORITY_LOOK[m.priority]} data-testid="card-priority">{m.priority} priority</Badge>}
          <ClaimTag level={o.claim_level} />
          <SignalStatusChip status={o.review_status} />
        </div>
      </div>

      <div>
        <p className="text-sm font-medium" data-testid="card-headline">{m.headline}</p>
        {m.summary && <p className="mt-0.5 line-clamp-2 text-sm text-muted-foreground" data-testid="card-summary">{m.summary}</p>}
      </div>

      {match && (
        <p className="text-sm" data-testid="card-product">
          <span className="text-[11px] uppercase tracking-wide text-muted-foreground">Product </span>
          <span className="font-medium">{match.name}</span>
          {match.percent !== null && <span className="ml-2 font-semibold text-primary" data-testid="card-match-percent">{match.percent}% match</span>}
          {match.fitTotal !== null && <span className="ml-2 text-xs text-muted-foreground" data-testid="card-fit-total">Fit score {match.fitTotal}{match.fitMax !== null ? ` of ${match.fitMax}` : ''}{match.fitBand ? ` · ${match.fitBand}` : ''}</span>}
        </p>
      )}

      {hasEvidence && (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs" data-testid="card-evidence">
          {ev.url && <a href={ev.url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 break-all text-primary underline-offset-2 hover:underline" data-testid="card-source-link">Source <ExternalLink className="size-3 shrink-0" aria-hidden="true" /><span className="sr-only">(opens in a new tab)</span></a>}
          {ev.date && <span className="text-muted-foreground" data-testid="card-date">{ev.date}</span>}
          {ev.source && <span className="inline-flex items-center gap-1 text-muted-foreground" data-testid="card-platform" data-source-kind={ev.source.kind}><SourceIcon kind={ev.source.kind} />{ev.source.name}</span>}
        </div>
      )}

      <CompactContacts c={o.contact} />
      {contactSearch.notice && <p role="status" className="text-xs text-foreground" data-testid="compact-contact-notice">{contactSearch.notice}</p>}

      {next && <p className="rounded-lg bg-primary/5 px-3 py-2 text-sm" data-testid="card-next-step"><span className="font-medium">Next step: </span>{next}</p>}

      <div className="flex flex-wrap items-center gap-2 border-t border-border pt-3">
        {canSearch && (
          <Button type="button" size="sm" variant="outline" disabled={contactSearch.busy} onClick={contactSearch.onSearch} data-testid="find-contacts-compact">
            {contactSearch.busy ? 'Searching…' : 'Find contacts'}
          </Button>
        )}
        <SignalCardActions card={card} signal={o} reasons={reasons} />
      </div>
      <SignalCardMessages card={card} reasons={reasons} />

      <details className="text-xs" data-testid="history-details" onToggle={(e) => { if ((e.currentTarget as HTMLDetailsElement).open) card.openHistory() }}>
        <summary className="cursor-pointer select-none text-muted-foreground">Decision history</summary>
        <div className="pt-2"><SignalCardHistory card={card} bare /></div>
      </details>
    </article>
  )
}
