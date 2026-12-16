'use client'

import type { FormEvent, ReactNode } from 'react'
import { Loader2 } from 'lucide-react'

import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'

/**
 * A small question with a button that does the thing: start a run, complete a step, skip it, give it to someone else, cancel a run.
 *
 * One shape for all of them, so each reads the same: what is about to happen in the title, what it means in a sentence, the few fields it needs, a button named for the act
 * ("Complete step", never "OK"). While it works the button says so and the dialog cannot be closed; a refusal from the server is shown inside it, where the person is looking,
 * and the fields keep what was typed. The other button is "Cancel" unless the question has a better word for leaving things as they are (`dismissLabel`: "Keep the run", beside
 * a red "Cancel the run", where two buttons that both said "Cancel" would be one too many).
 */
export function ActionDialog({
  open,
  onClose,
  title,
  description,
  confirmLabel,
  dismissLabel = 'Cancel',
  tone = 'default',
  busy = false,
  error = null,
  canConfirm = true,
  onConfirm,
  children,
}: {
  open: boolean
  onClose: () => void
  title: string
  description?: ReactNode
  confirmLabel: string
  dismissLabel?: string
  tone?: 'default' | 'destructive'
  busy?: boolean
  error?: string | null
  canConfirm?: boolean
  onConfirm: () => void
  children?: ReactNode
}) {
  const submit = (event: FormEvent) => {
    event.preventDefault()
    if (canConfirm && !busy) onConfirm()
  }

  return (
    <Dialog open={open} onOpenChange={(next) => { if (!next && !busy) onClose() }}>
      <DialogContent className="w-[calc(100%-2rem)] max-w-lg">
        <form onSubmit={submit} noValidate className="grid gap-4">
          <DialogHeader className="mb-0">
            <DialogTitle>{title}</DialogTitle>
            {description ? <DialogDescription>{description}</DialogDescription> : null}
          </DialogHeader>

          {children ? <div className="grid gap-4">{children}</div> : null}

          {error ? (
            <p role="alert" className="rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-foreground">
              {error}
            </p>
          ) : null}

          <DialogFooter className="mt-0 flex-col-reverse gap-2 sm:flex-row">
            <Button type="button" variant="outline" onClick={onClose} disabled={busy} className="w-full sm:w-auto">
              {dismissLabel}
            </Button>
            <Button type="submit" variant={tone === 'destructive' ? 'destructive' : 'default'} disabled={!canConfirm || busy} className="w-full sm:w-auto">
              {busy ? <Loader2 className="size-4 animate-spin motion-reduce:animate-none" strokeWidth={1.5} aria-hidden="true" /> : null}
              {busy ? 'Working…' : confirmLabel}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
