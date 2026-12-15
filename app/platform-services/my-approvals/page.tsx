'use client'

/**
 * My approvals: what a workflow has asked ME to approve (menu row `/platform-services/my-approvals`, given to Administrators and, by an administrator in Role and
 * Permissions, to the roles that are going to be asked: HR managers, department heads and so on).
 *
 * The list holds only the questions put to the signed-in person; the server decides which, and this page decides no rights. Platform Services pages are real routes
 * inside `layout.tsx`, which gives the frame.
 */

import { ApprovalsInbox } from '@/components/domain/automation/approvals/ApprovalsInbox'

export default function MyApprovalsPage() {
  return (
    <div className="mt-6 space-y-5">
      <header className="space-y-1">
        <h1 className="text-xl font-medium text-foreground">My approvals</h1>
        <p className="max-w-prose text-sm text-muted-foreground">
          Requests a workflow has put to you. Approve or reject each one; the workflow carries on within a minute of your answer.
        </p>
      </header>
      <ApprovalsInbox />
    </div>
  )
}
