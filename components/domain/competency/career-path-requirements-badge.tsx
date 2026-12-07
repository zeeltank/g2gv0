'use client'

import React from 'react'
import { Button } from '@/components/ui/button'
import { requirementCountText } from '@/lib/competency/career-readiness'
import type { RequirementsSummary } from '@/services/competency/development-career'

/**
 * How many requirements a career-path step has (PL3, 7 Dec 2026). A step is a job role; its requirements are what the capability engine measures a person against, so a step with none
 * cannot say anything about readiness. Quiet text for a step that has some, and for one that has none the same text plus the way to fix it ("Open Role Requirements").
 *
 * Draws NOTHING without a count: an older back end sends none, and "No requirements yet" drawn from a missing number would tell an admin their steps are empty when the server has not
 * said. `href` is already resolved against the person's menu (null when their profile cannot open Role Requirements: then there is no button).
 */
export function RequirementsBadge({
  count,
  href,
  onOpen,
}: {
  count: number | null | undefined
  href?: string | null
  onOpen?: (href: string) => void
}) {
  const text = requirementCountText(count)
  if (text === null) return null

  const none = Number(count) <= 0

  return (
    <span className="inline-flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-muted-foreground" data-testid="step-requirements">
      <span className={none ? 'font-medium' : undefined}>{text}</span>
      {none && href && onOpen && (
        <Button type="button" variant="link" size="xs" className="h-auto p-0 text-[11px]" onClick={() => onOpen(href)}>
          Open Role Requirements
        </Button>
      )}
    </span>
  )
}

/** The one line under a path: "2 of 4 steps have no requirements, so readiness cannot be measured for them." Nothing without the server's summary. */
export function RequirementsSummaryLine({ summary, className }: { summary: RequirementsSummary | null | undefined; className?: string }) {
  if (!summary) return null

  return (
    <p className={className ?? 'text-xs text-muted-foreground'} data-testid="path-requirements-summary">
      {summary.sentence}
    </p>
  )
}
