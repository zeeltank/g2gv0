'use client'

import { Download, Edit2, MoreHorizontal } from 'lucide-react'

import { Button } from '@/components/ui/button'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'

/**
 * THE ACTIONS IN THE HEADER OF A COMPETENCY'S DRAWER (UI-2, 7 Dec 2026; audit UX2 change 5, owner decision 3).
 *
 * The header held the title, a status pill, five action buttons and a close button in one row, so at 900 px the title wrapped onto three lines. Now it holds Edit and one menu (Clone, Export,
 * Submit for approval); Archive is offered once, in the drawer's footer. A person who cannot write the library (the matrix lock; see lib/competency/library-rights.ts) is shown Export and nothing
 * else - no Edit, no menu of writes. Props only, so every state is tested rendered.
 */
export interface LibraryDrawerActionsProps {
  canWrite: boolean
  /** Not already in the queue and not archived: the same condition the old button was drawn under. */
  canSubmitForApproval: boolean
  saving: boolean
  submitting: boolean
  onEdit: () => void
  onClone: () => void
  onExport: () => void
  onSubmitForApproval: () => void
}

export function LibraryDrawerActions({ canWrite, canSubmitForApproval, saving, submitting, onEdit, onClone, onExport, onSubmitForApproval }: LibraryDrawerActionsProps) {
  if (!canWrite) {
    return (
      <Button variant="outline" onClick={onExport} className="h-9 gap-2">
        <Download className="w-3.5 h-3.5" /> Export
      </Button>
    )
  }

  return (
    <>
      <Button variant="outline" onClick={onEdit} className="h-9 gap-2">
        <Edit2 className="w-3.5 h-3.5" /> Edit
      </Button>
      <DropdownMenu>
        <DropdownMenuTrigger
          aria-label="More actions"
          className="inline-flex size-9 items-center justify-center rounded-md border border-border bg-background text-muted-foreground outline-none transition-colors hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
        >
          <MoreHorizontal className="w-4 h-4" />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-52">
          <DropdownMenuItem onClick={onClone} disabled={saving}>Clone</DropdownMenuItem>
          <DropdownMenuItem onClick={onExport}>Export</DropdownMenuItem>
          {canSubmitForApproval && (
            <DropdownMenuItem onClick={onSubmitForApproval} disabled={submitting}>
              {submitting ? 'Submitting…' : 'Submit for approval'}
            </DropdownMenuItem>
          )}
        </DropdownMenuContent>
      </DropdownMenu>
    </>
  )
}
