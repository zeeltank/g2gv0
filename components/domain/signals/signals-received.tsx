'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { BarChart3, CalendarDays, CheckCircle2, Layers, Search } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { apiErrorText } from '@/lib/api-messages'
import type { LaravelContext } from '@/lib/laravel-context'
import { opportunitiesService, type Opportunity } from '@/services/signals/opportunities'
import {
  signalsReceivedService,
  type ReceivedPage,
  type ReceivedQuery,
  type ReceivedRange,
  type ReceivedStatus,
  type ReceivedWorkspace,
  type SignalsReceivedApi,
} from '@/services/signals/signals-received'
import { ReceivedSignalCard } from '@/components/domain/signals/received-signal-card'

const PROVIDERS: Record<ReceivedWorkspace, { value: string; label: string }[]> = {
  llm: [{ value: 'all', label: 'All models' }, { value: 'claude', label: 'Claude' }, { value: 'gpt', label: 'GPT' }, { value: 'deepseek', label: 'DeepSeek' }, { value: 'gemini', label: 'Gemini' }],
  social: [{ value: 'all', label: 'All platforms' }, { value: 'linkedin', label: 'LinkedIn' }, { value: 'youtube', label: 'YouTube' }, { value: 'facebook', label: 'Facebook' }, { value: 'instagram', label: 'Instagram' }, { value: 'x', label: 'X' }, { value: 'reddit', label: 'Reddit' }, { value: 'pinterest', label: 'Pinterest' }, { value: 'telegram', label: 'Telegram' }, { value: 'whatsapp', label: 'WhatsApp' }, { value: 'website', label: 'Website' }],
}

const COPY: Record<ReceivedWorkspace, { title: string; subtitle: string; provider: string }> = {
  llm: { title: 'Signals Received', subtitle: 'Review all signals imported from Claude, GPT, DeepSeek and Gemini.', provider: 'Provider' },
  social: { title: 'Signals Received', subtitle: 'Review buying signals collected from connected social media and web sources.', provider: 'Platform' },
}

const RANGES: { value: ReceivedRange; label: string }[] = [
  { value: 'all', label: 'All dates' }, { value: '7', label: 'Last 7 days' }, { value: '30', label: 'Last 30 days' }, { value: '90', label: 'Last 90 days' }, { value: 'custom', label: 'Custom range' },
]

const STATUSES: { value: ReceivedStatus | 'all'; label: string }[] = [
  { value: 'all', label: 'All' }, { value: 'imported', label: 'Imported' }, { value: 'duplicate', label: 'Duplicate' }, { value: 'rejected', label: 'Rejected' }, { value: 'needs_review', label: 'Needs review' },
]

const selectClass = 'h-10 w-full rounded-xl border border-border bg-card pl-9 pr-3 text-sm font-medium text-foreground shadow-xs transition-colors hover:border-primary/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring'
const dateClass = 'h-10 rounded-xl border border-border bg-card px-3 text-sm text-foreground shadow-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring'
const pillIcon = 'pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground'

/**
 * "Signals Received": one filtered, paged list for the LLM workspace or the Social workspace. The filters work together and are applied on the server
 * (the browser never holds more than one page). It reads what the existing pipeline stored and saves nothing.
 *
 * `refreshKey` changes when something was imported or synced, so the list reloads.
 */
