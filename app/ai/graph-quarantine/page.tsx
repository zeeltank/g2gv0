'use client'

/**
 * Enrichment Review — the human checkpoint on hpbrain_backend's Enrichment Engine quarantine
 * queue (Epic 4, "Shared Graph Intelligence"). Every candidate entity the engine extracted
 * from a connector, a document or system activity, and could not merge with confidence,
 * lands here; an administrator of this organisation either approves it onto a real graph
 * entity or rejects it.
 *
 * This page never calls hpbrain_backend directly. It calls the Next.js Route Handlers under
 * `app/api/graph-quarantine/[tenantId]/**`, which verify the signed-in caller themselves and
 * mint a short-lived service JWT for the one downstream call — see `lib/brain/admin-auth.ts`
 * and `lib/brain/cross-product-jwt.ts`. Keeping that secret server-side is the whole reason
 * this page exists rather than calling `lib/brain/graphEnrichmentClient.ts` straight from here.
 *
 * A static route, so it takes precedence over `app/ai/[capability]/page.tsx`, same as
 * `/ai/context-graph` and `/ai/knowledge-graph` — this follows that page's own shape.
 */

import { Fragment, useCallback, useEffect, useState } from 'react'
import { AlertTriangle, Loader2, RefreshCw, ShieldAlert, ThumbsDown, ThumbsUp } from 'lucide-react'

import { useAuth } from '@/components/auth/gtg-auth'
import { getLaravelContext, isLaravelContextReady, type LaravelContext } from '@/lib/laravel-context'
import { graphQuarantineService, type QuarantineItem } from '@/services/brain/graph-quarantine'

import { CapabilityShell } from '../_components/CapabilityShell'

export default function GraphQuarantinePage() {
  return (
    <CapabilityShell slug="knowledge-graph">
      <QuarantineReviewConsole />
    </CapabilityShell>
  )
}

/**
 * `source_type`/`source_name` are not top-level fields on a quarantine item — they live
 * nested under `item.provenance` (see hpbrain_backend's ProvenanceRecord::toArray()). This
 * reads that object defensively, the same spirit as the rest of this file's field access.
 */
function provenanceOf(item: QuarantineItem): Record<string, unknown> {
  const provenance = item.provenance
  return provenance && typeof provenance === 'object' ? (provenance as Record<string, unknown>) : {}
}

/** What the engine extracted is whatever real fields the connector/document gave it — there is no fixed per-source shape, so these are read defensively, same spirit as `GraphNode.attributes` elsewhere in this app. */
function quarantineLabel(item: QuarantineItem): string {
  const name = provenanceOf(item).source_name ?? item.candidate_label ?? item.entity_name ?? item.title
  return typeof name === 'string' && name.trim() ? name : `Quarantined entry #${item.id}`
}

function quarantineSubtitle(item: QuarantineItem): string {
  return [provenanceOf(item).source_type, item.status]
    .filter((value): value is string => typeof value === 'string' && value.length > 0)
    .join(' · ')
}

