'use client'

import React from 'react'
import { AlertTriangle, Users } from 'lucide-react'
import { Card } from '@/components/ui/card'
import { EmptyState } from '@/components/ui/empty-state'
import type { CapabilityHealth, CommandCenterScope } from '@/services/competency'
import { NextCard, ReadyCard, TrustCard, type DashboardLinks, type OpenScreen } from './cm-dashboard-cards'
import { BiggestGaps, ByCenterCard } from './cm-dashboard-gaps'

/**
 * CAPABILITY HEALTH - the question this module exists to answer, as the owner's chosen Dashboard (DA2, mock-up A "three questions").
 *
 *   row 1   1 Are we ready?   2 Can I trust it?   3 What should I do next?        (cm-dashboard-cards.tsx)
 *   row 2   the biggest gaps, each with a Fix button        |   By Center           (cm-dashboard-gaps.tsx)
 *
 * Every number is computed on the server by the one engine (ProficiencyService + CapabilityCoverage); nothing here does arithmetic on a rating. What a figure means - the next-action
 * conditions, the trust chip, the sentence under the readiness bar - is in lib/competency/dashboard-actions.ts. A requirement that has no level is never shown as "met": the server counts
 * it apart and the "next" card says how many there are.
 *
 * The five headline numbers of the old block (people, can be assessed, measured, below required, meeting all) are CmCapabilityFigures below; the Dashboard keeps them under its
 * "more detail" heading, so nothing the Dashboard showed before is gone.
 */

const nf = (n: number) => n.toLocaleString()

interface Props {
  /** null = the server could not measure it (the rest of the dashboard still loaded). */
  health: CapabilityHealth | null
  scope: CommandCenterScope | null
  /** The Center filter's current value ('' = all centers). */
  selectedCenter: string
  onSelectCenter: (centerId: string) => void
  /** Opens a real screen by its access link; `query` is appended (e.g. '?tab=requirements'). */
  onOpen: OpenScreen
  links: DashboardLinks
}

export function CmCapabilityHealth({ health, scope, selectedCenter, onSelectCenter, onOpen, links }: Props) {
  return (
    <section aria-label="Capability health" className="flex flex-col gap-4">
      {scope?.filter_applied && (
        <div>
          <span className="rounded-full bg-primary/10 px-3 py-1 text-xs font-semibold text-primary">
            {scope.center ?? 'Selected center'}
            {scope.people_in_scope !== null ? ` · ${nf(scope.people_in_scope)} people` : ''}
          </span>
        </div>
      )}

      {health === null ? (
        <Card className="p-6">
          <EmptyState
            icon={<AlertTriangle className="w-6 h-6" />}
            title="Capability health could not be measured right now"
            description="The rest of the dashboard is unaffected. Try again in a moment."
            className="border-0 py-6"
          />
        </Card>
      ) : health.people.in_scope === 0 ? (
        <Card className="p-6">
          <EmptyState
            icon={<Users className="w-6 h-6" />}
            title="No active people in this view"
            description={
              scope?.filter_applied
                ? 'Nobody is assigned to this center, or the other filters leave nobody. Choose "All" to widen it.'
                : 'There are no active employees to assess for the current filters.'
            }
            className="border-0 py-6"
          />
        </Card>
      ) : (
        <>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
            <ReadyCard health={health} />
            <TrustCard health={health} />
            <NextCard health={health} onOpen={onOpen} links={links} />
          </div>
          <div className="grid grid-cols-1 gap-4 xl:grid-cols-3">
            <div className="min-w-0 xl:col-span-2">
              <BiggestGaps health={health} onOpen={onOpen} links={links} />
            </div>
            <div className="min-w-0">
              <ByCenterCard health={health} scope={scope} selectedCenter={selectedCenter} onSelectCenter={onSelectCenter} onOpen={onOpen} links={links} />
            </div>
          </div>
        </>
      )}
    </section>
  )
}

/* ---- the five numbers ---- */

/** The old headline strip, kept: how many people, who can be assessed, who has been measured, who is below, who meets everything. Drawn under the Dashboard's "more detail" heading. */
export function CmCapabilityFigures({ health }: { health: CapabilityHealth }) {
  const p = health.people
  const figures: { key: string; label: string; value: number; hint: string }[] = [
    { key: 'in_scope', label: 'People', value: p.in_scope, hint: 'active employees in view' },
    { key: 'assessable', label: 'Can be assessed', value: p.assessable, hint: 'their role states what the job needs' },
    { key: 'measured', label: 'Measured', value: p.measured, hint: 'rated on at least one requirement' },
    { key: 'with_gap', label: 'Below required', value: p.with_gap, hint: 'below the level on at least one' },
    { key: 'meeting_all', label: 'Meeting all', value: p.meeting_all, hint: 'at or above every requirement' },
  ]

  return (
    <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
      {figures.map((f) => (
        <Card key={f.key} className="flex flex-col gap-1 p-3">
          <span className="text-xs font-medium text-muted-foreground">{f.label}</span>
          <span className="text-2xl font-semibold leading-none text-foreground">
            {nf(f.value)}
            {f.key !== 'in_scope' && <span className="text-xs font-medium text-muted-foreground"> / {nf(p.in_scope)}</span>}
          </span>
          <span className="text-xs text-muted-foreground">{f.hint}</span>
        </Card>
      ))}
    </div>
  )
}