export function SignalsReceived({ workspace, context, active = true, refreshKey = 0, service = signalsReceivedService, loadDetail, perPage = 10 }: {
  workspace: ReceivedWorkspace
  context?: LaravelContext
  active?: boolean
  refreshKey?: number
  service?: SignalsReceivedApi
  loadDetail?: (id: number) => Promise<Opportunity>
  perPage?: number
}) {
  const copy = COPY[workspace]
  const [provider, setProvider] = useState('all')
  const [range, setRange] = useState<ReceivedRange>('all')
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const [status, setStatus] = useState<ReceivedStatus | 'all'>('all')
  const [typed, setTyped] = useState('')
  const [search, setSearch] = useState('')
  const [page, setPage] = useState(1)
  const [data, setData] = useState<ReceivedPage | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const latest = useRef(0)

  // The search is sent when typing pauses, not on every key.
  useEffect(() => {
    const t = setTimeout(() => { setSearch(typed); setPage(1) }, 350)
    return () => clearTimeout(t)
  }, [typed])

  const customReady = range !== 'custom' || (from !== '' && to !== '' && to >= from)

  const load = useCallback(async () => {
    if (!active || !customReady) return
    const n = ++latest.current
    setLoading(true)
    setError(null)
    const q: ReceivedQuery = { provider, range, from, to, status, search, page, perPage }
    try {
      const res = await service.list(workspace, q)
      if (n === latest.current) setData(res.data)
    } catch (e) {
      if (n === latest.current) setError(apiErrorText(e, 'Could not load the received signals.'))
    } finally {
      if (n === latest.current) setLoading(false)
    }
  }, [active, customReady, provider, range, from, to, status, search, page, perPage, service, workspace])

  useEffect(() => { void Promise.resolve().then(load) }, [load, refreshKey])

  const reset = <T,>(set: (v: T) => void) => (v: T) => { set(v); setPage(1) }
  const detail = loadDetail ?? (context ? async (id: number) => (await opportunitiesService.get(context, id)).data : undefined)
  const pages = data ? Math.max(1, Math.ceil(data.total / data.per_page)) : 1

  if (!active) return null

  return (
    <section aria-label={`${copy.title} (${workspace})`} className="space-y-4 rounded-2xl border border-border bg-card p-4 shadow-sm sm:p-5" data-testid={`received-${workspace}`}>
      <div className="flex items-start gap-3 border-l-4 border-primary pl-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <BarChart3 className="size-5 text-primary" aria-hidden="true" />
            <h3 className="text-lg font-bold leading-tight text-foreground">{copy.title}</h3>
            {data && <span className="rounded-full bg-muted px-2 py-0.5 text-xs font-semibold text-foreground" data-testid="received-total">{data.total}</span>}
          </div>
          <p className="mt-0.5 text-sm text-muted-foreground">{copy.subtitle}</p>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-[repeat(3,minmax(0,12rem))_minmax(0,1fr)]">
        <label className="relative block">
          <span className="sr-only">{copy.provider}</span>
          <Layers className={pillIcon} aria-hidden="true" />
          <select className={selectClass} value={provider} onChange={(e) => reset(setProvider)(e.target.value)} data-testid="received-filter-provider">
            {PROVIDERS[workspace].map((p) => <option key={p.value} value={p.value}>{p.label}</option>)}
          </select>
        </label>
        <label className="relative block">
          <span className="sr-only">Received</span>
          <CalendarDays className={pillIcon} aria-hidden="true" />
          <select className={selectClass} value={range} onChange={(e) => reset(setRange)(e.target.value as ReceivedRange)} data-testid="received-filter-range">
            {RANGES.map((r) => <option key={r.value} value={r.value}>{r.label}</option>)}
          </select>
        </label>
        <label className="relative block">
          <span className="sr-only">Status</span>
          <CheckCircle2 className={pillIcon} aria-hidden="true" />
          <select className={selectClass} value={status} onChange={(e) => reset(setStatus)(e.target.value as ReceivedStatus | 'all')} data-testid="received-filter-status">
            {STATUSES.map((s) => <option key={s.value} value={s.value}>{s.value === 'all' ? 'All status' : s.label}{data && s.value !== 'all' ? ` (${data.counts[s.value]})` : ''}</option>)}
          </select>
        </label>
        <label className="relative block sm:col-span-2 lg:col-span-1">
          <span className="sr-only">Search</span>
          <Search className={pillIcon} aria-hidden="true" />
          <input type="search" value={typed} onChange={(e) => setTyped(e.target.value)} placeholder="Search companies, signals..." className={selectClass} data-testid="received-filter-search" />
        </label>
        {range === 'custom' && (
          <div className="flex flex-wrap items-center gap-2 sm:col-span-2 lg:col-span-4">
            <label className="flex items-center gap-2 text-xs text-muted-foreground">From
              <input type="date" className={dateClass} value={from} max={to || undefined} onChange={(e) => reset(setFrom)(e.target.value)} data-testid="received-filter-from" />
            </label>
            <label className="flex items-center gap-2 text-xs text-muted-foreground">To
              <input type="date" className={dateClass} value={to} min={from || undefined} onChange={(e) => reset(setTo)(e.target.value)} data-testid="received-filter-to" />
            </label>
          </div>
        )}
      </div>
      {range === 'custom' && !customReady && <p className="text-[11px] text-muted-foreground">Choose both dates (the end on or after the start) to apply the range.</p>}

      {error && <p role="alert" className="rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2 text-xs text-destructive" data-testid="received-error">{error} <button type="button" className="underline" onClick={() => void load()}>Try again</button></p>}
      {data?.note && <p role="status" className="text-[11px] text-muted-foreground" data-testid="received-note">{data.note}</p>}

      {loading && !data && <p className="text-xs text-muted-foreground" data-testid="received-loading">Loading signals…</p>}
      {data && data.items.length === 0 && !error && (
        <p className="rounded-lg border border-dashed border-border px-3 py-6 text-center text-xs text-muted-foreground" data-testid="received-empty">
          {data.counts.imported + data.counts.duplicate + data.counts.rejected + data.counts.needs_review === 0 && provider === 'all' && status === 'all' && !search && range === 'all'
            ? workspace === 'llm' ? 'No signals have been received yet. Upload a file on a provider card above, or let your scheduled task deliver.' : 'No posts have been collected yet. Connect a source above and press Sync.'
            : 'No signals match these filters.'}
        </p>
      )}
      <div className={`space-y-2 ${loading && data ? 'opacity-60' : ''}`} aria-busy={loading}>
        {data?.items.map((s) => <ReceivedSignalCard key={s.key} signal={s} loadDetail={detail} />)}
      </div>

      {data && data.total > data.per_page && (
        <div className="flex items-center justify-between text-xs text-muted-foreground">
          <span>{data.total} signals · page {data.page} of {pages}</span>
          <div className="flex gap-2">
            <Button type="button" size="sm" variant="outline" disabled={page <= 1 || loading} onClick={() => setPage(page - 1)} data-testid="received-prev">Previous</Button>
            <Button type="button" size="sm" variant="outline" disabled={page >= pages || loading} onClick={() => setPage(page + 1)} data-testid="received-next">Next</Button>
          </div>
        </div>
      )}
    </section>
  )
}
