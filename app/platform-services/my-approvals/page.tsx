'use client'

/**
 * My approvals: everything that is waiting for ME to decide (menu row `/platform-services/my-approvals`, given to Administrators and, by an administrator in Role and
 * Permissions, to the roles that are going to be asked: HR managers, department heads and so on). A workflow's question is answered on this page; what waits in the older
 * parts of the product (leave, offers, requisitions ...) is only listed, with a link to the screen where it is decided.
 *
 * The list holds only what is put to the signed-in person; the server decides which, and this page decides no rights. Platform Services pages are real routes
 * inside `layout.tsx`, which gives the frame.
 */

import { ApprovalsInbox } from '@/components/domain/automation/approvals/ApprovalsInbox'

export default function MyApprovalsPage() {
  return (
    <div className="mt-6 space-y-5">
      <header className="space-y-1">
        <h1 className="text-xl font-medium text-foreground">My approvals</h1>
        <p className="max-w-prose text-sm text-muted-foreground">Workflow questions are answered here; older requests open in their own screens</p>
      </header>
      <ApprovalsInbox />
    </div>
  )
}
