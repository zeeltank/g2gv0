'use client'

/**
 * Master setup: "Keeping time of documents", the Documents area. One group, one box, no tabs.
 *
 *   - "Mark a document for review this many days after it was added": a whole number of days from 30 to 36500, or empty for no keeping time. The plain note under the heading says what
 *     marking is: nothing is deleted and nobody is told, a marked document just shows a note so a person can decide.
 *
 * What the server refuses (29 days, 36501, a word) comes back as a sentence for the box and is shown under it. Nothing is saved yet shows one line and "Use this value", so an organisation can keep
 * the empty box as its own choice, as the Credential reminders screen lets it keep its starting numbers. Which day a document is kept until, and from which day it is marked, is never worked out here:
 * "What this does" shows the server's own sentence ("A document added on 1 Jan 2027 is kept until 1 Jan 2028 and marked from 2 Jan 2028."), the one the document lists are answered by, so the screen
 * and the library can never disagree. The days are the same for everybody, so no person can be named in the panel. The box and the button are 44 pixels high: a thumb can reach them.
 */

import { useId, useState } from 'react'
import {
  KEEP_DAYS_PATH,
  acceptDefaults,
  cleanDraft,
  daysOf,
  isTyping,
  readDraft,
  readPreview,
  sameDraft,
  showDays,
  withKeepDays,
  type DocumentRetentionDraft,
} from '@/lib/master-setup/document-retention'
import type { PolicyPayload } from '@/types/master-setup'
import { COPY } from './copy'
import type { PolicyFormProps, PolicyKind, PolicyPreviewProps } from './policy-kind'
import { RuleRow } from './rule-controls'

const BUTTON =
  'inline-flex min-h-11 items-center rounded-lg border border-border bg-card px-4 text-sm font-medium text-foreground transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-50'

const INPUT =
  'h-11 w-28 rounded-lg border border-input bg-transparent px-3 text-right text-sm tabular-nums text-foreground outline-none transition-colors placeholder:text-muted-foreground focus-visible:border-primary/50 focus-visible:ring-4 focus-visible:ring-primary/10 disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:border-destructive'

/**
 * The number of days, as a box that may be empty. What is typed is kept here until it is a number; the rule's number is shown again when the rule changes from outside (the history, "Use this
 * value") and when the box loses focus with something in it ("007" shows "7"). An empty box is an answer: no keeping time.
 */
function KeepDaysBox({ value, onValue, disabled, invalid, describedBy }: {
  value: number | null
  onValue: (value: number | null) => void
  disabled: boolean
  invalid: boolean
  describedBy: string | undefined
}) {
  const [text, setText] = useState(() => showDays(value))
  const [seen, setSeen] = useState(value)

  // The rule changed from outside: show its number, unless the box already says it.
  if (seen !== value) {
    setSeen(value)
    if (daysOf(text) !== value) setText(showDays(value))
  }

  const change = (next: string) => {
    if (!isTyping(next)) return

    setText(next)
    onValue(daysOf(next))
  }

  const blur = () => {
    if (text.trim() === '') return
    setText(showDays(value))
  }

  return (
    <span className="inline-flex items-center gap-2">
      <input
        type="text"
        inputMode="numeric"
        autoComplete="off"
        name={KEEP_DAYS_PATH}
        className={INPUT}
        aria-label={COPY.retentionLabel}
        aria-invalid={invalid || undefined}
        aria-describedby={describedBy}
        data-field={KEEP_DAYS_PATH}
        placeholder={COPY.retentionEmpty}
        disabled={disabled}
        value={text}
        onChange={(event) => change(event.target.value)}
        onBlur={blur}
      />
      {value !== null && <span className="text-sm text-muted-foreground">{COPY.retentionUnit(value)}</span>}
    </span>
  )
}

export function DocumentRetentionForm({ draft, onChange, errors, disabled }: PolicyFormProps<DocumentRetentionDraft>) {
  const uid = useId()

  if (!draft.listed) return <p className="text-sm text-muted-foreground">{COPY.retentionNothingToSet}</p>

  return (
    <div className="space-y-6">
      {draft.fromDefaults && (
        <div className="space-y-2">
          <p className="text-sm text-muted-foreground">{COPY.retentionNothingSaved}</p>
          {!disabled && (
            <button type="button" onClick={() => onChange(acceptDefaults(draft))} className={BUTTON}>
              {COPY.retentionUseThisValue}
            </button>
          )}
        </div>
      )}

      <section aria-labelledby={`${uid}-group`} className="space-y-1">
        <h3 id={`${uid}-group`} className="text-sm font-semibold text-foreground">{COPY.retentionGroup}</h3>
        <p className="text-sm text-muted-foreground">{COPY.retentionNote}</p>
        <div className="divide-y divide-border border-y border-border">
          <RuleRow label={COPY.retentionLabel} hint={COPY.retentionHint(draft.bounds.min, draft.bounds.max)} error={errors[KEEP_DAYS_PATH]}>
            {(ids) => (
              <KeepDaysBox
                value={draft.keep_days}
                onValue={(value) => onChange(withKeepDays(draft, value))}
                disabled={disabled}
                invalid={Boolean(errors[KEEP_DAYS_PATH])}
                describedBy={ids.describedBy}
              />
            )}
          </RuleRow>
        </div>
      </section>
    </div>
  )
}

/** "What this does" for this area: the server's own worked sentence, when the box holds a number. Nothing for an empty box: the server's sentences above say there is no keeping time. */
export function DocumentRetentionPreview({ result }: PolicyPreviewProps) {
  const { sentences } = readPreview(result)

  if (sentences.length === 0) return null

  return (
    <div aria-live="polite" aria-atomic="true">
      <ul className="space-y-1.5 text-sm text-foreground">
        {sentences.map((sentence) => (
          <li key={sentence}>{sentence}</li>
        ))}
      </ul>
    </div>
  )
}

/** What the generic screen needs to know about this area. */
export const documentRetentionKind: PolicyKind<DocumentRetentionDraft> = {
  read: (raw: PolicyPayload | null, detail) => readDraft(raw, detail.settings),
  clean: cleanDraft,
  same: sameDraft,
  firstView: () => null,
  viewOfPath: () => null,
  focus: () => ({ id: null, name: null, daysPerYear: null, hasRule: true }),
  cycleMonth: () => null,
  Form: DocumentRetentionForm,
  Preview: DocumentRetentionPreview,
  byPerson: false,
  saveNote: COPY.retentionSaveNote,
}
