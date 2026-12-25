'use client'

/**
 * The hire strip: who the three hire tabs are about, in one row above them.
 *
 * It replaces the right-hand column the screen used to carry. That column held the profile, the documents, the contacts and the notes of the selected hire in four cards, and an empty
 * card of its own when there was none, so the main column was always squeezed to nine twelfths. Now the name, the role, where and when, the stage and how far along the hire is
 * sit in one row, and the three lists (documents, contacts, notes) are buttons that say how many there are and open the sheets that already existed.
 *
 * With no hire selected the strip draws nothing at all: the task table says so once.
 */

import * as React from 'react'

import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Skeleton } from '@/components/ui/skeleton'
import { StatusBadge } from '@/components/ui/status-badge'
import { Panel } from '@/components/shared/dashboard/panel'
import { Initials, journeyStageVariant } from './onboarding-shared'
import type { OnbJourney } from '@/services/talent/onboarding'

export interface HireStripProps {
  journey: OnbJourney | null
  loading: boolean
  error: string | null
  /** Stages done and in all, for the "3 of 7 stages done" figure. */
  stagesDone: number
  stagesTotal: number
  /** The share of stages done, 0 to 100. */
  progress: number
  documentCount: number
  contactCount: number
  noteCount: number
  onRetry: () => void
  onChangeHire: () => void
  onEditJourney: () => void
  /** Opens the Employee Directory. Offered only for a hire who has an employee record. */
  onViewEmployee: () => void
  onOpenDocuments: () => void
  onOpenContacts: () => void
  onOpenNotes: () => void
}

/** "Documents 3": a button that says what it opens and how many there are in it. */
function CountButton({ label, count, onOpen }: { label: string; count: number; onOpen: () => void }) {
  return (
    <Button variant="outline" size="sm" onClick={onOpen} aria-label={`${label}, ${count}. Open the list`}>
      {label} <span className="tabular-nums text-muted-foreground">{count}</span>
    </Button>
  )
}

export function OnboardingHireStrip({
  journey,
  loading,
  error,
  stagesDone,
  stagesTotal,
  progress,
  documentCount,
  contactCount,
  noteCount,
  onRetry,
  onChangeHire,
  onEditJourney,
  onViewEmployee,
  onOpenDocuments,
  onOpenContacts,
  onOpenNotes,
}: HireStripProps) {
  if (loading && !journey) {
    return (
      <Card role="status" aria-label="Loading the selected hire" className="flex items-center gap-4 p-4">
        <Skeleton className="size-10 rounded-full" />
        <div className="flex flex-1 flex-col gap-2">
          <Skeleton className="h-4 w-48" />
          <Skeleton className="h-3 w-72" />
        </div>
      </Card>
    )
  }

  if (error) {
    return (
      <Card role="alert" className="flex flex-wrap items-center justify-between gap-3 border-destructive/40 bg-card p-4">
        <p className="text-sm text-foreground">{error}</p>
        <Button variant="outline" size="sm" onClick={onRetry}>
          Try again
        </Button>
      </Card>
    )
  }

  if (!journey) return null

  const where = [journey.department, journey.location].filter(Boolean).join(' • ')

  return (
    <Card role="region" aria-label={`Selected hire: ${journey.name}`} data-testid="onboarding-hire-strip" className="flex flex-col gap-4 p-4">
      <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
        <div className="flex min-w-0 items-start gap-3">
          <Initials value={journey.initials} className="size-10 text-sm" />
          <div className="flex min-w-0 flex-col gap-0.5">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-base font-medium text-foreground">{journey.name}</h2>
              <StatusBadge variant={journeyStageVariant(journey.stage)} size="sm">
                {journey.stage_label}
              </StatusBadge>
            </div>
            <p className="text-sm text-foreground">{journey.position ?? 'Role not set'}</p>
            <p className="text-xs text-muted-foreground">{where || 'Department not set'}</p>
            {journey.email && (
              <a href={`mailto:${journey.email}`} className="w-fit text-xs text-primary hover:underline">
                {journey.email}
              </a>
            )}
          </div>
        </div>

        <dl className="grid grid-cols-2 gap-x-8 gap-y-1 text-sm sm:grid-cols-3">
          <div className="flex flex-col">
            <dt className="text-xs text-muted-foreground">Joining</dt>
            <dd className="text-foreground">{journey.joining_date_label ?? 'Not set'}</dd>
          </div>
          <div className="flex flex-col">
            <dt className="text-xs text-muted-foreground">Journey</dt>
            <dd className="text-foreground">{journey.journey_code ?? '—'}</dd>
          </div>
          <div className="flex flex-col">
            <dt className="text-xs text-muted-foreground">Stages done</dt>
            <dd className="tabular-nums text-foreground">
              {stagesTotal > 0 ? `${stagesDone} of ${stagesTotal} (${progress}%)` : 'No stages yet'}
            </dd>
          </div>
        </dl>
      </div>

      <div className="flex flex-wrap items-center gap-2 border-t border-border pt-3">
        <CountButton label="Documents" count={documentCount} onOpen={onOpenDocuments} />
        <CountButton label="Contacts" count={contactCount} onOpen={onOpenContacts} />
        <CountButton label="Notes" count={noteCount} onOpen={onOpenNotes} />
        <span className="mx-1 hidden h-5 w-px bg-border sm:block" aria-hidden="true" />
        <Button variant="ghost" size="sm" onClick={onEditJourney}>
          Edit journey
        </Button>
        {journey.employee_id && (
          <Button variant="ghost" size="sm" onClick={onViewEmployee}>
            Open Employee Directory
          </Button>
        )}
        <Button variant="ghost" size="sm" className="sm:ml-auto" onClick={onChangeHire}>
          Change hire
        </Button>
      </div>
    </Card>
  )
}

/** What every tab about one hire says while there is none. Said once in each place (the task table, and one card for the other tabs): nothing else on the screen repeats it. */
export const NO_HIRE_TITLE = 'Choose a hire'
export const NO_HIRE_TEXT = 'Pick an onboarding journey to see its checklist, stages and timeline.'

export function NoHireNotice({ hasJourneys, onBrowse, onCreate }: { hasJourneys: boolean; onBrowse: () => void; onCreate: () => void }) {
  return (
    <Panel title={NO_HIRE_TITLE} testId="onboarding-no-hire">
      <p className="text-sm text-muted-foreground">{NO_HIRE_TEXT}</p>
      <div className="flex flex-wrap gap-2">
        {hasJourneys && (
          <Button variant="outline" size="sm" onClick={onBrowse}>
            Browse journeys
          </Button>
        )}
        <Button size="sm" onClick={onCreate}>
          New journey
        </Button>
      </div>
    </Panel>
  )
}
