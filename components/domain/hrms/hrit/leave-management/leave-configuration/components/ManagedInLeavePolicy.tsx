'use client'

import { COPY } from '@/components/domain/master-setup/copy'
import { cn } from '@/lib/utils'

/**
 * The one quiet line that replaces a control the leave policy now owns: "Set in Leave policy". It is a link to the Leave policy tab when the person may open it (`onOpen` is given),
 * and plain text when they may not: a link to a tab they cannot see would go nowhere.
 */
export function ManagedInLeavePolicy({ id, className, onOpen }: { id?: string; className?: string; onOpen?: () => void }) {
  return (
    <p id={id} data-managed-note className={cn('text-xs text-muted-foreground', className)}>
      {onOpen ? (
        <button
          type="button"
          onClick={onOpen}
          className="-ml-1 inline-flex min-h-10 items-center rounded px-1 text-xs font-medium text-foreground underline underline-offset-4 focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/50 sm:min-h-8"
        >
          {COPY.managedInPolicy}
        </button>
      ) : (
        COPY.managedInPolicy
      )}
    </p>
  )
}
