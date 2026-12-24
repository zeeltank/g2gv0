'use client'

/**
 * Master setup: "Designations and grades", the thirteenth area. One group, no tabs, no switch.
 *
 *   - "Grades, in order": one row for each step of the ladder, in the order the organisation keeps it. Each row has two boxes, the grade (up to 20 characters) and the designation that goes
 *     with it (up to 60, optional), buttons to move it up or down and to remove it (each named for the grade: "Remove G2"), and under it the server's sentence when the row is wrong.
 *     "Add a grade" puts one more row at the end, up to 30. An empty list is not a mistake: it means no list, and the screen says so.
 *   - "Start from an example": the server's own example, "G1 to G5" (`detail.presets`), as a button. It fills the rows and saves nothing.
 *
 * The code of a grade is the server's: a row the server sent carries it and sends it back, a row that was just added has none, and no code is ever drawn. What the server refuses (an empty
 * grade, over 20 characters, a `<` or `>`, the same grade twice, a designation over 60 characters) comes back as a sentence for its row and is shown under that row, next to its own box.
 * "What this does" shows the server's own sentences and the ladder as Mobility will offer it, in order, each grade with its designation. What Mobility offers is never worked out here: the
 * server's one reader answers for Mobility and for this panel, so the screen and Mobility can never disagree. The ladder is the organisation's, the same for everybody, so no person can be
 * named in the panel. The line beside Save says that nobody's grade changes: nothing is enforced and nothing reads the ladder yet but the grade lists of internal jobs and promotions.
 */

import { useEffect, useId, useRef } from 'react'
import { ArrowDown, ArrowUp } from 'lucide-react'
import {
  DESIGNATION_MAX,
  GRADES_MAX,
  GRADES_PATH,
  addRow,
  applyPreset,
  canAdd,
  cleanDraft,
  designationMessage,
  designationPath,
  gradeMessage,
  gradePath,
  gradeText,
  moveRow,
  nameOf,
  readDraft,
  readPreview,
  removeRow,
  sameDraft,
  withDesignation,
  withGrade,
  wholeRowMessage,
  type DesignationGradesDraft,
} from '@/lib/master-setup/designation-grades'
import type { PolicyPayload } from '@/types/master-setup'
import { COPY } from './copy'
import type { PolicyFormProps, PolicyKind, PolicyPreviewProps } from './policy-kind'
import { FieldMessage, RuleRow } from './rule-controls'

const BUTTON =
  'inline-flex min-h-10 items-center rounded-lg border border-border bg-card px-3 text-sm font-medium text-foreground transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-50 sm:min-h-8'

const ICON_BUTTON =
  'inline-flex min-h-10 min-w-10 items-center justify-center rounded-lg border border-border bg-card text-foreground transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-50 sm:min-h-8 sm:min-w-8'

const BOX =
  'h-10 rounded-lg border border-input bg-transparent px-3 text-sm text-foreground outline-none transition-colors placeholder:text-muted-foreground focus-visible:border-primary/50 focus-visible:ring-4 focus-visible:ring-primary/10 disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:border-destructive sm:h-8'

const GRADE_BOX = `${BOX} w-28 shrink-0`

const DESIGNATION_BOX = `${BOX} min-w-0 max-w-md flex-1 basis-48`

/** Where focus goes once the rows have changed: a row's grade box or one of its buttons, or "Add a grade" when no row is left. */
type FocusAfter = { key: string; part: 'grade' | 'up' | 'down' } | 'add' | null

/** A row's key as part of an element id: letters, digits, dashes and underscores only. */
const idPart = (key: string): string => key.replace(/[^a-zA-Z0-9_-]/g, '_')

