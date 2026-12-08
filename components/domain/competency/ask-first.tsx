'use client'

import React from 'react'
import { Button } from '@/components/ui/button'
import { useConfirm } from '@/components/shared/scaffolds/use-confirm'
import type { AskFirst } from '@/lib/competency/ask-first-copy'

/**
 * A BUTTON THAT ASKS BEFORE IT ACTS (UI-1, 7 Dec 2026; owner decision 6).
 *
 * The one question is the project's ConfirmDialog through `useConfirm`: Cancel takes the focus, the destructive button is not the default, and Escape or a click outside answers no. The
 * click does nothing but open the question; `onConfirm` runs once, and only on the destructive button. The words come from lib/competency/ask-first-copy.ts.
 */
export function AskFirstButton({
  question,
  onConfirm,
  ariaLabel,
  disabled,
  className,
  children,
}: {
  question: AskFirst
  onConfirm: () => void | Promise<unknown>
  ariaLabel: string
  disabled?: boolean
  className?: string
  children: React.ReactNode
}) {
  const { confirm, confirmDialog } = useConfirm()

  return (
    <>
      <Button
        type="button"
        variant="ghost"
        className={className}
        aria-label={ariaLabel}
        disabled={disabled}
        onClick={async () => {
          if (await confirm(question)) await onConfirm()
        }}
      >
        {children}
      </Button>
      {confirmDialog}
    </>
  )
}
