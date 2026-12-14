'use client'

import { useId, useState, type FormEvent } from 'react'
import { Loader2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { ConfirmDialog } from '@/components/ui/confirm-dialog'
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  ROLE_DESCRIPTION_MAX,
  ROLE_NAME_MAX,
  normalizeRoleDescription,
  normalizeRoleName,
} from '@/lib/role-permissions'
import type { RoleProfile } from '@/services/navigation/menu-rights'

/**
 * The fields of the Add and Edit dialogs. It lives inside the dialog's content, which Radix mounts
 * only while the dialog is open, so every opening starts from the role's own values with no old
 * error left over.
 *
 * `onSubmit` resolves to the server's sentence when it refused, which is shown right under the name
 * (reserved, duplicate and the rest all come back about the name), and to null when it went through.
 * The dialog stays open on a refusal.
 */
function RoleForm({
  role,
  onSubmit,
  onCancel,
}: {
  /** Present when editing. */
  role?: RoleProfile
  onSubmit: (values: { name: string; description: string }) => Promise<string | null>
  onCancel: () => void
}) {
  const nameId = useId()
  const descriptionId = useId()
  const hintId = useId()
  const errorId = useId()

  const [name, setName] = useState(role?.name ?? '')
  const [description, setDescription] = useState(role?.description ?? '')
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const nameLocked = Boolean(role?.protected)
  const cleanName = normalizeRoleName(name)

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    if (!cleanName || submitting) return
    setSubmitting(true)
    setError(null)
    const refusal = await onSubmit({ name: cleanName, description: normalizeRoleDescription(description) })
    setSubmitting(false)
    if (refusal) setError(refusal)
  }

  const describedBy = [nameLocked ? hintId : null, error ? errorId : null].filter(Boolean).join(' ') || undefined

  return (
    <form onSubmit={submit} noValidate>
      <div className="grid gap-4 py-4">
        <div className="grid gap-2">
          <Label htmlFor={nameId}>Role Name</Label>
          <Input
            id={nameId}
            value={name}
            maxLength={ROLE_NAME_MAX}
            disabled={nameLocked}
            aria-invalid={error ? true : undefined}
            aria-describedby={describedBy}
            onChange={(event) => {
              setName(event.target.value)
              setError(null)
            }}
            placeholder="e.g. Sales Director"
            className="transition-colors duration-200 focus-visible:ring-primary/50"
          />
          {nameLocked && (
            <p id={hintId} className="text-xs text-muted-foreground">
              Built-in roles keep their name. You can still change the description.
            </p>
          )}
          {error && (
            <p id={errorId} role="alert" className="text-xs text-destructive">
              {error}
            </p>
          )}
        </div>
        <div className="grid gap-2">
          <Label htmlFor={descriptionId}>Description</Label>
          <Input
            id={descriptionId}
            value={description}
            maxLength={ROLE_DESCRIPTION_MAX}
            onChange={(event) => setDescription(event.target.value)}
            placeholder="Brief description of responsibilities"
            className="transition-colors duration-200 focus-visible:ring-primary/50"
          />
        </div>
      </div>
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onCancel} className="active:scale-95 transition-transform">
          Cancel
        </Button>
        <Button type="submit" disabled={!cleanName || submitting} className="active:scale-95 transition-transform">
          {submitting ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
          Save Role
        </Button>
      </DialogFooter>
    </form>
  )
}

export function AddRoleDialog({
  open,
  onOpenChange,
  onSubmit,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  onSubmit: (values: { name: string; description: string }) => Promise<string | null>
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[425px] sm:rounded-xl">
        <DialogHeader>
          <DialogTitle>Add New Role</DialogTitle>
          <DialogDescription>Create the role first, then choose the screens it can open.</DialogDescription>
        </DialogHeader>
        <RoleForm onSubmit={onSubmit} onCancel={() => onOpenChange(false)} />
      </DialogContent>
    </Dialog>
  )
}

export function EditRoleDialog({
  role,
  open,
  onOpenChange,
  onSubmit,
}: {
  role: RoleProfile | undefined
  open: boolean
  onOpenChange: (open: boolean) => void
  onSubmit: (values: { name: string; description: string }) => Promise<string | null>
}) {
  return (
    <Dialog open={open && Boolean(role)} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[425px] sm:rounded-xl">
        <DialogHeader>
          <DialogTitle>Edit Role</DialogTitle>
          <DialogDescription>Change the name or description of this role.</DialogDescription>
        </DialogHeader>
        <RoleForm role={role} onSubmit={onSubmit} onCancel={() => onOpenChange(false)} />
      </DialogContent>
    </Dialog>
  )
}

/** Asks before a role is removed. A refusal from the server stays in the dialog, in the server's words. */
export function DeleteRoleDialog({
  role,
  open,
  onOpenChange,
  onDelete,
}: {
  role: RoleProfile | undefined
  open: boolean
  onOpenChange: (open: boolean) => void
  /** Resolves to the server's sentence when it refused, to null when the role is gone. */
  onDelete: (role: RoleProfile) => Promise<string | null>
}) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const close = (next: boolean) => {
    if (!next) setError(null)
    onOpenChange(next)
  }

  const confirm = async () => {
    if (!role || busy) return
    setBusy(true)
    setError(null)
    const refusal = await onDelete(role)
    setBusy(false)
    if (refusal) setError(refusal)
    else close(false)
  }

  return (
    <ConfirmDialog
      open={open && Boolean(role)}
      onOpenChange={close}
      title={`Delete role “${role?.name ?? ''}”?`}
      description={
        <>
          <span>The role and its permissions are removed. This cannot be undone.</span>
          {error && (
            <span role="alert" className="mt-2 block text-destructive">
              {error}
            </span>
          )}
        </>
      }
      confirmLabel="Delete role"
      busy={busy}
      onConfirm={() => void confirm()}
    />
  )
}

/** Asked before anything that would drop the edits on screen: another role, a new role, a delete. */
export function DiscardChangesDialog({
  open,
  roleName,
  onKeepEditing,
  onDiscard,
}: {
  open: boolean
  roleName?: string
  onKeepEditing: () => void
  onDiscard: () => void
}) {
  return (
    <AlertDialog open={open} onOpenChange={(next) => !next && onKeepEditing()}>
      <AlertDialogContent className="w-[calc(100%-2rem)] max-w-lg">
        <AlertDialogHeader>
          <AlertDialogTitle>Discard your unsaved changes?</AlertDialogTitle>
          <AlertDialogDescription>
            {roleName ? `Your edits to ${roleName} have not been saved.` : 'Your edits have not been saved.'} They are
            lost if you continue.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter className="flex-col-reverse gap-2 sm:flex-row sm:gap-0">
          <AlertDialogCancel asChild>
            <Button variant="outline" className="w-full sm:w-auto">
              Keep editing
            </Button>
          </AlertDialogCancel>
          <Button variant="destructive" className="w-full sm:w-auto" onClick={onDiscard}>
            Discard
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}
