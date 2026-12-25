'use client'

import * as React from 'react'
import Link from 'next/link'
import { AlertTriangle, Star } from 'lucide-react'

import { cn } from '@/lib/utils'
import type { NineBoxEmployee } from '@/services/competency/nine-box'

import {
  ATTENTION_BOX,
  CAPABILITY_ROWS,
  PERFORMANCE_COLS,
  STAR_BOX,
  axisLabel,
  boxKey,
  boxName,
  fillColor,
  fillPercent,
  formatScore,
  initialsOf,
  labelFor,
  nineBoxSummary,
  personAriaLabel,
  unplacedReason,
  type Labels,
  type NineBoxBands,
  type Placement,
} from './nine-box-model'

/** People shown inside a box before "+N more", and in a list of people who cannot be placed before "Show all". */
export const CHIPS_PER_BOX = 6
export const UNPLACED_SHOWN = 12

const TITLE: Record<string, string> = { low: 'Low', medium: 'Medium', high: 'High' }

export interface NineBoxViewProps {
  placement: Placement
  bands: NineBoxBands
  /** One text per person, made once for the whole grid. */
  labels: Labels
  /** The numbers are those of a narrowed view (a filter is on). */
  filtered: boolean
  /** People with a level left out of the capability axis (an engine switch is on). */
  leftOut: number
  /** The pages that fix a missing measurement, or null when the person cannot open them. */
  nextSteps: { noRole: string | null; notAssessed: string | null }
  onOpenBox: (key: string, opener: Element) => void
  onOpenPerson: (userId: number, opener: Element) => void
}

/**
 * The 9-Box as a matrix of boxes (props only: the data, the filters and the sheet live in `nine-box-grid.tsx`).
 *
 * Each box is a card with its name and count, up to six people as chips, and "+N more"; the fill is ONE hue whose strength is the count, so density is the only thing colour says. The two boxes
 * that matter carry a mark and a word as well (Star, Needs attention), and everything a colour says is also said in words, in the sentence above and the legend below. People who cannot be placed are
 * listed under the matrix, in two groups by reason, and are never put at low capability for want of a measurement.
 */
export function NineBoxView({ placement, bands, labels, filtered, leftOut, nextSteps, onOpenBox, onOpenPerson }: NineBoxViewProps) {
  const base = React.useId()

  return (
    <div className="flex flex-col gap-5">
      <p className="text-base text-foreground" data-testid="nine-box-summary">{nineBoxSummary(placement, filtered)}</p>

      <div className="flex flex-col gap-2">
        <p className="text-xs text-muted-foreground">Capability, from the competencies assessed against each person&apos;s role (up) and performance, from the manager&apos;s rating (right).</p>
        <div className="min-w-0 overflow-x-auto">
          <div className="grid min-w-[620px] grid-cols-[7.5rem_repeat(3,minmax(0,1fr))] gap-2">
            {CAPABILITY_ROWS.map((capability) => (
              <React.Fragment key={capability}>
                <div className="flex flex-col justify-center gap-0.5 pr-1 text-right">
                  <span className="text-sm text-foreground">{TITLE[capability]} capability</span>
                  <span className="text-xs text-muted-foreground">{axisLabel(bands.capability, capability)}</span>
                </div>
                {PERFORMANCE_COLS.map((performance) => {
                  const key = boxKey(performance, capability)
                  return (
                    <BoxCard
                      key={key}
                      id={`${base}-${performance}-${capability}`}
                      boxId={key}
                      people={placement.cells[key] ?? []}
                      max={placement.max}
                      labels={labels}
                      onOpenBox={onOpenBox}
                      onOpenPerson={onOpenPerson}
                    />
                  )
                })}
              </React.Fragment>
            ))}
            <div aria-hidden="true" />
            {PERFORMANCE_COLS.map((performance) => (
              <div key={performance} className="flex flex-col gap-0.5 text-center">
                <span className="text-sm text-foreground">{TITLE[performance]} performance</span>
                <span className="text-xs text-muted-foreground">{axisLabel(bands.performance, performance)}</span>
              </div>
            ))}
          </div>
        </div>
      </div>

      <p className="text-xs text-muted-foreground">
        A darker box holds more people. The boxed Star is high on both axes; the warning mark is where people most need support. The axes are not rescaled to match: performance is a typed rating and
        capability is a weighted roll-up of assessed competencies. A person with no capability measurement is listed below and is not placed.
      </p>

      {leftOut > 0 && (
        <p className="text-xs text-muted-foreground" data-testid="nine-box-left-out">
          <span className="text-foreground">{leftOut}</span> {leftOut === 1 ? 'person has' : 'people have'} a level left out of the capability axis because it rests only on their own rating or is out of date.
        </p>
      )}

      {placement.unplaced > 0 && <UnplacedPanel placement={placement} labels={labels} nextSteps={nextSteps} onOpenPerson={onOpenPerson} />}

      <CountsTable placement={placement} bands={bands} />
    </div>
  )
}

