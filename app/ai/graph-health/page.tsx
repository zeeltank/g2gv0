'use client'

/**
 * Graph Health — KG Health Monitoring (Epic 6, "Shared Graph Intelligence"). G2G's own tab
 * alongside Enrichment Review under the Knowledge Graph capability. The backend (`hp_erp`, a
 * parallel effort) is adding `/ai/knowledge-graph/health/*` under the same prefix the
 * Centralized Explorer already calls; see `lib/intelligence/graph-health.ts`.
 *
 * Built defensively for a backend that is not fully live yet: the migration on hp_erp's side
 * is blocked right now by an unrelated DB incident, so `neo4j_available: false` and an empty
 * proposals list are the EXPECTED answer today. That is shown as an honest "unavailable"
 * state rather than a blank page or a crash — this file is not the bug if it stays quiet.
 *
 * A static route, so it takes precedence over `app/ai/[capability]/page.tsx`, following the
 * same shape as `/ai/context-graph` and `/ai/graph-quarantine`.
 */

import { useCallback, useEffect, useState } from 'react'
import { AlertTriangle, CheckCircle2, Loader2, RefreshCw, ShieldAlert, WifiOff } from 'lucide-react'

import { useAuth } from '@/components/auth/gtg-auth'
import { describeAiError } from '@/lib/intelligence/client'
import {
  applyGraphHealthProposal,
  approveGraphHealthProposal,
  fetchGraphHealthDashboard,
  rejectGraphHealthProposal,
  rollbackGraphHealthProposal,
  submitGraphHealthProposals,
  type GraphHealthDashboard,
  type GraphHealthProposal,
} from '@/lib/intelligence/graph-health'

import { CapabilityShell } from '../_components/CapabilityShell'

export default function GraphHealthPage() {
  return (
    <CapabilityShell slug="knowledge-graph">
      <GraphHealthConsole />
    </CapabilityShell>
  )
}

function gradeTone(grade: string | null): string {
  if (!grade) return 'text-muted-foreground'
  const letter = grade.trim().charAt(0).toUpperCase()
  if (letter === 'A') return 'text-emerald-600 dark:text-emerald-400'
  if (letter === 'B') return 'text-sky-600 dark:text-sky-400'
  if (letter === 'C') return 'text-amber-600 dark:text-amber-400'
  return 'text-destructive'
}

