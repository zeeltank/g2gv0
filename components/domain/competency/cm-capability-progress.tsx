'use client'

import { useCallback, useEffect, useState } from 'react'
import { ArrowDownRight, ArrowUpRight, BookOpenCheck, CheckCircle2, ClipboardCheck, History, ShieldCheck, TrendingDown } from 'lucide-react'
import { Skeleton } from '@/components/ui/skeleton'
import { EmptyState } from '@/components/ui/empty-state'
import { ErrorState } from '@/components/ui/error-state'
import { StatusBadge } from '@/components/ui/status-badge'
import { Card } from '@/components/ui/card'
import { useAuth } from '@/hooks/use-auth'
import { getLaravelContext, isLaravelContextReady } from '@/lib/laravel-context'
import { engineStateLabel, engineStateSentence } from '@/lib/competency/engine-state'
import {
  capabilityProgressService,
  type CapabilityProgress,
  type CapabilityProgressRow,
  type CapabilityChange,
} from '@/services/competency/capability-progress'
import { capabilityReportSummary, capabilitySnapshot, formatDelta, formatLevel, sourceLabel } from '@/lib/competency/capability-report'

function formatDate(value: string | null) {
  if (!value) return null
  const parsed = new Date(value.replace(' ', 'T'))
  return Number.isNaN(parsed.getTime()) ? null : parsed.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })
}

function stateText(row: CapabilityProgressRow) {
  return engineStateLabel(row.state) ?? (row.state === 'met' ? 'Met' : row.state === 'gap' ? 'Gap' : 'Not assessed')
}

function stateVariant(row: CapabilityProgressRow): 'active' | 'warning' | 'inactive' | 'default' {
  if (row.state === 'met') return 'active'
  if (row.state === 'gap') return 'warning'
  return row.state === 'unmeasured' ? 'inactive' : 'default'
}

function sourceIcon(change: CapabilityChange) {
  if (change.source === 'lms_quiz' || change.source === 'lms_assessment') return <BookOpenCheck className="size-4" aria-hidden="true" />
  if (change.source === 'assessment') return <ClipboardCheck className="size-4" aria-hidden="true" />
  if (change.source === 'task_verified') return <ShieldCheck className="size-4" aria-hidden="true" />
  return <History className="size-4" aria-hidden="true" />
}

function LevelTrack({ row }: { row: CapabilityProgressRow }) {
  const snapshot = capabilitySnapshot(row)
  const currentPercent = snapshot.current === null ? null : Math.min(100, Math.max(0, (snapshot.current / 5) * 100))
  const requiredPercent = snapshot.required === null ? null : Math.min(100, Math.max(0, (snapshot.required / 5) * 100))

  return (
    <div className="flex min-w-[12rem] flex-1 flex-col gap-1.5" data-testid="capability-level-track">
      <div className="relative h-2 rounded-full bg-muted" role={snapshot.current === null ? undefined : 'progressbar'} aria-label={`${row.competency_name} current level`} aria-valuemin={snapshot.current === null ? undefined : 0} aria-valuemax={snapshot.current === null ? undefined : 5} aria-valuenow={snapshot.current ?? undefined}>
        {currentPercent !== null && <div className="h-full rounded-full bg-primary" style={{ width: `${currentPercent}%` }} />}
        {requiredPercent !== null && <span className="absolute top-1/2 size-3 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-background bg-foreground" style={{ left: `${requiredPercent}%` }} aria-hidden="true" />}
      </div>
      <div className="flex flex-wrap items-center justify-between gap-x-2 text-xs text-muted-foreground">
        <span>{snapshot.previous === null ? 'No prior level' : `Before ${formatLevel(snapshot.previous)}`}</span>
        <span className="font-mono tabular-nums text-foreground">{snapshot.current === null ? `Not yet assessed${snapshot.required === null ? '' : ` (target ${formatLevel(snapshot.required)})`}` : `Now ${formatLevel(snapshot.current)}${snapshot.required === null ? '' : ` / ${formatLevel(snapshot.required)}`}`}</span>
      </div>
    </div>
  )
}