function BoxCard({
  id, boxId, people, max, labels, onOpenBox, onOpenPerson,
}: {
  id: string
  boxId: string
  people: NineBoxEmployee[]
  max: number
  labels: Labels
  onOpenBox: (key: string, opener: Element) => void
  onOpenPerson: (userId: number, opener: Element) => void
}) {
  const count = people.length
  const isStar = boxId === STAR_BOX
  const isAttention = boxId === ATTENTION_BOX
  const shown = people.slice(0, CHIPS_PER_BOX)
  const more = count - shown.length
  const name = boxName(boxId)

  return (
    <section
      aria-labelledby={`${id}-name`}
      data-box={boxId}
      className={cn(
        'flex min-h-36 min-w-0 flex-col gap-2 rounded-lg border bg-card p-3',
        count === 0 ? 'border-dashed border-border' : 'border-border',
        isStar && 'border-2 border-solid border-primary',
      )}
      style={count > 0 ? { backgroundColor: fillColor(fillPercent(count, max)) } : undefined}
    >
      <div className="flex items-start justify-between gap-2">
        <h4 className="flex min-w-0 items-center gap-1.5 text-sm font-medium text-foreground">
          {isStar && <Star className="size-4 shrink-0 text-primary" aria-hidden="true" />}
          {isAttention && <AlertTriangle className="size-4 shrink-0 text-warning" aria-hidden="true" />}
          {count > 0 ? (
            <button
              type="button"
              aria-label={`${name}, ${count} ${count === 1 ? 'person' : 'people'}: open the list`}
              onClick={(event) => onOpenBox(boxId, event.currentTarget)}
              className="min-h-6 rounded-sm text-left hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <span id={`${id}-name`}>{name}</span>
            </button>
          ) : (
            <span id={`${id}-name`}>{name}</span>
          )}
        </h4>
        <span className="shrink-0 text-sm tabular-nums text-foreground" aria-hidden="true">{count}</span>
      </div>

      {count === 0 ? (
        <p className="text-xs text-muted-foreground">Nobody</p>
      ) : (
        <div className="flex flex-wrap gap-1.5">
          {shown.map((person) => {
            const label = labelFor(labels, person)
            return (
              <button
                key={person.user_id}
                type="button"
                aria-label={personAriaLabel(label, person)}
                onClick={(event) => onOpenPerson(person.user_id, event.currentTarget)}
                className="inline-flex min-h-7 max-w-full items-center gap-1.5 rounded-full border border-border bg-background py-0.5 pl-0.5 pr-2.5 text-xs text-foreground hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <span aria-hidden="true" className="flex size-6 shrink-0 items-center justify-center rounded-full bg-muted text-xs text-muted-foreground">{initialsOf(label)}</span>
                <span className="truncate">{label}</span>
              </button>
            )
          })}
          {more > 0 && (
            <button
              type="button"
              onClick={(event) => onOpenBox(boxId, event.currentTarget)}
              className="inline-flex min-h-7 items-center rounded-full border border-dashed border-border px-2.5 text-xs text-foreground hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              +{more} more
            </button>
          )}
        </div>
      )}
    </section>
  )
}

