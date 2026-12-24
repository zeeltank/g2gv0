'use client'

/**
 * Master setup: "Loss reasons", the eleventh area. Two groups, no tabs.
 *
 *   - "Reasons a deal can be lost": one row for each reason, in the order people see them. Each row has a box for the words (up to 60 characters), buttons to move it up or down and to
 *     remove it (each named for the reason: "Remove Price too high"), and under it the server's sentence when the row is wrong. "Add a reason" puts one more row at the end, up to 20.
 *     An empty list is not "no reasons": it means the standard reasons, and the screen says so.
 *   - "Start from an example": the server's own example, "Standard reasons" (`detail.presets`), as a button. It fills the rows and saves nothing; the switch is left as it is.
 *   - "Choosing a reason": one switch, "A reason is required before a deal can be marked Lost". Off, a reason written in words is still enough, and the line under the switch says so.
 *
 * The code of a reason is the server's: a row the server sent carries it and sends it back, a row that was just added has none, and no code is ever drawn. What the server refuses (empty
 * words, over 60 characters, a `<` or `>`, the same words twice) comes back as a sentence for its row and is shown under that row.
 * "What this does" shows the server's own sentences and the list a lost deal will offer, in order, with the words only. Which reasons a deal may be lost for is never worked out here: the
 * server's one reader answers for the pipeline, the validation and this panel, so the screen and the pipeline can never disagree. The list is the organisation's, the same for everybody,
 * so no person can be named in the panel. The line beside Save says that deals moved by an import, the sync or an automation are not checked for a reason.
 */

import { useEffect, useId, useRef } from 'react'
import { ArrowDown, ArrowUp } from 'lucide-react'
import { Switch } from '@/components/ui/switch'
import {
  REASONS_MAX,
  REASONS_PATH,
  REQUIRED_PATH,
  acceptDefaults,
  addRow,
  anyListed,
  applyPreset,
  canAdd,
  cleanDraft,
  labelPath,
  moveRow,
  nameOf,
  readDraft,
  readPreview,
  removeRow,
  rowMessages,
  sameDraft,
  withLabel,
  withRequired,
  type LossReasonsDraft,
} from '@/lib/master-setup/loss-reasons'
import type { PolicyPayload } from '@/types/master-setup'
import { COPY, joinWords } from './copy'
import type { PolicyFormProps, PolicyKind, PolicyPreviewProps } from './policy-kind'
import { FieldMessage, RuleRow } from './rule-controls'

const BUTTON =
  'inline-flex min-h-10 items-center rounded-lg border border-border bg-card px-3 text-sm font-medium text-foreground transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-50 sm:min-h-8'

const ICON_BUTTON =
  'inline-flex min-h-10 min-w-10 items-center justify-center rounded-lg border border-border bg-card text-foreground transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-50 sm:min-h-8 sm:min-w-8'

const REASON_BOX =
  'h-10 w-full max-w-md min-w-0 flex-1 rounded-lg border border-input bg-transparent px-3 text-sm text-foreground outline-none transition-colors placeholder:text-muted-foreground focus-visible:border-primary/50 focus-visible:ring-4 focus-visible:ring-primary/10 disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:border-destructive sm:h-8'

/** Where focus goes once the rows have changed: a row's box or one of its buttons, or "Add a reason" when no row is left. */
type FocusAfter = { key: string; part: 'label' | 'up' | 'down' } | 'add' | null

/** A row's key as part of an element id: letters, digits, dashes and underscores only. */
const idPart = (key: string): string => key.replace(/[^a-zA-Z0-9_-]/g, '_')

