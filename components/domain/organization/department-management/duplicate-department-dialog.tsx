'use client'

import { useMemo, useState } from 'react'
import { AlertCircle, CheckCircle2, Copy, Loader2 } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Label } from '@/components/ui/label'
import type { Department } from '@/lib/gtg-org-data'
import type { LaravelContext } from '@/lib/laravel-context'
import { organizationService, type DuplicateDepartmentResult } from '@/services/organization'
import type { Center } from '@/services/organization/centers'

export function DuplicateDepartmentDialog({
  department,
  centers,
  context,
  onCancel,
  onDuplicated,
}: {
  department: Department | null
  centers: Center[]
  context: LaravelContext
  onCancel: () => void
  onDuplicated: (message: string) => void
}) {
  const [selectedIds, setSelectedIds] = useState<number[]>([])
  const [copyRoles, setCopyRoles] = useState(true)
  const [copyDocuments, setCopyDocuments] = useState(true)
  const [isSaving, setIsSaving] = useState(false)
  const [error, setError] = useState('')
  const [result, setResult] = useState<DuplicateDepartmentResult | null>(null)
  const [resultMessage, setResultMessage] = useState('')

  const isOpen = Boolean(department)

  const eligibleCenters = useMemo(
    () =>
      centers.filter(
        (center) =>
          center.status === 1 &&
          String(center.id) !== String(department?.locationId ?? ''),
      ),
    [centers, department?.locationId],
  )

  function resolveCenterName(locationId: number, fallback?: string | null) {
    if (fallback) return fallback
    return centers.find((c) => c.id === locationId)?.name ?? `Center #${locationId}`
  }

  function toggleCenter(id: number, checked: boolean) {
    setSelectedIds((prev) =>
      checked ? (prev.includes(id) ? prev : [...prev, id]) : prev.filter((item) => item !== id),
    )
  }

  function toggleSelectAll() {
    if (selectedIds.length === eligibleCenters.length) {
      setSelectedIds([])
    } else {
      setSelectedIds(eligibleCenters.map((c) => c.id))
    }
  }

  async function handleSubmit() {
    if (!department || selectedIds.length === 0) return

    setIsSaving(true)
    setError('')
    try {
      const response = await organizationService.duplicateDepartment(context, department.id, {
        location_ids: selectedIds,
        copy_roles: copyRoles,
        copy_documents: copyDocuments,
      })
      setResult(response.data)
      setResultMessage(response.message)
      if (response.data.created.length > 0) {
        onDuplicated(response.message)
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Failed to duplicate department.')
    } finally {
      setIsSaving(false)
    }
  }

  return (
    <Dialog open={isOpen} onOpenChange={(open) => { if (!open && !isSaving) onCancel() }}>
      <DialogContent className="max-h-[90vh] max-w-lg overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Copy className="size-4 text-primary" aria-hidden="true" />
            Duplicate to centers
          </DialogTitle>
          <DialogDescription>
            {department
              ? `Create "${department.name}" in other centers${department.locationName ? ` (currently in ${department.locationName})` : ' (currently Institute-wide)'}.`
              : ''}
          </DialogDescription>
        </DialogHeader>

        {!result ? (
          <div className="space-y-4">
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <Label>Target centers</Label>
                {eligibleCenters.length > 1 && (
                  <button
                    type="button"
                    disabled={isSaving}
                    onClick={toggleSelectAll}
                    className="text-xs font-medium text-primary hover:underline disabled:opacity-50"
                  >
                    {selectedIds.length === eligibleCenters.length ? 'Clear all' : 'Select all'}
                  </button>
                )}
              </div>

              {eligibleCenters.length === 0 ? (
                <p className="rounded-md border border-dashed border-border p-4 text-sm text-muted-foreground">
                  No other active centers are available to copy this department into.
                </p>
              ) : (
                <div className="max-h-56 space-y-1.5 overflow-y-auto rounded-md border border-border p-3">
                  {eligibleCenters.map((center) => {
                    const checked = selectedIds.includes(center.id)
                    const inputId = `duplicate-center-${center.id}`
                    return (
                      <div
                        key={center.id}
                        className="flex items-center justify-between gap-3 rounded-md px-2 py-1.5 hover:bg-muted/50"
                      >
                        <div className="flex items-center gap-2.5">
                          <Checkbox
                            id={inputId}
                            checked={checked}
                            disabled={isSaving}
                            onCheckedChange={(value) => toggleCenter(center.id, value)}
                          />
                          <Label htmlFor={inputId} className="cursor-pointer font-normal">
                            {center.name}
                          </Label>
                        </div>
                        {center.code && (
                          <Badge variant="outline" className="font-mono text-[11px]">
                            {center.code}
                          </Badge>
                        )}
                      </div>
                    )
                  })}
                </div>
              )}
            </div>

            <div className="space-y-2.5 rounded-md border border-border bg-muted/30 p-3">
              <div className="flex items-center gap-2.5">
                <Checkbox
                  id="duplicate-copy-roles"
                  checked={copyRoles}
                  disabled={isSaving}
                  onCheckedChange={setCopyRoles}
                />
                <Label htmlFor="duplicate-copy-roles" className="cursor-pointer">
                  Copy job roles
                </Label>
              </div>
              <div className="flex items-center gap-2.5">
                <Checkbox
                  id="duplicate-copy-documents"
                  checked={copyDocuments}
                  disabled={isSaving}
                  onCheckedChange={setCopyDocuments}
                />
                <Label htmlFor="duplicate-copy-documents" className="cursor-pointer">
                  Copy SOPs, policies and rules
                </Label>
              </div>
            </div>

            {error && <p className="text-sm text-destructive">{error}</p>}
          </div>
        ) : (
          <div className="space-y-4">
            <div className="rounded-md border border-border bg-muted/40 px-3 py-2.5 text-sm font-medium text-foreground">
              {resultMessage}
            </div>

            {result.created.length > 0 && (
              <div className="space-y-2">
                <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                  Created ({result.created.length})
                </p>
                <ul className="space-y-1.5 rounded-md border border-border p-3">
                  {result.created.map((item) => (
                    <li
                      key={item.department_id}
                      className="flex flex-wrap items-center justify-between gap-2 text-sm"
                    >
                      <span className="flex items-center gap-2 font-medium text-foreground">
                        <CheckCircle2 className="size-4 text-success" aria-hidden="true" />
                        {resolveCenterName(item.location_id, item.location_name)}
                      </span>
                      <span className="text-xs text-muted-foreground">
                        {item.roles_copied} job role{item.roles_copied === 1 ? '' : 's'} copied ·{' '}
                        {item.documents_copied} document{item.documents_copied === 1 ? '' : 's'} copied
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {result.skipped.length > 0 && (
              <div className="space-y-2">
                <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                  Skipped ({result.skipped.length})
                </p>
                <ul className="space-y-2 rounded-md border border-border p-3">
                  {result.skipped.map((item) => (
                    <li key={item.location_id} className="flex items-start gap-2 text-sm">
                      <AlertCircle className="mt-0.5 size-4 shrink-0 text-warning" aria-hidden="true" />
                      <div>
                        <p className="font-medium text-foreground">
                          {resolveCenterName(item.location_id)}
                        </p>
                        <p className="text-xs text-muted-foreground">{item.reason}</p>
                      </div>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        )}

        <DialogFooter>
          {!result ? (
            <>
              <Button type="button" variant="outline" onClick={onCancel} disabled={isSaving}>
                Cancel
              </Button>
              <Button
                type="button"
                onClick={() => void handleSubmit()}
                disabled={isSaving || selectedIds.length === 0}
              >
                {isSaving && <Loader2 className="size-4 animate-spin" aria-hidden="true" />}
                {isSaving ? 'Duplicating...' : 'Duplicate'}
              </Button>
            </>
          ) : (
            <Button type="button" onClick={onCancel}>
              Done
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
