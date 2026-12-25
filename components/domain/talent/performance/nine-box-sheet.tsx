'use client'

import * as React from 'react'
import Link from 'next/link'
import { ArrowLeft, Download } from 'lucide-react'

import { Button } from '@/components/ui/button'
import { Sheet, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle } from '@/components/ui/sheet'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { downloadCsv } from '@/lib/export-csv'
import type { NineBoxEmployee } from '@/services/competency/nine-box'

import {
  bandOf,
  bandRange,
  boxDescription,
  boxName,
  csvFileName,
  formatScore,
  initialsOf,
  labelFor,
  nineBoxCsvColumns,
  whySentence,
  type Labels,
  type NineBoxBands,
  type Placement,
} from './nine-box-model'

/** What the sheet is showing: the list of one box (or of the people who cannot be placed), or one person (remembering the box they were opened from). */
export type NineBoxSelection =
  | { kind: 'box'; key: string | null }
  | { kind: 'person'; userId: number; fromBox: string | null }

export interface NineBoxSheetProps {
  selection: NineBoxSelection | null
  placement: Placement
  bands: NineBoxBands
  labels: Labels
  onClose: () => void
  onOpenPerson: (userId: number, fromBox: string | null) => void
  onBackToBox: (key: string | null) => void
  /** Opens the person's review in the Reviews tab; absent when the screen cannot. */
  onOpenReview?: (person: NineBoxEmployee) => void
  /** The page of the person's capability profile, or null when this person cannot open it. */
  profileHref: string | null
  /** Gives focus back to the box or person that opened the sheet. */
  onCloseAutoFocus: (event: Event) => void
}

const WORD = { low: 'low', medium: 'medium', high: 'high' } as const

/**
 * The sheet on the right of the 9-Box. Opened by a click on a box (its people as a table, with a CSV of them), or on a person (their two numbers, the rule that put them in their box, and
 * what to do next). It opens only on a click and gives focus back to what opened it.
 */
