'use client'

import React from 'react'
import { ChevronDown, MoreVertical } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { useConfirm } from '@/components/shared/scaffolds/use-confirm'
import { deleteCredentialQuestion, revokeCredentialQuestion } from '@/lib/competency/ask-first-copy'

/**
 * THE TWO MENUS OF THE CERTIFICATION REGISTER, as props-only parts (UI-1, 7 Dec 2026; owner decisions 3 and 6), so they are tested without a server.
 *
 * `canWrite` is the server's own rule (`subject:record_owners`, lib/competency/write-rights.ts): a person who only reads the register is offered the view and nothing that would
 * come back refused. Delete and Revoke - on one row or on the whole selection - ask first through the project's ConfirmDialog; the changes that can be changed back do not.
 */
export interface CertificationMenuRow {
  id: number
  name: string
  status: string
}

export function CertificationRowMenu({
  row,
  canWrite,
  statusOptions,
  onView,
  onEdit,
  onSetStatus,
  onVerify,
  onReject,
  onRevoke,
  onDelete,
}: {
  row: CertificationMenuRow
  canWrite: boolean
  /** The statuses a person may set (Revoke is its own item, so it is not in this list). */
  statusOptions: { value: string; label: string }[]
  onView: () => void
  onEdit: () => void
  onSetStatus: (status: string) => void
  onVerify: () => void
  onReject: () => void
  onRevoke: () => void | Promise<unknown>
  onDelete: () => void | Promise<unknown>
}) {
  const { confirm, confirmDialog } = useConfirm()

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger
          aria-label={`Actions for ${row.name}`}
          className="mx-auto flex size-8 items-center justify-center rounded-md text-muted-foreground outline-none transition-colors hover:bg-muted hover:text-foreground"
        >
          <MoreVertical className="size-4" />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuItem onClick={onView}>View certificate</DropdownMenuItem>
          {canWrite && (
            <>
              <DropdownMenuItem onClick={onEdit}>Edit</DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuLabel>Update status</DropdownMenuLabel>
              {statusOptions.map((option) => (
                <DropdownMenuItem key={option.value} onClick={() => onSetStatus(option.value)}>
                  Set {option.label.toLowerCase()}
                </DropdownMenuItem>
              ))}
              <DropdownMenuSeparator />
              <DropdownMenuItem onClick={onVerify}>Mark verified</DropdownMenuItem>
              <DropdownMenuItem onClick={onReject}>Reject</DropdownMenuItem>
              <DropdownMenuItem
                onClick={async () => {
                  if (await confirm(revokeCredentialQuestion(row.name))) await onRevoke()
                }}
              >
                Revoke
              </DropdownMenuItem>
              <DropdownMenuItem
                className="text-destructive"
                onClick={async () => {
                  if (await confirm(deleteCredentialQuestion(row.name))) await onDelete()
                }}
              >
                Delete
              </DropdownMenuItem>
            </>
          )}
        </DropdownMenuContent>
      </DropdownMenu>
      {confirmDialog}
    </>
  )
}

export function CertificationBulkMenu({
  count,
  busy,
  canWrite,
  onVerify,
  onReject,
  onSetStatus,
  onRevoke,
  onDelete,
}: {
  count: number
  busy: boolean
  canWrite: boolean
  onVerify: () => void
  onReject: () => void
  onSetStatus: (status: 'valid' | 'expired') => void
  onRevoke: () => void | Promise<unknown>
  onDelete: () => void | Promise<unknown>
}) {
  const { confirm, confirmDialog } = useConfirm()
  if (!canWrite) return null

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="outline" className="h-9 gap-2 border-border bg-background px-3 text-sm" disabled={count === 0 || busy}>
            Bulk actions <ChevronDown className="size-4" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuLabel>Verification</DropdownMenuLabel>
          <DropdownMenuItem onClick={onVerify}>Mark verified</DropdownMenuItem>
          <DropdownMenuItem onClick={onReject}>Mark rejected</DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuLabel>Status</DropdownMenuLabel>
          <DropdownMenuItem onClick={() => onSetStatus('valid')}>Set active</DropdownMenuItem>
          <DropdownMenuItem onClick={() => onSetStatus('expired')}>Set expired</DropdownMenuItem>
          <DropdownMenuItem
            onClick={async () => {
              if (await confirm(revokeCredentialQuestion(count))) await onRevoke()
            }}
          >
            Revoke
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem
            className="text-destructive"
            onClick={async () => {
              if (await confirm(deleteCredentialQuestion(count))) await onDelete()
            }}
          >
            Delete
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      {confirmDialog}
    </>
  )
}
