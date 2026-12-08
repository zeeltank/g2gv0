'use client'

import { Edit3 } from 'lucide-react'

import { Button } from '@/components/ui/button'
import { mayReadProfileNotes } from '@/lib/competency/notes-visibility'
import type { Role } from '@/types/role'

const PLACEHOLDER = 'Add private notes related to this employee competency profile...'

export interface EmployeeNotesCardProps {
  /** The signed-in person's role, id, and the id of the person whose profile is open: the card draws itself only for somebody who may read the note (lib/competency/notes-visibility.ts). */
  role: Role | null | undefined
  viewerId: string | number | null | undefined
  subjectId: string | number | null | undefined
  notes: string
  loading: boolean
  /** May this person write the note (the same right the edit button always used). */
  canEdit: boolean
  editing: boolean
  draft: string
  saving: boolean
  onDraftChange: (value: string) => void
  onEdit: () => void
  onCancel: () => void
  onSave: () => void
}

/**
 * The Notes card of the Employee Profile (P1, 7 Dec 2026; owner decision 2). HR's private note about a person is not the person's to read, so on your OWN profile the card is not drawn at all
 * unless you can file notes about anybody (administrator, HR Manager, HR Executive); the profile hook makes no request for it either. Otherwise it is the card the profile has always had.
 */
export function EmployeeNotesCard({ role, viewerId, subjectId, notes, loading, canEdit, editing, draft, saving, onDraftChange, onEdit, onCancel, onSave }: EmployeeNotesCardProps) {
  if (!mayReadProfileNotes({ role, viewerId, subjectId })) return null

  return (
    <div className="bg-card/90 backdrop-blur-2xl border border-primary/10 rounded-2xl shadow-sm p-5 relative" data-testid="employee-notes">
      <h3 className="font-bold text-foreground mb-3">Notes</h3>
      {!editing && canEdit && (
        <Button variant="ghost" onClick={onEdit} aria-label="Edit notes" className="absolute top-3 right-3 h-8 w-8 p-0 text-muted-foreground">
          <Edit3 className="w-4 h-4" />
        </Button>
      )}
      {editing ? (
        <div className="flex flex-col gap-3">
          <textarea
            value={draft}
            onChange={(e) => onDraftChange(e.target.value)}
            aria-label="Private note about this employee"
            className="flex w-full rounded-md border border-input bg-background px-3 py-2 text-sm min-h-[100px] resize-none focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-primary"
            placeholder={PLACEHOLDER}
          />
          <div className="flex items-center gap-2 justify-end">
            <Button variant="outline" size="sm" onClick={onCancel}>Cancel</Button>
            <Button size="sm" onClick={onSave} disabled={saving}>{saving ? 'Saving...' : 'Save'}</Button>
          </div>
        </div>
      ) : loading ? (
        <p className="text-sm text-muted-foreground">Loading notes...</p>
      ) : notes ? (
        <p className="text-sm text-foreground whitespace-pre-wrap">{notes}</p>
      ) : (
        <p className="text-sm text-muted-foreground italic">{canEdit ? PLACEHOLDER : 'No notes yet.'}</p>
      )}
    </div>
  )
}