function UnplacedPanel({
  placement, labels, nextSteps, onOpenPerson,
}: {
  placement: Placement
  labels: Labels
  nextSteps: NineBoxViewProps['nextSteps']
  onOpenPerson: (userId: number, opener: Element) => void
}) {
  const headingId = React.useId()
  const { unplaced } = placement

  return (
    <section aria-labelledby={headingId} className="flex flex-col gap-3 rounded-lg border border-border bg-card p-4">
      <div className="flex flex-col gap-1">
        <h3 id={headingId} className="text-sm font-medium text-foreground">
          {unplaced} {unplaced === 1 ? 'employee cannot' : 'employees cannot'} be placed
        </h3>
        <p className="text-xs text-muted-foreground">
          They have a performance rating but no capability measurement, so the grid has nothing to place them against. They are not shown at low capability: that would assert an assessment nobody made.
        </p>
      </div>
      <UnplacedGroup
        title="No competencies mapped to the role"
        people={placement.noRole}
        labels={labels}
        onOpenPerson={onOpenPerson}
        step={nextSteps.noRole ? { href: nextSteps.noRole, text: 'Map competencies to the role' } : null}
      />
      <UnplacedGroup
        title="Mapped, none assessed"
        people={placement.notAssessed}
        labels={labels}
        onOpenPerson={onOpenPerson}
        step={nextSteps.notAssessed ? { href: nextSteps.notAssessed, text: 'Assess them against the role' } : null}
      />
    </section>
  )
}

function UnplacedGroup({
  title, people, labels, onOpenPerson, step,
}: {
  title: string
  people: NineBoxEmployee[]
  labels: Labels
  onOpenPerson: (userId: number, opener: Element) => void
  step: { href: string; text: string } | null
}) {
  const [showAll, setShowAll] = React.useState(false)
  if (people.length === 0) return null

  const shown = showAll ? people : people.slice(0, UNPLACED_SHOWN)

  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h4 className="text-sm text-foreground">
          {title} ({people.length})
        </h4>
        {step && (
          <Link href={step.href} className="inline-flex min-h-6 items-center rounded-sm text-xs text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
            {step.text}
          </Link>
        )}
      </div>
      <ul className="flex flex-col gap-1">
        {shown.map((person) => (
          <li key={person.user_id} className="text-sm text-foreground">
            <button
              type="button"
              onClick={(event) => onOpenPerson(person.user_id, event.currentTarget)}
              className="min-h-6 rounded-sm text-left hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              {labelFor(labels, person)}
            </button>
            <span className="text-muted-foreground">
              {' '}— performance {formatScore(person.performance)}, {unplacedReason(person)}
            </span>
          </li>
        ))}
      </ul>
      {people.length > UNPLACED_SHOWN && (
        <button
          type="button"
          aria-expanded={showAll}
          onClick={() => setShowAll((value) => !value)}
          className="inline-flex min-h-6 w-fit items-center rounded-sm text-xs text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          {showAll ? 'Show fewer' : `Show all ${people.length}`}
        </button>
      )}
    </div>
  )
}

/** The nine counts as a real table for assistive technology (the matrix is the picture of it). */
function CountsTable({ placement, bands }: { placement: Placement; bands: NineBoxBands }) {
  return (
    <div className="sr-only">
      <table>
        <caption>People in each of the nine boxes</caption>
        <thead>
          <tr>
            <th scope="col">Capability</th>
            {PERFORMANCE_COLS.map((performance) => (
              <th key={performance} scope="col">{TITLE[performance]} performance, {axisLabel(bands.performance, performance)}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {CAPABILITY_ROWS.map((capability) => (
            <tr key={capability}>
              <th scope="row">{TITLE[capability]} capability, {axisLabel(bands.capability, capability)}</th>
              {PERFORMANCE_COLS.map((performance) => {
                const key = boxKey(performance, capability)
                return <td key={key}>{boxName(key)}: {placement.cells[key]?.length ?? 0}</td>
              })}
            </tr>
          ))}
          <tr>
            <th scope="row">Not placed</th>
            <td colSpan={3}>{placement.unplaced}</td>
          </tr>
        </tbody>
      </table>
    </div>
  )
}