export function CapabilityProgressRowView({ row }: { row: CapabilityProgressRow }) {
  const snapshot = capabilitySnapshot(row)
  const delta = snapshot.previous !== null && snapshot.current !== null ? snapshot.current - snapshot.previous : null

  return (
    <li className="flex flex-col gap-3 border-b border-border/60 py-4 first:pt-0 last:border-b-0 last:pb-0" data-testid="capability-report-row">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h4 className="truncate text-sm font-medium text-foreground">{row.competency_name}</h4>
            {row.is_mandatory && <span className="text-xs text-muted-foreground">Required</span>}
          </div>
          {row.task_evidence?.line && <p className="mt-1 text-xs text-muted-foreground">{row.task_evidence.line}</p>}
        </div>
        <StatusBadge variant={stateVariant(row)} size="sm" title={engineStateSentence(row.state) ?? undefined}>{stateText(row)}</StatusBadge>
      </div>
      <div className="flex flex-wrap items-center gap-4">
        <LevelTrack row={row} />
        <div className="flex min-w-[8rem] items-center justify-end gap-1.5 text-right font-mono text-xs tabular-nums" aria-label={`${row.competency_name} change`}>
          {delta === null ? <span className="text-muted-foreground">No baseline</span> : delta > 0 ? <><ArrowUpRight className="size-3.5 text-success" aria-hidden="true" /><span className="text-success">{formatDelta(delta)}</span></> : delta < 0 ? <><ArrowDownRight className="size-3.5 text-warning" aria-hidden="true" /><span className="text-warning">{formatDelta(delta)}</span></> : <span className="text-muted-foreground">No change</span>}
        </div>
      </div>
      <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
        {snapshot.currentGap !== null && <span>Current gap {formatLevel(snapshot.currentGap)}</span>}
        {snapshot.gapChange !== null && snapshot.gapChange > 0 && <span className="text-success">Gap reduced by {formatLevel(snapshot.gapChange)}</span>}
        {row.changes > 0 && <span>{row.changes} recorded {row.changes === 1 ? 'change' : 'changes'}</span>}
      </div>
    </li>
  )
}

function SummaryCard({ label, value, detail, tone = 'default', testId }: { label: string; value: string; detail: string; tone?: 'default' | 'success' | 'warning'; testId: string }) {
  return (
    <Card className="flex min-h-28 flex-col justify-between gap-2 p-4" data-testid={testId}>
      <span className="text-xs text-muted-foreground">{label}</span>
      <span className={`font-mono text-2xl font-medium tabular-nums ${tone === 'success' ? 'text-success' : tone === 'warning' ? 'text-warning' : 'text-foreground'}`}>{value}</span>
      <span className="text-xs text-muted-foreground">{detail}</span>
    </Card>
  )
}

function HistoryLine({ change }: { change: CapabilityChange }) {
  const date = formatDate(change.changed_at)
  return (
    <li className="flex gap-3 border-b border-border/60 py-3 last:border-b-0" data-testid="capability-history-line">
      <span className="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-full bg-muted text-foreground">{sourceIcon(change)}</span>
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <span className="text-sm font-medium text-foreground">{change.item_label ?? change.competency_name ?? 'Capability'}</span>
          <StatusBadge variant="default" size="sm">{sourceLabel(change)}</StatusBadge>
        </div>
        <p className="mt-1 text-xs text-muted-foreground">
          {change.competency_name && `${change.competency_name} · `}
          {change.course_title ? `${change.course_title} · ` : ''}
          {date ?? 'Date not recorded'}
        </p>
        {change.note && <p className="mt-1 text-xs text-muted-foreground">{change.note}</p>}
      </div>
      <span className="flex shrink-0 items-center gap-1 font-mono text-xs tabular-nums" aria-label="Level change">
        {change.old_rating === null ? <span className="text-muted-foreground">First</span> : <span className="text-muted-foreground">{formatLevel(change.old_rating)}</span>}
        {change.old_rating === null ? <span className="text-muted-foreground">→</span> : change.new_rating >= change.old_rating ? <ArrowUpRight className="size-3.5 text-success" aria-hidden="true" /> : <ArrowDownRight className="size-3.5 text-warning" aria-hidden="true" />}
        <span className="font-medium text-foreground">{formatLevel(change.new_rating)}</span>
      </span>
    </li>
  )
}

