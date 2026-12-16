'use client'

import { useEffect, useRef, type KeyboardEvent } from 'react'
import { Plus, X } from 'lucide-react'

import { Button } from '@/components/ui/button'
import { IconButton } from '@/components/ui/icon-button'
import { Input } from '@/components/ui/input'
import { COPY } from './copy'
import type { ChoiceDraft } from './editor-model'

export interface ChoicesEditorProps {
  choices: readonly ChoiceDraft[]
  onChange: (next: ChoiceDraft[]) => void
  error?: string
  disabled?: boolean
}

const MAX_CHOICE = 100

/**
 * The list of choices of a Pick one or Pick several field, edited in place: a box per choice, a remove button of 32 px beside it, and a button to add another.
 *
 * Enter in a box adds the next one instead of saving the whole panel, so a list can be typed without leaving the keyboard. Removing a choice does not delete
 * it from the answers already saved: the server keeps it, hidden, and says so under the list.
 */
export function ChoicesEditor({ choices, onChange, error, disabled }: ChoicesEditorProps) {
  const boxes = useRef(new Map<string, HTMLInputElement>())
  const adder = useRef<HTMLButtonElement | null>(null)
  const counter = useRef(0)
  /** Where focus goes after the next render: a choice's key, or the add button. */
  const wanted = useRef<string | null>(null)

  useEffect(() => {
    const target = wanted.current
    if (target === null) return
    wanted.current = null
    if (target === 'add') adder.current?.focus()
    else boxes.current.get(target)?.focus()
  })

  const add = () => {
    counter.current += 1
    const id = `new-${counter.current}`
    wanted.current = id
    onChange([...choices, { id, label: '' }])
  }

  const remove = (index: number) => {
    const neighbour = choices[index + 1] ?? choices[index - 1]
    wanted.current = neighbour ? neighbour.id : 'add'
    onChange(choices.filter((_, at) => at !== index))
  }

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key !== 'Enter') return
    event.preventDefault()
    add()
  }

  return (
    <fieldset disabled={disabled} className="flex min-w-0 flex-col gap-2">
      <legend className="mb-2 text-sm font-medium text-foreground">{COPY.choicesLegend}</legend>

      {choices.map((choice, index) => (
        <div key={choice.id} className="flex items-center gap-2">
          <Input
            ref={(element) => {
              if (element) boxes.current.set(choice.id, element)
              else boxes.current.delete(choice.id)
            }}
            aria-label={COPY.choiceLabel(index + 1)}
            aria-invalid={error ? true : undefined}
            value={choice.label}
            maxLength={MAX_CHOICE}
            autoComplete="off"
            onKeyDown={onKeyDown}
            onChange={(event) => onChange(choices.map((candidate) => (candidate.id === choice.id ? { ...candidate, label: event.target.value } : candidate)))}
          />
          <IconButton type="button" variant="ghost" aria-label={COPY.choiceRemove(index + 1)} disabled={disabled} onClick={() => remove(index)}>
            <X className="size-4" aria-hidden="true" />
          </IconButton>
        </div>
      ))}

      <div>
        <Button ref={adder} type="button" variant="outline" disabled={disabled} onClick={add}>
          <Plus aria-hidden="true" />
          {COPY.choiceAdd}
        </Button>
      </div>

      {error && (
        <p role="alert" className="text-xs text-destructive">
          {error}
        </p>
      )}
      {choices.some((choice) => choice.value !== undefined) && <p className="text-xs text-muted-foreground">{COPY.choicesGone}</p>}
    </fieldset>
  )
}
