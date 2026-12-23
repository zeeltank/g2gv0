'use client'

/**
 * Competency Relationships — Self-Evolving KG phase 2 review queue (G2G side). Candidates are
 * written by `g2g:discover-competency-relationships` (JobRole→Competency / JobRole→JobRole
 * succession links) and reviewed here before being projected into Neo4j and pushed on to
 * Enterprise Brain. Mirrors `/ai/graph-health`'s direct-to-hp_erp fetch pattern — there is no
 * EB proxy here because the candidate queue and its governance both live in hp_erp, not EB.
 *
 * A static route, so it takes precedence over `app/ai/[capability]/page.tsx`.
 */

import { useCallback, useEffect, useState } from 'react'
import { AlertTriangle, CheckCircle2, Loader2, RefreshCw, RotateCcw, ShieldAlert, ThumbsDown, ThumbsUp } from 'lucide-react'

import { useAuth } from '@/components/auth/gtg-auth'
import { describeAiError } from '@/lib/intelligence/client'
import {
  approveCompetencyRelationshipCandidate,
  describeCandidate,
  fetchCompetencyRelationshipCandidates,
  parseEvidence,
  rejectCompetencyRelationshipCandidate,
  rollbackCompetencyRelationshipCandidate,
  type CompetencyRelationshipCandidate,
  type CompetencyRelationshipStatus,
} from '@/lib/intelligence/competency-relationships'

import { CapabilityShell } from '../_components/CapabilityShell'

const STATUS_TABS: { label: string; value: CompetencyRelationshipStatus | '' }[] = [
  { label: 'Pending', value: 'PENDING_APPROVAL' },
  { label: 'Approved', value: 'APPROVED' },
  { label: 'Rejected', value: 'REJECTED' },
  { label: 'All', value: '' },
]

export default function CompetencyRelationshipsPage() {
  return (
    <CapabilityShell slug="knowledge-graph">
      <CompetencyRelationshipsConsole />
    </CapabilityShell>
  )
}

function confidenceTone(confidence: number): string {
  if (confidence >= 0.75) return 'text-emerald-600 dark:text-emerald-400'
  if (confidence >= 0.5) return 'text-sky-600 dark:text-sky-400'
  return 'text-amber-600 dark:text-amber-400'
}