export function CmCapabilityProgress({ userId, competencyId, title = 'Capability report', hideWhenEmpty = false }: { userId?: number; competencyId?: number; title?: string; hideWhenEmpty?: boolean }) {
  const { user } = useAuth()
  const [data, setData] = useState<CapabilityProgress | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const load = useCallback(async () => {
    const context = getLaravelContext(user)
    if (!isLaravelContextReady(context)) { setLoading(false); return }
    setLoading(true)
    setError(null)
    try {
      const response = await capabilityProgressService.get(context, userId, competencyId)
      setData(response.data ?? null)
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Could not load this record.')
      setData(null)
    } finally { setLoading(false) }
  }, [user, userId, competencyId])

  useEffect(() => { queueMicrotask(() => { void load() }) }, [load])

  if (loading) return <div className="flex flex-col gap-3"><Skeleton className="h-28 rounded-xl" /><Skeleton className="h-56 rounded-xl" /></div>
  if (error) return <ErrorState title="Couldn’t load capability progress" description={error} retry={load} />

  const competencies = data?.competencies ?? []
  const history = data?.history ?? []
  if (competencies.length === 0) {
    if (hideWhenEmpty) return null
    return <EmptyState icon={<History className="size-8" />} title="No capability requirements yet" description={data?.is_self ? 'Your job role does not have capabilities mapped to it, so there is nothing to measure progress against yet.' : 'This person’s job role does not have capabilities mapped to it yet.'} />
  }

  const summary = capabilityReportSummary(data!)
  const score = data?.overall_score === null || data?.overall_score === undefined ? '—' : `${Number(data.overall_score).toFixed(1)}`
  const gapValue = summary.gapChange === null ? '—' : formatLevel(summary.gapChange)

  return (
    <section className="flex flex-col gap-5" data-testid="capability-report">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h3 className="text-lg font-medium text-foreground">{title}</h3>
          <p className="mt-1 max-w-2xl text-sm text-muted-foreground">{data?.is_self ? 'See where you stand now, what changed, and the evidence that supports each movement.' : 'See where this person stands now, what changed, and the evidence that supports each movement.'}</p>
        </div>
        <div className="flex items-center gap-2 text-xs text-muted-foreground"><ShieldCheck className="size-4 text-success" aria-hidden="true" /> Verified evidence is shown by source</div>
      </header>

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4" data-testid="capability-report-summary">
        <SummaryCard testId="report-score" label="Overall capability score" value={score === '—' ? 'Not measured' : `${score} / 100`} detail="Weighted role requirements" />
        <SummaryCard testId="report-met" label="Requirements met" value={`${summary.met} / ${summary.total}`} detail={summary.gaps > 0 ? `${summary.gaps} still below target` : 'No current gap'} tone={summary.gaps > 0 ? 'warning' : 'success'} />
        <SummaryCard testId="report-gap-change" label="Gap reduced" value={gapValue === '—' ? 'No baseline' : gapValue} detail={summary.gapChange === null ? 'A prior verified level is needed' : 'Level points across requirements'} tone={summary.gapChange && summary.gapChange > 0 ? 'success' : 'default'} />
        <SummaryCard testId="report-evidence" label="Verified task evidence" value={String(summary.verifiedTasks)} detail={`${summary.recordedChanges} recorded capability changes`} />
      </div>

      <Card className="p-4" data-testid="capability-report-policy">
        <div className="flex items-start gap-3"><CheckCircle2 className="mt-0.5 size-4 shrink-0 text-success" aria-hidden="true" /><div><p className="text-sm font-medium text-foreground">What counts as improvement</p><p className="mt-1 text-xs leading-5 text-muted-foreground">A course completion, certificate, plan tick, or self-rating does not raise a level by itself. A movement appears here only when the approved assessment, course quiz, or verified task rule creates valid evidence.</p></div></div>
      </Card>

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1.35fr)_minmax(18rem,0.65fr)]">
        <Card className="p-4" data-testid="capability-report-map">
          <div className="mb-4 flex flex-wrap items-end justify-between gap-2"><div><h4 className="text-sm font-medium text-foreground">Capability map</h4><p className="mt-1 text-xs text-muted-foreground">{data?.is_self ? 'The dark marker is the level your role requires. The filled bar is your current measured level.' : 'The dark marker is the level this person’s role requires. The filled bar is their current measured level.'}</p></div><span className="text-xs text-muted-foreground">1–5 scale</span></div>
          <ul>{competencies.map((row) => <CapabilityProgressRowView key={row.competency_id} row={row} />)}</ul>
        </Card>

        <Card className="p-4" data-testid="capability-report-history">
          <div className="mb-3 flex items-center justify-between gap-2"><div><h4 className="text-sm font-medium text-foreground">Evidence timeline</h4><p className="mt-1 text-xs text-muted-foreground">Previous level → new level, with the source named.</p></div><TrendingDown className="size-4 text-muted-foreground" aria-hidden="true" /></div>
          {history.length === 0 ? <p className="py-6 text-sm text-muted-foreground">No capability changes have been recorded yet.</p> : <ol className="max-h-[28rem] overflow-y-auto">{history.map((change) => <HistoryLine key={change.id} change={change} />)}</ol>}
        </Card>
      </div>

      {summary.unmeasured > 0 && <p className="text-xs text-muted-foreground">{summary.unmeasured} requirement{summary.unmeasured === 1 ? '' : 's'} has no measured level yet. It is not treated as a zero.</p>}
    </section>
  )
}
