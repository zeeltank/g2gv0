'use client'

import { useState } from 'react'

import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'
import { cn } from '@/lib/utils'
import {
  DESCRIPTION_LIMIT,
  descriptionLength,
  descriptionLine,
  levelTitle,
  overLimitSentence,
} from '@/lib/competency/level-display'
import { ENGINE_LEVELS } from '@/lib/competency/proficiency-scale'
import type { CompetencyProficiencyLevel, CompetencyProficiencyLevelInput } from '@/services/competency/library'

/**
 * "WHAT EACH LEVEL LOOKS LIKE" (FO7, 7 Dec 2026; owner points 6 and 19; gap GAP4: "two raters give a different 3").
 *
 * A competency can say, in a sentence per level, what someone at that level can do. Raters then choose a 3 against the same words. The five levels and their words (Awareness ... Strategic
 * Leadership, QF18) are the ones the engine uses; a level may be left empty and then simply inherits the organisation's own wording. One description is at most 500 characters and is
 * REFUSED over that - never cut - with a sentence that names the level.
 *
 * Three parts, all props-only so they are tested rendered:
 *   CompetencyLevelDescriptions  the five rows (editable, or read-only), used inside the competency form and inside the drawer section;
 *   CompetencyLevelsSection      the drawer's section: the rows plus Save and Undo changes (as the weights panel has them), read-only for a person who may not edit;
 *   LevelDescriptionLine         the one quiet line the rating screens print under a control.
 */

/** One row in the editor: what is typed, the observable signs that were stored (carried, not edited here), and what the level inherits. */
export interface LevelDraft {
  level: number
  descriptor: string
  indicators: string
  default_descriptor: string | null
}

/** Always the five levels, in order, from whatever the server sent (nothing, on a new competency). */
export function draftFrom(levels: Array<Partial<CompetencyProficiencyLevel> & { level: number }> | null | undefined): LevelDraft[] {
  return ENGINE_LEVELS.map((level) => {
    const own = (levels ?? []).find((l) => Number(l.level) === level)
    return {
      level,
      descriptor: own?.descriptor ?? '',
      indicators: own?.indicators ?? '',
      default_descriptor: own?.default_descriptor ?? null,
    }
  })
}

/** Has anything the author types changed? Surrounding spaces do not count: the server keeps neither. */
export function draftChanged(now: LevelDraft[], saved: LevelDraft[]): boolean {
  return now.some((row, i) => row.descriptor.trim() !== (saved[i]?.descriptor ?? '').trim())
}

/** The sentence for the first level over the limit, or null. The same words the server answers with. */
export function firstOverLimit(rows: LevelDraft[]): string | null {
  for (const row of rows) {
    const sentence = overLimitSentence(row.level, row.descriptor)
    if (sentence) return sentence
  }
  return null
}

/**
 * What a save sends: ALL FIVE rows, the empty ones too - that is what lets a level be cleared (the server deletes a level whose text is empty). The stored observable signs are sent back as
 * they were loaded: this editor does not show them, and leaving the key out would clear them.
 */
export function toInputs(rows: LevelDraft[]): CompetencyProficiencyLevelInput[] {
  return rows.map((row) => ({ level: row.level, descriptor: row.descriptor.trim(), indicators: row.indicators.trim() }))
}

/** How many of the five levels carry text of their own. */
export function describedCount(rows: LevelDraft[]): number {
  return rows.filter((row) => row.descriptor.trim() !== '').length
}

type Words = Record<number, string>

export interface CompetencyLevelDescriptionsProps {
  rows: LevelDraft[]
  /** The words for levels 1-5 (QF18). */
  names: Words
  /** Show the text only: no boxes. For a person without the edit right. */
  readOnly?: boolean
  disabled?: boolean
  onChange?: (level: number, text: string) => void
}

/** The five rows. In the form it sits inside the competency's own Save; in the drawer it sits inside CompetencyLevelsSection. */
export function CompetencyLevelDescriptions({ rows, names, readOnly = false, disabled = false, onChange }: CompetencyLevelDescriptionsProps) {
  return (
    <div className="flex flex-col gap-3" data-testid="level-rows">
      {rows.map((row) => {
        const described = row.descriptor.trim() !== ''
        const title = levelTitle(row.level, names)
        const over = overLimitSentence(row.level, row.descriptor)
        const length = descriptionLength(row.descriptor)

        return (
          <div key={row.level} className="min-w-0 space-y-2 rounded-lg border border-border bg-background p-3" data-testid={`level-row-${row.level}`}>
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-bold text-foreground">{title}</span>
              <span className="text-[11px] font-medium text-muted-foreground">{described ? 'Described for this competency' : 'Uses the organisation wording'}</span>
            </div>

            {readOnly ? (
              described ? (
                <p className="whitespace-pre-line text-sm leading-relaxed text-foreground" data-testid={`level-text-${row.level}`}>
                  {row.descriptor}
                </p>
              ) : (
                <p className="text-sm leading-relaxed text-muted-foreground" data-testid={`level-text-${row.level}`}>
                  {row.default_descriptor ? `Organisation wording: ${row.default_descriptor}` : 'Not described.'}
                </p>
              )
            ) : (
              <>
                <Textarea
                  size="sm"
                  rows={2}
                  value={row.descriptor}
                  disabled={disabled}
                  aria-label={`${title} description`}
                  aria-invalid={over ? true : undefined}
                  placeholder={row.default_descriptor ?? 'What someone at this level can do'}
                  data-testid={`level-input-${row.level}`}
                  onChange={(event) => onChange?.(row.level, event.target.value)}
                  className="bg-background"
                />
                <div className="flex items-center justify-between gap-2">
                  <span className={cn('text-[11px] tabular-nums', over ? 'font-semibold text-destructive' : 'text-muted-foreground')} data-testid={`level-count-${row.level}`}>
                    {length} of {DESCRIPTION_LIMIT} characters
                  </span>
                </div>
                {over && (
                  <p role="alert" className="text-xs font-medium text-destructive" data-testid={`level-over-${row.level}`}>
                    {over}
                  </p>
                )}
                {!described && row.default_descriptor && (
                  <p className="text-[11px] leading-relaxed text-muted-foreground">Organisation wording: {row.default_descriptor}</p>
                )}
              </>
            )}

            {row.indicators.trim() !== '' && (
              <p className="text-[11px] leading-relaxed text-muted-foreground" data-testid={`level-signs-${row.level}`}>
                Observable signs: {row.indicators}
              </p>
            )}
          </div>
        )
      })}
    </div>
  )
}

