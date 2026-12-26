'use client'

import type { ReactNode } from 'react'
import { useCallback, useEffect, useRef, useState } from 'react'
import { AlertCircle, CheckCircle2, Circle, Loader2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { cn } from '@/lib/utils'
import type { LaravelContext } from '@/lib/laravel-context'
import {
  collisionSentence,
  componentInfo,
  doneText,
  failedStep,
  failureMessage,
  failureSentence,
  formatCount,
  initialSteps,
  isBlocked,
  markAdding,
  markWaiting,
  nextWaitingIndex,
  resultFor,
  stepFromResult,
  summarise,
  toggleComponent,
  type PackStep,
} from '@/lib/platform/industry-pack'
import {
  platformOrganizationsService,
  type PackCollision,
  type PackComponentKey,
} from '@/services/platform/organizations'

/**
 * THE INDUSTRY PACK CHECKLIST AND ITS PROGRESS LIST: one set of parts for both screens (26 Dec 2026).
 *
 * The create form (before and after the organisation exists) and the roster's "Industry pack" dialog show the same things: the components a pack offers
 * with a tick each, and, once they are applied, one row per component saying waiting, adding, added or could not be added. The rules (order, what needs
 * what, the sentences) are in lib/platform/industry-pack.ts; this file draws them and runs the requests.
 *
 * ── ONE REQUEST PER COMPONENT ───────────────────────────────────────────────
 *
 * The server applies each component in its own transaction, so the screen sends one component at a time in dependency order. The run stops at the first
 * component that fails: what came before it is kept, what needs it is not attempted, and "Try again" on the failed row continues with the rest. A run is
 * abandoned (not cancelled on the server) when the screen goes away or is reset; the roster dialog is how a half-finished pack is picked up later.
 */

// ── The checklist ──────────────────────────────────────────────────────────

export type PackChecklistRow = {
  key: PackComponentKey
  /** The count, or the preview text, beside the label. */
  detail: string
  /** Notes and collisions of a preview row. */
  extra?: ReactNode
  /** Cannot be ticked whatever the dependencies say, because it would add nothing. */
  fixed?: boolean
}

export function IndustryPackChecklist({
  label,
  rows,
  ticked,
  held = [],
  onChange,
  disabled,
}: {
  label: string
  rows: readonly PackChecklistRow[]
  ticked: readonly PackComponentKey[]
  /** Components that need nothing more, so what depends on them may be ticked without them. */
  held?: readonly PackComponentKey[]
  onChange: (next: PackComponentKey[]) => void
  disabled?: boolean
}) {
  return (
    <div role="group" aria-label={label} className="flex flex-col divide-y divide-border/60 rounded-lg border border-border">
      {rows.map((row) => {
        const info = componentInfo(row.key)
        const waitsOnTick = !row.fixed && isBlocked(row.key, ticked, held)
        const need = info.needs ? componentInfo(info.needs) : null

        return (
          <div key={row.key} className="px-3 py-2.5">
            <label className={cn('flex items-start gap-3', (row.fixed || waitsOnTick || disabled) && 'cursor-not-allowed')}>
              <span className="mt-0.5">
                <Checkbox
                  size="sm"
                  checked={ticked.includes(row.key)}
                  disabled={disabled || row.fixed || waitsOnTick}
                  onCheckedChange={(on) => onChange(toggleComponent(ticked, row.key, on, held))}
                />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-medium text-foreground">{info.label}</span>
                {waitsOnTick && need && <span className="block text-xs text-muted-foreground">Tick {need.short} first.</span>}
              </span>
              <span className="shrink-0 text-xs tabular-nums text-muted-foreground">{row.detail}</span>
            </label>
            {row.extra}
          </div>
        )
      })}
    </div>
  )
}

// ── What the server said about names that already existed ──────────────────

export function PackCollisionNote({ total, collisions }: { total: number; collisions: readonly PackCollision[] }) {
  if (total <= 0) return null

  const hidden = total - collisions.length

  return (
    <details className="mt-1.5 text-xs text-muted-foreground">
      <summary className="cursor-pointer select-none">{collisionSentence(total)}</summary>
      <ul className="mt-1 flex flex-col gap-0.5 pl-4">
        {collisions.map((collision, index) => (
          <li key={`${collision.name}-${index}`} className="list-disc">
            <span className="text-foreground">{collision.name}</span>
            {collision.reason ? `: ${collision.reason}` : ''}
          </li>
        ))}
        {hidden > 0 && <li className="list-none">and {formatCount(hidden)} more</li>}
      </ul>
    </details>
  )
}

// ── The progress list ──────────────────────────────────────────────────────

function StepIcon({ status }: { status: PackStep['status'] }) {
  if (status === 'adding') return <Loader2 className="size-4 animate-spin text-primary" aria-hidden="true" />
  if (status === 'done') return <CheckCircle2 className="size-4 text-success" aria-hidden="true" />
  if (status === 'failed') return <AlertCircle className="size-4 text-destructive" aria-hidden="true" />
  return <Circle className="size-4 text-muted-foreground/60" aria-hidden="true" />
}

export function IndustryPackProgress({
  steps,
  running,
  onRetry,
}: {
  steps: readonly PackStep[]
  running: boolean
  onRetry: (key: PackComponentKey) => void
}) {
  const summary = summarise(steps)
  const halted = !running && summary.failed > 0
  const line = running
    ? 'Adding starter content. Keep this page open until it finishes.'
    : summary.failed === 0 && summary.total > 0 && summary.done === summary.total
      ? 'All of it has been added.'
      : ''

  return (
    <div className="flex flex-col gap-2">
      <ul aria-label="Starter content progress" aria-live="polite" className="flex flex-col divide-y divide-border/60 rounded-lg border border-border">
        {steps.map((step) => {
          const info = componentInfo(step.key)
          const text =
            step.status === 'adding'
              ? 'Adding'
              : step.status === 'done'
                ? doneText(step)
                : step.status === 'failed'
                  ? 'Not added'
                  : halted
                    ? 'Starts after the part above is added'
                    : 'Waiting'

          return (
            <li key={step.key} className="flex items-start gap-3 px-3 py-2.5">
              <span className="mt-0.5">
                <StepIcon status={step.status} />
              </span>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5">
                  <p className="text-sm font-medium text-foreground">{info.label}</p>
                  <p className={cn('text-xs tabular-nums', step.status === 'failed' ? 'text-destructive' : 'text-muted-foreground')}>{text}</p>
                </div>

                {step.status === 'failed' && (
                  <>
                    <p className="mt-1 text-xs text-destructive">{failureSentence(step)}</p>
                    <Button type="button" size="xs" variant="outline" className="mt-2" disabled={running} onClick={() => onRetry(step.key)}>
                      Try again
                    </Button>
                  </>
                )}

                {step.status === 'done' && (
                  <>
                    {step.notes.map((note, index) => (
                      <p key={index} className="mt-1 text-xs text-muted-foreground">
                        {note}
                      </p>
                    ))}
                    <PackCollisionNote total={step.collisionsTotal} collisions={step.collisions} />
                  </>
                )}
              </div>
            </li>
          )
        })}
      </ul>
      {line && <p className="text-xs text-muted-foreground">{line}</p>}
    </div>
  )
}

// ── Running it ─────────────────────────────────────────────────────────────

type RunTarget = { context: LaravelContext; tenantId: number; industry: string }

/**
 * Applies components one request at a time and keeps a step per component.
 *
 * `start` replaces whatever was there. `retry` re-sends a failed component and goes on with the ones after it. `reset` forgets everything and abandons a
 * run still in flight (its answer is ignored; the server finishes what it began). The steps are mirrored in a ref so the loop reads the latest list
 * without waiting for a render.
 */
export function useIndustryPackRun() {
  const [steps, setSteps] = useState<PackStep[]>([])
  const [running, setRunning] = useState(false)
  const stepsRef = useRef<PackStep[]>([])
  const targetRef = useRef<RunTarget | null>(null)
  const runningRef = useRef(false)
  const generation = useRef(0)

  // Leaving the screen abandons a run in flight: no state is set once it is gone.
  useEffect(() => {
    const counter = generation
    return () => {
      counter.current += 1
    }
  }, [])

  const commit = useCallback((next: PackStep[]) => {
    stepsRef.current = next
    setSteps(next)
  }, [])

  const execute = useCallback(async () => {
    const target = targetRef.current
    if (!target || runningRef.current) return

    const mine = generation.current
    runningRef.current = true
    setRunning(true)

    try {
      for (;;) {
        const index = nextWaitingIndex(stepsRef.current)
        if (index < 0) break

        const current = stepsRef.current[index]
        commit(stepsRef.current.map((step, at) => (at === index ? markAdding(step) : step)))

        let outcome: PackStep
        try {
          const response = await platformOrganizationsService.applyIndustryPack(target.context, target.tenantId, {
            components: [current.key],
            dry_run: false,
            industry: target.industry,
          })
          outcome =
            response.status === false
              ? failedStep(current, 'The server did not accept the request.')
              : stepFromResult(current, resultFor(response.data?.results, current.key))
        } catch (reason) {
          outcome = failedStep(current, failureMessage(reason))
        }

        if (generation.current !== mine) return

        commit(stepsRef.current.map((step, at) => (at === index ? outcome : step)))
        // What needs a failed part is not attempted; "Try again" carries on from here.
        if (outcome.status === 'failed') break
      }
    } finally {
      if (generation.current === mine) {
        runningRef.current = false
        setRunning(false)
      }
    }
  }, [commit])

  const start = useCallback(
    (input: RunTarget & { components: readonly PackComponentKey[] }) => {
      generation.current += 1
      runningRef.current = false
      targetRef.current = { context: input.context, tenantId: input.tenantId, industry: input.industry }
      commit(initialSteps(input.components))
      void execute()
    },
    [commit, execute],
  )

  const retry = useCallback(
    (key: PackComponentKey) => {
      if (runningRef.current) return
      commit(stepsRef.current.map((step) => (step.key === key && step.status === 'failed' ? markWaiting(step) : step)))
      void execute()
    },
    [commit, execute],
  )

  const reset = useCallback(() => {
    generation.current += 1
    runningRef.current = false
    targetRef.current = null
    commit([])
    setRunning(false)
  }, [commit])

  return { steps, running, start, retry, reset }
}