export function DesignationGradesForm({ detail, draft, onChange, errors, disabled }: PolicyFormProps<DesignationGradesDraft>) {
  const uid = useId()
  const list = useRef<HTMLDivElement>(null)
  const addButton = useRef<HTMLButtonElement>(null)
  const focusAfter = useRef<FocusAfter>(null)

  // After a row is added, taken out or moved, focus goes to the box or the button the person is working with: the button they pressed may have moved, and focus must not fall to the top of the page.
  useEffect(() => {
    const target = focusAfter.current
    if (target === null) return

    focusAfter.current = null

    if (target === 'add') {
      addButton.current?.focus()
      return
    }

    const row = Array.from(list.current?.querySelectorAll<HTMLElement>('[data-row]') ?? []).find((element) => element.getAttribute('data-row') === target.key)
    const wanted = row?.querySelector<HTMLButtonElement | HTMLInputElement>(`[data-part="${target.part}"]`)
    const usable = wanted && !wanted.disabled ? wanted : row?.querySelector<HTMLElement>('[data-part="grade"]')

    usable?.focus()
  }, [draft.rows])

  if (!draft.listed) return <p className="text-sm text-muted-foreground">{COPY.gradesNothingToSet}</p>

  const presets = detail.presets
  const full = !canAdd(draft)

  const add = () => {
    const next = addRow(draft)
    if (next === draft) return

    focusAfter.current = { key: next.rows[next.rows.length - 1].key, part: 'grade' }
    onChange(next)
  }

  const remove = (index: number) => {
    const neighbour = draft.rows[index + 1] ?? draft.rows[index - 1]

    focusAfter.current = neighbour ? { key: neighbour.key, part: 'grade' } : 'add'
    onChange(removeRow(draft, index))
  }

  const move = (index: number, by: -1 | 1) => {
    const next = moveRow(draft, index, by)
    if (next === draft) return

    focusAfter.current = { key: draft.rows[index].key, part: by === -1 ? 'up' : 'down' }
    onChange(next)
  }

  return (
    <div className="space-y-6">
      {draft.fromDefaults && <p className="text-sm text-muted-foreground">{COPY.gradesNothingSaved}</p>}

      {presets.length > 0 && !disabled && (
        <div className="space-y-3">
          {presets.map((preset) => {
            const hintId = `${uid}-example-${preset.key}`

            return (
              <div key={preset.key} className="space-y-1.5">
                <button type="button" aria-describedby={hintId} onClick={() => onChange(applyPreset(draft, preset))} className={BUTTON}>
                  {COPY.gradesStartFrom(preset.label)}
                </button>
                <p id={hintId} className="text-sm text-muted-foreground">{preset.hint}</p>
              </div>
            )
          })}
          <p className="text-sm text-muted-foreground">{COPY.gradesExamplesNote}</p>
        </div>
      )}

      <section aria-labelledby={`${uid}-grades`} className="space-y-1">
        <h3 id={`${uid}-grades`} className="text-sm font-semibold text-foreground">{COPY.gradesGroup}</h3>
        <div className="divide-y divide-border border-y border-border">
          <RuleRow label={COPY.gradesListLabel} hint={COPY.gradesListHint(GRADES_MAX, draft.gradeMax, DESIGNATION_MAX)} error={errors[GRADES_PATH]}>
            {(ids) => (
              <div ref={list} className="space-y-2">
                {draft.rows.length === 0 && <p className="text-sm text-muted-foreground">{COPY.gradesEmpty}</p>}

                {draft.rows.length > 0 && (
                  <div aria-hidden="true" className="hidden gap-2 text-sm text-muted-foreground sm:flex">
                    <span className="w-28 shrink-0">{COPY.gradesColumnGrade}</span>
                    <span>{COPY.gradesColumnDesignation}</span>
                  </div>
                )}

                <ul className="space-y-2">
                  {draft.rows.map((row, index) => {
                    const gradeError = gradeMessage(errors, index)
                    const designationError = designationMessage(errors, index)
                    const rowError = wholeRowMessage(errors, index)
                    const gradeErrorId = `${uid}-grade-${idPart(row.key)}-error`
                    const designationErrorId = `${uid}-designation-${idPart(row.key)}-error`
                    const rowErrorId = `${uid}-row-${idPart(row.key)}-error`
                    const name = nameOf(row, index, COPY.gradesName)

                    return (
                      <li key={row.key} data-row={row.key} className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <input
                            type="text"
                            autoComplete="off"
                            name={gradePath(index)}
                            className={GRADE_BOX}
                            aria-label={COPY.gradesGradeBox(index + 1)}
                            aria-invalid={gradeError !== null || rowError !== null || undefined}
                            aria-describedby={[ids.describedBy, gradeError !== null ? gradeErrorId : null, rowError !== null ? rowErrorId : null].filter(Boolean).join(' ') || undefined}
                            placeholder={COPY.gradesGradePlaceholder}
                            data-field={gradePath(index)}
                            data-part="grade"
                            maxLength={draft.gradeMax}
                            disabled={disabled}
                            value={row.grade}
                            onChange={(event) => onChange(withGrade(draft, index, event.target.value))}
                          />
                          <input
                            type="text"
                            autoComplete="off"
                            name={designationPath(index)}
                            className={DESIGNATION_BOX}
                            aria-label={COPY.gradesDesignationBox(name)}
                            aria-invalid={designationError !== null || undefined}
                            aria-describedby={designationError !== null ? designationErrorId : undefined}
                            placeholder={COPY.gradesDesignationPlaceholder}
                            data-field={designationPath(index)}
                            data-part="designation"
                            maxLength={DESIGNATION_MAX}
                            disabled={disabled}
                            value={row.designation}
                            onChange={(event) => onChange(withDesignation(draft, index, event.target.value))}
                          />
                          {!disabled && (
                            <>
                              <button type="button" data-part="up" onClick={() => move(index, -1)} disabled={index === 0} aria-label={COPY.gradesMoveUp(name)} className={ICON_BUTTON}>
                                <ArrowUp className="size-4" strokeWidth={1.5} aria-hidden="true" />
                              </button>
                              <button
                                type="button"
                                data-part="down"
                                onClick={() => move(index, 1)}
                                disabled={index === draft.rows.length - 1}
                                aria-label={COPY.gradesMoveDown(name)}
                                className={ICON_BUTTON}
                              >
                                <ArrowDown className="size-4" strokeWidth={1.5} aria-hidden="true" />
                              </button>
                              <button type="button" data-part="remove" onClick={() => remove(index)} aria-label={COPY.gradesRemoveGrade(name)} className={BUTTON}>
                                {COPY.gradesRemove}
                              </button>
                            </>
                          )}
                        </div>
                        {(gradeError !== null || designationError !== null || rowError !== null) && (
                          <div className="space-y-0.5">
                            {gradeError !== null && <FieldMessage id={gradeErrorId}>{gradeError}</FieldMessage>}
                            {designationError !== null && <FieldMessage id={designationErrorId}>{designationError}</FieldMessage>}
                            {rowError !== null && <FieldMessage id={rowErrorId}>{rowError}</FieldMessage>}
                          </div>
                        )}
                      </li>
                    )
                  })}
                </ul>

                {!disabled && (
                  <div className="flex flex-wrap items-center gap-3">
                    <button ref={addButton} type="button" onClick={add} disabled={full} className={BUTTON}>
                      {COPY.gradesAdd}
                    </button>
                    {full && <p className="text-sm text-muted-foreground">{COPY.gradesFull(GRADES_MAX)}</p>}
                  </div>
                )}
              </div>
            )}
          </RuleRow>
        </div>
      </section>
    </div>
  )
}

