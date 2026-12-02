'use client'

import { useCallback, useEffect, useState } from 'react'
import { ArrowRight, ArrowRightLeft, Loader2 } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import type { LaravelContext } from '@/lib/laravel-context'
import {
  employeeDirectoryService,
  type EmployeeTransferRow,
} from '@/services/organization/employee-directory'

function formatDate(value?: string | null) {
  if (!value) return '—'
  const parsed = new Date(value)
  if (Number.isNaN(parsed.getTime())) return value
  return parsed.toLocaleDateString('en-US', { day: '2-digit', month: 'short', year: 'numeric' })
}

export function EmployeeTransferHistory({
  employeeId,
  context,
  refreshKey = 0,
}: {
  employeeId: number | string
  context: LaravelContext
  refreshKey?: number
}) {
  const [rows, setRows] = useState<EmployeeTransferRow[]>([])
  const [isLoading, setIsLoading] = useState(true)
  const [error, setError] = useState('')

  const load = useCallback(async () => {
    setIsLoading(true)
    setError('')
    try {
      const response = await employeeDirectoryService.transfers(context, employeeId)
      setRows(response?.data ?? [])
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Failed to load transfer history.')
      setRows([])
    } finally {
      setIsLoading(false)
    }
  }, [context, employeeId])

  useEffect(() => {
    void refreshKey
    queueMicrotask(() => void load())
  }, [load, refreshKey])

  if (isLoading) {
    return (
      <div className="flex h-64 items-center justify-center text-sm text-muted-foreground">
        <Loader2 className="mr-2 size-4 animate-spin text-primary" aria-hidden="true" />
        Loading transfer history...
      </div>
    )
  }

  if (error) {
    return (
      <div className="flex flex-col items-center justify-center gap-3 rounded-lg border border-destructive/30 bg-destructive/5 p-8 text-center">
        <p className="text-sm text-destructive">{error}</p>
        <Button type="button" variant="outline" size="sm" onClick={() => void load()}>
          Retry
        </Button>
      </div>
    )
  }

  if (rows.length === 0) {
    return (
      <div className="flex h-64 flex-col items-center justify-center gap-2 rounded-lg border border-dashed border-border text-center text-muted-foreground">
        <ArrowRightLeft className="size-7 opacity-50" aria-hidden="true" />
        <p className="text-sm font-medium text-foreground">No transfer history yet</p>
        <p className="text-xs">Center and department moves for this employee will appear here.</p>
      </div>
    )
  }

  return (
    <div className="h-full space-y-3 overflow-y-auto pr-1">
      {rows.map((row) => (
        <div
          key={row.id}
          className="rounded-lg border border-border bg-card p-4 shadow-xs"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-sm font-semibold text-foreground">
              {formatDate(row.effective_date)}
            </span>
            <div className="flex items-center gap-2">
              {row.created_by_name && (
                <span className="text-xs text-muted-foreground">by {row.created_by_name}</span>
              )}
              <Badge variant="outline">{row.status || 'Completed'}</Badge>
            </div>
          </div>

          <div className="mt-3 grid gap-2 text-sm sm:grid-cols-2">
            <div>
              <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
                Center
              </p>
              <p className="mt-0.5 flex flex-wrap items-center gap-1.5 font-medium text-foreground">
                <span>{row.from_location || '—'}</span>
                <ArrowRight className="size-3.5 text-muted-foreground" aria-hidden="true" />
                <span>{row.to_location || '—'}</span>
              </p>
            </div>
            <div>
              <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
                Department
              </p>
              <p className="mt-0.5 flex flex-wrap items-center gap-1.5 font-medium text-foreground">
                <span>{row.from_department || '—'}</span>
                <ArrowRight className="size-3.5 text-muted-foreground" aria-hidden="true" />
                <span>{row.to_department || '—'}</span>
              </p>
            </div>
          </div>

          {row.remarks && (
            <p className="mt-2.5 border-t border-border/60 pt-2 text-xs text-muted-foreground">
              {row.remarks}
            </p>
          )}
        </div>
      ))}
    </div>
  )
}
