'use client'

import { Button } from '@/components/ui/button'

/**
 * "3 selected · Approve selected". Approve only: sending back needs a reason for each task, so it stays a one-by-one decision. Sticky to the foot of the list, and the
 * same shape as the Extensions tab's bar so the two decision queues feel like one product.
 */
export function ApprovalsBulkBar({ count, selectableCount, busy, onApprove, onSelectAll, onClear }: {
  count: number
  selectableCount: number
  busy: boolean
  onApprove: () => void
  onSelectAll: () => void
  onClear: () => void
}) {
  return (
    <div role="region" aria-label="Bulk actions" className="sticky bottom-4 z-30 mx-auto flex w-full max-w-xl flex-wrap items-center justify-between gap-x-4 gap-y-2 rounded-xl border bg-card px-4 py-2 shadow-md sm:w-fit">
      <span className="text-sm font-medium tabular-nums">{count} selected</span>
      <div className="flex flex-wrap items-center gap-2">
        {count < selectableCount && <Button type="button" variant="link" size="sm" onClick={onSelectAll}>Select all {selectableCount} on this page</Button>}
        <Button type="button" variant="ghost" size="sm" onClick={onClear}>Clear</Button>
        <Button type="button" size="sm" disabled={busy} onClick={onApprove}>{busy ? 'Approving…' : 'Approve selected'}</Button>
      </div>
    </div>
  )
}
