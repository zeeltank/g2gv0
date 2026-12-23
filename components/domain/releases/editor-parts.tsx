'use client'

import { useCallback, useEffect, useId, useReducer, useRef, useState } from 'react'
import { ArrowDown, ArrowUp, Trash2 } from 'lucide-react'

import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'
import { cn } from '@/lib/utils'
import { DANGER_FILL, ERROR_TEXT, FOCUS, HEIGHT, ICON, AREA } from './styles'

/** What a row of the changes or the docs can do to itself: move up, move down, go. Each button names its row, so a screen reader hears "Move change 3 up". */
export function RowTools({ label, index, count, idBase, onMove, onRemove }: {
  label: string
  index: number
  count: number
  /** The ids of the three buttons start with this, so the editor can put focus back on the button that was pressed after the row has moved. */
  idBase: string
  onMove: (direction: -1 | 1) => void
  /** Gets the Remove button itself, so that a question asked before the row goes can hand the keyboard back to it. */
  onRemove: (from: Element) => void
}) {
  const tool = `size-10 text-muted-foreground hover:text-foreground sm:size-8 ${FOCUS}`

  return (
    <div className="flex items-center">
      <Button id={`${idBase}-up`} type="button" variant="ghost" size="icon" className={tool} disabled={index === 0} aria-label={`Move ${label} up`} title={`Move ${label} up`} onClick={() => onMove(-1)}>
        <ArrowUp {...ICON} />
      </Button>
      <Button id={`${idBase}-down`} type="button" variant="ghost" size="icon" className={tool} disabled={index === count - 1} aria-label={`Move ${label} down`} title={`Move ${label} down`} onClick={() => onMove(1)}>
        <ArrowDown {...ICON} />
      </Button>
      <Button id={`${idBase}-remove`} type="button" variant="ghost" size="icon" className={tool} aria-label={`Remove ${label}`} title={`Remove ${label}`} onClick={(event) => onRemove(event.currentTarget)}>
        <Trash2 {...ICON} />
      </Button>
    </div>
  )
}

/**
 * The question before a change that other people will notice: one sentence that says who will see it, and, for a withdrawal, the reason, which the server requires. Built on the
 * alert dialog, so Radix puts focus on Cancel (the safe answer) and gives it back to what opened the question through `onCloseAutoFocus`.
 *
 * It is the product's own `ConfirmDialog` with two differences that matter here: a reason box, and buttons 40px tall on a phone.
 */
export function ConfirmBox({ open, title, sentence, confirmLabel, cancelLabel = 'Cancel', destructive, busy, error, reason, onConfirm, onCancel, onCloseAutoFocus }: {
  open: boolean
  title: string
  sentence: string
  confirmLabel: string
  /** The safe answer: "Cancel" unless the question is better answered "Keep". */
  cancelLabel?: string
  destructive?: boolean
  busy?: boolean
  /** What went wrong the last time it was confirmed, in the server's own words. */
  error?: string | null
  /** Asks for a reason before the question can be answered yes. */
  reason?: { label: string; max: number }
  onConfirm: (reason: string) => void
  onCancel: () => void
  onCloseAutoFocus?: (event: Event) => void
}) {
  return (
    <AlertDialog open={open} onOpenChange={(next) => { if (!next && !busy) onCancel() }}>
      <AlertDialogContent className="w-[calc(100%-2rem)] max-w-lg" onCloseAutoFocus={onCloseAutoFocus}>
        <ConfirmBody
          title={title}
          sentence={sentence}
          confirmLabel={confirmLabel}
          cancelLabel={cancelLabel}
          destructive={destructive}
          busy={busy}
          error={error}
          reason={reason}
          onConfirm={onConfirm}
        />
      </AlertDialogContent>
    </AlertDialog>
  )
}

function ConfirmBody({ title, sentence, confirmLabel, cancelLabel, destructive, busy, error, reason, onConfirm }: Omit<Parameters<typeof ConfirmBox>[0], 'open' | 'onCloseAutoFocus' | 'onCancel'>) {
  const [text, setText] = useState('')
  const reasonId = useId()
  const missing = reason !== undefined && text.trim() === ''

  return (
    <>
      <AlertDialogHeader>
        <AlertDialogTitle className="text-base font-medium tracking-normal">{title}</AlertDialogTitle>
        <AlertDialogDescription>{sentence}</AlertDialogDescription>
      </AlertDialogHeader>

      {reason && (
        <div className="flex flex-col gap-2">
          <label htmlFor={reasonId} className="text-sm font-medium text-foreground">
            {reason.label}
          </label>
          <Textarea id={reasonId} className={AREA} value={text} maxLength={reason.max} rows={3} onChange={(event) => setText(event.target.value)} />
          <p className="text-xs text-muted-foreground tabular-nums">
            {text.length} of {reason.max}
          </p>
        </div>
      )}

      {error && (
        <p role="alert" className={cn('text-sm', ERROR_TEXT)}>
          {error}
        </p>
      )}

      <AlertDialogFooter className="flex-col-reverse gap-2 sm:flex-row sm:gap-3">
        <AlertDialogCancel asChild>
          <Button type="button" variant="outline" className={cn(HEIGHT, FOCUS, 'w-full sm:w-auto')} disabled={busy}>
            {cancelLabel}
          </Button>
        </AlertDialogCancel>
        <Button type="button" className={cn(HEIGHT, FOCUS, 'w-full sm:w-auto', destructive && DANGER_FILL)} disabled={busy || missing} onClick={() => onConfirm(text.trim())}>
          {busy ? 'Working' : confirmLabel}
        </Button>
      </AlertDialogFooter>
    </>
  )
}

/**
 * Puts keyboard focus where the person was working after a row has been added, moved or removed. The row moves in the page, and a moved button loses focus in some browsers, so the
 * editor asks for focus by a selector inside its own root and this gives it once the page has been redrawn. Attach `root` to the editor's wrapper.
 */
export function useFocusAfterRender() {
  const root = useRef<HTMLDivElement>(null)
  const pending = useRef<string | null>(null)
  const [, redraw] = useReducer((count: number) => count + 1, 0)

  useEffect(() => {
    const selector = pending.current

    if (selector === null) return

    pending.current = null
    root.current?.querySelector<HTMLElement>(selector)?.focus()
  })

  const focus = useCallback((selector: string) => {
    pending.current = selector
    redraw()
  }, [])

  return { root, focus }
}
