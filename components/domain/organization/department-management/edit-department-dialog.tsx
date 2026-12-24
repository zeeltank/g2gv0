'use client'

import { useEffect, useMemo, useState } from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { AiFieldAssistant } from '@/components/ai/AiFieldAssistant'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { SelectInput } from '../components'
import { CustomFieldsSection } from '@/components/domain/fields/custom-fields-section'
import { useCustomFields } from '@/lib/fields/use-custom-fields'
import type { Department } from '@/lib/gtg-org-data'
import type { LaravelContext } from '@/lib/laravel-context'
import { organizationService, type LaravelDepartmentEmployee } from '@/services/organization'
import { centerService, type Center } from '@/services/organization/centers'

/**
 * Edit an existing department's name, code, description, parent, status and
 * head - everything the form on a department's full-page detail view and
 * the department list both need to open identically.
 *
 * Extracted out of department-list.tsx (which held this as inline Dialog
 * JSX plus seven pieces of its own state) so the new full-page detail view
 * can open the same editor directly, rather than bouncing back to the list
 * for it - the same reason HodPickerDialog/ParentPickerDialog already live
 * in their own file instead of inline.
 */
export function EditDepartmentDialog({
  department,
  departments,
  context,
  onCancel,
  onSaved,
}: {
  /** Non-null means the dialog is open, editing this department. */
  department: Department | null
  /** Every department in the tenant, for the parent picker and cycle-exclusion. */
  departments: Department[]
  context: LaravelContext
  onCancel: () => void
  onSaved: (message: string) => void
}) {
  const isOpen = Boolean(department)

  const [isSaving, setIsSaving] = useState(false)
  const [error, setError] = useState('')
  const [name, setName] = useState('')
  const [code, setCode] = useState('')
  const [description, setDescription] = useState('')
  const [parentInput, setParentInput] = useState('')
  const [locationInput, setLocationInput] = useState('')
  const [statusInput, setStatusInput] = useState<'1' | '0'>('1')
  const [headInput, setHeadInput] = useState('')
  const [headCandidates, setHeadCandidates] = useState<LaravelDepartmentEmployee[]>([])
  const [centers, setCenters] = useState<Center[]>([])
  const custom = useCustomFields({
    entity: 'hrms_departments',
    surface: 'edit',
    recordId: department ? Number(department.id) : null,
    enabled: isOpen,
  })

  // Seeded from the row every time a different department opens, so an edit
  // round-trips instead of showing the previous department's draft.
  useEffect(() => {
    if (!department) return
    setName(department.name)
    setCode(department.code ?? '')
    setDescription(department.description ?? '')
    setParentInput(department.parentId ?? '')
    setLocationInput(department.locationId ?? '')
    setStatusInput(department.status === 'Active' ? '1' : '0')
    setHeadInput(department.hodId ?? '')
    setError('')
  }, [department])

  useEffect(() => {
    if (!isOpen) return
    let cancelled = false
    void organizationService
      .getDepartmentCandidates(context, {})
      .then((response) => {
        if (!cancelled) setHeadCandidates(response?.data ?? [])
      })
      .catch(() => {
        if (!cancelled) setHeadCandidates([])
      })
    void centerService
      .list(context)
      .then((response) => {
        if (!cancelled) setCenters((response?.data ?? []).filter((c) => c.status === 1))
      })
      .catch(() => {
        if (!cancelled) setCenters([])
      })
    return () => {
      cancelled = true
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen])

  const hasEmployees = (department?.employees ?? 0) > 0
  const hasChildren = Boolean(department && departments.some((d) => d.parentId === department.id))
  const isCenterLocked = hasEmployees || hasChildren

  const centerOptions = useMemo(() => {
    const active = centers.map((c) => ({ value: String(c.id), label: c.name }))
    if (
      department?.locationId &&
      !active.some((option) => option.value === department.locationId)
    ) {
      active.push({
        value: department.locationId,
        label: department.locationName ? `${department.locationName} (Inactive)` : `Center #${department.locationId}`,
      })
    }
    return [{ value: '', label: 'Institute-wide' }, ...active]
  }, [centers, department])

  /**
   * Valid parents: excludes the department itself and everything beneath
   * it. The backend rejects those moves anyway ("Cannot move a department
   * beneath one of its own sub-departments"), so offering them would only
   * produce a guaranteed 422.
   */
  const parentCandidates = useMemo(() => {
    if (!department) return []

    const childrenOf = new Map<string, string[]>()
    for (const item of departments) {
      const key = item.parentId ?? 'root'
      childrenOf.set(key, [...(childrenOf.get(key) ?? []), item.id])
    }

    const blocked = new Set<string>([department.id])
    const queue = [department.id]
    while (queue.length) {
      const current = queue.shift()!
      for (const childId of childrenOf.get(current) ?? []) {
        if (blocked.has(childId)) continue
        blocked.add(childId)
        queue.push(childId)
      }
    }

    return departments
      .filter((item) => !blocked.has(item.id))
      .filter((item) => {
        if (locationInput !== '') {
          return !item.locationId || item.locationId === locationInput
        }
        if (isCenterLocked) {
          return !item.locationId
        }
        return true
      })
      .slice()
      .sort((a, b) => a.name.localeCompare(b.name))
  }, [department, departments, locationInput, isCenterLocked])

  const headCandidateOptions = useMemo(
    () =>
      headCandidates.map((employee) => ({
        value: String(employee.id),
        label: [employee.name, employee.employee_no].filter(Boolean).join(' · ') || `Employee #${employee.id}`,
      })),
    [headCandidates],
  )

  function close() {
    if (isSaving) return
    onCancel()
  }

  async function save() {
    if (!department) return

    const nextName = name.trim()
    if (!nextName) {
      setError('Department name is required.')
      return
    }

    const nextCode = code.trim()
    const nextDescription = description.trim()
    const nextStatus = Number(statusInput)

    if (custom.loading) {
      setError('Loading additional details. Please wait a moment.')
      return
    }
    if (!custom.validate()) {
      setError('Some additional details need attention.')
      return
    }

    // Compares every field the form shows - comparing the name alone would
    // make editing only the code look like a no-op and close without saving.
    const unchanged =
      nextName === department.name &&
      nextCode === (department.code ?? '') &&
      nextDescription === (department.description ?? '') &&
      parentInput === (department.parentId ?? '') &&
      locationInput === (department.locationId ?? '') &&
      nextStatus === (department.status === 'Active' ? 1 : 0) &&
      headInput === (department.hodId ?? '') &&
      !custom.dirty

    if (unchanged) {
      close()
      return
    }

    setIsSaving(true)
    setError('')
    try {
      // The head lives on its own endpoint (it validates the employee
      // against the tenant), so a head change is a second call rather than
      // a field on update. Done first: if it is refused, nothing else has
      // been written.
      if (headInput !== (department.hodId ?? '')) {
        await organizationService.setDepartmentHead(context, department.id, headInput || null)
      }

      await organizationService.updateDepartment(context, department.id, {
        department: nextName,
        code: nextCode,
        description: nextDescription,
        status: nextStatus,
        ...(parentInput !== (department.parentId ?? '') ? { parent_id: Number(parentInput) || 0 } : {}),
        ...(locationInput !== (department.locationId ?? '')
          ? { location_id: locationInput ? Number(locationInput) : null }
          : {}),
        ...(Object.keys(custom.payload).length > 0 ? { custom_fields: custom.payload } : {}),
      })

      onSaved(`${department.parent ? 'Sub-department' : 'Department'} updated successfully.`)
    } catch (cause) {
      custom.applyServerErrors(cause instanceof Error ? cause : null)
      setError(cause instanceof Error ? cause.message : 'Failed to save department.')
    } finally {
      setIsSaving(false)
    }
  }

  return (
    <Dialog open={isOpen} onOpenChange={(open) => !open && close()}>
      <DialogContent className="rounded-lg">
        <DialogHeader>
          <DialogTitle>Edit {department?.parent ? 'Sub-Department' : 'Department'}</DialogTitle>
          <DialogDescription>
            {department?.parent
              ? `Parent department: ${department.parent}`
              : 'Update this department’s name, code and description.'}
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <div className="space-y-2">
            <label htmlFor="edit-department-name" className="text-sm font-medium text-foreground">
              Department Name
            </label>
            <Input
              id="edit-department-name"
              value={name}
              onChange={(event) => setName(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter') void save()
              }}
              placeholder="Enter department name"
              disabled={isSaving}
            />
          </div>

          <div className="space-y-2">
            <label htmlFor="edit-department-code" className="text-sm font-medium text-foreground">
              Code <span className="font-normal text-muted-foreground">(optional)</span>
            </label>
            <Input
              id="edit-department-code"
              value={code}
              onChange={(event) => setCode(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter') void save()
              }}
              placeholder="e.g. HR, ENG-QA"
              maxLength={50}
              disabled={isSaving}
            />
          </div>

          <div className="space-y-2">
            <label htmlFor="edit-department-center" className="text-sm font-medium text-foreground">
              Center
            </label>
            <SelectInput
              id="edit-department-center"
              aria-label="Center"
              value={locationInput}
              disabled={isSaving || isCenterLocked}
              onChange={(nextLocation) => {
                setLocationInput(nextLocation)
                const currentParent = departments.find((d) => d.id === parentInput)
                if (currentParent?.locationId && currentParent.locationId !== nextLocation) {
                  setParentInput('')
                }
              }}
              className="h-10"
              options={centerOptions}
            />
            {isCenterLocked && (
              <p className="text-xs text-muted-foreground">
                Center cannot be changed while this department still has{' '}
                {[
                  hasEmployees
                    ? `${department?.employees} employee${department?.employees === 1 ? '' : 's'}`
                    : '',
                  hasChildren ? 'sub-departments' : '',
                ]
                  .filter(Boolean)
                  .join(' and ')}
                . Transfer the employees first (or move the sub-departments).
              </p>
            )}
          </div>

          <div className="grid gap-4 @md:grid-cols-2">
            <div className="space-y-2">
              <label htmlFor="edit-department-parent" className="text-sm font-medium text-foreground">
                Parent Department
              </label>
              <SelectInput
                id="edit-department-parent"
                value={parentInput}
                onChange={(nextParentId) => {
                  setParentInput(nextParentId)
                  if (nextParentId && !isCenterLocked && locationInput === '') {
                    const chosen = departments.find((d) => d.id === nextParentId)
                    if (chosen?.locationId) {
                      setLocationInput(chosen.locationId)
                    }
                  }
                }}
                className="h-10"
                options={[
                  { value: '', label: 'None (top level)' },
                  ...parentCandidates.map((d) => ({
                    value: d.id,
                    label: d.locationName ? `${d.name} (${d.locationName})` : d.name,
                  })),
                ]}
              />
            </div>

            <div className="space-y-2">
              <label htmlFor="edit-department-status" className="text-sm font-medium text-foreground">
                Status
              </label>
              <SelectInput
                id="edit-department-status"
                value={statusInput}
                onChange={(value) => setStatusInput(value === '0' ? '0' : '1')}
                className="h-10"
                options={[
                  { value: '1', label: 'Active' },
                  { value: '0', label: 'Inactive' },
                ]}
              />
            </div>
          </div>

          <div className="space-y-2">
            <label htmlFor="edit-department-head" className="text-sm font-medium text-foreground">
              Head of Department <span className="font-normal text-muted-foreground">(optional)</span>
            </label>
            <SelectInput
              id="edit-department-head"
              value={headInput}
              onChange={setHeadInput}
              className="h-10"
              options={[{ value: '', label: 'Unassigned' }, ...headCandidateOptions]}
            />
            {department?.hod && !headInput && (
              <p className="text-xs text-muted-foreground">Saving will clear the current head ({department.hod}).</p>
            )}
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <label htmlFor="edit-department-description" className="text-sm font-medium text-foreground">
                Description <span className="font-normal text-muted-foreground">(optional)</span>
              </label>
              <AiFieldAssistant
                    value={description}
                    onApply={setDescription}
                    fieldType="description"
                    label="Department description"
                    module="organization"
                    page="Edit department"
                    entityType="department"
                    related={name.trim() ? { Department: name.trim() } : undefined}
                    disabled={isSaving}
                  />
            </div>
            <textarea
              id="edit-department-description"
              value={description}
              onChange={(event) => setDescription(event.target.value)}
              placeholder="What this department is responsible for"
              rows={3}
              disabled={isSaving}
              className="flex w-full rounded-md border border-input bg-transparent px-3 py-2 text-sm shadow-sm placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50"
            />
          </div>

          <CustomFieldsSection
            entity="hrms_departments"
            surface="edit"
            recordId={department ? Number(department.id) : null}
            fields={custom.fields}
            values={custom.values}
            onChange={custom.setValues}
            errors={custom.errors}
          />

          {error && <p className="text-sm text-destructive">{error}</p>}
        </div>

        <DialogFooter>
          <Button type="button" variant="outline" onClick={close} disabled={isSaving}>
            Cancel
          </Button>
          <Button type="button" onClick={() => void save()} disabled={isSaving || custom.loading}>
            {isSaving ? 'Saving...' : 'Update'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
