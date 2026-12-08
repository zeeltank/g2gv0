'use client'

import React from 'react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { cn } from '@/lib/utils'
import { plural } from '@/lib/competency/dashboard-actions'
import type { CapabilityByCenter, CapabilityHealth, CapabilityTopGap, CommandCenterScope } from '@/services/competency/command-center'
import { SOLID_CHIP, type DashboardLinks, type OpenScreen } from './cm-dashboard-cards'

/**
 * THE BIGGEST GAPS TABLE AND THE BY-CENTER CARD (DA2, mock-up A).
 *
 * Props-only. The gap rows are the server's `top_gaps` (CapabilityCoverage): the competencies the most people are below their required level on. There is no "of N people" in a row because
 * the payload does not say how many people a competency applies to, and a denominator guessed from the headline would be wrong for any competency only some roles need.
 *
 * Layout: a real table from `md` up (ARIA table roles on a grid, so the columns line up and a screen reader still reads a table); below `md` each row stacks, with a small label in front of
 * every figure, so nothing needs a sideways scroll on a phone.
 */

const nf = (n: number) => n.toLocaleString()

/** 0.7300000001 -> "0.73", 2 -> "2": at most two decimals, no trailing zeros. */
const gapText = (n: number) => String(Number(n.toFixed(2)))

const ROW_GRID = 'md:grid md:grid-cols-[minmax(0,2.4fr)_minmax(0,1.3fr)_minmax(0,1.6fr)_minmax(0,0.9fr)_minmax(0,0.9fr)_auto] md:items-center md:gap-3'

function Label({ children }: { children: React.ReactNode }) {
  return <span className="text-muted-foreground md:hidden">{children} </span>
}

function GapRow({ gap, onFix }: { gap: CapabilityTopGap; onFix: () => void }) {
  const needs = gap.required !== null ? `Level ${gap.required}` : 'No level'

  return (
    <div role="row" data-gap={gap.competency_id} className={cn('flex flex-col gap-1 border-b border-border py-3 text-sm last:border-b-0', ROW_GRID)}>
      <div role="cell" className="font-medium text-foreground">{gap.name}</div>
      <div role="cell">
        <Label>Needs</Label>
        {needs}
        {gap.mandatory ? ' · mandatory' : ''}
      </div>
      <div role="cell">
        <Label>People</Label>
        {`${nf(gap.people_below)} below`}
        {gap.people_unmeasured > 0 ? `, ${nf(gap.people_unmeasured)} not rated` : ''}
      </div>
      <div role="cell">
        <Label>Worst gap</Label>
        {gapText(gap.worst_gap)}
      </div>
      <div role="cell">
        <Label>Course</Label>
        <Badge variant="default" className={gap.has_course ? SOLID_CHIP.success : SOLID_CHIP.warning}>{gap.has_course ? 'Linked' : 'None'}</Badge>
      </div>
      <div role="cell">
        <Button variant="outline" size="sm" aria-label={`Fix ${gap.name}`} onClick={onFix}>Fix</Button>
      </div>
    </div>
  )
}

export function BiggestGaps({ health, onOpen, links }: { health: CapabilityHealth; onOpen: OpenScreen; links: DashboardLinks }) {
  const gaps = health.top_gaps

  return (
    <Card className="flex flex-col gap-3 p-5" data-testid="dash-gaps">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h2 className="text-base font-semibold text-foreground">Biggest gaps</h2>
        <p className="text-xs text-muted-foreground">Competencies the most people are below their required level on.</p>
      </div>
      {gaps.length === 0 ? (
        <p className="py-4 text-center text-sm text-muted-foreground">
          {health.people.measured === 0
            ? 'Nobody has been measured yet, so there are no gaps to show.'
            : 'Nobody who has been measured is below their required level.'}
        </p>
      ) : (
        <div role="table" aria-label="Biggest gaps">
          <div role="row" className={cn('hidden border-b border-border pb-2 text-xs text-muted-foreground', ROW_GRID)}>
            <span role="columnheader">Competency</span>
            <span role="columnheader">Needs</span>
            <span role="columnheader">People</span>
            <span role="columnheader">Worst gap</span>
            <span role="columnheader">Course</span>
            <span role="columnheader" />
          </div>
          {gaps.map((g) => (
            // A gap with no course is closed by getting one (the Gap Inbox); one that has a course is closed by the people below it taking it (Assignments).
            <GapRow key={g.competency_id} gap={g} onFix={() => onOpen(g.has_course ? links.assignments : links.gapInbox)} />
          ))}
        </div>
      )}
    </Card>
  )
}

