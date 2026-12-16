'use client'

import type { ReactNode } from 'react'
import Link from 'next/link'

import { Notice } from './notice'

/** Where everybody may go when the Process builder is shut to them: their own tasks. */
export const MY_TASKS_HREF = '/module/task-management/my-tasks'

/**
 * What a person is told when the server will not show them a screen of the Process builder: a plain sentence and the way to the one place they can always go. It is a notice, not
 * an empty room: a dashed box with a sad heading says "there is nothing here", and for somebody who has no right to look that is not what is true.
 */
export function NoAccess({ children }: { children: ReactNode }) {
  return (
    <Notice
      tone="info"
      action={
        <Link href={MY_TASKS_HREF} className="rounded-sm text-sm font-medium text-foreground underline underline-offset-4 hover:no-underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
          Go to My tasks
        </Link>
      }
    >
      {children}
    </Notice>
  )
}
