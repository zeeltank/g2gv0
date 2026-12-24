'use client'

/**
 * "Add tag" on the ticked candidates: type a tag or pick one already in use, add and remove several at once, apply.
 *
 * The suggestions come from GET /talent/application-tags; the tags that can be removed are the ones the ticked candidates already carry (what the list shows),
 * so nothing is offered that nobody has. A tag is checked here with the same rule as the server (1 to 40 characters, letters, digits, space and - _ / & .), so a
 * mistake is said beside the box before anything is sent. What is typed in the box when Apply is pressed counts: it is checked and added, not dropped.
 * After a success the Recruitment list asks again, so the tags show.
 */

import * as React from 'react'
import { X } from 'lucide-react'

import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Skeleton } from '@/components/ui/skeleton'
import { useApplicationTags, useChangeTags } from '@/hooks/use-recruitment-bulk'
import {
  TAGS_PER_CANDIDATE_MAX,
  TAG_HINT,
  candidatesIn,
  checkTag,
  sameTag,
  selectionSentence,
} from '@/services/talent/recruitment-bulk'
import {
  BulkDialogFrame,
  BulkRefusal,
  ChangeResult,
  FailureAlert,
  failureSentence,
  fieldRule,
  selectedSentence,
  type BulkCandidate,
  type BulkDialogProps,
} from './bulk-dialog-parts'

export const TAGS_REFUSED = 'You do not have permission to change tags.'

/** A tag asked for, checked against the rule and against what is already in the lists. */
function planAdd(adding: string[], removing: string[], raw: string): { ok: true; tag: string } | { ok: false; message: string } {
  const checked = checkTag(raw)
  if (!checked.ok) return checked
  if (adding.some((tag) => sameTag(tag, checked.tag))) return { ok: false, message: 'That tag is already in the list to add.' }
  if (removing.some((tag) => sameTag(tag, checked.tag))) return { ok: false, message: 'That tag is marked to be removed. Unmark it first.' }
  if (adding.length >= TAGS_PER_CANDIDATE_MAX) return { ok: false, message: `You can add at most ${TAGS_PER_CANDIDATE_MAX} tags at a time: that is the most one candidate can have.` }
  return { ok: true, tag: checked.tag }
}

/** The tags the ticked candidates carry, most common first, each with how many of them have it. */
function tagsOn(candidates: BulkCandidate[]): Array<{ tag: string; on: number }> {
  const found = new Map<string, { tag: string; on: number }>()
  for (const candidate of candidates) {
    const seen = new Set<string>()
    for (const tag of candidate.tags) {
      const key = tag.trim().toLowerCase()
      if (key === '' || seen.has(key)) continue
      seen.add(key)
      const existing = found.get(key)
      if (existing) existing.on += 1
      else found.set(key, { tag: tag.trim(), on: 1 })
    }
  }
  return [...found.values()].sort((a, b) => b.on - a.on || a.tag.localeCompare(b.tag))
}

function listOf(tags: string[]): string {
  return tags.join(', ')
}

export function BulkTagDialog(props: BulkDialogProps) {
  const refusal = selectionSentence('tags', props.candidates.length)
  if (refusal) return <BulkRefusal title="Add or remove tags" sentence={refusal} onClose={props.onClose} onCloseAutoFocus={props.onCloseAutoFocus} />
  return <TagForm {...props} />
}