function CompetencyRelationshipsConsole() {
  const { user } = useAuth()
  const isAdmin = user?.role === 'administrator'

  const [status, setStatus] = useState<CompetencyRelationshipStatus | ''>('PENDING_APPROVAL')
  const [candidates, setCandidates] = useState<CompetencyRelationshipCandidate[] | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [actingId, setActingId] = useState<number | null>(null)
  const [reloadToken, setReloadToken] = useState(0)

  useEffect(() => {
    let cancelled = false
    setLoading(true)
    setError('')

    fetchCompetencyRelationshipCandidates(status || undefined)
      .then((data) => {
        if (!cancelled) setCandidates(Array.isArray(data?.candidates) ? data.candidates : [])
      })
      .catch((cause: unknown) => {
        if (!cancelled) setError(describeAiError(cause, 'Could not load the competency relationship queue.'))
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })

    return () => {
      cancelled = true
    }
  }, [status, reloadToken])

  const reload = useCallback(() => setReloadToken((t) => t + 1), [])

  const act = async (
    candidate: CompetencyRelationshipCandidate,
    action: (id: number) => Promise<unknown>,
    confirmMessage?: string,
  ) => {
    if (confirmMessage && !window.confirm(confirmMessage)) return

    setActingId(candidate.id)
    setError('')
    try {
      await action(candidate.id)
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
          <h2 className="text-base font-semibold text-foreground">Competency Relationships</h2>
          <p className="mt-1 max-w-2xl text-sm text-muted-foreground">
            AI-discovered job role ↔ competency candidates, pending human review before they are
            projected into the graph and shared with Enterprise Brain.
          </p>
        </div>
        <button
          type="button"
          onClick={reload}
          className="inline-flex items-center gap-1.5 rounded-md border border-border bg-card px-3 py-1.5 text-xs font-medium text-foreground hover:bg-muted"
        >
          <RefreshCw className={`size-3.5 ${loading ? 'animate-spin' : ''}`} />
          Refresh
        </button>
      </header>

      <div className="mt-4 flex gap-1.5">
        {STATUS_TABS.map((tab) => (
          <button
            key={tab.value || 'all'}
            type="button"
            onClick={() => setStatus(tab.value)}
            className={`rounded-md px-2.5 py-1 text-xs font-medium ${
              status === tab.value
                ? 'bg-foreground text-background'
                : 'border border-border bg-card text-foreground hover:bg-muted'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {error && (
        <p className="mt-4 flex items-start gap-2 rounded-md border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive">
          <AlertTriangle className="mt-0.5 size-4 shrink-0" />
          {error}
        </p>
      )}

      {!isAdmin && (
        <p className="mt-4 flex items-start gap-2 rounded-md border border-amber-500/30 bg-amber-500/5 px-3 py-2 text-xs text-amber-700 dark:text-amber-400">
          <ShieldAlert className="mt-0.5 size-3.5 shrink-0" />
          Approving, rejecting or rolling back a candidate is limited to administrators.
        </p>
      )}

      {loading && !candidates && (
        <p className="mt-6 flex items-center justify-center gap-2 rounded-lg border border-border bg-card px-4 py-10 text-sm text-muted-foreground">
          <Loader2 className="size-4 animate-spin" />
          Loading…
        </p>
      )}

      {!loading && candidates && (
        <section className="mt-5 rounded-lg border border-border bg-card">
          <header className="flex items-center justify-between border-b border-border px-4 py-3">
            <h3 className="text-sm font-semibold text-foreground">Candidates</h3>
            <span className="text-xs text-muted-foreground">{candidates.length}</span>
          </header>

          {candidates.length === 0 ? (
            <p className="px-4 py-6 text-center text-sm text-muted-foreground">
              Nothing in this bucket — run <code>g2g:discover-competency-relationships</code> to
              look for new candidates.
            </p>
          ) : (
            <ul className="divide-y divide-border">
              {candidates.map((candidate) => {
                const confidence = Number(candidate.confidence ?? 0)
                const evidence = parseEvidence(candidate.evidence)

                return (
                  <li key={candidate.id} className="flex flex-wrap items-start justify-between gap-3 px-4 py-3">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium text-foreground">
                        {candidate.source_label} #{candidate.source_uid} —{' '}
                        <span className="text-muted-foreground">{candidate.relationship_type}</span> →{' '}
                        {candidate.target_label} #{candidate.target_uid}
                      </p>
                      <p className="mt-0.5 text-[11px] text-muted-foreground">
                        {candidate.status}
                        {Number.isFinite(confidence) && confidence > 0 && (
                          <>
                            {' · '}
                            <span className={confidenceTone(confidence)}>{Math.round(confidence * 100)}% confidence</span>
                          </>
                        )}
                        {candidate.discovery_method && <> · {candidate.discovery_method}</>}
                      </p>
                      <p className="mt-1 text-xs text-muted-foreground">{describeCandidate(candidate)}</p>
                      {Object.keys(evidence).length > 0 && (
                        <p className="mt-1 truncate text-[11px] text-muted-foreground/80" title={JSON.stringify(evidence)}>
                          {JSON.stringify(evidence)}
                        </p>
                      )}
                    </div>

                    {isAdmin && (
                      <div className="flex shrink-0 gap-1.5">
                        {candidate.status === 'PENDING_APPROVAL' && (
                          <>
                            <ActionButton
                              label="Approve"
                              icon={<ThumbsUp className="size-3.5" />}
                              tone="approve"
                              busy={actingId === candidate.id}
                              onClick={() => act(candidate, approveCompetencyRelationshipCandidate)}
                            />
                            <ActionButton
                              label="Reject"
                              icon={<ThumbsDown className="size-3.5" />}
                              tone="reject"
                              busy={actingId === candidate.id}
                              onClick={() => act(candidate, rejectCompetencyRelationshipCandidate)}
                            />
                          </>
                        )}
                        {candidate.status === 'APPROVED' && (
                          <ActionButton
                            label="Rollback"
                            icon={<RotateCcw className="size-3.5" />}
                            tone="reject"
                            busy={actingId === candidate.id}
                            onClick={() =>
                              act(
                                candidate,
                                rollbackCompetencyRelationshipCandidate,
                                'Roll back this approved relationship? This retracts it from the graph.',
                              )
                            }
                          />
                        )}
                        {candidate.status === 'REJECTED' && (
                          <span className="inline-flex items-center gap-1 text-[11px] text-muted-foreground">
                            <CheckCircle2 className="size-3.5" /> Reviewed
                          </span>
                        )}
                      </div>
                    )}
                  </li>
                )
              })}
            </ul>
          )}
        </section>
      )}
    </div>
  )
}

function ActionButton({
  label,
  icon,
  tone,
  busy,
  onClick,
}: {
  label: string
  icon: React.ReactNode
  tone: 'approve' | 'reject'
  busy: boolean
  onClick: () => void
}) {
  const toneClass =
    tone === 'approve'
      ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 hover:bg-emerald-500/20'
      : 'border-destructive/30 bg-destructive/5 text-destructive hover:bg-destructive/10'

  return (
    <button
      type="button"
      disabled={busy}
      onClick={onClick}
      className={`inline-flex items-center gap-1 rounded-md border px-2.5 py-1 text-xs font-medium disabled:opacity-60 ${toneClass}`}
    >
      {busy ? <Loader2 className="size-3.5 animate-spin" /> : icon}
      {label}
    </button>
  )
}
