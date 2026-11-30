'use client'

import { useCallback, useEffect, useId, useRef, useState } from 'react'
import {
  AlertCircle,
  CheckCircle2,
  ChevronDown,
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
import { SignalContactPanel, useSignalContactSearch, type SignalContactSearch } from '@/components/domain/signals/signal-contact-panel'
import { ClaimBadge, Row, SectionBlock, SourceIcon } from '@/components/domain/signals/signal-card-parts'
import { compactModel, dateRows, evidenceLevelText, ingestionMethod, istDateTime, linkPlatform, NOT_AVAILABLE, sourceUrlOf, str, trackingRows } from '@/lib/signals/signal-card-model'
import { safeHttpUrl } from '@/lib/signals/signal-display'
import { AiUnclassifiedNote } from '@/components/domain/signals/ai-unclassified-note'
import { Button } from '@/components/ui/button'
import { EmptyState } from '@/components/ui/empty-state'
import { ErrorState } from '@/components/ui/error-state'
import { Input } from '@/components/ui/input'
import { Skeleton } from '@/components/ui/skeleton'
import { useAuth } from '@/components/auth/gtg-auth'
import { getLaravelContext, isLaravelContextReady } from '@/lib/laravel-context'
import { discoveryLabel } from '@/lib/signal-run-notice'
import { summariseEvidence, type EvidenceSummary } from '@/lib/evidence-summary'
import { evidenceBadge, fitHeading } from '@/lib/signal-evidence'
import { replaceRow } from '@/lib/signals/opportunity-row'
import { OpportunityIcpComparison } from '@/components/domain/signals/opportunity-icp-comparison'
import { SignalCardActions, SignalCardEvidence, SignalCardFit, SignalCardHistory, SignalCardMessages, useSignalCard, type SignalCardService, type SignalCardState } from '@/components/domain/signals/signal-card-actions'
import { SignalStatusChip } from '@/components/domain/signals/signal-parts'
import { ApiError } from '@/services/core'
import { signalReviewService } from '@/services/signal-review/signal-review-service'
import type { ProductFilterOption } from '@/services/signal-review/signal-types'
import type { ReasonOption } from '@/services/signal-review/types'
import { sourcePlatform } from '@/lib/source-link'
import {
  opportunitiesService,
  type IngestionSourceInfo,
  type Opportunity,
  type OpportunityListResponse,
  type ResearchStatusResponse,
  type BuyingIntentLevel,
  type SignalAssessment,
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

const PRIORITY_LOOK: Record<'High' | 'Medium' | 'Low', string> = {
  High: 'bg-red-500/10 text-red-600 border-red-500/30',
  Medium: 'bg-amber-500/10 text-amber-600 border-amber-500/30',
  Low: 'bg-muted text-muted-foreground border-border',
}

const textLink = (url: string | null, label: string) => url
  ? <a href={url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 break-all text-primary underline-offset-2 hover:underline">{label} <ExternalLink className="size-3 shrink-0" aria-hidden="true" /><span className="sr-only">(opens in a new tab)</span></a>
  : null

const unique = (items: Array<string | null>) => items.filter((x, i, all): x is string => Boolean(x) && all.indexOf(x) === i)

/**
 * One signal as ONE card, whatever its source (a connector, an AI delivery, an ingested page or document, web research, an API or CSV import, a person).
 * Compact by default: who, what, why in a few lines, a few chips, and the card's actions. "View full signal" opens the lettered sections A to H inline, on the
 * same card (no page change). What the source said (B) is kept visibly apart from our own reading (E, F). Deciding on a signal (a reason, a note, "someone
 * decided first"), turning it into a lead (asked first, made once) and the decisions already made are the Signal Review's own, shared through
 * signal-card-actions. The card never changes itself: a change is handed to `onChanged` as the signal's new version.
 */
export function SignalCard({ o, runDateLabel, reasons = [], products, service = signalReviewService, onChanged }: {
  o: Opportunity
  runDateLabel?: string | null
  /** The reasons a person can give for "Not relevant" (the list's `filters.review_reasons`). */
  reasons?: ReasonOption[]
  /** Product definitions, to name a signal's fit after the product (the list's `filters.products`). */
  products?: readonly ProductFilterOption[]
  service?: SignalCardService
  onChanged: (next: Opportunity) => void
}) {
  const m = compactModel(o)
  const card = useSignalCard({ signal: o, service, onChanged })
  const contactSearch = useSignalContactSearch({ signal: o, service, onChanged })
  const [open, setOpen] = useState(false)
  const bodyId = useId()
  const toggle = () => {
    const next = !open
    setOpen(next)
    if (next) card.openHistory()   // the decision history is read the first time the card is opened, as before
  }
  const canSearch = Boolean(o.contact) && o.contact?.research?.can_search !== false
  const srcUrl = sourceUrlOf(o)
  const days = typeof o.days_left === 'number' ? (o.days_left < 0 ? 'Past its closing date' : o.days_left === 0 ? 'Closes today' : `${o.days_left} day${o.days_left === 1 ? '' : 's'} left`) : null

  return (
    <article className="premium-card space-y-3 rounded-2xl border border-border bg-card p-4 shadow-sm sm:p-5" data-expanded={open ? 'true' : 'false'}>
      {/* Compact: who, with a priority at the right */}
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-base font-semibold">{m.organisation}</h2>
          {m.location && <p className="text-xs text-muted-foreground" data-testid="card-location">{m.location}</p>}
        </div>
        <div className="flex shrink-0 flex-wrap items-center justify-end gap-1.5">
          {m.priority && <Badge variant="outline" className={PRIORITY_LOOK[m.priority]} data-testid="card-priority">{m.priority} priority</Badge>}
          <SignalStatusChip status={o.review_status} />
        </div>
      </div>

      <div>
        <p className="text-sm font-medium" data-testid="card-headline">{m.headline}</p>
        {m.summary && <p className="mt-0.5 line-clamp-2 text-sm text-muted-foreground" data-testid="card-summary">{m.summary}</p>}
      </div>

      <div className="flex flex-wrap items-center gap-1.5 text-xs" data-testid="card-chips">
        {m.product && <Badge variant="secondary" className="font-normal" data-chip="product">{m.product}</Badge>}
        {m.buyerType && <Badge variant="outline" className="font-normal" data-chip="buyer">{m.buyerType}</Badge>}
        <Badge variant="outline" className="gap-1 font-normal" data-chip="source" data-source-kind={m.source.kind}>
          <SourceIcon kind={m.source.kind} />{m.source.name}
        </Badge>
        {m.eventDate && <Badge variant="outline" className="font-normal" data-chip="event">Event {m.eventDate}</Badge>}
        {days && <span className="text-muted-foreground">{days}</span>}
        <AiUnclassifiedNote signal={o} />
      </div>

      {/* The card's actions stay on the compact card, unchanged; the contact search is the same one the expanded contact section uses. */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-3">
        <div className="flex flex-wrap items-center gap-2">
          {canSearch && (
            <Button type="button" size="sm" variant="outline" disabled={contactSearch.busy} onClick={contactSearch.onSearch} data-testid="find-contacts-compact">
              {contactSearch.busy ? 'Searching…' : 'Find contacts'}
            </Button>
          )}
          <SignalCardActions card={card} signal={o} reasons={reasons} />
        </div>
        <Button type="button" size="sm" variant="ghost" className="gap-1" aria-expanded={open} aria-controls={bodyId} onClick={toggle} data-testid="toggle-full-signal">
          {open ? 'Show less' : 'View full signal'}
          <ChevronDown className={`size-4 transition-transform ${open ? 'rotate-180' : ''}`} aria-hidden="true" />
        </Button>
      </div>
      {!open && contactSearch.notice && <p role="status" className="text-xs text-foreground" data-testid="compact-contact-notice">{contactSearch.notice}</p>}
      <SignalCardMessages card={card} reasons={reasons} />

      <div id={bodyId} hidden={!open}>
        {open && <SignalExpanded o={o} runDateLabel={runDateLabel} products={products} service={service} onChanged={onChanged} card={card} contactSearch={contactSearch} srcUrl={srcUrl} onCollapse={toggle} />}
      </div>
    </article>
  )
}

/** The expanded card: sections A to H. Mounted only while open, so a closed card carries no evidence, contacts or dates. */
function SignalExpanded({ o, runDateLabel, products, service, onChanged, card, contactSearch, srcUrl, onCollapse }: {
  o: Opportunity
  runDateLabel?: string | null
  products?: readonly ProductFilterOption[]
  service: SignalCardService
  onChanged: (next: Opportunity) => void
  card: SignalCardState
  contactSearch: SignalContactSearch
  srcUrl: string | null
  onCollapse: () => void
}) {
  const uid = useId()
  const sec = (k: string) => `${uid}-${k}`
  const c = o.card
  const a = o.assessment
  const m = compactModel(o)
  const strength = STRENGTH[o.strength ?? 'watch']
  const intent = o.buying_intent ? INTENT[o.buying_intent] : null
  const evClass = evidenceBadge(a?.evidence_class)
  const pull = a?.sales_pull ?? []
  const evidence = summariseEvidence(o)
  const contacts = Array.isArray(o.contact?.contacts) ? o.contact!.contacts! : []
  const departments = unique(contacts.map((p) => str(p?.department)))
  const platform = linkPlatform(o)
  const description = unique([str(o.observed_event), str(c?.context), str(o.trigger_summary)])
  const trigger = unique([str(o.signal_family?.label), str(o.signal_kind_label), str(o.category_label)])
  const facts = Array.isArray(o.confirmed_facts) ? o.confirmed_facts.filter((f): f is string => typeof f === 'string' && f.trim() !== '') : []
  const unverified = Array.isArray(o.unverified_claims) ? o.unverified_claims.filter((f): f is string => typeof f === 'string' && f.trim() !== '') : []
  const checkFirst = unique([...(a?.missing_evidence ?? []).map(str), ...unverified.map(str)])
  const discovered = discoveryLabel(o.discovered_on_report_date, runDateLabel)
  const generatedAt = istDateTime(o.first_discovered_at) ?? istDateTime(o.created_at)
  const evLevel = evidenceLevelText(o)
  const place = unique([str(o.location), str(o.buyer_state), str(c?.account?.city)]).join(' · ') || null
  const siteUrl = safeHttpUrl(o.website)

  return (
    <div className="space-y-3 border-t border-border pt-3" data-testid="signal-expanded">
      {/* A */}
      <SectionBlock id={sec('A')} title="A · Opportunity overview">
        <dl className="space-y-1.5">
          <Row label="What happened">{description.length > 0 ? <span className="space-y-1">{description.map((d) => <span key={d} className="block">{d}</span>)}</span> : null}</Row>
          <Row label="Business need">{str(o.likely_problem) ?? str(o.why_indicates_need)}</Row>
          <Row label="Buying trigger">{str(o.trigger_summary) ?? (trigger.length ? trigger.join(' · ') : null)}</Row>
          <Row label="Why it matters">{str(c?.so_what) ?? str(o.why_indicates_need)}</Row>
          <Row label="Product fit">
            {a?.product_fit
              ? <span>{fitHeading(a.product_fit) ? `${fitHeading(a.product_fit)} — ` : ''}{a.product_fit.what_it_does}. {a.product_fit.reason}</span>
              : m.product ? <span>{m.product}</span> : null}
          </Row>
        </dl>
        {Array.isArray(o.matched_offers) && o.matched_offers.length > 0 && (
          <div className="space-y-1.5 pt-1">
            {o.matched_offers.slice(0, 3).map((mo) => (
              <div key={mo.offer_id} className="rounded border border-border/40 bg-background/50 p-1.5 text-xs">
                <div className="flex items-center justify-between font-medium">
                  <span className="text-foreground">{mo.offer_name ?? mo.offer_id}</span>
                  {mo.match_score !== null && <span className="font-semibold text-primary">{mo.match_score}% fit</span>}
                </div>
                {mo.rationale && <p className="mt-0.5 text-xs text-muted-foreground">{mo.rationale}</p>}
              </div>
            ))}
          </div>
        )}
      </SectionBlock>

      {/* B: what the source itself said */}
      <SectionBlock id={sec('B')} title="B · Evidence & source" hint="What the source itself says, apart from our reading of it." tone="source">
        <SignalCardEvidence signal={o} products={products} />
        <dl className="space-y-1.5">
          <Row label="Source"><span className="inline-flex items-center gap-1.5"><SourceIcon kind={m.source.kind} />{m.source.name}</span></Row>
          <Row label="Source link">{textLink(srcUrl, str(c?.source?.text) ?? str(o.source_title) ?? srcUrl ?? '')}</Row>
          <Row label="Evidence level">{evLevel}</Row>
          <Row label="How the date was found">{a?.evidence ? dateLabel(a.evidence) : null}</Row>
          <Row label="Last verified">{istDateTime(o.last_verified_at)}</Row>
          <Row label="Found via">{ingestionMethod(o)}</Row>
          {a?.source_reliability && <Row label="Source type">{SOURCE_WORDS[a.source_reliability.class] ?? 'Source'} ({a.source_reliability.reliability} reliability)</Row>}
          {o.entered_manually && <Row label="Entered">{`Added by hand${o.captured_on ? ` on ${fmtDay(o.captured_on)}` : ''}${platform ? ` · from ${sourcePlatform(o.source_url)}` : ''}`}</Row>}
          {str(o.evidence_note) && <Row label="Note">{str(o.evidence_note)}</Row>}
        </dl>
        {facts.length > 0 && (
          <div className="text-xs">
            <p className="font-medium text-foreground">Confirmed facts</p>
            <ul className="list-disc space-y-0.5 pl-4 text-muted-foreground">{facts.map((f) => <li key={f}>{f}</li>)}</ul>
          </div>
        )}
      </SectionBlock>

      {/* C */}
      <SectionBlock id={sec('C')} title="C · Buyer & organisation">
        <dl className="space-y-1.5">
          <Row label="Organisation">{m.organisation}</Row>
          <Row label="Industry">{str(o.industry)}</Row>
          <Row label="Buyer type">{m.buyerType}</Row>
          <Row label="ICP type">{str(o.customer_model)?.toUpperCase() ?? null}</Row>
          <Row label="Department">{departments.length ? departments.join(', ') : null}</Row>
          <Row label="City / state / region">{place}</Row>
          <Row label="Website">{textLink(siteUrl, siteUrl ?? '')}</Row>
        </dl>
        {a?.region && (
          <Badge variant="outline" className={a.region.status === 'confirmed' ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300' : 'border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-300'} title={a.region.status === 'confirmed' ? `The source itself names ${a.region.matched}.` : `The source does not name the requested place (${a.region.requested}); it is kept because only a country was requested.`}>
            {a.region.status === 'confirmed' ? `Region: ${a.region.matched}` : 'Region not named in source'}
          </Badge>
        )}
        <IdentityLine id={a?.identity} />
        {c?.account && (
          <p className="text-xs text-muted-foreground">
            On the target list{c.account.crm_ref ? ` · CRM lead ${c.account.crm_ref}` : ''}{c.account.crm_owner ? ` · owner ${c.account.crm_owner}` : ''}
          </p>
        )}
        <LeadQualificationPanel q={o.crm_qualification} />
        <OpportunityIcpComparison opportunityId={o.id} />
      </SectionBlock>

      {/* D: several contacts are listed as they are stored; people are never merged by name */}
      <SectionBlock id={sec('D')} title="D · Contact intelligence" hint="Found on the public web or entered by a person. Not verified unless marked.">
        <SignalContactPanel signal={o} service={service} onChanged={onChanged} controller={contactSearch} />
        {!o.contact && <p className="text-sm text-muted-foreground">Contact details are {NOT_AVAILABLE.toLowerCase()} for this signal. The signal itself is unaffected.</p>}
      </SectionBlock>

      {/* E */}
      <SectionBlock id={sec('E')} title="E · Signal intelligence">
        <dl className="space-y-1.5">
          <Row label="Trigger category">{trigger.length ? trigger.join(' · ') : str(o.trigger_type)}</Row>
          <Row label="Buying intent">{intent ? <Badge variant="outline" className={intent.className} title={a?.buying_intent?.meaning}>{intent.label}</Badge> : null}</Row>
          <Row label="Claim level"><ClaimBadge level={o.claim_level} /></Row>
          <Row label="Evidence level">{evLevel ?? (evClass ? evClass.label : null)}</Row>
          <Row label="Evidence class">{evClass ? <Badge variant="outline" className={evClass.className} title={evClass.help}>{evClass.label}</Badge> : null}</Row>
          <Row label="Priority">{m.priority}</Row>
          <Row label="Urgency"><Badge variant="outline" className={strength.className}>{strength.label}</Badge></Row>
          <Row label="Product relevance">{Array.isArray(o.matched_offers) && o.matched_offers.length > 0 && o.matched_offers[0].match_score !== null ? `${o.matched_offers[0].match_score}% fit with ${o.matched_offers[0].offer_name ?? o.matched_offers[0].offer_id}` : m.product}</Row>
        </dl>
        <SignalCardFit signal={o} products={products} />
        <div className="space-y-2 rounded-lg border border-dashed border-primary/40 bg-primary/5 p-2.5" data-testid="our-reading">
          <p className="text-xs font-semibold text-foreground">Our reading, not stated in the source</p>
          {a?.buying_intent && (
            <p className="text-xs text-muted-foreground">
              <span className="font-medium text-foreground">Buying evidence:</span>{' '}
              {a.buying_intent.indicators.length > 0
                ? a.buying_intent.indicators.map((i) => INDICATOR_WORDS[i.indicator] ?? i.indicator).join('; ') + '.'
                : 'None found in the source. This is a possible need, not a purchase process.'}
            </p>
          )}
          {o.strength_reason && <p className="text-xs text-muted-foreground">Why {strength.label.toLowerCase()}: {o.strength_reason}</p>}
          {str(a?.evidence?.inference_reasoning) && <p className="text-xs text-muted-foreground">{a?.evidence?.inference_reasoning}</p>}
          {pull.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {pull.map((p) => (
                <Badge key={p.category} variant="secondary" className="font-normal" title={`${p.rationale} (${p.basis === 'observed' ? 'shown in the source' : 'our reading, not stated'})`}>
                  {p.label}{p.basis === 'inferred' ? ' · our reading' : ''}
                </Badge>
              ))}
            </div>
          )}
          <EvidencePanel summary={evidence} />
        </div>
      </SectionBlock>

      {/* F */}
      <SectionBlock id={sec('F')} title="F · Recommended actions" hint="Suggestions from our analysis, not verified facts." tone="reading">
        <dl className="space-y-1.5">
          <Row label="Next step">{str(c?.what_to_do) ?? str(o.soft_marketing_angle) ?? str(o.recommended_action)}</Row>
          <Row label="Who to approach">{str(o.likely_stakeholder)}</Row>
          <Row label="What to check first">{checkFirst.length ? <ul className="list-disc space-y-0.5 pl-4">{checkFirst.map((x) => <li key={x}>{x}</li>)}</ul> : null}</Row>
          <Row label="Entry point">{str(o.entry_point)}</Row>
          <Row label="What we could offer">{str(o.what_we_could_sell)}</Row>
          {str(o.partner_route_note) && <Row label="Partner route">{str(o.partner_route_note)}</Row>}
        </dl>
      </SectionBlock>

      {/* G: every moment in IST; the generation date is its own field and a re-import never moves it */}
      <SectionBlock id={sec('G')} title="G · Dates & tracking" hint="Times are in IST (Asia/Kolkata).">
        <dl className="space-y-1.5" data-testid="dates">
          {dateRows(o).map((r) => <Row key={r.key} label={r.label} value={r.value} />)}
          {trackingRows(o).map((r) => <Row key={r.key} label={r.label} value={r.value} />)}
          <Row label="Contacted">{o.review_status === 'Follow-up' ? 'Yes' : o.review_status === 'New' ? 'Not yet' : null}</Row>
          {discovered && <Row label="Research day">{discovered}</Row>}
        </dl>
      </SectionBlock>

      {/* H */}
      <SectionBlock id={sec('H')} title="H · Source & audit history">
        <dl className="space-y-1.5">
          <Row label="Original source"><span className="inline-flex flex-wrap items-center gap-1.5"><SourceIcon kind={m.source.kind} />{m.source.name}{srcUrl ? <> · {textLink(srcUrl, 'open')}</> : null}</span></Row>
          <Row label="Ingestion method">{ingestionMethod(o)}</Row>
          <Row label="Source reference">{str(o.reference_no) ?? (o.ingestion_source_id ? `Ingestion source #${o.ingestion_source_id}` : null) ?? (o.research_run_id ? `Research run #${o.research_run_id}` : null)}</Row>
          <Row label="Processing status" missing="Not recorded on the signal">{null}</Row>
          <Row label="Import history" missing="Not recorded: no re-import log is kept yet">{null}</Row>
          {o.review_status === 'Dismissed' && <Row label="Not-relevant reason">{str(o.review_notes) ?? 'See the decision history below.'}</Row>}
        </dl>
        <ul className="space-y-0.5 text-xs text-muted-foreground" data-testid="event-list">
          {istDateTime(o.created_at) && <li>Saved · {istDateTime(o.created_at)}</li>}
          {generatedAt && <li>First discovered · {generatedAt}</li>}
          {istDateTime(o.last_verified_at) && <li>Last verified · {istDateTime(o.last_verified_at)}</li>}
        </ul>
        <SignalCardHistory card={card} />
      </SectionBlock>

      <div className="flex justify-end">
        <Button type="button" size="sm" variant="ghost" className="gap-1" onClick={onCollapse} data-testid="show-less">
          Show less <ChevronDown className="size-4 rotate-180" aria-hidden="true" />
        </Button>
      </div>
    </div>
  )
}