/* ---- centers side by side ---- */

const CENTER_COLS = 'grid grid-cols-[minmax(0,1.5fr)_repeat(4,minmax(0,1fr))] items-center gap-2'

function CenterTable({
  rows, noCenter, selectedCenter, onSelectCenter,
}: { rows: CapabilityByCenter[]; noCenter: number | null; selectedCenter: string; onSelectCenter: (id: string) => void }) {
  return (
    <div className="flex flex-col gap-2">
      <div className="overflow-hidden rounded-lg border border-border">
        <div className={cn(CENTER_COLS, 'bg-muted px-3 py-2 text-xs font-medium text-muted-foreground')}>
          <span>Center</span>
          <span className="text-right">People</span>
          <span className="text-right">Assessed</span>
          <span className="text-right">Measured</span>
          <span className="text-right">Below</span>
        </div>
        {rows.map((row) => {
          const id = row.center_id === null ? null : String(row.center_id)
          const selected = id !== null && id === selectedCenter
          const body = (
            <>
              <span className="truncate text-sm font-medium text-foreground">{row.center}</span>
              <span className="text-right text-sm text-foreground">{nf(row.people)}</span>
              <span className="text-right text-sm text-foreground">{nf(row.assessable)}</span>
              <span className="text-right text-sm text-foreground">{nf(row.measured)}</span>
              <span className={cn('text-right text-sm', row.with_gap > 0 ? 'font-semibold text-foreground' : 'text-muted-foreground')}>{nf(row.with_gap)}</span>
            </>
          )
          // "No center" cannot be a filter value, so that row is a plain row, not a button.
          return id === null ? (
            <div key="none" className={cn(CENTER_COLS, 'border-t border-border px-3 py-2 text-muted-foreground')}>{body}</div>
          ) : (
            <button
              key={id}
              type="button"
              onClick={() => onSelectCenter(selected ? '' : id)}
              aria-pressed={selected}
              title={selected ? 'Show all centers' : `Show only ${row.center}`}
              className={cn(CENTER_COLS, 'w-full border-t border-border px-3 py-2 text-left transition-colors hover:bg-muted', selected && 'bg-primary/10')}
            >
              {body}
            </button>
          )
        })}
      </div>
      <p className="text-xs text-muted-foreground">
        Assessed = their role states what the job needs. Below = under the required level on at least one requirement.
        {noCenter !== null && noCenter > 0 ? ` ${nf(noCenter)} ${plural(noCenter, 'person has', 'people have')} no center.` : ''}
      </p>
    </div>
  )
}

export function ByCenterCard({
  health, scope, selectedCenter, onSelectCenter, onOpen, links,
}: {
  health: CapabilityHealth
  scope: CommandCenterScope | null
  selectedCenter: string
  onSelectCenter: (centerId: string) => void
  onOpen: OpenScreen
  links: DashboardLinks
}) {
  const rows = health.by_center

  if (rows.length === 0) {
    // The feature may not be installed on this database yet (centers_ready false): then there is nothing to create, and the card says so instead of offering a dead button.
    const installed = scope?.centers_ready !== false
    return (
      <Card className="flex flex-col justify-center gap-2 border-dashed p-5" data-testid="dash-by-center-empty">
        <h2 className="text-base font-semibold text-foreground">By Center</h2>
        <p className="text-sm text-muted-foreground">
          {installed
            ? 'No Centers are set up for this organisation yet, so people cannot be split by place.'
            : 'Centers are not available on this system yet, so people cannot be split by place.'}
        </p>
        {installed && (
          <Button variant="outline" size="sm" className="self-start" onClick={() => onOpen(links.centers)}>Create a Center</Button>
        )}
      </Card>
    )
  }

  return (
    <Card className="flex flex-col gap-3 p-5" data-testid="dash-by-center">
      <h2 className="text-base font-semibold text-foreground">By Center</h2>
      <CenterTable rows={rows} noCenter={health.diagnostics.people_without_center} selectedCenter={selectedCenter} onSelectCenter={onSelectCenter} />
    </Card>
  )
}