export function LossReasonsForm({ detail, draft, onChange, errors, disabled }: PolicyFormProps<LossReasonsDraft>) {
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
    const usable = wanted && !wanted.disabled ? wanted : row?.querySelector<HTMLElement>('[data-part="label"]')

    usable?.focus()
  }, [draft.rows])

  if (!anyListed(draft.listed)) return <p className="text-sm text-muted-foreground">{COPY.lossNothingToSet}</p>

  const presets = detail.presets
  const standardNames = joinWords(draft.standard)
  const full = !canAdd(draft)

  const add = () => {
    const next = addRow(draft)
    if (next === draft) return

    focusAfter.current = { key: next.rows[next.rows.length - 1].key, part: 'label' }
    onChange(next)
  }

  const remove = (index: number) => {
    const neighbour = draft.rows[index + 1] ?? draft.rows[index - 1]

    focusAfter.current = neighbour ? { key: neighbour.key, part: 'label' } : 'add'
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
      {draft.fromDefaults && (
        <div className="space-y-2">
          <p className="text-sm text-muted-foreground">{COPY.lossNothingSaved(standardNames)}</p>
          {!disabled && (
            <button type="button" onClick={() => onChange(acceptDefaults(draft))} className={BUTTON}>
              {COPY.useTheseValues}
            </button>
          )}
        </div>
      )}

      {draft.listed.reasons && presets.length > 0 && !disabled && (
        <div className="space-y-3">
          {presets.map((preset) => {
            const hintId = `${uid}-example-${preset.key}`

            return (
              <div key={preset.key} className="space-y-1.5">
                <button type="button" aria-describedby={hintId} onClick={() => onChange(applyPreset(draft, preset))} className={BUTTON}>
                  {COPY.lossStartFrom(preset.label)}
                </button>
                <p id={hintId} className="text-sm text-muted-foreground">{preset.hint}</p>
              </div>
            )
          })}
          <p className="text-sm text-muted-foreground">{COPY.lossExamplesNote}</p>
        </div>
      )}

      {draft.listed.reasons && (
        <section aria-labelledby={`${uid}-reasons`} className="space-y-1">
          <h3 id={`${uid}-reasons`} className="text-sm font-semibold text-foreground">{COPY.lossGroup}</h3>
          <div className="divide-y divide-border border-y border-border">
            <RuleRow label={COPY.lossListLabel} hint={COPY.lossListHint(REASONS_MAX, draft.labelMax)} error={errors[REASONS_PATH]}>
              {(ids) => (
                <div ref={list} className="space-y-2">
                  {draft.rows.length === 0 && draft.standard.length > 0 && <p className="text-sm text-muted-foreground">{COPY.lossEmpty(standardNames)}</p>}

                  <ul className="space-y-2">
                    {draft.rows.map((row, index) => {
                      const messages = rowMessages(errors, index)
                      const messageId = `${uid}-reason-${idPart(row.key)}-error`
                      const name = nameOf(row, index, COPY.lossName)

                      return (
                        <li key={row.key} data-row={row.key} className="space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <input
                              type="text"
                              autoComplete="off"
                              name={labelPath(index)}
                              className={REASON_BOX}
                              aria-label={COPY.lossBox(index + 1)}
                              aria-invalid={messages.length > 0 || undefined}
                              aria-describedby={[ids.describedBy, messages.length > 0 ? messageId : null].filter(Boolean).join(' ') || undefined}
                              data-field={labelPath(index)}
                              data-part="label"
                              maxLength={draft.labelMax}
                              disabled={disabled}
                              value={row.label}
                              onChange={(event) => onChange(withLabel(draft, index, event.target.value))}
                            />
                            {!disabled && (
                              <>
                                <button type="button" data-part="up" onClick={() => move(index, -1)} disabled={index === 0} aria-label={COPY.lossMoveUp(name)} className={ICON_BUTTON}>
                                  <ArrowUp className="size-4" strokeWidth={1.5} aria-hidden="true" />
                                </button>
                                <button
                                  type="button"
                                  data-part="down"
                                  onClick={() => move(index, 1)}
                                  disabled={index === draft.rows.length - 1}
                                  aria-label={COPY.lossMoveDown(name)}
                                  className={ICON_BUTTON}
                                >
                                  <ArrowDown className="size-4" strokeWidth={1.5} aria-hidden="true" />
                                </button>
                                <button type="button" data-part="remove" onClick={() => remove(index)} aria-label={COPY.lossRemoveReason(name)} className={BUTTON}>
                                  {COPY.lossRemove}
                                </button>
                              </>
                            )}
                          </div>
                          {messages.length > 0 && (
                            <div id={messageId} className="space-y-0.5">
                              {messages.map((message) => (
                                <FieldMessage key={message}>{message}</FieldMessage>
                              ))}
                            </div>
                          )}
                        </li>
                      )
                    })}
                  </ul>

                  {!disabled && (
                    <div className="flex flex-wrap items-center gap-3">
                      <button ref={addButton} type="button" onClick={add} disabled={full} className={BUTTON}>
                        {COPY.lossAdd}
                      </button>
                      {full && <p className="text-sm text-muted-foreground">{COPY.lossFull(REASONS_MAX)}</p>}
                    </div>
                  )}
                </div>
              )}
            </RuleRow>
          </div>
        </section>
      )}

      {draft.listed.required && (
        <section aria-labelledby={`${uid}-required`} className="space-y-1">
          <h3 id={`${uid}-required`} className="text-sm font-semibold text-foreground">{COPY.lossRequiredGroup}</h3>
          <div className="divide-y divide-border border-y border-border">
            <RuleRow label={COPY.lossRequiredRow} error={errors[REQUIRED_PATH]} hint={draft.required ? COPY.lossRequiredOnHint : COPY.lossRequiredOffHint}>
              {(ids) => (
                <label className="inline-flex min-h-10 items-center gap-3 sm:min-h-8">
                  <Switch
                    checked={draft.required}
                    disabled={disabled}
                    aria-label={COPY.lossRequiredSwitch}
                    aria-invalid={Boolean(errors[REQUIRED_PATH]) || undefined}
                    aria-describedby={ids.describedBy}
                    data-field={REQUIRED_PATH}
                    onChange={(event) => onChange(withRequired(draft, event.target.checked))}
                  />
                  <span className="text-sm text-foreground">{COPY.lossRequiredSwitch}</span>
                </label>
              )}
            </RuleRow>
          </div>
        </section>
      )}
    </div>
  )
}

/** "What this does" for this area: the list a lost deal will offer, in order, with the words only, in the server's own answer. */
export function LossReasonsPreview({ result }: PolicyPreviewProps) {
  const { reasons } = readPreview(result)

  if (reasons.length === 0) return null

  return (
    <div aria-live="polite" aria-atomic="true" className="space-y-1.5">
      <p className="text-sm font-medium text-foreground">{COPY.lossListTitle}</p>
      <ol className="list-decimal space-y-1 pl-5 text-sm text-foreground">
        {reasons.map((words, index) => (
          <li key={`${index}:${words}`} className="break-words">{words}</li>
        ))}
      </ol>
    </div>
  )
}

/** What the generic screen needs to know about this area. */
export const lossReasonsKind: PolicyKind<LossReasonsDraft> = {
  read: (raw: PolicyPayload | null, detail) => readDraft(raw, detail.settings),
  clean: cleanDraft,
  same: sameDraft,
  firstView: () => null,
  viewOfPath: () => null,
  focus: () => ({ id: null, name: null, daysPerYear: null, hasRule: true }),
  cycleMonth: () => null,
  Form: LossReasonsForm,
  Preview: LossReasonsPreview,
  byPerson: false,
  saveNote: COPY.lossSaveNote,
}