function GraphHealthConsole() {
  const { user } = useAuth()
  const isAdmin = user?.role === 'administrator'

  const [dashboard, setDashboard] = useState<GraphHealthDashboard | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [scanning, setScanning] = useState(false)
  const [actingId, setActingId] = useState<string | number | null>(null)
  const [reloadToken, setReloadToken] = useState(0)

  useEffect(() => {
    let cancelled = false

    fetchGraphHealthDashboard()
      .then((data) => {
        if (!cancelled) setDashboard(data)
      })
      .catch((cause: unknown) => {
        if (!cancelled) setError(describeAiError(cause, 'Could not load the graph health dashboard.'))
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })

    return () => {
      cancelled = true
    }
  }, [reloadToken])

  // "loading"/"error" reset HERE, in the handler that triggers the refetch — not
  // synchronously inside the effect above on every run (see react-hooks/set-state-in-effect).
  // The initial mount still shows the spinner because `loading` already starts `true`.
  const reload = useCallback(() => {
    setLoading(true)
    setError('')
    setReloadToken((t) => t + 1)
  }, [])

  const runScan = async () => {
    setScanning(true)
    setError('')
    try {
      await submitGraphHealthProposals()
      reload()
    } catch (cause) {
      setError(describeAiError(cause, 'Could not start a new scan.'))
    } finally {
      setScanning(false)
    }
  }

  const act = async (proposal: GraphHealthProposal, action: (id: string | number) => Promise<GraphHealthProposal>) => {
    setActingId(proposal.id)
    setError('')
    try {
      await action(proposal.id)
      reload()
    } catch (cause) {
      setError(describeAiError(cause, 'That action could not be completed.'))
    } finally {
      setActingId(null)
    }
  }

  return (
    <div className="mt-8">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-base font-semibold text-foreground">Graph Health</h2>
          <p className="mt-1 max-w-2xl text-sm text-muted-foreground">
            Overall quality score per product, the last scan&apos;s status, and the proposals it
            raised to fix what it found.
          </p>
        </div>
        <div className="flex items-center gap-2">
          {isAdmin && (
            <button
              type="button"
              onClick={runScan}
              disabled={scanning || dashboard?.neo4j_available === false}
              className="inline-flex items-center gap-1.5 rounded-md border border-border bg-card px-3 py-1.5 text-xs font-medium text-foreground hover:bg-muted disabled:opacity-60"
            >
              {scanning && <Loader2 className="size-3.5 animate-spin" />}
              Run scan
            </button>
          )}
          <button
            type="button"
            onClick={reload}
            className="inline-flex items-center gap-1.5 rounded-md border border-border bg-card px-3 py-1.5 text-xs font-medium text-foreground hover:bg-muted"
          >
            <RefreshCw className={`size-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
        </div>
      </header>

      {error && (
        <p className="mt-4 flex items-start gap-2 rounded-md border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive">
          <AlertTriangle className="mt-0.5 size-4 shrink-0" />
          {error}
        </p>
      )}

      {loading && !dashboard && (
        <p className="mt-6 flex items-center justify-center gap-2 rounded-lg border border-border bg-card px-4 py-10 text-sm text-muted-foreground">
          <Loader2 className="size-4 animate-spin" />
          Loading…
        </p>
      )}

      {!loading && dashboard && !dashboard.neo4j_available && (
        <p className="mt-6 flex items-start gap-2 rounded-lg border border-amber-500/30 bg-amber-500/5 px-4 py-3 text-sm text-amber-700 dark:text-amber-400">
          <WifiOff className="mt-0.5 size-4 shrink-0" />
          The knowledge graph is unavailable right now, so health cannot be scored. This is
          expected while the backend&apos;s graph connection is down — scores and proposals will
          appear here once it is back.
        </p>
      )}

      {!loading && dashboard && (
        <>
          <section className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-lg border border-border bg-card p-4">
              <p className="text-[11px] font-medium tracking-wider text-muted-foreground uppercase">Overall</p>
              <p className={`mt-1 text-2xl font-semibold ${gradeTone(dashboard.overall_grade)}`}>
                {dashboard.overall_grade ?? '—'}
              </p>
              <p className="mt-1 text-xs text-muted-foreground">
                {dashboard.overall_score !== null ? `${dashboard.overall_score}/100` : 'No score yet'}
              </p>
            </div>
            {dashboard.products.map((product) => (
              <div key={product.product} className="rounded-lg border border-border bg-card p-4">
                <p className="truncate text-[11px] font-medium tracking-wider text-muted-foreground uppercase">
                  {product.product}
                </p>
                <p className={`mt-1 text-2xl font-semibold ${gradeTone(product.grade)}`}>{product.grade ?? '—'}</p>
                <p className="mt-1 text-xs text-muted-foreground">
                  {product.quality_score !== null ? `${product.quality_score}/100` : 'No score yet'}
                </p>
              </div>
            ))}
          </section>

          <section className="mt-5 flex items-center gap-2 text-xs text-muted-foreground">
            {dashboard.scan_status === 'completed' ? (
              <CheckCircle2 className="size-3.5 text-emerald-600 dark:text-emerald-400" />
            ) : (
              <AlertTriangle className="size-3.5" />
            )}
            Scan: <span className="capitalize">{dashboard.scan_status}</span>
            {dashboard.last_scanned_at && <span>· last run {dashboard.last_scanned_at}</span>}
          </section>

          <section className="mt-5 rounded-lg border border-border bg-card">
            <header className="flex items-center justify-between border-b border-border px-4 py-3">
              <h3 className="text-sm font-semibold text-foreground">Proposals</h3>
              <span className="text-xs text-muted-foreground">{dashboard.proposals.length}</span>
            </header>

            {!isAdmin && (
              <p className="flex items-start gap-2 px-4 py-3 text-xs text-amber-700 dark:text-amber-400">
                <ShieldAlert className="mt-0.5 size-3.5 shrink-0" />
                Approving, rejecting, applying or rolling back a proposal is limited to
                administrators.
              </p>
            )}

            {dashboard.proposals.length === 0 ? (
              <p className="px-4 py-6 text-center text-sm text-muted-foreground">
                No proposals yet — run a scan to look for fixable issues.
              </p>
            ) : (
              <ul className="divide-y divide-border">
                {dashboard.proposals.map((proposal) => (
                  <li key={String(proposal.id)} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium text-foreground">
                        {proposal.title || `Proposal #${proposal.id}`}
                      </p>
                      <p className="mt-0.5 text-[11px] text-muted-foreground">
                        {[proposal.product, proposal.status].filter(Boolean).join(' · ') || '—'}
                      </p>
                      {proposal.description && (
                        <p className="mt-1 text-xs text-muted-foreground">{proposal.description}</p>
                      )}
                    </div>

                    {isAdmin && (
                      <div className="flex shrink-0 gap-1.5">
                        <ProposalButton
                          label="Approve"
                          busy={actingId === proposal.id}
                          onClick={() => act(proposal, approveGraphHealthProposal)}
                        />
                        <ProposalButton
                          label="Reject"
                          busy={actingId === proposal.id}
                          onClick={() => act(proposal, rejectGraphHealthProposal)}
                        />
                        <ProposalButton
                          label="Apply"
                          busy={actingId === proposal.id}
                          onClick={() => act(proposal, applyGraphHealthProposal)}
                        />
                        <ProposalButton
                          label="Rollback"
                          busy={actingId === proposal.id}
                          onClick={() => act(proposal, rollbackGraphHealthProposal)}
                        />
                      </div>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </section>
        </>
      )}
    </div>
  )
}

function ProposalButton({ label, busy, onClick }: { label: string; busy: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      disabled={busy}
      onClick={onClick}
      className="rounded-md border border-border bg-background px-2.5 py-1 text-xs font-medium text-foreground hover:bg-muted disabled:opacity-60"
    >
      {label}
    </button>
  )
}