function QuarantineReviewConsole() {
  const { user } = useAuth()
  const context = getLaravelContext(user)
  const ready = isLaravelContextReady(context)
  const isAdmin = user?.role === 'administrator'

  const [items, setItems] = useState<QuarantineItem[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [openId, setOpenId] = useState<string | null>(null)
  const [reloadToken, setReloadToken] = useState(0)

  useEffect(() => {
    // A caller who is not ready yet (session still resolving, or signed out) has nothing to
    // fetch; the JSX below reads `ready` directly for that case rather than this effect
    // flipping `loading`/`error` synchronously, which is what the `loading` flag is for:
    // whether a fetch for THIS ready caller is in flight.
    if (!ready) return

    let cancelled = false

    graphQuarantineService
      .list(context, context.subInstituteId)
      .then((data) => {
        if (cancelled) return
        setItems(Array.isArray(data) ? data : [])
        setLoading(false)
      })
      .catch((cause: unknown) => {
        if (cancelled) return
        setError(cause instanceof Error ? cause.message : 'Could not load the quarantine queue.')
        setLoading(false)
      })

    return () => {
      cancelled = true
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, context.subInstituteId, context.token, reloadToken])

  // The "loading" and "error" resets happen HERE, in the click handler that causes the
  // refetch — not inside the effect above — so the effect itself never calls a setter
  // synchronously on every run (see react-hooks/set-state-in-effect).
  const reload = useCallback(() => {
    setLoading(true)
    setError('')
    setReloadToken((t) => t + 1)
  }, [])

  const onDecided = useCallback((id: string) => {
    setItems((prev) => prev.filter((item) => String(item.id) !== id))
    setOpenId(null)
  }, [])

  return (
    <div className="mt-8">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-base font-semibold text-foreground">Enrichment Review</h2>
          <p className="mt-1 max-w-2xl text-sm text-muted-foreground">
            Entities the Enrichment Engine extracted from a connector, a document or system
            activity, held back for a human decision before they join the graph.
          </p>
        </div>
        <div className="flex items-center gap-3">
          <p className="text-xs text-muted-foreground">{items.length} pending</p>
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

      {ready && !isAdmin && (
        <p className="mt-4 flex items-start gap-2 rounded-md border border-amber-500/30 bg-amber-500/5 px-3 py-2 text-sm text-amber-700 dark:text-amber-400">
          <ShieldAlert className="mt-0.5 size-4 shrink-0" />
          Approving or rejecting an entry is limited to administrators of this organisation. You
          can still see what is waiting below.
        </p>
      )}

      {error && (
        <p className="mt-4 flex items-start gap-2 rounded-md border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive">
          <AlertTriangle className="mt-0.5 size-4 shrink-0" />
          {error}
        </p>
      )}

      <div className="mt-4 grid gap-5 lg:grid-cols-[minmax(0,22rem)_minmax(0,1fr)]">
        <ul className="divide-y divide-border rounded-lg border border-border bg-card">
          {!ready && (
            <li className="px-4 py-6 text-center text-sm text-muted-foreground">
              Sign in to review the quarantine queue.
            </li>
          )}
          {ready && loading && items.length === 0 && (
            <li className="px-4 py-6 text-center text-sm text-muted-foreground">
              <Loader2 className="mx-auto size-4 animate-spin" />
            </li>
          )}
          {ready && !loading && !error && items.length === 0 && (
            <li className="px-4 py-6 text-center text-sm text-muted-foreground">Nothing is waiting for review.</li>
          )}
          {items.map((item) => (
            <li key={String(item.id)}>
              <button
                type="button"
                onClick={() => setOpenId(String(item.id))}
                className={`flex w-full items-start gap-2 px-4 py-3 text-left transition-colors hover:bg-muted ${
                  openId === String(item.id) ? 'bg-muted' : ''
                }`}
              >
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium text-foreground">{quarantineLabel(item)}</p>
                  <p className="mt-1 text-[11px] text-muted-foreground capitalize">
                    {quarantineSubtitle(item) || '—'}
                  </p>
                </div>
              </button>
            </li>
          ))}
        </ul>

        <div className="min-w-0">
          {!ready ? (
            <p className="rounded-lg border border-dashed border-border bg-muted/40 px-4 py-10 text-center text-sm text-muted-foreground">
              Sign in to review the quarantine queue.
            </p>
          ) : openId === null ? (
            <p className="rounded-lg border border-dashed border-border bg-muted/40 px-4 py-10 text-center text-sm text-muted-foreground">
              Select an entry to see what the engine extracted.
            </p>
          ) : (
            <QuarantineDetailPanel
              key={openId}
              id={openId}
              tenantId={context.subInstituteId}
              context={context}
              canDecide={isAdmin}
              onDecided={() => onDecided(openId)}
            />
          )}
        </div>
      </div>
    </div>
  )
}

function QuarantineDetailPanel({
  id,
  tenantId,
  context,
  canDecide,
  onDecided,
}: {
  id: string
  tenantId: string
  context: LaravelContext
  canDecide: boolean
  onDecided: () => void
}) {
  const [item, setItem] = useState<QuarantineItem | null>(null)
  const [error, setError] = useState('')
  const [deciding, setDeciding] = useState(false)
  const [targetEntityId, setTargetEntityId] = useState('')
  const [notes, setNotes] = useState('')

  useEffect(() => {
    let cancelled = false

    graphQuarantineService
      .get(context, tenantId, id)
      .then((data) => {
        if (!cancelled) setItem(data)
      })
      .catch((cause: unknown) => {
        if (!cancelled) setError(cause instanceof Error ? cause.message : 'Could not load this entry.')
      })

    return () => {
      cancelled = true
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, tenantId])

  const approve = async () => {
    if (!targetEntityId.trim()) {
      setError('Enter the entity this should merge into before approving.')
      return
    }
    setDeciding(true)
    setError('')
    try {
      await graphQuarantineService.approve(context, tenantId, id, targetEntityId.trim(), notes.trim() || undefined)
      onDecided()
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not approve this entry.')
    } finally {
      setDeciding(false)
    }
  }

  const reject = async () => {
    setDeciding(true)
    setError('')
    try {
      await graphQuarantineService.reject(context, tenantId, id, notes.trim() || undefined)
      onDecided()
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not reject this entry.')
    } finally {
      setDeciding(false)
    }
  }

  if (error && !item) {
    return (
      <p className="flex items-start gap-2 rounded-lg border border-destructive/30 bg-destructive/5 px-4 py-3 text-sm text-destructive">
        <AlertTriangle className="mt-0.5 size-4 shrink-0" />
        {error}
      </p>
    )
  }

  if (!item) {
    return (
      <p className="flex items-center gap-2 rounded-lg border border-border bg-card px-4 py-6 text-sm text-muted-foreground">
        <Loader2 className="size-4 animate-spin" />
        Loading…
      </p>
    )
  }

  const known = new Set(['id', 'source_name', 'candidate_label', 'entity_name', 'title', 'source_type', 'status'])
  const rest = Object.entries(item).filter(([key, value]) => !known.has(key) && value !== null && value !== undefined)

  return (
    <div className="space-y-4">
      <section className="rounded-lg border border-border bg-card p-4">
        <h3 className="text-base font-semibold text-card-foreground">{quarantineLabel(item)}</h3>
        <p className="mt-1 text-[11px] text-muted-foreground">{quarantineSubtitle(item) || `Entry #${item.id}`}</p>

        {rest.length > 0 && (
          <dl className="mt-3 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-sm">
            {rest.map(([key, value]) => (
              <Fragment key={key}>
                <dt className="text-[11px] font-medium text-muted-foreground uppercase">{key}</dt>
                <dd className="truncate text-foreground">
                  {typeof value === 'object' ? JSON.stringify(value) : String(value)}
                </dd>
              </Fragment>
            ))}
          </dl>
        )}
      </section>

      {canDecide && (
        <section className="rounded-lg border border-border bg-card p-4">
          <h4 className="text-xs font-semibold tracking-wider text-muted-foreground uppercase">Decision</h4>

          <label className="mt-3 block text-xs font-medium text-muted-foreground">
            Merge into entity id (required to approve)
            <input
              type="text"
              value={targetEntityId}
              onChange={(event) => setTargetEntityId(event.target.value)}
              placeholder="e.g. a real entity id in the graph"
              className="mt-1 w-full rounded-md border border-border bg-background px-3 py-1.5 text-sm text-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring"
            />
          </label>

          <label className="mt-3 block text-xs font-medium text-muted-foreground">
            Notes (optional)
            <textarea
              value={notes}
              onChange={(event) => setNotes(event.target.value)}
              rows={2}
              className="mt-1 w-full rounded-md border border-border bg-background px-3 py-1.5 text-sm text-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring"
            />
          </label>

          <div className="mt-4 flex gap-2">
            <button
              type="button"
              disabled={deciding}
              onClick={approve}
              className="inline-flex items-center gap-1.5 rounded-md border border-emerald-500/30 bg-emerald-500/10 px-3 py-1.5 text-xs font-medium text-emerald-700 hover:bg-emerald-500/20 disabled:opacity-60 dark:text-emerald-400"
            >
              <ThumbsUp className="size-3.5" /> Approve
            </button>
            <button
              type="button"
              disabled={deciding}
              onClick={reject}
              className="inline-flex items-center gap-1.5 rounded-md border border-destructive/30 bg-destructive/5 px-3 py-1.5 text-xs font-medium text-destructive hover:bg-destructive/10 disabled:opacity-60"
            >
              <ThumbsDown className="size-3.5" /> Reject
            </button>
          </div>

          {error && (
            <p className="mt-3 flex items-start gap-2 text-sm text-destructive">
              <AlertTriangle className="mt-0.5 size-4 shrink-0" />
              {error}
            </p>
          )}
        </section>
      )}
    </div>
  )
}
