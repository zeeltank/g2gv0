'use client'

/**
 * "WHAT FINISHING THIS TASK SHOWS" - the task form's list of competencies a task is evidence of (Track EV-C, 7 Dec 2026).
 *
 * Several competencies per task, each with an optional level of 1 to 4 (no level = the task shows strength and is never a reason to move a level; level 5 does not exist on this
 * form). Saving replaces the whole set, so the panel keeps a DRAFT and has a visible Save and Undo, like the weights panel. Who may edit is the server's answer (`can_edit`), never a
 * guess: the assignee sees the list read-only, because the link decides what counts as evidence of them.
 *
 * It lives next to the existing "What this task builds" mapping (the duty's requirement for a role) and is a different thing: that says what the duty NEEDS, this says what THIS task,
 * once done and checked, is evidence OF.
 *
 * This file only DRAWS, from props (rendered tests need no session); task-evidence-links-panel.tsx adds the hook that loads and saves.
 */

import { useState } from 'react'

import { Button } from '@/components/ui/button'
import { SearchableSelect } from '@/components/ui/searchable-select'
import { Skeleton } from '@/components/ui/skeleton'
import { cn } from '@/lib/utils'
import { emptySentence, levelWord, ruleSentence, TASK_LEVELS, type DraftLink } from '@/lib/task/competency-links'
import type { TaskCompetencyChoice, TaskCompetencySuggestion, TaskCompetencyView } from '@/services/task/competency-links'

export interface TaskEvidenceLinksViewProps {
  loading: boolean
  view: TaskCompetencyView | null
  draft: DraftLink[]
  dirty: boolean
  saving: boolean
  error: string | null
  choices: TaskCompetencyChoice[]
  suggestions: TaskCompetencySuggestion[]
  onAdd: (choice: TaskCompetencyChoice | TaskCompetencySuggestion) => void
  onRemove: (competencyId: number) => void
  onLevel: (competencyId: number, level: number | null) => void
  onSave: () => void
  onUndo: () => void
  onReload: () => void
  /** The five levels in the organisation's own words (`useProficiencyNames`); the default set when not given. */
  levelNames?: Record<number, string>
}

const nameOf = (item: { name: string | null; code: string | null }) => item.name || item.code || 'A competency'

export function TaskEvidenceLinksView(props: TaskEvidenceLinksViewProps) {
  const { loading, view, draft, dirty, saving, error, choices, suggestions } = props
  const [picked, setPicked] = useState('')

  if (!view) {
    if (loading) return <Skeleton className="h-16 w-full" />

    return (
      <div className="flex flex-col items-start gap-2">
        <p role="alert" className="text-xs text-muted-foreground">{error ?? 'This could not be loaded.'}</p>
        <Button type="button" variant="outline" className="h-8 px-3 text-xs" onClick={props.onReload}>Try again</Button>
      </div>
    )
  }

  if (!view.ready) {
    return <p className="text-xs text-muted-foreground">Linking tasks to competencies is not available on this server yet.</p>
  }

  const canEdit = view.can_edit

  return (
    <div className="flex flex-col gap-3" data-testid="task-evidence-links">
      <p className="text-xs text-muted-foreground">{ruleSentence(view.rule, props.levelNames)}</p>

      {draft.length === 0 ? (
        <p className="text-xs text-muted-foreground">{emptySentence(canEdit)}</p>
      ) : (
        <ul className="flex flex-col gap-1.5">
          {draft.map((link) => (
            <li key={link.competency_id} className="flex flex-wrap items-center gap-x-3 gap-y-1.5 rounded-md border border-border bg-surface px-3 py-2">
              <span className="text-sm font-medium">{nameOf(link)}</span>
              {link.origin === 'duty' && <span className="rounded bg-muted px-1.5 text-[10px] font-semibold text-muted-foreground">From the duty</span>}
              {!link.usable && <span className="rounded bg-warning/10 px-1.5 text-[10px] font-semibold text-warning">Archived or not approved</span>}

              {canEdit ? (
                <div role="radiogroup" aria-label={`Level for ${nameOf(link)}`} className="ml-auto flex items-center gap-1">
                  {[null, ...TASK_LEVELS].map((level) => {
                    const on = (link.level ?? null) === level

                    return (
                      <button
                        key={level ?? 'none'}
                        type="button"
                        role="radio"
                        aria-checked={on}
                        title={levelWord(level, props.levelNames)}
                        onClick={() => props.onLevel(link.competency_id, level)}
                        className={cn(
                          'h-7 min-w-8 rounded-md border px-2 text-xs font-semibold',
                          on ? 'border-primary bg-primary/10 text-primary' : 'border-border text-muted-foreground hover:bg-muted',
                        )}
                      >
                        {level ?? 'None'}
                      </button>
                    )
                  })}
                  <button
                    type="button"
                    aria-label={`Remove ${nameOf(link)}`}
                    onClick={() => props.onRemove(link.competency_id)}
                    className="ml-1 h-7 rounded-md px-2 text-xs font-semibold text-destructive hover:bg-destructive/10"
                  >
                    Remove
                  </button>
                </div>
              ) : (
                <span className="ml-auto text-xs text-muted-foreground">{levelWord(link.level, props.levelNames)}</span>
              )}
            </li>
          ))}
        </ul>
      )}

      {canEdit && suggestions.length > 0 && (
        <div className="flex flex-col gap-1.5" data-testid="duty-suggestions">
          <p className="text-xs font-medium">From the duty this task belongs to</p>
          {suggestions.map((suggestion) => (
            <div key={suggestion.competency_id} className="flex items-center gap-2 text-sm">
              <span>{nameOf(suggestion)}</span>
              <Button type="button" variant="outline" className="h-7 px-2 text-xs" aria-label={`Add ${nameOf(suggestion)}`} onClick={() => props.onAdd(suggestion)}>Add</Button>
            </div>
          ))}
        </div>
      )}

      {canEdit && (
        <div className="flex flex-wrap items-center gap-2">
          <SearchableSelect
            options={choices.map((choice) => ({ label: nameOf(choice), value: String(choice.id), hint: choice.code }))}
            value={picked}
            onChange={setPicked}
            placeholder="Add a competency this task shows…"
            searchPlaceholder="Search competencies…"
            emptyMessage="No competency matches that search"
            className="w-72"
            aria-label="Add a competency"
          />
          <Button
            type="button"
            variant="outline"
            className="h-9 px-3 text-xs font-semibold"
            disabled={!picked}
            onClick={() => {
              const choice = choices.find((c) => String(c.id) === picked)
              if (choice) props.onAdd(choice)
              setPicked('')
            }}
          >
            Add
          </Button>
        </div>
      )}

      {canEdit ? (
        <div className="flex flex-wrap items-center gap-2">
          <Button type="button" className="h-9 px-4 text-xs font-semibold" disabled={!dirty || saving} onClick={props.onSave}>{saving ? 'Saving…' : 'Save'}</Button>
          <Button type="button" variant="outline" className="h-9 px-4 text-xs font-semibold" disabled={!dirty || saving} onClick={props.onUndo}>Undo</Button>
          {dirty && <span className="text-xs text-muted-foreground">You have changes that are not saved yet.</span>}
        </div>
      ) : (
        <p className="text-xs text-muted-foreground">Only the person who assigned this task, or a manager, can change this.</p>
      )}

      {error && <p role="alert" className="text-xs text-destructive">{error}</p>}
    </div>
  )
}
