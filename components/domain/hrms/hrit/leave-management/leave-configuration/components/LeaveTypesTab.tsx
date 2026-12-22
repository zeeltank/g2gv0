'use client'

import { useState } from 'react'
import { Plus, MoreHorizontal, Calendar } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card, CardHeader, CardContent, CardTitle, CardDescription } from '@/components/ui/card'
import { StatusBadge } from '@/components/ui/status-badge'
import { Input } from '@/components/ui/input'
import { Select } from '@/components/ui/select'
import { Switch } from '@/components/ui/switch'
import { Label } from '@/components/ui/label'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { ErrorState } from '@/components/ui/error-state'
import { CustomFieldsSection } from '@/components/domain/fields/custom-fields-section'
import { useCustomFields } from '@/lib/fields/use-custom-fields'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '@/components/ui/dialog'
import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogDescription,
  AlertDialogFooter,
} from '@/components/ui/alert-dialog'
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
} from '@/components/ui/dropdown-menu'
import { DataTable, type Column } from '@/components/ui/data-table'
import { EmptyState } from '@/components/ui/empty-state'
import { Skeleton } from '@/components/ui/skeleton'
import { useLeaveOptions, useLeaveTypes } from '@/hooks/use-leave'
import { useLeaveEngineState } from '@/hooks/use-leave-engine-state'
import { COPY } from '@/components/domain/master-setup/copy'
import { Notice } from '@/components/domain/master-setup/notice'
import { managedRefusal, plainMessage } from '@/lib/master-setup/leave-door'
import { ManagedInLeavePolicy } from '@/domain/hrms/hrit/leave-management/leave-configuration/components/ManagedInLeavePolicy'
import type { LeaveTypeConfig } from '@/services/hrms'

const statusOptions = [
  { label: 'Active', value: 'Active' },
  { label: 'Inactive', value: 'Inactive' },
]

interface LeaveTypeFormState {
  name: string
  annualQuota: string
  departmentId: string
  carryForward: boolean
  status: 'Active' | 'Inactive'
}

const emptyForm: LeaveTypeFormState = {
  name: '',
  annualQuota: '',
  departmentId: '',
  carryForward: false,
  status: 'Active',
}

/**
 * The annual quota lives in hrms_leave_allocation (per department, per leave
 * year), so it can legitimately differ between departments - the API flags that
 * with annual_quota_varies and returns the per-department breakdown.
 */
function quotaLabel(leaveType: LeaveTypeConfig) {
  if (leaveType.annual_quota_varies) return 'Varies by department'
  if (leaveType.annual_quota === null) return 'Not allocated'
  return String(leaveType.annual_quota)
}