export interface CompetencyLevelsSectionProps {
  /** The five levels as the server sent them. */
  levels: CompetencyProficiencyLevel[]
  names: Words
  /** May this person change them? The server decides in the end; this keeps boxes and buttons from being offered to someone it would refuse. */
  canEdit: boolean
  saving: boolean
  message?: string | null
  error?: string | null
  /** All five rows; an empty one clears its level. */
  onSave: (rows: CompetencyProficiencyLevelInput[]) => void
}

const signatureOf = (levels: CompetencyProficiencyLevel[]) => levels.map((l) => `${l.level}:${l.descriptor ?? ''}|${l.indicators ?? ''}`).join('\n')

/** The drawer's section: the rows, Save and Undo changes, and the read-only note. */
export function CompetencyLevelsSection({ levels, names, canEdit, saving, message, error, onSave }: CompetencyLevelsSectionProps) {
  const [draft, setDraft] = useState<LevelDraft[]>(() => draftFrom(levels))
  // When the saved levels change (after a save, or another competency), the boxes follow them. Done while rendering, guarded by the signature it last saw (React's own pattern for state that tracks a prop).
  const [seen, setSeen] = useState(() => signatureOf(levels))
  if (seen !== signatureOf(levels)) {
    setSeen(signatureOf(levels))
    setDraft(draftFrom(levels))
  }

  const saved = draftFrom(levels)
  const changed = draftChanged(draft, saved)
  const refusal = firstOverLimit(draft)
  const described = describedCount(canEdit ? draft : saved)

  return (
    <section aria-label="What each level looks like" className="flex min-w-0 flex-col gap-3" data-testid="level-descriptions">
      <div>
        <h3 className="text-sm font-bold text-foreground">What each level looks like</h3>
        <p className="mt-1 text-xs text-muted-foreground" data-testid="level-intro">
          Say in a sentence what someone at each level can do for this competency, so two people who give a 3 mean the same thing. A level you leave empty keeps the organisation&apos;s wording.
        </p>
        <p className="mt-1 text-xs font-medium text-foreground" data-testid="level-count">
          {described === 0 ? 'No level is described for this competency yet.' : `${described} of 5 levels are described for this competency.`}
        </p>
      </div>

      <CompetencyLevelDescriptions
        rows={canEdit ? draft : saved}
        names={names}
        readOnly={!canEdit}
        disabled={saving}
        onChange={(level, text) => setDraft((rows) => rows.map((row) => (row.level === level ? { ...row, descriptor: text } : row)))}
      />

      {canEdit ? (
        <div className="flex flex-wrap items-center gap-2">
          <Button disabled={saving || !changed || refusal !== null} onClick={() => onSave(toInputs(draft))} className="h-9 font-semibold" data-testid="level-save">
            {saving ? 'Saving...' : 'Save descriptions'}
          </Button>
          <Button variant="outline" disabled={saving || !changed} onClick={() => setDraft(draftFrom(levels))} className="h-9 font-semibold" data-testid="level-undo">
            Undo changes
          </Button>
        </div>
      ) : (
        <p className="text-xs text-muted-foreground" data-testid="level-read-only">
          Only HR and administrators can change these descriptions.
        </p>
      )}

      {(message || error) && (
        <p
          className={cn(
            'rounded-lg border px-3 py-2 text-xs font-medium',
            error ? 'border-destructive/30 bg-destructive/5 text-destructive' : 'border-emerald-500/30 bg-emerald-500/5 text-emerald-600',
          )}
          data-testid="level-message"
        >
          {error || message}
        </p>
      )}
    </section>
  )
}

/**
 * The one quiet line under a rating control: "Level 3 - Applied Expertise: Works alone and teaches the people around them." Nothing at all when the competency has no description for that
 * level, so a competency nobody described shows nothing new.
 */
export function LevelDescriptionLine({ level, text, names, testId, className }: { level: number | null | undefined; text: string | null | undefined; names: Words; testId?: string; className?: string }) {
  const line = descriptionLine(level, text, names)
  if (line === null) return null
  return (
    <p className={cn('text-[11px] leading-relaxed text-muted-foreground', className)} data-testid={testId ?? 'level-line'}>
      {line}
    </p>
  )
}
