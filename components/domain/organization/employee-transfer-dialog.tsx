'use client'

import { useState } from 'react'
import { Loader2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { DatePicker } from '@/components/ui/date-picker'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { fromDateOnly, toDateOnly, todayDateOnly } from '@/lib/date-only'
import type { LaravelContext } from '@/lib/laravel-context'
import { ApiError } from '@/services/core'
import { employeeDirectoryService } from '@/services/organization/employee-directory'
import type { Employee } from '@/types/employee'
import {
  CenterDepartmentFields,
  type CenterOption,
  type DepartmentOption,
} from './center-department-fields'

/** The server's own sentence for a date after today (`before_or_equal:today`), said before the round trip. */
export const FUTURE_DATE = 'The effective date cannot be in the future.'

/** What is wrong with the date and the reason typed for a transfer, one sentence each. The date may be today or earlier; the reason is required. */
export function transferProblems(input: { effectiveDate: string; reason: string }, today: string = todayDateOnly()): { effective_date?: string; reason?: string } {
  const problems: { effective_date?: string; reason?: string } = {}
  if (input.effectiveDate !== '' && input.effectiveDate > today) problems.effective_date = FUTURE_DATE
  if (input.reason.trim() === '') problems.reason = 'Say why they are being moved.'
  return problems
}

export function EmployeeTransferDialog({
  employee,
  locations,
  departments,
  context,
  onCancel,
  onTransferred,
  onCloseAutoFocus,
}: {
  employee: Employee | null
  locations: CenterOption[]
  departments: DepartmentOption[]
  context: LaravelContext
  onCancel: () => void
  onTransferred: (message: string) => void | Promise<void>
  /** Puts focus back on the button that opened the dialog (`useReturnFocus`). */
  onCloseAutoFocus?: (event: Event) => void
}) {
  const today = todayDateOnly()
  const [toLocationId, setToLocationId] = useState(
    employee?.location_id ? String(employee.location_id) : '',
  )
  const [toDepartmentId, setToDepartmentId] = useState(
    employee?.department_id ? String(employee.department_id) : '',
  )
  const [effectiveDate, setEffectiveDate] = useState(today)
  const [reason, setReason] = useState('')
  const [isSaving, setIsSaving] = useState(false)
  const [error, setError] = useState('')
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({})

  const isOpen = Boolean(employee)

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault()
    if (!employee) return

    const found = transferProblems({ effectiveDate, reason }, today)
    if (Object.keys(found).length > 0) {
      setFieldErrors(found as Record<string, string>)
      setError('')
      return
    }

    setIsSaving(true)
    setError('')
    setFieldErrors({})
    try {
      const response = await employeeDirectoryService.transfer(context, employee.id, {
        to_location_id: toLocationId ? Number(toLocationId) : null,
        to_department_id: toDepartmentId ? Number(toDepartmentId) : null,
        effective_date: effectiveDate || undefined,
        reason: reason.trim(),
      })
      await onTransferred(response?.message || 'Employee transferred.')
    } catch (cause) {
      if (cause instanceof ApiError && cause.errors) {
        const mapped: Record<string, string> = {}
        for (const [key, messages] of Object.entries(cause.errors)) {
          if (Array.isArray(messages) && messages.length > 0) {
            mapped[key] = messages[0]
          }
        }
        setFieldErrors(mapped)
        setError(Object.keys(mapped).length === 0 ? cause.message : '')
      } else {
        setError(cause instanceof Error ? cause.message : 'Failed to transfer employee.')
      }
    } finally {
      setIsSaving(false)
    }
  }

  return (
    <Dialog open={isOpen} onOpenChange={(open) => { if (!open && !isSaving) onCancel() }}>
      <DialogContent className="max-h-[90vh] max-w-lg overflow-y-auto" onCloseAutoFocus={onCloseAutoFocus}>
        <DialogHeader>
          <DialogTitle>Transfer employee</DialogTitle>
          <DialogDescription>
            {employee
              ? `Move ${employee.full_name} to another center or department inside this institute.`
              : ''}
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
          <div className="rounded-md border border-border bg-muted/40 px-3 py-2 text-sm">
            <span className="text-muted-foreground">From: </span>
            <span className="font-medium text-foreground">
              {employee?.location_name || 'No center'} · {employee?.department_name || 'No department'}
            </span>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <CenterDepartmentFields
              locations={locations}
              departments={departments}
              center={toLocationId}
              department={toDepartmentId}
              onCenterChange={(value) => {
                setToLocationId(value)
                setFieldErrors((prev) => ({ ...prev, to_location_id: '' }))
              }}
              onDepartmentChange={(value) => {
                setToDepartmentId(value)
                setFieldErrors((prev) => ({ ...prev, to_department_id: '' }))
              }}
              centerError={fieldErrors.to_location_id}
              departmentError={fieldErrors.to_department_id}
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor="transfer-effective-date">Effective date</Label>
            <DatePicker
              id="transfer-effective-date"
              value={fromDateOnly(effectiveDate)}
              toYear={new Date().getFullYear()}
              placeholder="Choose a date"
              className="transition-colors active:scale-100"
              disabled={isSaving}
              onChange={(date) => {
                setEffectiveDate(toDateOnly(date))
                setFieldErrors((prev) => ({ ...prev, effective_date: '' }))
              }}
            />
            {fieldErrors.effective_date && (
              <p id="transfer-effective-date-error" role="alert" className="text-xs text-destructive">{fieldErrors.effective_date}</p>
            )}
          </div>

          <div className="space-y-2">
            <Label htmlFor="transfer-reason" required>
              Reason
            </Label>
            <Textarea
              id="transfer-reason"
              value={reason}
              maxLength={1000}
              disabled={isSaving}
              placeholder="Say why they are being moved"
              aria-invalid={fieldErrors.reason ? true : undefined}
              aria-describedby={fieldErrors.reason ? 'transfer-reason-error' : undefined}
              onChange={(event) => {
                setReason(event.target.value)
                setFieldErrors((prev) => ({ ...prev, reason: '' }))
              }}
            />
            {fieldErrors.reason && (
              <p id="transfer-reason-error" role="alert" className="text-xs text-destructive">{fieldErrors.reason}</p>
            )}
          </div>

          {error && <p role="alert" className="text-sm text-destructive">{error}</p>}

          <DialogFooter>
            <Button type="button" variant="outline" onClick={onCancel} disabled={isSaving}>
              Cancel
            </Button>
            <Button type="submit" disabled={isSaving}>
              {isSaving && <Loader2 className="size-4 animate-spin" aria-hidden="true" />}
              {isSaving ? 'Transferring…' : 'Transfer'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
