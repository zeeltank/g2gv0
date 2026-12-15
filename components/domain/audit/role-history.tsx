'use client'

import { History } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle, SheetTrigger } from '@/components/ui/sheet'
import { AuditTimeline } from './audit-timeline'
import { useCanReadRecordHistory } from './use-audit-facets'

/**
 * "History" for one role, on the Roles and Permissions screen: a button that opens the role's own audit trail in a drawer.
 *
 * Only the full tier (administrator, auditor) may read the history of a role, so everyone else gets no button at all: the control is not shown and then answered "not
 * found". The drawer is a drawer, not a tab or a section, because that screen is one fixed card (the matrix fills it, with unsaved edits in it) and has no tab strip to
 * add to; a drawer leaves the matrix and its edits exactly as they were. The timeline inside is mounted only while the drawer is open, so nothing is fetched until asked.
 */
export function RoleHistoryButton({ roleId, roleName }: { roleId: number | string; roleName: string }) {
  const { allowed } = useCanReadRecordHistory()

  if (!allowed) return null

  return (
    // The button is the drawer's trigger, so closing the drawer (Escape, the close button) puts focus back on it.
    <Sheet>
      <SheetTrigger asChild>
        <Button type="button" variant="outline" size="sm">
          <History className="size-3.5" aria-hidden="true" /> History
        </Button>
      </SheetTrigger>
      <SheetContent side="right" className="w-full gap-0 overflow-y-auto overscroll-contain p-0 sm:max-w-3xl">
        <SheetHeader className="mb-0 gap-2 border-b border-border p-6 pr-12">
          <SheetTitle className="text-pretty text-base font-medium leading-snug tracking-normal">History of {roleName}</SheetTitle>
          <SheetDescription>Changes made to this role and its permissions, newest first.</SheetDescription>
        </SheetHeader>

        <div className="p-6">
          <AuditTimeline subjectType="role" subjectId={roleId} label={`History of ${roleName}`} />
        </div>
      </SheetContent>
    </Sheet>
  )
}