export function NineBoxSheet({ selection, placement, bands, labels, onClose, onOpenPerson, onBackToBox, onOpenReview, profileHref, onCloseAutoFocus }: NineBoxSheetProps) {
  const open = selection !== null
  const person = selection?.kind === 'person' ? placement.people.find((candidate) => candidate.user_id === selection.userId) ?? null : null
  const boxKeyOpen = selection?.kind === 'box' ? selection.key : null
  const boxPeople = selection?.kind === 'box'
    ? (selection.key === null ? [...placement.noRole, ...placement.notAssessed] : placement.cells[selection.key] ?? [])
    : []

  return (
    <Sheet open={open} onOpenChange={(value) => { if (!value) onClose() }}>
      <SheetContent side="right" onCloseAutoFocus={onCloseAutoFocus} className="flex w-full flex-col gap-0 overflow-y-auto sm:max-w-xl">
        {selection?.kind === 'box' && (
          <>
            <SheetHeader>
              <SheetTitle className="text-lg font-medium">{selection.key === null ? 'People who cannot be placed' : boxName(selection.key)}</SheetTitle>
              <SheetDescription>
                {selection.key === null
                  ? `${boxPeople.length} ${boxPeople.length === 1 ? 'person has' : 'people have'} a rating and no capability measurement.`
                  : boxDescription(selection.key, boxPeople.length, bands)}
              </SheetDescription>
            </SheetHeader>

            {boxPeople.length === 0 ? (
              <p className="py-6 text-sm text-muted-foreground">Nobody is in this box with the filters that are on.</p>
            ) : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Name</TableHead>
                    <TableHead>Role</TableHead>
                    <TableHead>Department</TableHead>
                    <TableHead className="text-right">Performance</TableHead>
                    <TableHead className="text-right">Capability</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {boxPeople.map((row) => (
                    <TableRow key={row.user_id}>
                      <TableCell>
                        <button
                          type="button"
                          onClick={() => onOpenPerson(row.user_id, boxKeyOpen)}
                          className="min-h-6 rounded-sm text-left text-sm text-foreground hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                        >
                          {labelFor(labels, row)}
                        </button>
                      </TableCell>
                      <TableCell className="text-sm text-muted-foreground">{row.jobrole ?? '-'}</TableCell>
                      <TableCell className="text-sm text-muted-foreground">{row.department ?? '-'}</TableCell>
                      <TableCell className="text-right text-sm tabular-nums">{formatScore(row.performance)}</TableCell>
                      <TableCell className="text-right text-sm tabular-nums">{row.capability === null ? 'Not assessed' : formatScore(row.capability)}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}

            <SheetFooter className="mt-auto pt-6">
              <Button
                variant="outline"
                className="gap-2"
                disabled={boxPeople.length === 0}
                onClick={() => downloadCsv(csvFileName(selection.key), boxPeople, nineBoxCsvColumns(labels))}
              >
                <Download className="size-4" aria-hidden="true" /> Download CSV
              </Button>
            </SheetFooter>
          </>
        )}

        {selection?.kind === 'person' && (
          <>
            {person ? (
              <PersonPanel
                person={person}
                label={labelFor(labels, person)}
                bands={bands}
                fromBox={selection.fromBox}
                onBackToBox={onBackToBox}
                onOpenReview={onOpenReview ? () => { onClose(); onOpenReview(person) } : undefined}
                profileHref={profileHref}
              />
            ) : (
              <SheetHeader>
                <SheetTitle className="text-lg font-medium">Person not found</SheetTitle>
                <SheetDescription>This person is not on the grid with the filters that are on.</SheetDescription>
              </SheetHeader>
            )}
          </>
        )}
      </SheetContent>
    </Sheet>
  )
}

function PersonPanel({
  person, label, bands, fromBox, onBackToBox, onOpenReview, profileHref,
}: {
  person: NineBoxEmployee
  label: string
  bands: NineBoxBands
  fromBox: string | null
  onBackToBox: (key: string | null) => void
  onOpenReview?: () => void
  profileHref: string | null
}) {
  const where = [person.jobrole, person.department, person.center].filter((part): part is string => Boolean(part && part.trim()))
  const performanceBand = bandOf(person.performance, bands.performance)
  const capabilityBand = person.capability === null ? null : bandOf(person.capability, bands.capability)
  const unverified = person.competencies_unverified ?? 0
  const stale = person.competencies_stale ?? 0

  return (
    <>
      <SheetHeader>
        {fromBox !== null && (
          <button
            type="button"
            onClick={() => onBackToBox(fromBox)}
            className="inline-flex min-h-6 w-fit items-center gap-1 rounded-sm text-xs text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <ArrowLeft className="size-3" aria-hidden="true" /> Back to {boxName(fromBox)}
          </button>
        )}
        <div className="flex items-center gap-3">
          <span aria-hidden="true" className="flex size-10 shrink-0 items-center justify-center rounded-full bg-muted text-sm text-muted-foreground">{initialsOf(label)}</span>
          <div className="flex min-w-0 flex-col gap-0.5">
            <SheetTitle className="truncate text-lg font-medium">{label}</SheetTitle>
            <SheetDescription>{where.length > 0 ? where.join(' - ') : 'No role, department or center on record.'}</SheetDescription>
          </div>
        </div>
      </SheetHeader>

      <p className="text-sm text-foreground" data-testid="nine-box-why">{whySentence(person, bands)}</p>

      <dl className="mt-4 grid grid-cols-2 gap-3">
        <div className="flex flex-col gap-0.5 rounded-lg border border-border p-3">
          <dt className="text-xs text-muted-foreground">Performance</dt>
          <dd className="text-xl tabular-nums text-foreground">{formatScore(person.performance)}</dd>
          <dd className="text-xs text-muted-foreground">{WORD[performanceBand]} ({bandRange(bands.performance, performanceBand)})</dd>
        </div>
        <div className="flex flex-col gap-0.5 rounded-lg border border-border p-3">
          <dt className="text-xs text-muted-foreground">Capability</dt>
          <dd className="text-xl tabular-nums text-foreground">{person.capability === null ? 'Not assessed' : formatScore(person.capability)}</dd>
          <dd className="text-xs text-muted-foreground">{capabilityBand === null ? 'No box without a measurement' : `${WORD[capabilityBand]} (${bandRange(bands.capability, capabilityBand)})`}</dd>
        </div>
      </dl>

      <p className="mt-4 text-sm text-muted-foreground">
        {person.competencies_required === 0
          ? 'No competencies are set for this role.'
          : `${person.competencies_required} ${person.competencies_required === 1 ? 'competency is' : 'competencies are'} set for this role.`}
        {unverified + stale > 0 && ` ${unverified + stale} of this person's levels ${unverified + stale === 1 ? 'is' : 'are'} left out of capability because ${unverified + stale === 1 ? 'it rests' : 'they rest'} only on their own rating or ${unverified + stale === 1 ? 'is' : 'are'} out of date.`}
      </p>

      <SheetFooter className="mt-auto flex-wrap pt-6">
        {profileHref && (
          <Button variant="outline" asChild>
            <Link href={profileHref}>Capability profile</Link>
          </Button>
        )}
        {onOpenReview && <Button onClick={onOpenReview}>Open review</Button>}
      </SheetFooter>
    </>
  )
}