/** "What this does" for this area: the grades Mobility will offer, in order, each with its designation, in the server's own answer. */
export function DesignationGradesPreview({ result }: PolicyPreviewProps) {
  const { steps } = readPreview(result)

  if (steps.length === 0) return null

  return (
    <div aria-live="polite" aria-atomic="true" className="space-y-1.5">
      <p className="text-sm font-medium text-foreground">{COPY.gradesListTitle}</p>
      <ol className="list-decimal space-y-1 pl-5 text-sm text-foreground">
        {steps.map((step, index) => (
          <li key={`${index}:${step.grade}`} className="break-words">{gradeText(step.grade, step.designation)}</li>
        ))}
      </ol>
    </div>
  )
}

/** What the generic screen needs to know about this area. */
export const designationGradesKind: PolicyKind<DesignationGradesDraft> = {
  read: (raw: PolicyPayload | null, detail) => readDraft(raw, detail.settings),
  clean: cleanDraft,
  same: sameDraft,
  firstView: () => null,
  viewOfPath: () => null,
  focus: () => ({ id: null, name: null, daysPerYear: null, hasRule: true }),
  cycleMonth: () => null,
  Form: DesignationGradesForm,
  Preview: DesignationGradesPreview,
  byPerson: false,
  saveNote: COPY.gradesSaveNote,
}