function TagForm({ candidates, onClose, onCloseAutoFocus }: BulkDialogProps) {
  const ids = React.useId()
  const inputId = `${ids}-tag`
  const hintId = `${ids}-tag-hint`
  const errorId = `${ids}-tag-error`
  const suggestions = useApplicationTags(true)
  const change = useChangeTags()
  const [input, setInput] = React.useState('')
  const [inputError, setInputError] = React.useState<string | null>(null)
  const [adding, setAdding] = React.useState<string[]>([])
  const [removing, setRemoving] = React.useState<string[]>([])
  const [applied, setApplied] = React.useState<{ add: string[]; remove: string[] } | null>(null)

  const count = candidates.length
  const removable = React.useMemo(() => tagsOn(candidates), [candidates])
  const nothingToApply = adding.length === 0 && removing.length === 0 && input.trim() === ''

  const addTag = (raw: string): boolean => {
    const planned = planAdd(adding, removing, raw)
    if (!planned.ok) {
      setInputError(planned.message)
      return false
    }
    setAdding((current) => [...current, planned.tag])
    setInputError(null)
    change.clearFailure()
    return true
  }

  const addTyped = () => {
    if (addTag(input)) setInput('')
  }

  const toggleRemove = (tag: string) => {
    if (removing.some((item) => sameTag(item, tag))) {
      setRemoving((current) => current.filter((item) => !sameTag(item, tag)))
      return
    }
    if (adding.some((item) => sameTag(item, tag))) {
      setInputError('That tag is in the list to add. Take it out of that list first.')
      return
    }
    setInputError(null)
    change.clearFailure()
    setRemoving((current) => [...current, tag])
  }

  const apply = async () => {
    let add = adding
    if (input.trim() !== '') {
      const planned = planAdd(adding, removing, input)
      if (!planned.ok) {
        setInputError(planned.message)
        return
      }
      add = [...adding, planned.tag]
      setAdding(add)
      setInput('')
    }
    setInputError(null)
    const answer = await change.run(candidates.map((candidate) => candidate.id), { add, remove: removing })
    if (answer) setApplied({ add, remove: removing })
  }

  // The server's 422 is one sentence with no field name. Whatever it says about tags goes under the box; what it says about the candidates goes on top.
  const rule = fieldRule(change.failure, ['add', 'remove'], (sentence) => (/candidate/i.test(sentence) ? null : 'add'))
  const fieldError = inputError ?? rule?.sentence ?? null
  const formError = failureSentence(change.failure, { refused: TAGS_REFUSED, rule })
  const done = change.result
  const suggested = (suggestions.data ?? []).filter((row) => !adding.some((tag) => sameTag(tag, row.tag)))

  return (
    <BulkDialogFrame
      title="Add or remove tags"
      description={selectedSentence(count)}
      busy={change.busy}
      onClose={onClose}
      onCloseAutoFocus={onCloseAutoFocus}
      footer={
        done && applied ? (
          <Button type="button" onClick={onClose}>
            Close
          </Button>
        ) : (
          <>
            <Button type="button" variant="outline" disabled={change.busy} onClick={onClose}>
              Cancel
            </Button>
            <Button type="button" disabled={change.busy || nothingToApply} onClick={() => void apply()}>
              {change.busy ? 'Applying…' : 'Apply tags'}
            </Button>
          </>
        )
      }
    >
      {done && applied ? (
        <ChangeResult
          sentence={`Tags changed for ${candidatesIn(done.updated)}.${applied.add.length > 0 ? ` Added: ${listOf(applied.add)}.` : ''}${applied.remove.length > 0 ? ` Removed: ${listOf(applied.remove)}.` : ''}`}
          change={done}
          candidates={candidates}
        />
      ) : (
        <>
          <FailureAlert sentence={formError} />

          <div className="flex flex-col gap-1.5">
            <label htmlFor={inputId} className="text-sm font-medium text-foreground">
              Add a tag
            </label>
            <div className="flex items-start gap-2">
              <Input
                id={inputId}
                value={input}
                readOnly={change.busy}
                placeholder="For example Strong fit"
                aria-invalid={fieldError ? true : undefined}
                aria-describedby={fieldError ? `${errorId} ${hintId}` : hintId}
                onChange={(event) => {
                  setInput(event.target.value)
                  setInputError(null)
                  change.clearFailure()
                }}
                onKeyDown={(event) => {
                  if (event.key !== 'Enter') return
                  event.preventDefault()
                  addTyped()
                }}
              />
              <Button type="button" variant="outline" disabled={change.busy || input.trim() === ''} onClick={addTyped}>
                Add
              </Button>
            </div>
            {fieldError && (
              <p id={errorId} role="alert" className="text-sm text-destructive">
                {fieldError}
              </p>
            )}
            <p id={hintId} className="text-xs text-muted-foreground">
              {TAG_HINT}
            </p>
          </div>

          {adding.length > 0 && (
            <div role="group" aria-label="Tags to add" className="flex flex-col gap-1.5">
              <p className="text-sm font-medium text-foreground">Will be added</p>
              <ul className="flex flex-wrap gap-2">
                {adding.map((tag) => (
                  <li key={tag} className="inline-flex h-7 items-center gap-1 rounded-md border border-border bg-background pl-2 text-sm text-foreground">
                    {tag}
                    <button
                      type="button"
                      aria-label={`Do not add ${tag}`}
                      disabled={change.busy}
                      className="inline-flex size-6 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      onClick={() => setAdding((current) => current.filter((item) => item !== tag))}
                    >
                      <X className="size-3.5" aria-hidden="true" />
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}

          <div role="group" aria-label="Tags already in use" className="flex flex-col gap-1.5">
            <p className="text-sm font-medium text-foreground">Tags already in use</p>
            {suggestions.failure ? (
              <div role="alert" className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
                <span>{suggestions.failure.kind === 'refused' ? 'You may not see the tags in use, but you can still type one.' : `The tags in use could not be loaded. ${suggestions.failure.message}`}</span>
                {suggestions.failure.kind !== 'refused' && (
                  <Button type="button" variant="outline" size="sm" onClick={suggestions.retry}>
                    Retry
                  </Button>
                )}
              </div>
            ) : suggestions.loading ? (
              <div aria-busy="true" className="flex gap-2">
                <span className="sr-only">Loading the tags in use…</span>
                <Skeleton className="h-7 w-20" />
                <Skeleton className="h-7 w-24" />
                <Skeleton className="h-7 w-16" />
              </div>
            ) : suggested.length === 0 ? (
              <p className="text-sm text-muted-foreground">{(suggestions.data ?? []).length === 0 ? 'No tags are in use yet. Type the first one above.' : 'Every tag in use is already in the list.'}</p>
            ) : (
              <ul className="flex flex-wrap gap-2">
                {suggested.map((row) => (
                  <li key={row.tag}>
                    <Button type="button" variant="outline" size="sm" disabled={change.busy} onClick={() => addTag(row.tag)}>
                      {row.tag}{' '}
                      <span className="text-muted-foreground">{`(${row.count})`}</span>
                    </Button>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div role="group" aria-label="Tags to remove" className="flex flex-col gap-1.5">
            <p className="text-sm font-medium text-foreground">Remove a tag</p>
            {removable.length === 0 ? (
              <p className="text-sm text-muted-foreground">{count === 1 ? 'This candidate has no tags.' : 'None of these candidates has a tag.'}</p>
            ) : (
              <ul className="flex flex-wrap gap-2">
                {removable.map((row) => {
                  const marked = removing.some((tag) => sameTag(tag, row.tag))
                  return (
                    <li key={row.tag}>
                      <Button type="button" variant={marked ? 'default' : 'outline'} size="sm" aria-pressed={marked} disabled={change.busy} onClick={() => toggleRemove(row.tag)}>
                        {row.tag}{' '}
                        <span className={marked ? 'text-primary-foreground/80' : 'text-muted-foreground'}>{`(${row.on} of ${count})`}</span>
                      </Button>
                    </li>
                  )
                })}
              </ul>
            )}
            {removing.length > 0 && <p className="text-xs text-muted-foreground">{`Will be removed: ${listOf(removing)}.`}</p>}
          </div>
        </>
      )}
    </BulkDialogFrame>
  )
}