export default function LeaveTypesTab({
  isLoading,
  onOpenLeavePolicy,
}: {
  isLoading: boolean
  /**
   * Opens the Leave policy tab. Given only when the person may open it: without it the "Set in Leave policy" line is plain text, because a link to a tab they cannot see would go
   * nowhere.
   */
  onOpenLeavePolicy?: () => void
}) {
  const {
    loading,
    processing,
    error,
    actionMessage,
    leaveTypes,
    retry,
    clearMessages,
    save,
    toggleStatus,
    remove,
  } = useLeaveTypes()
  const { options } = useLeaveOptions()
  /*
   * While the organisation's leave policy is on, the days a leave type gives (the annual quota) and whether unused days carry forward are set in Leave policy, and the server
   * refuses a save of either (HTTP 409). Those two controls stop here, each with one line saying where the days are set; the name, order and active flag work as before.
   * A read that failed counts as "not on": the server still refuses the wrong save, so nothing slips through.
   */
  const engine = useLeaveEngineState()
  const policyOwnsDays = engine.on

  const [isDialogOpen, setIsDialogOpen] = useState(false)
  const [isDeleteDialogOpen, setIsDeleteDialogOpen] = useState(false)
  const [leaveTypeToDelete, setLeaveTypeToDelete] = useState<number | null>(null)
  const [editing, setEditing] = useState<LeaveTypeConfig | null>(null)
  const [form, setForm] = useState<LeaveTypeFormState>(emptyForm)
  const [formError, setFormError] = useState<string | null>(null)
  const custom = useCustomFields({
    entity: 'hrms_leave_types',
    surface: editing ? 'edit' : 'create',
    recordId: editing?.id ?? null,
    enabled: isDialogOpen,
  })

  const closeDialog = () => {
    setIsDialogOpen(false)
    setForm(emptyForm)
    setEditing(null)
    setFormError(null)
  }

  /** The line "Set in Leave policy" opens the tab, so the dialog that holds it is closed first. */
  const openLeavePolicy = onOpenLeavePolicy
    ? () => {
        closeDialog()
        onOpenLeavePolicy()
      }
    : undefined

  const departmentOptions = [
    { label: 'All departments', value: '' },
    ...(options?.departments ?? []).map((department) => ({
      label: department.label,
      value: department.value,
    })),
  ]

  const openCreate = () => {
    setEditing(null)
    setForm(emptyForm)
    setIsDialogOpen(true)
  }

  const openEdit = (leaveType: LeaveTypeConfig) => {
    /*
     * F-186. annual_quota is NULL when the quota varies by department, and this
     * used to load that NULL as an empty box next to a department selector
     * reading "All departments". Typing a number there and saving wrote one
     * unscoped value over every per-department grant - silently, from a dialog
     * that had shown none of them.
     *
     * Nothing is pre-filled for such a type, the existing allocations are
     * listed in the dialog, and handleSave refuses the combination that
     * flattens them.
     */
    setEditing(leaveType)
    setForm({
      name: leaveType.leave_type,
      annualQuota:
        leaveType.annual_quota_varies || leaveType.annual_quota === null
          ? ''
          : String(leaveType.annual_quota),
      departmentId: '',
      carryForward: leaveType.carry_forward,
      status: leaveType.status === 1 ? 'Active' : 'Inactive',
    })
    setIsDialogOpen(true)
  }

  const handleSave = async () => {
    setFormError(null)

    if (!form.name.trim()) {
      setFormError('Leave type name is required')
      return
    }

    // While the leave policy is on no quota is sent: the server refuses one (409).
    const quota = policyOwnsDays ? '' : form.annualQuota.trim()

    if (quota && !Number.isFinite(Number(quota))) {
      setFormError('Annual quota must be a number of days')
      return
    }

    // F-186. The combination that silently flattened per-department grants.
    if (editing?.annual_quota_varies && quota && !form.departmentId) {
      const departments = (editing.allocations ?? [])
        .map((allocation) => `${allocation.department} (${allocation.value})`)
        .join(', ')
      setFormError(
        `${editing.leave_type} is allocated per department${departments ? `: ${departments}` : ''}. ` +
          'Choose one department to change, or clear the quota to leave them as they are.',
      )
      return
    }

    if (!custom.validate()) return

    const result = await save({
      id: editing?.id,
      leaveType: form.name.trim(),
      sortOrder: editing?.sort_order ?? leaveTypes.length + 1,
      status: form.status === 'Active',
      // While the leave policy is on the flag goes back as it was stored: the server refuses a change of it (409).
      carryForward: policyOwnsDays ? (editing?.carry_forward ?? false) : form.carryForward,
      annualQuota: quota || null,
      departmentId: policyOwnsDays ? undefined : form.departmentId || undefined,
      customFields: Object.keys(custom.payload).length > 0 ? custom.payload : undefined,
    })

    if (result.ok) {
      closeDialog()
    } else {
      custom.applyServerErrors(result.error)
      /*
       * A race: someone turned the leave policy on while this tab was open, so the server refused (409). Its own sentence goes in the dialog's error line, never a bare status,
       * and the tab asks again, so the two controls it owns stop being offered.
       */
      const refused = managedRefusal(result.error)
      setFormError(refused ?? result.message)
      if (refused) engine.reload()
    }
  }

  /*
   * F-200. This closed the dialog unconditionally.
   *
   * `remove` returns { ok, message } and the result was discarded, so a REFUSED
   * delete looked exactly like a successful one: the confirm dialog vanished,
   * the row stayed, and the reason appeared in an Alert further up the page the
   * user may well have scrolled past. Refusal is the EXPECTED path here - the
   * dialog's own warning says an item in use cannot be deleted.
   *
   * payroll-type/page.tsx has always done this correctly (`if (result.ok)`).
   */
  const handleDelete = async () => {
    if (!leaveTypeToDelete) return
    const result = await remove(leaveTypeToDelete)
    if (!result.ok) return
    setLeaveTypeToDelete(null)
    setIsDeleteDialogOpen(false)
  }

  const columns: Column<LeaveTypeConfig>[] = [
    {
      id: 'leave_type',
      header: 'Leave Type',
      render: (value) => <span className="text-sm font-medium text-foreground">{String(value)}</span>,
    },
    {
      id: 'annual_quota',
      header: 'Annual Quota',
      render: (_, row) => <span className="text-sm text-muted-foreground">{quotaLabel(row)}</span>,
    },
    {
      id: 'carry_forward',
      header: 'Carry Forward',
      render: (value) => <span className="text-sm text-muted-foreground">{value ? 'Yes' : 'No'}</span>,
    },
    {
      id: 'status',
      header: 'Status',
      render: (_, row) => <StatusBadge status={row.status === 1 ? 'Active' : 'Inactive'} />,
    },
    {
      id: 'actions' as keyof LeaveTypeConfig,
      header: 'Actions',
      render: (_, row) => (
        <div className="flex justify-center">
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              {/* F-202. Icon-only, and unlabelled - a screen reader announced
                  nothing but "button". PayrollTypeTable has always named its
                  equivalent. */}
              <Button
                variant="ghost"
                size="sm"
                className="h-8 w-8 p-0"
                disabled={processing}
                aria-label={`Actions for ${row.leave_type}`}
              >
                <MoreHorizontal className="h-4 w-4" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent>
              <DropdownMenuItem onClick={() => openEdit(row)}>Edit Leave Type</DropdownMenuItem>
              <DropdownMenuItem onClick={() => toggleStatus(row.id, row.status !== 1)}>
                {row.status === 1 ? 'Disable' : 'Enable'}
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem
                onClick={() => {
                  setLeaveTypeToDelete(row.id)
                  setIsDeleteDialogOpen(true)
                }}
                className="text-destructive"
              >
                Delete
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      ),
    },
  ]

  const leaveTypeDialog = (
    <Dialog open={isDialogOpen} onOpenChange={(next) => (next ? setIsDialogOpen(true) : closeDialog())}>
      <DialogContent className="w-[calc(100%-2rem)] max-w-lg">
        <DialogHeader>
          <DialogTitle>{editing ? 'Edit Leave Type' : 'Add Leave Type'}</DialogTitle>
          <DialogDescription>Configure leave type settings for your organization.</DialogDescription>
        </DialogHeader>
        <div className="grid gap-4 py-4">
          {formError && (
            <Alert variant="destructive">
              <AlertDescription>{formError}</AlertDescription>
            </Alert>
          )}

          <div className="grid gap-2">
            <Label htmlFor="leaveTypeName" required>Leave Type Name</Label>
            <Input
              id="leaveTypeName"
              placeholder="Enter leave type name"
              value={form.name}
              onChange={(event) => setForm((prev) => ({ ...prev, name: event.target.value }))}
            />
          </div>

          <div className="grid gap-2">
            <Label htmlFor="annualQuota">Annual Quota</Label>
            <Input
              id="annualQuota"
              placeholder="Enter number of days"
              value={form.annualQuota}
              disabled={policyOwnsDays}
              aria-describedby={policyOwnsDays ? 'annualQuotaManaged' : undefined}
              onChange={(event) => setForm((prev) => ({ ...prev, annualQuota: event.target.value }))}
            />
            {policyOwnsDays && <ManagedInLeavePolicy id="annualQuotaManaged" onOpen={openLeavePolicy} />}
            {!policyOwnsDays && (
              <p className="text-xs text-muted-foreground">
                Saved as this leave year&apos;s allocation. Leave blank to keep the existing allocation.
              </p>
            )}
            {/*
              F-186. The per-department grants this dialog used to overwrite
              without ever showing them.
            */}
            {!policyOwnsDays && editing?.annual_quota_varies && (editing.allocations?.length ?? 0) > 0 && (
              <div className="rounded-lg border border-warning/40 bg-warning/5 p-3">
                <p className="text-xs font-semibold text-foreground">
                  Allocated per department:
                </p>
                <ul className="mt-1 space-y-0.5 text-xs text-muted-foreground">
                  {editing.allocations.map((allocation) => (
                    <li key={allocation.department_id}>
                      {allocation.department} &mdash; {allocation.value} days
                    </li>
                  ))}
                </ul>
                <p className="mt-2 text-xs text-muted-foreground">
                  Choose a department below to change one of these. A quota with no department
                  selected would replace all of them.
                </p>
              </div>
            )}
          </div>

          {/* The department the quota is for: with no quota to set here (the leave policy is on) there is nothing to choose. */}
          {!policyOwnsDays && (
            <div className="grid gap-2">
              <Label htmlFor="quotaDepartment">Apply Quota To</Label>
              <Select
                value={form.departmentId}
                onChange={(value) => setForm((prev) => ({ ...prev, departmentId: value }))}
                options={departmentOptions}
                placeholder="All departments"
              />
            </div>
          )}

          <div className="flex items-center justify-between">
            <Label htmlFor="carryForward">Carry Forward</Label>
            <Switch
              id="carryForward"
              checked={form.carryForward}
              disabled={policyOwnsDays}
              aria-describedby={policyOwnsDays ? 'carryForwardManaged' : undefined}
              onChange={(event) => setForm((prev) => ({ ...prev, carryForward: event.target.checked }))}
            />
          </div>
          {policyOwnsDays && <ManagedInLeavePolicy id="carryForwardManaged" className="-mt-2" onOpen={openLeavePolicy} />}

          <div className="grid gap-2">
            <Label htmlFor="status">Status</Label>
            <Select
              value={form.status}
              onChange={(value) => setForm((prev) => ({ ...prev, status: value as 'Active' | 'Inactive' }))}
              options={statusOptions}
            />
          </div>

          <CustomFieldsSection
            entity="hrms_leave_types"
            surface={editing ? 'edit' : 'create'}
            recordId={editing?.id ?? null}
            fields={custom.fields}
            values={custom.values}
            onChange={custom.setValues}
            errors={custom.errors}
            title="Additional details"
          />
        </div>
        <DialogFooter className="flex-col-reverse gap-2 sm:flex-row sm:gap-0">
          <Button variant="outline" className="w-full sm:w-auto" onClick={closeDialog}>
            Cancel
          </Button>
          <Button className="w-full sm:w-auto" onClick={handleSave} disabled={processing}>
            {processing ? 'Saving...' : 'Save'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )

  if (isLoading || loading) {
    return (
      <div className="rounded-xl border border-border bg-card">
        <div className="p-4 space-y-3">
          {Array.from({ length: 5 }).map((_, index) => (
            <Skeleton key={index} className="h-12 w-full" />
          ))}
        </div>
      </div>
    )
  }

  if (error && leaveTypes.length === 0) {
    return <ErrorState title="Unable to load leave types" description={error} retry={retry} />
  }

  if (leaveTypes.length === 0) {
    return (
      <>
        <Card>
          <CardContent>
            <EmptyState
              icon={<Calendar className="size-10" />}
              title="No leave types configured"
              description="Get started by adding your first leave type to the organization."
              action={
                <Button onClick={openCreate}>
                  <Plus className="size-4 mr-2" />
                  Add Leave Type
                </Button>
              }
            />
          </CardContent>
        </Card>
        {leaveTypeDialog}
      </>
    )
  }

  return (
    <Card>
      <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0">
          <CardTitle className="text-base sm:text-lg md:text-xl">Leave Types</CardTitle>
          <CardDescription className="text-xs sm:text-sm">Manage all organization leave categories</CardDescription>
        </div>
        <Button className="h-9 w-full gap-2 rounded-lg font-semibold sm:w-auto" onClick={openCreate}>
          <Plus className="size-4" />
          Add Leave Type
        </Button>
      </CardHeader>

      {(actionMessage || error) && (
        <CardContent className="pt-0">
          <Alert variant={error ? 'destructive' : undefined}>
            <AlertDescription className="flex items-center justify-between gap-4">
              <span>{plainMessage(error) ?? actionMessage}</span>
              <Button variant="ghost" size="sm" onClick={clearMessages}>
                Dismiss
              </Button>
            </AlertDescription>
          </Alert>
        </CardContent>
      )}

      {/* The table's own Annual Quota and Carry Forward columns are the older yearly numbers; while the leave policy is on, the days a leave type gives are set there. */}
      {policyOwnsDays && (
        <CardContent className="pt-0">
          <Notice tone="info">
            <span className="min-w-0 break-words">{COPY.managedWhileOn}</span>
            {onOpenLeavePolicy && (
              <Button type="button" variant="outline" size="sm" className="h-10 sm:h-8" onClick={onOpenLeavePolicy}>
                {COPY.openLeavePolicy}
              </Button>
            )}
          </Notice>
        </CardContent>
      )}

      <CardContent className="p-0">
        <div className="overflow-x-auto">
          <DataTable columns={columns} data={leaveTypes} density="compact" striped />
        </div>
      </CardContent>

      {leaveTypeDialog}

      <AlertDialog open={isDeleteDialogOpen} onOpenChange={setIsDeleteDialogOpen}>
        <AlertDialogContent className="w-[calc(100%-2rem)] max-w-lg">
          <AlertDialogHeader>
            <AlertDialogTitle>Delete Leave Type</AlertDialogTitle>
            <AlertDialogDescription>
              Are you sure you want to delete this leave type? Leave types already used by a request cannot be
              deleted - disable them instead.
            </AlertDialogDescription>
          </AlertDialogHeader>

          {/*
            F-200. The refusal, where the user is actually looking.
            The dialog now stays open when the delete is refused, so the reason
            has to be inside it - on the page behind, it is a banner the user
            never sees.
          */}
          {error && (
            <Alert variant="destructive">
              <AlertDescription>{plainMessage(error)}</AlertDescription>
            </Alert>
          )}
          <AlertDialogFooter className="flex-col-reverse gap-2 sm:flex-row sm:gap-0">
            <Button variant="outline" className="w-full sm:w-auto" onClick={() => setIsDeleteDialogOpen(false)}>
              Cancel
            </Button>
            <Button variant="destructive" className="w-full sm:w-auto" onClick={handleDelete} disabled={processing}>
              {processing ? 'Deleting...' : 'Delete'}
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Card>
  )
}
