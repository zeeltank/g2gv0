'use client'

/**
 * The five onboarding workstreams: the readiness list on the Preboarding tab, and the sheet that opens on one of them.
 *
 * The list used to be five cards, each with an icon tile, a ten-pixel status chip and a click that did two things at once (filtered the task table AND opened a panel under the cards).
 * Now it is a plain list, one row to a workstream: its name, how many of its tasks are done, its status in words, and "Open". Opening one shows what it recorded (which laptop and its serial,
 * which policy version was signed, whether payroll can run) in a sheet, so the page behind it stays where it was. "Show its tasks" in the sheet narrows the task table to that workstream,
 * which is the other thing the card used to do, said out loud.
 */

import * as React from 'react'

import { Button } from '@/components/ui/button'
import { Sheet, SheetContent, SheetHeader, SheetTitle } from '@/components/ui/sheet'
import { Skeleton } from '@/components/ui/skeleton'
import { StatusBadge } from '@/components/ui/status-badge'
import { Panel } from '@/components/shared/dashboard/panel'
import { RowShell } from '@/components/shared/dashboard/row-shell'
import { WorkstreamPanel, workstreamCopy, type WorkstreamKey } from './onboarding-tabs'
import { workstreamStatusVariant } from './onboarding-shared'
import type { OnbAssetPayload, OnbBenefitPayload, OnbPolicyOption, OnbWorkstream, OnbWorkstreamData } from '@/services/talent/onboarding'

/** The five workstreams of the hire, one row each. Draws nothing for a hire that is not chosen: there is nothing to be ready. */
export function WorkstreamReadiness({
  workstreams,
  loading,
  error,
  onRetry,
  onOpen,
}: {
  workstreams: OnbWorkstream[]
  loading: boolean
  error: string | null
  onRetry: () => void
  onOpen: (key: WorkstreamKey) => void
}) {
  const state = loading ? 'loading' : error ? 'error' : workstreams.length === 0 ? 'empty' : 'ready'

  return (
    <Panel
      title="Readiness"
      description="What each part of the hire's setup has recorded so far."
      state={state}
      errorText={error ?? undefined}
      onRetry={onRetry}
      emptyText="This hire has no tasks yet, so there is nothing to report."
      testId="onboarding-readiness"
    >
      <ul aria-label="Workstreams" className="-mx-3 flex flex-col">
        {workstreams.map((workstream) => (
          <li key={workstream.id}>
            <RowShell
              onSelect={() => onOpen(workstream.category as WorkstreamKey)}
              ariaLabel={`Open ${workstream.title}: ${workstream.completed} of ${workstream.total} tasks done, ${workstream.status}`}
              className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1"
            >
              <span className="flex min-w-0 flex-col">
                <span className="text-sm text-foreground">{workstream.title}</span>
                <span className="text-xs text-muted-foreground">{workstream.description}</span>
              </span>
              <span className="flex shrink-0 items-center gap-3">
                <span className="text-xs tabular-nums text-muted-foreground">
                  {workstream.completed} of {workstream.total} tasks done
                </span>
                <StatusBadge variant={workstreamStatusVariant(workstream.status)} size="sm">
                  {workstream.status}
                </StatusBadge>
                <span className="text-sm text-primary">Open</span>
              </span>
            </RowShell>
          </li>
        ))}
      </ul>
    </Panel>
  )
}

export interface WorkstreamSheetProps {
  open: boolean
  panel: WorkstreamKey | null
  journeyId: number | null
  journeyName: string | null
  data: OnbWorkstreamData | null
  loading: boolean
  error: string | null
  onRetry: () => void
  libraryPolicies?: OnbPolicyOption[]
  saving: boolean
  onClose: () => void
  /** Gives focus back to the row that opened the sheet (hooks/use-return-focus.ts): a sheet opened from state has no trigger to return it to. */
  onCloseAutoFocus: (event: Event) => void
  /** Narrows the task table to this workstream and closes the sheet. */
  onShowTasks: (key: WorkstreamKey) => void
  /** Present only when the signed-in person can open Payroll > Salary Structure in HRIT. */
  onOpenSalaryStructure?: () => void
  onIssueAsset: (journeyId: number, payload: OnbAssetPayload) => void
  onReturnAsset: (assetId: number) => void
  onEnrolBenefit: (journeyId: number, payload: OnbBenefitPayload) => void
  onAcknowledgePolicy: (journeyId: number, payload: { policy_key: string; policy_title: string; policy_version: string }) => void
  onSavePayroll: (journeyId: number, payload: Record<string, string | boolean>) => void
}

export function OnboardingWorkstreamSheet({
  open,
  panel,
  journeyId,
  journeyName,
  data,
  loading,
  error,
  onRetry,
  libraryPolicies,
  saving,
  onClose,
  onCloseAutoFocus,
  onShowTasks,
  onOpenSalaryStructure,
  onIssueAsset,
  onReturnAsset,
  onEnrolBenefit,
  onAcknowledgePolicy,
  onSavePayroll,
}: WorkstreamSheetProps) {
  const copy = panel ? workstreamCopy(panel) : null

  return (
    <Sheet open={open && Boolean(panel)} onOpenChange={(value) => !value && onClose()}>
      <SheetContent
        side="right"
        aria-describedby={undefined}
        className="w-full max-w-2xl overflow-y-auto sm:max-w-2xl"
        onCloseAutoFocus={onCloseAutoFocus}
        // The product Select is not a Radix layer: Escape on its open list would close this whole sheet, so the sheet stands aside while a list is open.
        onEscapeKeyDown={(event) => {
          if (document.querySelector('[role="combobox"][aria-expanded="true"]')) event.preventDefault()
        }}
      >
        <SheetHeader>
          <SheetTitle>
            {copy?.title ?? 'Workstream'}
            {journeyName ? ` — ${journeyName}` : ''}
          </SheetTitle>
          {panel && (
            <div>
              <Button variant="ghost" size="sm" className="-ml-2" onClick={() => onShowTasks(panel)}>
                Show its tasks in the table
              </Button>
            </div>
          )}
        </SheetHeader>

        {loading && !data && (
          <div role="status" aria-label="Loading what was recorded" className="flex flex-col gap-3">
            <Skeleton className="h-4 w-2/3" />
            <Skeleton className="h-24 w-full" />
          </div>
        )}

        {error && (
          <div role="alert" className="mb-3 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-destructive/40 bg-card px-4 py-3">
            <p className="text-sm text-foreground">{error}</p>
            <Button variant="outline" size="sm" onClick={onRetry}>
              Try again
            </Button>
          </div>
        )}

        {panel && data && journeyId && (
          <WorkstreamPanel
            panel={panel}
            data={data}
            libraryPolicies={libraryPolicies}
            journeyId={journeyId}
            saving={saving}
            onIssueAsset={onIssueAsset}
            onReturnAsset={onReturnAsset}
            onEnrolBenefit={onEnrolBenefit}
            onAcknowledgePolicy={onAcknowledgePolicy}
            onSavePayroll={onSavePayroll}
            onOpenSalaryStructure={onOpenSalaryStructure}
          />
        )}
      </SheetContent>
    </Sheet>
  )
}
