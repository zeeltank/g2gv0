'use client'

import React from 'react'
import { Button } from '@/components/ui/button'
import { StatusBadge } from '@/components/ui/status-badge'
import { engineStateVariant } from '@/lib/competency/engine-state'
import {
  ASK_FOR_A_PLAN,
  READING_NOTE,
  automaticReadinessVariant,
  measuredLine,
  metLine,
  nextRoleView,
  planPrefill,
  readinessLabel,
  readinessVariant,
  requirementRow,
  type PlanPrefill,
} from '@/lib/competency/career-readiness'
import type { CareerExplorer } from '@/services/competency/development-career'

/**
 * THE NEXT STEP OF A CAREER PATH, READ FOR ONE PERSON (PL3, 7 Dec 2026; review point #23).
 *
 * Under the explorer's steps: the role after the person's own, how many of its requirements they meet, which they do not (in the engine's words), and one label - Ready now, Close, Still
 * developing or Not enough information - that the server computed only from what the one engine measured. The block says in plain words that the label is a reading of the ratings on
 * file and not a promotion decision, and it never names a time.
 *
 * `whose` says who is looking: 'you' (the person reads their own) or 'them' (a manager reads a report's plan). The wording follows; the data is the same.
 * `canPlan` is the route's own gate (lib/competency/career-readiness.ts `canStartPlan`): only those people are offered "Plan this move", which opens the EXISTING create-plan dialog
 * prefilled and saves nothing by itself. Anybody else is told who can start one, but only when they are reading their own.
 * `requirementsHref` (already resolved against the person's menu, null when they cannot open that screen) lets whoever maintains the roles go and fix a role that has none.
 *
 * Draws NOTHING for an older back end or when nobody is in scope.
 */
export function CareerNextRole({
  explorer,
  whose,
  canPlan,
  onPlanThisMove,
  requirementsHref,
  onOpen,
}: {
  explorer: Pick<CareerExplorer, 'employee_id' | 'on_path' | 'next_role' | 'name' | 'current_role' | 'career_path_id'> | null | undefined
  whose: 'you' | 'them'
  canPlan: boolean
  onPlanThisMove?: (prefill: PlanPrefill) => void
  requirementsHref?: string | null
  onOpen?: (href: string) => void
}) {
  const view = nextRoleView(explorer)
  if (view.kind === 'none' || !explorer) return null

  const own = whose === 'you'

  if (view.kind === 'off_path') {
    return (
      <p className="text-xs text-muted-foreground" data-testid="next-role-off-path">
        {own ? 'Your' : 'Their'} current role is not a step on this path, so there is no next step to read.
      </p>
    )
  }

  if (view.kind === 'no_next') {
    return (
      <p className="text-xs text-muted-foreground" data-testid="next-role-last-step">
        {own ? 'Your' : 'Their'} current role is the last step on this path.
      </p>
    )
  }

  const next = view.next
  const automatic = next.automatic_readiness
  const label = automatic?.label ?? readinessLabel(next)
  const rows = next.not_met.map(requirementRow)
  const prefill = explorer.employee_id
    ? planPrefill(next, { employeeId: explorer.employee_id, currentRole: explorer.current_role, pathName: explorer.career_path_id ? explorer.name : null })
    : null

  return (
    <div className="flex flex-col gap-3 rounded-xl border border-border bg-muted/20 p-4" data-testid="next-role">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0">
          <p className="text-xs font-medium text-muted-foreground">{own ? 'Your next step' : 'Next step'}</p>
          <h4 className="truncate text-base font-semibold text-foreground">{next.jobrole}</h4>
        </div>
        <StatusBadge variant={automatic ? automaticReadinessVariant(automatic.key) : readinessVariant(next.readiness)} label={label} data-testid="next-role-label" />
      </div>

      {automatic && (
        <p className="text-xs text-muted-foreground" data-testid="automatic-readiness">
          Automatic readiness: {Number(automatic.score).toFixed(1)}% of weighted requirements met at the required level.
          {next.requirements_source === 'derived' && ` ${next.requirements_note ?? 'Derived, not defined by HR'}.`}
        </p>
      )}

      <p className="text-sm text-foreground" data-testid="next-role-sentence">
        {next.sentence}
      </p>

      {next.requirement_count > 0 && (
        <p className="text-xs text-muted-foreground" data-testid="next-role-counts">
          {metLine(next)} · {measuredLine(next)}
        </p>
      )}

      {rows.length > 0 && (
        <ul className="flex max-h-56 flex-col divide-y divide-border overflow-y-auto rounded-lg border border-border bg-background g2g-scrollbar" data-testid="next-role-not-met">
          {rows.map((row) => (
            <li key={row.key} className="flex items-center justify-between gap-3 px-3 py-2">
              <div className="min-w-0">
                <p className="truncate text-sm font-medium text-foreground">{row.name}</p>
                <p className="text-xs text-muted-foreground">{row.detail}</p>
              </div>
              <StatusBadge variant={engineStateVariant(row.tone === 'short' ? 'gap' : 'unmeasured')} label={row.status} size="sm" />
            </li>
          ))}
        </ul>
      )}

      <p className="text-xs text-muted-foreground" data-testid="next-role-note">
        {next.note || READING_NOTE}
      </p>

      <div className="flex flex-wrap items-center gap-3">
        {canPlan && prefill && onPlanThisMove && (
          <Button type="button" size="sm" className="h-8" onClick={() => onPlanThisMove(prefill)}>
            Plan this move
          </Button>
        )}
        {!canPlan && own && (
          <p className="text-xs text-muted-foreground" data-testid="next-role-ask">
            {ASK_FOR_A_PLAN}
          </p>
        )}
        {next.requirement_count === 0 && requirementsHref && onOpen && (
          <Button type="button" variant="outline" size="sm" className="h-8" onClick={() => onOpen(requirementsHref)}>
            Open role requirements
          </Button>
        )}
      </div>
    </div>
  )
}
