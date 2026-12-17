'use client'

import React, { useEffect, useMemo, useState } from 'react'
import {
  Search,
  Filter,
  Target,
  Route,
  FileText,
  Plus,
  ArrowRight,
  BookOpen,
  ClipboardList,
  CheckCircle2,
  X,
  ChevronLeft,
  ChevronRight,
  Trash2,
  Edit2,
  ArrowUp,
  ArrowDown,
  ArrowUpDown,
  History,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { Select } from '@/components/ui/select'
import { Checkbox } from '@/components/ui/checkbox'
import { StatusBadge } from '@/components/ui/status-badge'
import { Skeleton } from '@/components/ui/skeleton'
import { EmptyState } from '@/components/ui/empty-state'
import { useCompetencyFocus } from '@/hooks/use-competency-focus'
import { CompetencyFocusBanner } from './competency-focus-banner'
import { ErrorState } from '@/components/ui/error-state'
import { Card, CardHeader, CardTitle, CardContent } from '@/components/ui/card'
import { Popover, PopoverTrigger, PopoverContent } from '@/components/ui/popover'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '@/components/ui/dialog'
import { cn } from '@/lib/utils'
import { useAuth } from '@/hooks/use-auth'
import {
  useCareerExplorer,
  useCareerPathDetail,
  useCareerPaths,
  useCourseOptions,
  useDevelopmentPlans,
  useLearningAssignments,
  usePlanCompetencies,
  usePlanDetail,
  usePlanMetrics,
  useRoleOptions,
  useWorkspaceLookups,
  type MutationResult,
} from '@/hooks/use-development-career'
import type {
  CareerPathPayload,
  CareerPathSummary,
  DevelopmentPlan,
  DevelopmentPlanDetail,
  DevelopmentPlanPayload,
  EmployeeOption,
  ExplorerNode,
  PlanAction,
  PlanActionPayload,
  PlanSortField,
} from '@/services/competency'
// The two arms of the gaps tab. Imported from the module rather than the
// barrel because these were added with it.
import type { GapItemState, GapSummary } from '@/services/competency/development-career'
// PL1: the plan's competency, and where it started - the rules live in one pure module.
import { competencyChoices, planOriginPayload, planOriginView, type OfferedCompetency } from '@/lib/competency/plan-origin'
// PL2a: who approves a plan and who ticks its actions - the rules (a mirror of the server's) and the two small components that draw them.
import { approverChoices, approverForSave, tickRule } from '@/lib/competency/plan-approval'
import { PlanActionStatus, PlanApprovalBlock } from './plan-approval-block'
// PL2b: a plan closes only when the gap is met (or a manager gives a reason) - the block that says so and the call behind it.
import { PlanClosingBlock } from './plan-closing-block'
// FO1d: the words for the capability states a gap row can now have besides met / gap / not assessed.
import { engineStateLabel } from '@/lib/competency/engine-state'
// PL3: career-path steps carry requirements, and the person's next step is read for them - the rules (pure) and the two small components that draw them.
import { useRouter } from 'next/navigation'
import { useSidebarNavigation } from '@/hooks/use-sidebar-navigation'
import {
  canStartPlan,
  prefillOriginPayload,
  requirementCountText,
  roleRequirementsHref,
  summariseRequirementCounts,
  withPrefillCompetency,
  type PlanPrefill,
} from '@/lib/competency/career-readiness'
import { RequirementsBadge, RequirementsSummaryLine } from './career-path-requirements-badge'
import { CareerNextRole } from './career-next-role'
// UI-1: stat cards whose trend and ring tell the truth, row menus that hide what the server would refuse, and one question before anything is deleted.
import { KpiCard, RingCard } from './plan-kpi'
import { LearningRowMenu, PathRowMenu, PlanActionMenu, PlanRowMenu } from './plan-menus'
import { planWorkspaceRights } from '@/lib/competency/write-rights'
import { CustomFieldsSection } from '@/components/domain/fields/custom-fields-section'
import { useCustomFields } from '@/lib/fields/use-custom-fields'

/* ------------------------------------------------------------------ *
 * Option maps - values are the raw ones the Laravel API filters on
 * ------------------------------------------------------------------ */

const TAB_PLANS = 'development'
const TAB_CAREER = 'career'
const TAB_LEARNING = 'learning'

const TABS = [
  { id: TAB_PLANS, label: 'Development plans' },
  { id: TAB_CAREER, label: 'Career paths' },
  { id: TAB_LEARNING, label: 'Learning assignments' },
]

const PLAN_TAB_OVERVIEW = 'overview'
const PLAN_TAB_GAPS = 'gaps'
const PLAN_TAB_ACTIONS = 'actions'
const PLAN_TAB_HISTORY = 'history'

const PLAN_TABS = [
  { id: PLAN_TAB_OVERVIEW, label: 'Plan overview' },
  { id: PLAN_TAB_GAPS, label: 'Competency gaps' },
  { id: PLAN_TAB_ACTIONS, label: 'Actions' },
  { id: PLAN_TAB_HISTORY, label: 'Notes and history' },
]

/** s_competency_development_plans.status */
const PLAN_STATUS_OPTIONS = [
  { label: 'Status: all', value: 'all' },
  { label: 'In progress', value: 'active' },
  { label: 'Completed', value: 'completed' },
  { label: 'Overdue', value: 'overdue' },
  { label: 'On hold', value: 'on_hold' },
]

const PLAN_STATUS_FORM_OPTIONS = [
  { label: 'In progress', value: 'active' },
  { label: 'Completed', value: 'completed' },
  { label: 'Overdue', value: 'overdue' },
  { label: 'On hold', value: 'on_hold' },
]

const ACTION_TYPE_OPTIONS = [
  { label: 'Milestone', value: 'milestone' },
  { label: 'Training', value: 'training' },
  { label: 'Mentoring', value: 'mentoring' },
  { label: 'Project', value: 'project' },
  { label: 'Reading', value: 'reading' },
  { label: 'Other', value: 'other' },
]

const ACTION_STATUS_OPTIONS = [
  { label: 'Pending', value: 'pending' },
  { label: 'In progress', value: 'in_progress' },
  { label: 'Completed', value: 'completed' },
  { label: 'Blocked', value: 'blocked' },
]

const LEARNING_STATUS_OPTIONS = [
  { label: 'Status: all', value: 'all' },
  { label: 'Not started', value: 'Not Started' },
  { label: 'In progress', value: 'In Progress' },
  { label: 'Completed', value: 'Completed' },
  { label: 'Overdue', value: 'Overdue' },
]

const LEARNING_TYPE_OPTIONS = [
  { label: 'Mandatory', value: 'Mandatory' },
  { label: 'Optional', value: 'Optional' },
  { label: 'Recommended', value: 'Recommended' },
]

const CAREER_PATH_STATUS_OPTIONS = [
  { label: 'Draft', value: 'draft' },
  { label: 'Active', value: 'active' },
  { label: 'Archived', value: 'archived' },
]

const PER_PAGE_OPTIONS = [
  { label: '10 / page', value: '10' },
  { label: '25 / page', value: '25' },
  { label: '50 / page', value: '50' },
]

/* ------------------------------------------------------------------ *
 * Helpers
 * ------------------------------------------------------------------ */

function dash(value: string | null | undefined): string {
  const trimmed = (value ?? '').trim()
  return trimmed === '' ? '—' : trimmed
}

/** The one header style of every table here: sentence case, not the table's default capitals. */
const HEAD = 'px-4 py-3 text-xs font-medium normal-case tracking-normal text-foreground'

/** A status word the server sends in capitals ("Not Started", "active") read in sentence case: "Not started", "Active". */
function statusText(value: string | null | undefined): string {
  const trimmed = (value ?? '').trim()
  if (trimmed === '') return '—'
  const lower = trimmed.toLowerCase()
  return lower.charAt(0).toUpperCase() + lower.slice(1)
}

function planStatusVariant(status: string): 'success' | 'error' | 'pending' | 'processing' {
  if (status === 'completed') return 'success'
  if (status === 'overdue') return 'error'
  if (status === 'on_hold') return 'pending'
  return 'processing'
}

function learningStatusVariant(status: string): 'success' | 'error' | 'default' | 'processing' {
  if (status === 'Completed') return 'success'
  if (status === 'Overdue') return 'error'
  if (status === 'In Progress') return 'processing'
  return 'default'
}

function actionStatusVariant(status: string): 'success' | 'error' | 'pending' | 'processing' {
  if (status === 'completed') return 'success'
  if (status === 'blocked') return 'error'
  if (status === 'in_progress') return 'processing'
  return 'pending'
}

function actionStatusLabel(status: string): string {
  return ACTION_STATUS_OPTIONS.find((o) => o.value === status)?.label ?? status
}

/** Windowed page list with ellipsis for the pager. */
function pageWindow(current: number, last: number): (number | 'gap')[] {
  if (last <= 7) return Array.from({ length: last }, (_, i) => i + 1)
  const pages: (number | 'gap')[] = [1]
  const start = Math.max(2, current - 1)
  const end = Math.min(last - 1, current + 1)
  if (start > 2) pages.push('gap')
  for (let p = start; p <= end; p++) pages.push(p)
  if (end < last - 1) pages.push('gap')
  pages.push(last)
  return pages
}

/* ------------------------------------------------------------------ *
 * Small presentational pieces
 * ------------------------------------------------------------------ */

function ProgressCell({ progress }: { progress: number }) {
  return (
    <div className="flex items-center gap-2 w-full max-w-[120px]">
      <div className="flex-1 h-1.5 bg-muted rounded-full overflow-hidden">
        <div
          className={cn('h-full rounded-full', progress >= 100 ? 'bg-success' : 'bg-primary')}
          style={{ width: `${Math.min(Math.max(progress, 0), 100)}%` }}
        />
      </div>
      <span className="w-9 text-right text-xs font-medium tabular-nums">{progress}%</span>
    </div>
  )
}

function Avatar({ initials, tone = 'primary' }: { initials: string | null; tone?: 'primary' | 'secondary' }) {
  return (
    <div
      className={cn(
        'w-7 h-7 rounded-full flex items-center justify-center text-xs font-semibold shrink-0',
        tone === 'primary'
          ? 'bg-primary/10 text-primary'
          : 'bg-secondary text-secondary-foreground border border-border',
      )}
    >
      {initials || '—'}
    </div>
  )
}

function SortableHead({
  label,
  field,
  activeField,
  direction,
  onSort,
  className,
}: {
  label: string
  field: PlanSortField
  activeField: PlanSortField
  direction: 'asc' | 'desc'
  onSort: (field: PlanSortField) => void
  className?: string
}) {
  const active = activeField === field
  return (
    <TableHead className={cn('px-4 py-3 text-xs font-medium normal-case tracking-normal text-foreground', className)}>
      <button type="button" onClick={() => onSort(field)} className="inline-flex items-center gap-1 hover:text-primary transition-colors">
        {label}
        {active ? (
          direction === 'asc' ? <ArrowUp className="w-3.5 h-3.5" /> : <ArrowDown className="w-3.5 h-3.5" />
        ) : (
          <ArrowUpDown className="w-3.5 h-3.5 opacity-40" />
        )}
      </button>
    </TableHead>
  )
}

function TableSkeleton({ columns, rows = 6 }: { columns: number; rows?: number }) {
  return (
    <TableBody>
      {Array.from({ length: rows }).map((_, rowIndex) => (
        <TableRow key={rowIndex} className="hover:bg-transparent">
          {Array.from({ length: columns }).map((__, columnIndex) => (
            <TableCell key={columnIndex} className="px-4 py-4">
              <Skeleton className="h-4 w-full" />
            </TableCell>
          ))}
        </TableRow>
      ))}
    </TableBody>
  )
}

function Pager({
  page,
  lastPage,
  total,
  count,
  perPage,
  onPage,
  onPerPage,
  noun,
}: {
  page: number
  lastPage: number
  total: number
  count: number
  perPage: number
  onPage: (page: number) => void
  onPerPage: (perPage: number) => void
  noun: string
}) {
  const from = total === 0 ? 0 : (page - 1) * perPage + 1
  const to = total === 0 ? 0 : from + count - 1

  return (
    <div className="p-3 border-t border-border flex items-center justify-between text-xs text-muted-foreground bg-card shrink-0">
      <div className="flex items-center gap-3">
        <span>
          Showing {from} to {to} of {total} {noun}
        </span>
        <Select
          value={String(perPage)}
          onChange={(value) => onPerPage(Number(value))}
          options={PER_PAGE_OPTIONS}
          className="h-7 w-28 bg-background"
        />
      </div>
      <div className="flex items-center gap-2">
        <Button variant="outline" size="sm" className="h-7 w-7 p-0" disabled={page <= 1} onClick={() => onPage(page - 1)} aria-label="Previous page">
          <ChevronLeft className="w-4 h-4" />
        </Button>
        {pageWindow(page, Math.max(lastPage, 1)).map((entry, index) =>
          entry === 'gap' ? (
            <span key={`gap-${index}`} className="px-1">
              …
            </span>
          ) : (
            <Button
              key={entry}
              variant="outline"
              size="sm"
              className={cn('h-7 min-w-7 p-0 px-1', entry === page && 'bg-primary text-primary-foreground border-primary')}
              onClick={() => onPage(entry)}
            >
              {entry}
            </Button>
          ),
        )}
        <Button variant="outline" size="sm" className="h-7 w-7 p-0" disabled={page >= lastPage} onClick={() => onPage(page + 1)} aria-label="Next page">
          <ChevronRight className="w-4 h-4" />
        </Button>
      </div>
    </div>
  )
}

/* ------------------------------------------------------------------ *
 * Development plan create / edit dialog
 * ------------------------------------------------------------------ */

/**
 * Editing from the detail panel passes the full DevelopmentPlanDetail, which
 * carries objective / focus_areas; editing from a table row only has the list
 * shape. Both are accepted so the form pre-fills whatever is available.
 */
type EditablePlan = DevelopmentPlan & Partial<Pick<DevelopmentPlanDetail, 'objective' | 'focus_areas'>>

interface PlanFormProps {
  initial: EditablePlan | null
  employees: EmployeeOption[]
  owners: { value: string; label: string }[]
  departments: { value: string; label: string }[]
  careerPaths: CareerPathSummary[]
  /** PL1: the competencies the picker may offer (the plan's own competency is kept even when it is not among them). */
  competencies?: OfferedCompetency[]
  /** PL3: "Plan this move" opens a NEW plan with these values already in the form. Nothing is saved until the person presses Create. Ignored when editing. */
  prefill?: PlanPrefill | null
  saving: boolean
  onSubmit: (payload: DevelopmentPlanPayload) => Promise<{ ok: boolean; message: string }>
  onCancel: () => void
  onSaved: () => void
}

/** One shared empty list, so an omitted `competencies` prop does not make the memo below recompute on every render. */
const NO_COMPETENCIES: OfferedCompetency[] = []

export function PlanForm({ initial, employees, owners, departments, careerPaths, competencies = NO_COMPETENCIES, prefill = null, saving, onSubmit, onCancel, onSaved }: PlanFormProps) {
  const [title, setTitle] = useState(initial?.title ?? prefill?.title ?? '')
  const [employeeId, setEmployeeId] = useState(initial?.user_id ? String(initial.user_id) : prefill ? String(prefill.employeeId) : '')
  const [ownerId, setOwnerId] = useState(initial?.approver_id ? String(initial.approver_id) : '')
  const [departmentId, setDepartmentId] = useState(initial?.department_id ? String(initial.department_id) : '')
  const [careerPathId, setCareerPathId] = useState(initial?.career_path_id ? String(initial.career_path_id) : prefill?.careerPathId ? String(prefill.careerPathId) : '')
  const [status, setStatus] = useState(initial?.status ?? 'active')
  const [startDate, setStartDate] = useState(initial?.start_date ?? '')
  const [dueDate, setDueDate] = useState(initial?.due_date ?? '')
  const [objective, setObjective] = useState(initial?.objective ?? prefill?.objective ?? '')
  const [focusAreas, setFocusAreas] = useState((initial?.focus_areas ?? []).join(', '))
  const [error, setError] = useState<string | null>(null)

  /*
   * PL1 - THE PLAN'S COMPETENCY. `pickedCompetency` stays null until the person actually chooses, and a save says nothing about the competency while it is null: the list may not offer
   * the competency the plan already holds (an older plan that holds a skill id, one archived since), and "No competency" shown for it must never be sent as if it were a choice.
   */
  const [pickedCompetency, setPickedCompetency] = useState<string | null>(!initial && prefill?.competencyId ? String(prefill.competencyId) : null)
  const competency = useMemo(() => competencyChoices(initial, competencies), [initial, competencies])

  // The employee's own job role travels with the plan so gaps can be computed.
  const selectedEmployee = employees.find((employee) => String(employee.id) === employeeId)

  // PL2a: anybody in the organisation can be named the approver (the list used to hold only people who already approve a plan)
  const approverOptions = useMemo(() => approverChoices(employees, owners), [employees, owners])

  const employeeOptions = useMemo(
    () => [
      { label: 'Select employee', value: '' },
      ...employees.map((employee) => ({
        label: employee.jobrole ? `${employee.name} — ${employee.jobrole}` : employee.name,
        value: String(employee.id),
      })),
    ],
    [employees],
  )

  const handleSubmit = async () => {
    if (!title.trim()) {
      setError('Plan name is required.')
      return
    }
    if (!employeeId) {
      setError('Select the employee this plan is for.')
      return
    }
    setError(null)

    const editing = initial !== null
    const parsedFocusAreas = focusAreas.split(',').map((area) => area.trim()).filter(Boolean)

    const payload: DevelopmentPlanPayload = {
      title: title.trim(),
      user_id_target: employeeId,
      status: status as DevelopmentPlanPayload['status'],
      ...(selectedEmployee?.jobrole ? { jobrole: selectedEmployee.jobrole } : {}),
      ...(departmentId ? { department_id: departmentId } : {}),
      // PL2a: the approver is sent when one is chosen, and cleared ('') only when a plan that had one was set to "No approver named" on purpose
      ...approverForSave(initial, ownerId),
      ...(careerPathId ? { career_path_id: careerPathId } : {}),
      ...(startDate ? { start_date: startDate } : {}),
      ...(dueDate ? { due_date: dueDate } : {}),
      // When editing, these are sent even if emptied so the user can clear
      // them; on create an omitted key just leaves the column null.
      ...(editing || objective.trim() ? { objective: objective.trim() } : {}),
      ...(editing || parsedFocusAreas.length ? { focus_areas: parsedFocusAreas } : {}),
      // PL1: the competency only when the person chose one (or chose to clear it), and on a create the source `manual`. Never a level - the server records those.
      ...planOriginPayload(initial, pickedCompetency),
      // PL3: a plan started from a named path's step says so, and holds the level the NEXT role asks of its competency (a create only; an edit never changes where a plan came from)
      ...prefillOriginPayload(initial ? null : prefill),
    }

    const result = await onSubmit(payload)
    if (result.ok) onSaved()
    else setError(result.message)
  }

  return (
    <>
      <DialogHeader className="p-6 pb-4 border-b border-primary/10 m-0">
        <DialogTitle className="text-lg font-semibold text-foreground">
          {initial ? 'Edit development plan' : 'Create development plan'}
        </DialogTitle>
        <DialogDescription className="sr-only">
          {initial ? 'Update this development plan.' : 'Create a development plan for an employee.'}
        </DialogDescription>
      </DialogHeader>

      <div className="p-6 flex flex-col gap-5 max-h-[70vh] overflow-y-auto g2g-scrollbar">
        <div className="space-y-2">
          <label className="text-sm font-semibold text-foreground">
            Plan name<span className="text-destructive"> *</span>
          </label>
          <Input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. Systems Leadership Development Plan" className="bg-background border-border" />
        </div>

        <div className="grid grid-cols-2 gap-4">
          <div className="space-y-2">
            <label className="text-sm font-semibold text-foreground">
              Employee<span className="text-destructive"> *</span>
            </label>
            <Select value={employeeId} onChange={setEmployeeId} options={employeeOptions} placeholder="Select employee" className="bg-background border-border h-9" />
          </div>
          <div className="space-y-2">
            <label className="text-sm font-semibold text-foreground">Approver</label>
            <Select
              aria-label="Approver"
              value={ownerId}
              onChange={setOwnerId}
              options={approverOptions}
              placeholder="Select approver"
              className="bg-background border-border h-9"
            />
          </div>
        </div>

        <div className="grid grid-cols-2 gap-4">
          <div className="space-y-2">
            <label className="text-sm font-semibold text-foreground">Department</label>
            <Select
              value={departmentId}
              onChange={setDepartmentId}
              options={[{ label: 'Not set', value: '' }, ...departments]}
              placeholder="Select department"
              className="bg-background border-border h-9"
            />
          </div>
          <div className="space-y-2">
            <label className="text-sm font-semibold text-foreground">Status</label>
            <Select value={status} onChange={setStatus} options={PLAN_STATUS_FORM_OPTIONS} className="bg-background border-border h-9" />
          </div>
        </div>

        <div className="grid grid-cols-2 gap-4">
          <div className="space-y-2">
            <label className="text-sm font-semibold text-foreground">Start date</label>
            <Input type="date" value={startDate ?? ''} onChange={(e) => setStartDate(e.target.value)} className="bg-background border-border" />
          </div>
          <div className="space-y-2">
            <label className="text-sm font-semibold text-foreground">Due date</label>
            <Input type="date" value={dueDate ?? ''} onChange={(e) => setDueDate(e.target.value)} className="bg-background border-border" />
          </div>
        </div>

        <div className="space-y-2">
          <label className="text-sm font-semibold text-foreground">Linked career path</label>
          <Select
            value={careerPathId}
            onChange={setCareerPathId}
            options={[
              { label: 'No linked path', value: '' },
              ...careerPaths.map((path) => ({ label: path.name, value: String(path.id) })),
            ]}
            placeholder="Select career path"
            className="bg-background border-border h-9"
          />
        </div>

        <div className="space-y-2">
          <label className="text-sm font-semibold text-foreground">Competency</label>
          <Select
            aria-label="Competency"
            value={pickedCompetency ?? competency.defaultValue}
            onChange={setPickedCompetency}
            options={competency.options}
            placeholder="Select competency"
            className="bg-background border-border h-9"
          />
          <p className="text-xs text-muted-foreground">The competency this plan is meant to build. Leave it empty if the plan is general.</p>
        </div>

        <div className="space-y-2">
          <label className="text-sm font-semibold text-foreground">Objective</label>
          <Textarea
            value={objective}
            onChange={(e) => setObjective(e.target.value)}
            placeholder="What should this plan achieve?"
            className="min-h-24 bg-background border-border"
          />
        </div>

        <div className="space-y-2">
          <label className="text-sm font-semibold text-foreground">Key focus areas</label>
          <Input
            value={focusAreas}
            onChange={(e) => setFocusAreas(e.target.value)}
            placeholder="Comma separated, e.g. Strategic Leadership, Communication"
            className="bg-background border-border"
          />
        </div>

        {error && <p className="text-sm font-medium text-destructive">{error}</p>}
      </div>

      <DialogFooter className="p-6 pt-4 border-t border-primary/5 bg-muted/10 m-0">
        <Button variant="outline" onClick={onCancel} disabled={saving} className="h-9 px-6 rounded-lg font-medium border-border bg-background">
          Cancel
        </Button>
        <Button onClick={handleSubmit} disabled={saving} className="h-9 px-6 rounded-lg font-medium">
          {saving ? 'Saving…' : initial ? 'Save changes' : 'Create plan'}
        </Button>
      </DialogFooter>
    </>
  )
}

/* ------------------------------------------------------------------ *
 * Career path create / edit dialog
 * ------------------------------------------------------------------ */

interface CareerPathFormProps {
  initialId: number | null
  saving: boolean
  departments: { value: string; label: string }[]
  onSubmit: (payload: CareerPathPayload) => Promise<MutationResult>
  onCancel: () => void
  onSaved: () => void
}

export function CareerPathForm({ initialId, saving, departments, onSubmit, onCancel, onSaved }: CareerPathFormProps) {
  const { roles, loading: rolesLoading } = useRoleOptions()
  const { detail, loading: detailLoading } = useCareerPathDetail(initialId)
  const router = useRouter()
  const { resolveAccessLink } = useSidebarNavigation()
  const custom = useCustomFields({
    entity: 's_competency_career_paths',
    surface: initialId === null ? 'create' : 'edit',
    recordId: initialId,
    enabled: true,
  })

  const [name, setName] = useState('')
  const [description, setDescription] = useState('')
  const [departmentId, setDepartmentId] = useState('')
  const [status, setStatus] = useState('active')
  const [steps, setSteps] = useState<string[]>(['', ''])
  const [error, setError] = useState<string | null>(null)

  // Seed the form once the existing path arrives. Keyed on the record's id
  // and adjusted during render rather than in an effect: opening a different
  // path re-seeds, but the user's own edits to the one on screen are never
  // overwritten by a refetch returning the same record.
  const [seededId, setSeededId] = useState<number | null>(null)

  if (detail && seededId !== detail.id) {
    setSeededId(detail.id)
    setName(detail.name)
    setDescription(detail.description ?? '')
    setDepartmentId(detail.department_id ? String(detail.department_id) : '')
    setStatus(detail.status)
    setSteps(detail.steps.length ? detail.steps.map((step) => step.jobrole) : ['', ''])
  }

  const roleOptions = useMemo(
    () => [{ label: 'Select role', value: '' }, ...roles.map((role) => ({ label: role.jobrole, value: role.jobrole }))],
    [roles],
  )

  const setStep = (index: number, value: string) => {
    setSteps((current) => current.map((step, stepIndex) => (stepIndex === index ? value : step)))
  }

  // PL3: what each picked role needs (the list carries a count per role) and one sentence for the whole path, live as the admin picks. Both are null for an older back end.
  const roleByName = useMemo(() => new Map(roles.map((role) => [role.jobrole, role])), [roles])
  const pickedSteps = steps.map((step) => step.trim()).filter(Boolean)
  const editorSummary = summariseRequirementCounts(pickedSteps.map((step) => roleByName.get(step)?.requirement_count))

  const handleSubmit = async () => {
    if (!name.trim()) {
      setError('Path name is required.')
      return
    }
    const filled = steps.map((step) => step.trim()).filter(Boolean)
    if (filled.length < 2) {
      setError('A career path needs at least two roles.')
      return
    }
    if (!custom.validate()) {
      setError('Some custom fields need attention.')
      return
    }
    setError(null)

    const payload: CareerPathPayload = {
      name: name.trim(),
      status: status as CareerPathPayload['status'],
      ...(description.trim() ? { description: description.trim() } : {}),
      ...(departmentId ? { department_id: departmentId } : {}),
      steps: filled.map((jobrole, index) => ({
        jobrole,
        step_type: index === 0 ? 'current' : index === 1 ? 'next' : 'future',
      })),
      ...(Object.keys(custom.payload).length > 0 ? { custom_fields: custom.payload } : {}),
    }

    const result = await onSubmit(payload)
    if (result.ok) onSaved()
    else {
      custom.applyServerErrors(result.error)
      setError(result.message)
    }
  }

  const busy = saving || (initialId !== null && detailLoading)

  return (
    <>
      <DialogHeader className="p-6 pb-4 border-b border-primary/10 m-0">
        <DialogTitle className="text-lg font-semibold text-foreground">{initialId ? 'Edit career path' : 'Create career path'}</DialogTitle>
        <DialogDescription className="sr-only">Define an ordered progression of job roles.</DialogDescription>
      </DialogHeader>

      <div className="p-6 flex flex-col gap-5 max-h-[70vh] overflow-y-auto g2g-scrollbar">
        <div className="space-y-2">
          <label className="text-sm font-semibold text-foreground">
            Path name<span className="text-destructive"> *</span>
          </label>
          <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Engineering Leadership Path" className="bg-background border-border" />
        </div>

        <div className="grid grid-cols-2 gap-4">
          <div className="space-y-2">
            <label className="text-sm font-semibold text-foreground">Department</label>
            <Select
              value={departmentId}
              onChange={setDepartmentId}
              options={[{ label: 'Not set', value: '' }, ...departments]}
              placeholder="Select department"
              className="bg-background border-border h-9"
            />
          </div>
          <div className="space-y-2">
            <label className="text-sm font-semibold text-foreground">Status</label>
            <Select value={status} onChange={setStatus} options={CAREER_PATH_STATUS_OPTIONS} className="bg-background border-border h-9" />
          </div>
        </div>

        <div className="space-y-2">
          <label className="text-sm font-semibold text-foreground">Description</label>
          <Textarea value={description} onChange={(e) => setDescription(e.target.value)} placeholder="What does this path represent?" className="min-h-[70px] bg-background border-border" />
        </div>

        <CustomFieldsSection
          entity="s_competency_career_paths"
          surface={initialId === null ? 'create' : 'edit'}
          recordId={initialId}
          fields={custom.fields}
          values={custom.values}
          onChange={custom.setValues}
          errors={custom.errors}
        />

        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <label className="text-sm font-semibold text-foreground">
              Role steps<span className="text-destructive"> *</span>
            </label>
            <span className="text-xs text-muted-foreground">First step is the entry role</span>
          </div>

          {rolesLoading ? (
            <Skeleton className="h-9 w-full" />
          ) : (
            steps.map((step, index) => {
              const picked = roleByName.get(step.trim())

              return (
                <div key={index} className="flex flex-col gap-1">
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-semibold text-muted-foreground w-6 shrink-0">{index + 1}.</span>
                    <Select value={step} onChange={(value) => setStep(index, value)} options={roleOptions} placeholder="Select role" className="bg-background border-border h-9 flex-1" />
                    <Button
                      variant="ghost"
                      className="h-9 w-9 p-0 text-muted-foreground hover:text-destructive shrink-0"
                      aria-label={`Remove step ${index + 1}`}
                      disabled={steps.length <= 2}
                      onClick={() => setSteps((current) => current.filter((_, stepIndex) => stepIndex !== index))}
                    >
                      <Trash2 className="w-4 h-4" />
                    </Button>
                  </div>
                  {picked && (
                    <div className="pl-8">
                      <RequirementsBadge
                        count={picked.requirement_count}
                        href={roleRequirementsHref({ id: picked.id, name: picked.jobrole }, resolveAccessLink)}
                        onOpen={(href) => router.push(href)}
                      />
                    </div>
                  )}
                </div>
              )
            })
          )}

          <RequirementsSummaryLine summary={editorSummary} />

          <Button variant="outline" className="h-9 gap-2 text-xs border-dashed" onClick={() => setSteps((current) => [...current, ''])}>
            <Plus className="w-3.5 h-3.5" /> Add role step
          </Button>
        </div>

        {error && <p className="text-sm font-medium text-destructive">{error}</p>}
      </div>

      <DialogFooter className="p-6 pt-4 border-t border-primary/5 bg-muted/10 m-0">
        <Button variant="outline" onClick={onCancel} disabled={busy} className="h-9 px-6 rounded-lg font-medium border-border bg-background">
          Cancel
        </Button>
        <Button onClick={handleSubmit} disabled={busy} className="h-9 px-6 rounded-lg font-medium">
          {saving ? 'Saving…' : initialId ? 'Save changes' : 'Create path'}
        </Button>
      </DialogFooter>
    </>
  )
}

/* ------------------------------------------------------------------ *
 * Assign learning dialog
 * ------------------------------------------------------------------ */

interface AssignLearningFormProps {
  employees: EmployeeOption[]
  presetEmployeeId?: number | null
  presetPlanId?: number | null
  saving: boolean
  onSubmit: (payload: {
    course_id: number
    user_ids: number[]
    assignment_type: 'Mandatory' | 'Optional' | 'Recommended'
    due_date?: string
    development_plan_id?: number
  }) => Promise<{ ok: boolean; message: string }>
  onCancel: () => void
  onSaved: () => void
}

function AssignLearningForm({ employees, presetEmployeeId, presetPlanId, saving, onSubmit, onCancel, onSaved }: AssignLearningFormProps) {
  const { options: courseOptions, loading: coursesLoading } = useCourseOptions()

  const [courseId, setCourseId] = useState('')
  const [selected, setSelected] = useState<number[]>(presetEmployeeId ? [presetEmployeeId] : [])
  const [assignmentType, setAssignmentType] = useState('Mandatory')
  const [dueDate, setDueDate] = useState('')
  const [search, setSearch] = useState('')
  const [error, setError] = useState<string | null>(null)

  const visible = useMemo(() => {
    const needle = search.trim().toLowerCase()
    if (!needle) return employees
    return employees.filter(
      (employee) =>
        employee.name.toLowerCase().includes(needle) || (employee.jobrole ?? '').toLowerCase().includes(needle),
    )
  }, [employees, search])

  const toggle = (id: number) => {
    setSelected((current) => (current.includes(id) ? current.filter((entry) => entry !== id) : [...current, id]))
  }

  const handleSubmit = async () => {
    if (!courseId) {
      setError('Select a course to assign.')
      return
    }
    if (!selected.length) {
      setError('Select at least one employee.')
      return
    }
    setError(null)

    const result = await onSubmit({
      course_id: Number(courseId),
      user_ids: selected,
      assignment_type: assignmentType as 'Mandatory' | 'Optional' | 'Recommended',
      ...(dueDate ? { due_date: dueDate } : {}),
      ...(presetPlanId ? { development_plan_id: presetPlanId } : {}),
    })
    if (result.ok) onSaved()
    else setError(result.message)
  }

  return (
    <>
      <DialogHeader className="p-6 pb-4 border-b border-primary/10 m-0">
        <DialogTitle className="text-lg font-semibold text-foreground">Assign learning</DialogTitle>
        <DialogDescription className="sr-only">Assign a course to one or more employees.</DialogDescription>
      </DialogHeader>

      <div className="p-6 flex flex-col gap-5 max-h-[70vh] overflow-y-auto g2g-scrollbar">
        <div className="space-y-2">
          <label className="text-sm font-semibold text-foreground">
            Course<span className="text-destructive"> *</span>
          </label>
          {coursesLoading ? (
            <Skeleton className="h-9 w-full" />
          ) : (
            <Select
              value={courseId}
              onChange={setCourseId}
              options={[{ label: 'Select course', value: '' }, ...courseOptions]}
              placeholder="Select course"
              className="bg-background border-border h-9"
            />
          )}
        </div>

        <div className="grid grid-cols-2 gap-4">
          <div className="space-y-2">
            <label className="text-sm font-semibold text-foreground">Assignment type</label>
            <Select value={assignmentType} onChange={setAssignmentType} options={LEARNING_TYPE_OPTIONS} className="bg-background border-border h-9" />
          </div>
          <div className="space-y-2">
            <label className="text-sm font-semibold text-foreground">Due date</label>
            <Input type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} className="bg-background border-border" />
          </div>
        </div>

        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <label className="text-sm font-semibold text-foreground">
              Employees<span className="text-destructive"> *</span>
            </label>
            <span className="text-xs text-muted-foreground">{selected.length} selected</span>
          </div>
          <div className="relative">
            <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
            <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search employees…" className="h-9 pl-8 bg-background border-border" />
          </div>
          <div className="max-h-52 overflow-y-auto g2g-scrollbar rounded-lg border border-border divide-y divide-border">
            {visible.length === 0 ? (
              <p className="p-4 text-sm text-muted-foreground text-center">No employees found.</p>
            ) : (
              visible.map((employee) => (
                <label key={employee.id} className="flex items-center gap-3 p-2.5 hover:bg-muted/40 cursor-pointer">
                  <Checkbox
                    size="sm"
                    checked={selected.includes(employee.id)}
                    onCheckedChange={() => toggle(employee.id)}
                    aria-label={`Select ${employee.name}`}
                  />
                  <Avatar initials={employee.initials} />
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-foreground truncate">{employee.name}</p>
                    <p className="text-xs text-muted-foreground truncate">{dash(employee.jobrole)}</p>
                  </div>
                </label>
              ))
            )}
          </div>
        </div>

        {error && <p className="text-sm font-medium text-destructive">{error}</p>}
      </div>

      <DialogFooter className="p-6 pt-4 border-t border-primary/5 bg-muted/10 m-0">
        <Button variant="outline" onClick={onCancel} disabled={saving} className="h-9 px-6 rounded-lg font-medium border-border bg-background">
          Cancel
        </Button>
        <Button onClick={handleSubmit} disabled={saving} className="h-9 px-6 rounded-lg font-medium">
          {saving ? 'Assigning…' : 'Assign learning'}
        </Button>
      </DialogFooter>
    </>
  )
}

/* ------------------------------------------------------------------ *
 * Plan action create / edit dialog
 * ------------------------------------------------------------------ */

interface ActionFormProps {
  initial: PlanAction | null
  /** Seeds a NEW action — from a competency gap. Never used for an edit. */
  prefill?: Partial<PlanActionPayload> | null
  saving: boolean
  onSubmit: (payload: PlanActionPayload) => Promise<{ ok: boolean; message: string }>
  onCancel: () => void
  onSaved: () => void
}

function ActionForm({ initial, prefill, saving, onSubmit, onCancel, onSaved }: ActionFormProps) {
  const [title, setTitle] = useState(initial?.title ?? prefill?.title ?? '')
  const [description, setDescription] = useState(initial?.description ?? '')
  const [actionType, setActionType] = useState(initial?.action_type ?? prefill?.action_type ?? 'milestone')
  const [status, setStatus] = useState(initial?.status ?? prefill?.status ?? 'pending')
  const [dueDate, setDueDate] = useState(initial?.due_date ?? '')
  const [error, setError] = useState<string | null>(null)

  /*
   * THE COMPETENCY THIS ACTION IS FOR.
   *
   * Held in a ref rather than a field because nothing on this form edits it -
   * it comes from the gap row the user clicked, or from the action being
   * edited, and there is no picker for it.
   *
   * It was previously DROPPED ENTIRELY: this form never sent `competency_id`,
   * so an action created here referenced no competency at all, and the plan's
   * link back to the capability chain was broken at the point of authoring.
   */
  const competencyId = initial?.competency_id ?? prefill?.competency_id ?? null

  const handleSubmit = async () => {
    if (!title.trim()) {
      setError('Action title is required.')
      return
    }
    setError(null)

    const result = await onSubmit({
      title: title.trim(),
      action_type: actionType as PlanActionPayload['action_type'],
      status: status as PlanActionPayload['status'],
      ...(description.trim() ? { description: description.trim() } : {}),
      ...(dueDate ? { due_date: dueDate } : {}),
      // Only a real competency id travels. Never a skill id - see the gaps tab.
      ...(competencyId ? { competency_id: competencyId } : {}),
    })
    if (result.ok) onSaved()
    else setError(result.message)
  }

  return (
    <>
      <DialogHeader className="p-6 pb-4 border-b border-primary/10 m-0">
        <DialogTitle className="text-lg font-semibold text-foreground">{initial ? 'Edit action' : 'Add action'}</DialogTitle>
        <DialogDescription className="sr-only">Plan action items drive the plan&apos;s progress.</DialogDescription>
      </DialogHeader>

      <div className="p-6 flex flex-col gap-5">
        <div className="space-y-2">
          <label className="text-sm font-semibold text-foreground">
            Title<span className="text-destructive"> *</span>
          </label>
          <Input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. Lead a cross-functional project" className="bg-background border-border" />
        </div>

        <div className="grid grid-cols-3 gap-4">
          <div className="space-y-2">
            <label className="text-sm font-semibold text-foreground">Type</label>
            <Select value={actionType} onChange={setActionType} options={ACTION_TYPE_OPTIONS} className="bg-background border-border h-9" />
          </div>
          <div className="space-y-2">
            <label className="text-sm font-semibold text-foreground">Status</label>
            <Select value={status} onChange={setStatus} options={ACTION_STATUS_OPTIONS} className="bg-background border-border h-9" />
          </div>
          <div className="space-y-2">
            <label className="text-sm font-semibold text-foreground">Due date</label>
            <Input type="date" value={dueDate ?? ''} onChange={(e) => setDueDate(e.target.value)} className="bg-background border-border" />
          </div>
        </div>

        <div className="space-y-2">
          <label className="text-sm font-semibold text-foreground">Description</label>
          <Textarea value={description} onChange={(e) => setDescription(e.target.value)} className="min-h-20 bg-background border-border" />
        </div>

        <p className="text-xs text-muted-foreground">
          Plan progress is recalculated from completed actions each time this list changes.
        </p>

        {error && <p className="text-sm font-medium text-destructive">{error}</p>}
      </div>

      <DialogFooter className="p-6 pt-4 border-t border-primary/5 bg-muted/10 m-0">
        <Button variant="outline" onClick={onCancel} disabled={saving} className="h-9 px-6 rounded-lg font-medium border-border bg-background">
          Cancel
        </Button>
        <Button onClick={handleSubmit} disabled={saving} className="h-9 px-6 rounded-lg font-medium">
          {saving ? 'Saving…' : initial ? 'Save changes' : 'Add action'}
        </Button>
      </DialogFooter>
    </>
  )
}

/* ------------------------------------------------------------------ *
 * Career Path Explorer card
 * ------------------------------------------------------------------ */

const EXPLORER_SOURCE_NOTE: Record<string, string> = {
  career_path: 'From the linked career path',
  career_journey: 'Derived from the configured role progression',
  related: 'Derived from related roles on the current job role',
  department: 'Derived from other roles in the same department',
  none: 'No progression configured for this role yet',
}

/** Roles the employee has already passed through are rendered muted. */
const NODE_LABELS: Record<string, string> = {
  current: '(Current role)',
  next: '(Next role)',
  past: '(Previous role)',
  future: '(Future role)',
}

function ExplorerNodeCard({ node, requirementsHref, onOpen }: { node: ExplorerNode; requirementsHref?: string | null; onOpen?: (href: string) => void }) {
  const isCurrent = node.is_current
  const isPast = node.step_type === 'past'

  /*
   * PREFER THE ASSESSMENT ARM, and say which one is on screen.
   *
   * Competency readiness is the number this product means by "ready"; the skill
   * percent is execution guidance and stands in only where no competencies are
   * mapped to the target role — which, on live, is almost everywhere.
   *
   * Whichever is shown, `coverage` comes with it: a percent drawn from one of
   * seventeen requirements is not a readiness score, and the old screen showed
   * exactly that as a confident "3%".
   */
  const shown = node.competency_match ?? node.skill_match
  const arm = node.competency_match ? 'competency' : 'skill'
  const match = shown?.percent ?? null

  return (
    <div
      className={cn(
        'flex-1 min-w-[200px] p-4 rounded-xl border shadow-sm shrink-0 flex flex-col justify-between min-h-30',
        isCurrent
          ? 'border-primary bg-primary/5'
          : node.step_type === 'next'
            ? 'border-primary/30 bg-primary/5'
            : isPast
              ? 'border-border bg-muted/30'
              : 'border-border bg-card',
      )}
    >
      <div>
        <p className={cn('font-semibold text-sm leading-tight line-clamp-2', isPast ? 'text-muted-foreground' : 'text-foreground')} title={node.jobrole}>
          {node.jobrole}
        </p>
        <p className="text-xs text-muted-foreground mt-1">
          {NODE_LABELS[isCurrent ? 'current' : node.step_type] ?? NODE_LABELS.future}
          {/* PL3: the number of REQUIREMENTS (what the engine measures) when the server sends it; the old text counted skills and called them competencies, so it stays only for an older back end */}
          {node.requirement_count !== undefined
            ? node.requirement_count > 0 ? ` · ${requirementCountText(node.requirement_count)}` : ''
            : node.required_skills > 0 ? ` · ${node.required_skills} competencies` : ''}
        </p>
      </div>

      {isCurrent ? (
        <div className="flex justify-end">
          <div className="size-5 rounded-full bg-primary flex items-center justify-center text-primary-foreground" role="img" aria-label="Current role">
            <CheckCircle2 className="w-3.5 h-3.5" />
          </div>
        </div>
      ) : isPast ? (
        <p className="text-xs font-medium text-muted-foreground">Already held</p>
      ) : !shown || shown.percent === null ? (
        /* Two different absences, and only one of them is about the person:
           nothing measured, versus no requirements to measure against. */
        shown || node.requirement_count !== 0 ? (
          <p className="text-xs font-medium text-muted-foreground">
            {shown ? 'Not assessed for this role' : 'No requirements set'}
          </p>
        ) : (
          <RequirementsBadge count={0} href={requirementsHref} onOpen={onOpen} />
        )
      ) : (
        <div className="flex flex-col gap-1">
          <div className="flex items-center justify-between gap-3">
            <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-muted">
              <div className="h-full rounded-full bg-primary" style={{ width: `${match}%` }} />
            </div>
            <span className="whitespace-nowrap text-xs font-medium text-foreground tabular-nums">{match}% match</span>
          </div>
          {/* WHAT THE PERCENT SPEAKS FOR. A dot below full coverage, because a
              number drawn from part of a requirement must not read like a
              complete assessment (the words stay in the foreground colour: amber text did not reach contrast). */}
          <p className={cn('flex items-center gap-1.5 text-xs font-medium', shown.coverage < 1 ? 'text-foreground' : 'text-muted-foreground')}>
            {shown.coverage < 1 && <span className="size-1.5 shrink-0 rounded-full bg-warning" aria-hidden="true" />}
            {arm === 'competency' ? 'Competencies' : 'Skills'} · {shown.measured} of {shown.required} assessed
          </p>
        </div>
      )}
    </div>
  )
}

function CareerPathExplorerCard({
  planId,
  careerPathId,
  employeeId,
  ownReading = false,
  showRequirementsSummary = true,
  onPlanThisMove,
  onViewFullPath,
}: {
  planId?: number | null
  careerPathId?: number | null
  employeeId?: number | null
  /** PL3: read the path a SECOND time for the person looking (the Career Paths tab has no person of its own). The plans tab already reads it for the plan's person. */
  ownReading?: boolean
  /** The "N of M steps have no requirements" sentence is said once per view: the Career paths tab already says it on the path's own row, so it passes false. */
  showRequirementsSummary?: boolean
  /** PL3: "Plan this move" opens the existing create-plan dialog with these values. */
  onPlanThisMove?: (prefill: PlanPrefill) => void
  onViewFullPath: (pathId: number | null) => void
}) {
  const { explorer, loading, error, retry } = useCareerExplorer({ planId, careerPathId, employeeId })
  const { user } = useAuth()
  const router = useRouter()
  const { resolveAccessLink } = useSidebarNavigation()
  const viewerId = Number.isFinite(Number(user?.id)) && Number(user?.id) > 0 ? Number(user?.id) : null

  // PL3: the reading of the next step. With a person in scope already (a plan's) it is in the same answer; otherwise it is read for the person looking, along the path the first read drew.
  const own = useCareerExplorer({
    careerPathId: explorer?.career_path_id ?? null,
    employeeId: viewerId,
    enabled: ownReading && viewerId !== null && !!explorer?.career_path_id,
  })
  const reading = ownReading ? own.explorer : explorer
  const readingIsMine = ownReading || (viewerId !== null && reading?.employee_id === viewerId)
  const nextRole = reading?.next_role ?? null
  const nextRoleHref = nextRole ? roleRequirementsHref({ id: nextRole.jobrole_id, name: nextRole.jobrole }, resolveAccessLink) : null

  return (
    <Card className="mt-2">
      <CardHeader className="flex flex-row items-center justify-between pb-2 pt-6 px-6">
        <div className="flex items-center gap-2">
          <CardTitle>Career path explorer</CardTitle>
        </div>
        <Button
          variant="outline"
          className="h-8 gap-2 text-xs"
          disabled={!explorer}
          onClick={() => onViewFullPath(explorer?.career_path_id ?? null)}
        >
          View full path <ArrowRight className="w-3.5 h-3.5" />
        </Button>
      </CardHeader>

      <CardContent className="px-6 pb-6">
        {loading ? (
          <div className="flex gap-4">
            {Array.from({ length: 4 }).map((_, index) => (
              <Skeleton key={index} className="h-30 flex-1 min-w-[200px] rounded-xl" />
            ))}
          </div>
        ) : error ? (
          <ErrorState title="Could not load the career path" description={error} retry={retry} className="py-10" />
        ) : !explorer || explorer.nodes.length === 0 ? (
          <EmptyState
            icon={<Route className="w-8 h-8" />}
            title="No career path to show"
            description="Create a career path, or configure role progression for this employee's job role."
            className="py-10"
          />
        ) : (
          <>
            <div className="mb-6">
              <div className="flex items-center justify-between">
                <p className="text-sm font-medium text-muted-foreground">{explorer.name}</p>
                <p className="text-xs text-muted-foreground">{EXPLORER_SOURCE_NOTE[explorer.source] ?? ''}</p>
              </div>
              {/* PL3: how many of the path's steps have requirements (an authored path only; nothing for an older back end) */}
              {showRequirementsSummary && <RequirementsSummaryLine summary={explorer.requirements_summary} className="mt-1 text-xs text-muted-foreground" />}
            </div>

            <div className="flex items-center gap-4 w-full overflow-x-auto g2g-scrollbar pb-4 pt-2">
              {explorer.nodes.map((node, index) => (
                <React.Fragment key={`${node.jobrole}-${index}`}>
                  {index > 0 && (
                    <div className="shrink-0 text-muted-foreground/60">
                      <ArrowRight className="w-4 h-4" />
                    </div>
                  )}
                  <ExplorerNodeCard
                    node={node}
                    requirementsHref={roleRequirementsHref({ id: node.jobrole_id, name: node.jobrole }, resolveAccessLink)}
                    onOpen={(href) => router.push(href)}
                  />
                </React.Fragment>
              ))}
            </div>

            {/* PL3: what the next step asks, and how close this person is, in the engine's own words */}
            <CareerNextRole
              explorer={reading}
              whose={readingIsMine ? 'you' : 'them'}
              canPlan={canStartPlan(user?.role)}
              onPlanThisMove={onPlanThisMove}
              requirementsHref={nextRoleHref}
              onOpen={(href) => router.push(href)}
            />

            {explorer.lateral_roles.length > 0 && (
              <div className="mt-4 pt-4 border-t border-border">
                <p className="text-xs font-medium text-muted-foreground mb-3">Lateral opportunities</p>
                <div className="flex flex-wrap gap-2">
                  {explorer.lateral_roles.map((role) => (
                    <div key={role.jobrole_id} className="px-3 py-2 rounded-lg border border-border bg-muted/20 text-xs">
                      <span className="font-semibold text-foreground">{role.jobrole}</span>
                      {role.match_percent !== null && (
                        <span className="text-muted-foreground ml-2">{role.match_percent}% match</span>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}
          </>
        )}
      </CardContent>
    </Card>
  )
}

/* ------------------------------------------------------------------ *
 * Gap section — one renderer for BOTH arms
 *
 * Competency gaps and skill gaps are different questions, but they are read
 * the same way, so they share a renderer rather than drifting into two layouts
 * that disagree about what "current" means. Whatever this component decides
 * about rendering an unassessed row, it decides once.
 * ------------------------------------------------------------------ */

interface GapRow {
  key: string
  name: string
  required: number | null
  requiredRaw?: string
  current: number | null
  gap: number | null
  state: GapItemState
  is_focus: boolean
  is_mandatory?: boolean
  coverage?: number
  onAddAction?: () => void
}

/**
 * How each state reads.
 *
 * `not_assessed` and `no_target` are NEUTRAL, not red. Neither is a finding
 * about the person: one means nobody has assessed them, the other means the
 * requirement itself has no readable level. Colouring either as a shortfall is
 * the mistake this whole section exists to undo.
 */
const GAP_STATE: Record<GapItemState, { label: string; dot: string }> = {
  gap:          { label: 'Gap',          dot: 'bg-destructive' },
  met:          { label: 'Met',          dot: 'bg-success' },
  not_assessed: { label: 'Not assessed', dot: 'bg-muted-foreground' },
  unmeasured:   { label: 'Not assessed', dot: 'bg-muted-foreground' },
  no_target:    { label: 'No target',    dot: 'bg-warning' },
  // FO1d: only present while an organisation has a capability-engine switch on. NEITHER is a pass and NEITHER is a shortfall, so both are neutral, in the words engine-state.ts gives them.
  unverified:   { label: engineStateLabel('unverified') ?? 'Unverified',                 dot: 'bg-muted-foreground' },
  stale:        { label: engineStateLabel('stale') ?? 'Stale: re-check first',            dot: 'bg-muted-foreground' },
}

/**
 * The sentence under a gap section's counters. With every capability-engine switch off it is exactly what it always was; the two optional counts (rows only the person has rated, rows
 * whose newest rating is old) are added only when there is one, and a section whose every row is one of those says "confirmed" rather than "assessed".
 */
export function gapSummaryLine(summary: GapSummary): string {
  const unverified = summary.unverified ?? 0
  const stale = summary.stale ?? 0
  const unreliable = `${unverified > 0 ? ` · ${unverified} unverified` : ''}${stale > 0 ? ` · ${stale} to re-check` : ''}`

  if (summary.measured === 0) {
    return unverified + stale > 0
      ? `Nothing has been confirmed yet, so no gap can be reported for these ${summary.total}${unreliable}.`
      : `Nothing has been assessed yet, so no gap can be reported for these ${summary.total}.`
  }

  return `${summary.met_percent}% met of the ${summary.measured} assessed${
    summary.not_assessed > 0 ? ` · ${summary.not_assessed} still unassessed` : ''
  }${summary.no_target > 0 ? ` · ${summary.no_target} with no usable target level` : ''}${unreliable}.`
}

export function GapSection({
  title, subtitle, summary, rows, emptyTitle, emptyDescription,
}: {
  title: string
  subtitle: string
  summary: GapSummary
  rows: GapRow[]
  emptyTitle: string
  emptyDescription: string
}) {
  return (
    <div className="flex flex-col gap-3">
      <div>
        <h3 className="text-sm font-semibold text-foreground">{title}</h3>
        <p className="text-xs text-muted-foreground">{subtitle}</p>
      </div>

      {rows.length === 0 ? (
        <div className="rounded-xl border border-dashed border-border bg-muted/10 p-6 text-center">
          <p className="text-sm font-semibold text-foreground">{emptyTitle}</p>
          <p className="mx-auto mt-1 max-w-md text-xs leading-relaxed text-muted-foreground">{emptyDescription}</p>
        </div>
      ) : (
        <>
          {/* FOUR counters, not three. `Not assessed` used to be folded into
              `Gaps`, which is how 3,274 items nobody had looked at were
              reported on live as shortfalls. */}
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div className="rounded-xl border border-border bg-muted/20 p-3">
              <p className="text-xs font-medium text-muted-foreground">Required</p>
              <p className="text-lg font-semibold tabular-nums text-foreground">{summary.total}</p>
            </div>
            <div className="rounded-xl border border-success/30 bg-success/5 p-3">
              <p className="text-xs font-medium text-muted-foreground">Met</p>
              <p className="text-lg font-semibold tabular-nums text-foreground">{summary.met}</p>
            </div>
            <div className="rounded-xl border border-destructive/30 bg-destructive/5 p-3">
              <p className="text-xs font-medium text-muted-foreground">Gaps</p>
              <p className="text-lg font-semibold tabular-nums text-foreground">{summary.gaps}</p>
            </div>
            <div className="rounded-xl border border-border bg-muted/20 p-3">
              <p className="text-xs font-medium text-muted-foreground">Not assessed</p>
              <p className="text-lg font-semibold tabular-nums text-foreground">{summary.not_assessed}</p>
            </div>
          </div>

          {/* Stated in words, because "Met 2 of 30" and "Met 2 of the 4 we
              looked at" are very different claims and the counters alone do
              not distinguish them. */}
          <p className="text-xs text-muted-foreground">{gapSummaryLine(summary)}</p>

          <Table className="text-sm">
            <TableHeader className="bg-muted/30">
              <TableRow className="hover:bg-transparent">
                <TableHead className="px-3 py-2 text-xs font-medium normal-case tracking-normal text-foreground">{title.replace(' gaps', '')}</TableHead>
                <TableHead className="px-3 py-2 text-center text-xs font-medium normal-case tracking-normal text-foreground">Target</TableHead>
                <TableHead className="px-3 py-2 text-center text-xs font-medium normal-case tracking-normal text-foreground">Current</TableHead>
                <TableHead className="px-3 py-2 text-center text-xs font-medium normal-case tracking-normal text-foreground">Status</TableHead>
                <TableHead className="px-3 py-2 text-right text-xs font-medium normal-case tracking-normal text-foreground" />
              </TableRow>
            </TableHeader>
            <TableBody className="divide-y divide-border">
              {rows.map((row) => {
                const style = GAP_STATE[row.state] ?? GAP_STATE.not_assessed
                return (
                  <TableRow key={row.key} className="hover:bg-muted/30">
                    <TableCell className="px-3 py-2.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-medium text-foreground">{row.name}</span>
                        {row.is_focus && <StatusBadge variant="primary" label="Focus" size="sm" />}
                        {row.is_mandatory && (
                          <span className="rounded border border-border px-1.5 text-xs font-medium text-foreground">
                            Mandatory
                          </span>
                        )}
                        {/* A level speaking for part of a competency must not
                            read as a complete measurement. */}
                        {row.coverage !== undefined && row.current !== null && row.coverage > 0 && row.coverage < 1 && (
                          <span className="flex items-center gap-1.5 text-xs font-medium text-foreground">
                            <span className="size-1.5 shrink-0 rounded-full bg-warning" aria-hidden="true" />
                            {Math.round(row.coverage * 100)}% measured
                          </span>
                        )}
                      </div>
                    </TableCell>
                    <TableCell className="px-3 py-2.5 text-center text-muted-foreground">
                      {/* Live holds "Advanced"/"Basic"/"Intermediate" in a level
                          column. Shown as stored rather than silently read as 0,
                          which is what used to make unrated items look "met". */}
                      {row.required ?? (row.requiredRaw ? <span className="font-medium text-foreground">{row.requiredRaw}</span> : '—')}
                    </TableCell>
                    <TableCell className="px-3 py-2.5 text-center text-muted-foreground">
                      {/* NEVER 0 for unassessed. That single substitution is
                          what produced 3,274 false shortfalls. */}
                      {row.current ?? <span className="text-xs">Not assessed</span>}
                    </TableCell>
                    <TableCell className="px-3 py-2.5 text-center">
                      <span className="inline-flex items-center gap-1.5 rounded-full border border-border px-2 py-0.5 text-xs font-medium text-foreground">
                        <span className={cn('size-1.5 shrink-0 rounded-full', style.dot)} aria-hidden="true" />
                        {row.state === 'gap' && row.gap !== null ? `Short by ${row.gap}` : style.label}
                      </span>
                    </TableCell>
                    <TableCell className="px-3 py-2.5 text-right">
                      {/* Offered only where there is a real competency to
                          attach — see the skill arm's comment. */}
                      {row.onAddAction && row.state === 'gap' && (
                        <Button variant="ghost" size="sm" className="h-7 gap-1 text-xs" onClick={row.onAddAction}>
                          <Plus className="size-3" aria-hidden="true" /> Add action
                        </Button>
                      )}
                    </TableCell>
                  </TableRow>
                )
              })}
            </TableBody>
          </Table>
        </>
      )}
    </div>
  )
}

/* ------------------------------------------------------------------ *
 * Plan detail panel
 * ------------------------------------------------------------------ */

function PlanDetailPanel({
  planId,
  onClose,
  onEdit,
  onAssignLearning,
  onOpenCareerPath,
  onChanged,
}: {
  planId: number
  onClose: () => void
  onEdit: (plan: EditablePlan) => void
  onAssignLearning: (plan: DevelopmentPlan) => void
  onOpenCareerPath: (pathId: number) => void
  onChanged: () => void
}) {
  const [tab, setTab] = useState(PLAN_TAB_OVERVIEW)
  /*
   * `prefill` is SEPARATE from `action`, and that separation is load-bearing.
   *
   * The submit path branches on `actionDialog.action` to choose update-vs-create.
   * A pre-filled NEW action is not an existing one, so it must not travel in
   * that field - doing so would send `updateAction(0, ...)` against a row id
   * that does not exist. `prefill` seeds the form; `action` still means "this
   * is an edit".
   */
  const [actionDialog, setActionDialog] = useState<{
    open: boolean
    action: PlanAction | null
    prefill: Partial<PlanActionPayload> | null
  }>({ open: false, action: null, prefill: null })

  /*
   * THE LOOP CLOSING: a gap becomes a development action.
   *
   * `storeAction` already accepts `competency_id` and the table already stores
   * it, so this is an affordance rather than new machinery - the step the
   * workspace was missing between "here is your shortfall" and "here is what
   * you will do about it".
   *
   * Offered ONLY on competency rows. A skill row has no competency id, and
   * passing one anyway is precisely how 61 rows on live came to hold a skill id
   * in a competency column.
   *
   * PRE-FILLED, NEVER SAVED SILENTLY: the manager still names, owns and dates
   * it. Writing the row on a button press would put an unowned, undated action
   * on somebody's plan.
   */
  const openActionForCompetency = (competencyId: number, competencyName: string) => {
    setActionDialog({
      open: true,
      action: null,
      prefill: {
        title: `Close gap: ${competencyName}`,
        action_type: 'training',
        status: 'pending',
        competency_id: competencyId,
      },
    })
  }

  const { detail, gaps, actions, history, loading, error, saving, retry, createAction, updateAction, deleteAction, decide, close } =
    usePlanDetail(planId)

  // PL2a: who is looking decides which approval buttons and which action controls are drawn (the rules mirror the server's; see lib/competency/plan-approval.ts)
  const { user } = useAuth()
  const viewer = { id: Number.isFinite(Number(user?.id)) && Number(user?.id) > 0 ? Number(user?.id) : null, role: user?.role ?? null }

  const handleToggleAction = async (action: PlanAction) => {
    await updateAction(action.id, { status: action.status === 'completed' ? 'pending' : 'completed' })
    onChanged()
  }

  /** The person ticks an action: the status list sends the status and nothing else (the server refuses any other key from them). */
  const handleSetStatus = async (action: PlanAction, status: string) => {
    if (status === action.status) return
    await updateAction(action.id, { status: status as PlanActionPayload['status'] })
    onChanged()
  }

  const handleDecide = async (payload: { decision: 'approve' | 'reject'; reason?: string }) => {
    const result = await decide(payload)
    if (result.ok) onChanged()
    return result
  }

  /** PL2b: close the plan. A refusal comes back with the server's own sentence (and the capability's word) for the block to show; the list is refreshed only after a close. */
  const handleClose = async (payload: { reason?: string }) => {
    const result = await close(payload)
    if (result.ok) onChanged()
    return result
  }

  if (loading && !detail) {
    return (
      <Card className="flex-1 flex flex-col overflow-hidden h-full">
        <div className="p-5 flex flex-col gap-4">
          <Skeleton className="h-6 w-3/4" />
          <Skeleton className="h-12 w-full" />
          <Skeleton className="h-24 w-full" />
          <Skeleton className="h-40 w-full" />
        </div>
      </Card>
    )
  }

  if (error || !detail) {
    return (
      <Card className="flex-1 flex flex-col overflow-hidden h-full p-5">
        <ErrorState title="Could not load this plan" description={error ?? 'Plan not found.'} retry={retry} />
      </Card>
    )
  }

  // PL1: where the plan started. `origin.stored` is false for an older back end, and then the card is not drawn at all.
  const origin = planOriginView(detail)

  // PL2a: what this viewer may do with the plan's actions - a manager everything (as before), the plan's own person the status only, anybody else nothing - and why not, in one sentence.
  const tick = tickRule(detail, viewer)

  return (
    <Card className="flex-1 flex flex-col overflow-hidden h-full">
      <div className="p-5 border-b border-border flex flex-col gap-4 bg-card z-10 shrink-0 relative">
        <Button variant="ghost" className="absolute top-4 right-4 h-8 w-8 p-0 text-muted-foreground hover:text-foreground" onClick={onClose} aria-label="Close plan details">
          <X className="w-4 h-4" />
        </Button>

        <div className="pr-8">
          <h2 className="text-lg font-semibold text-foreground leading-tight">{detail.title}</h2>
        </div>

        <div className="flex items-center justify-between mt-2">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-full bg-primary/10 flex items-center justify-center text-sm font-semibold text-primary shrink-0">
              {detail.employee_initials || '—'}
            </div>
            <div>
              <p className="font-semibold text-sm text-foreground">{dash(detail.employee_name)}</p>
              <p className="text-xs text-muted-foreground">{dash(detail.jobrole)}</p>
            </div>
          </div>
          {/* PL2a: Edit and Assign Learning are the people-managers' (the server refuses everybody else); the plan's own person gets the status controls instead */}
          {tick.mode === 'manager' && (
            <div className="flex items-center gap-2">
              <Button variant="outline" className="h-8 text-xs gap-1.5" onClick={() => onEdit(detail)}>
                <Edit2 className="w-3.5 h-3.5" /> Edit
              </Button>
              <Button variant="outline" className="h-8 text-xs gap-1.5" onClick={() => onAssignLearning(detail)}>
                <BookOpen className="w-3.5 h-3.5" /> Assign learning
              </Button>
            </div>
          )}
        </div>

        <div className="grid grid-cols-2 gap-4 mt-2 bg-muted/20 p-3 rounded-xl border border-border">
          <div>
            <p className="text-xs font-medium text-muted-foreground mb-1">Plan status</p>
            <StatusBadge variant={planStatusVariant(detail.status)} label={detail.status_label} />
          </div>
          <div>
            <p className="text-xs font-medium text-muted-foreground mb-1">Plan period</p>
            <p className="text-xs font-semibold text-foreground">
              {dash(detail.start_date_label)} – {dash(detail.due_date_label)}
            </p>
          </div>
          <div>
            <p className="text-xs font-medium text-muted-foreground mb-1">Approver</p>
            {detail.owner_name ? (
              <div className="flex items-center gap-2">
                <Avatar initials={detail.owner_initials} tone="secondary" />
                <span className="text-xs font-semibold">{detail.owner_name}</span>
              </div>
            ) : (
              <span className="text-xs text-muted-foreground">No approver named</span>
            )}
          </div>
          <div>
            <p className="text-xs font-medium text-muted-foreground mb-1">Progress</p>
            <ProgressCell progress={detail.progress} />
          </div>
        </div>

        <PlanApprovalBlock plan={detail} viewer={viewer} saving={saving} onDecide={handleDecide} />

        <PlanClosingBlock plan={detail} saving={saving} onClose={handleClose} />

        <div className="flex items-center gap-6 mt-2 border-b border-border/50">
          {PLAN_TABS.map((entry) => (
            <button
              key={entry.id}
              onClick={() => setTab(entry.id)}
              className={cn(
                'pb-2 text-xs font-medium transition-colors relative',
                entry.id === tab ? 'text-primary' : 'text-muted-foreground hover:text-foreground',
              )}
            >
              {entry.label}
              {entry.id === tab && <div className="absolute bottom-0 left-0 w-full h-0.5 bg-primary rounded-t-full" />}
            </button>
          ))}
        </div>
      </div>

      <CardContent className="flex-1 overflow-auto g2g-scrollbar relative z-10 p-5">
        {tab === PLAN_TAB_OVERVIEW && (
          <div className="flex flex-col gap-6">
            <div>
              <h4 className="text-sm font-semibold text-foreground mb-2">Objective</h4>
              {detail.objective ? (
                <p className="text-sm text-muted-foreground leading-relaxed">{detail.objective}</p>
              ) : (
                <p className="text-sm text-muted-foreground italic">
                  No objective recorded yet. Use Edit to add one.
                </p>
              )}
            </div>

            <div>
              <h4 className="text-sm font-semibold text-foreground mb-2">Key focus areas</h4>
              {detail.focus_areas.length ? (
                <ul className="list-disc pl-5 text-sm text-muted-foreground space-y-1">
                  {detail.focus_areas.map((area) => (
                    <li key={area}>{area}</li>
                  ))}
                </ul>
              ) : (
                <p className="text-sm text-muted-foreground italic">No focus areas set.</p>
              )}
            </div>

            {origin.stored && (
              <div>
                <h4 className="text-sm font-semibold text-foreground mb-2">Where this plan started</h4>
                <dl className="grid grid-cols-2 gap-4 bg-muted/20 p-3 rounded-xl border border-border">
                  <div>
                    <dt className="text-xs font-medium text-muted-foreground mb-1">Competency</dt>
                    <dd className="text-xs font-semibold text-foreground">{origin.competency}</dd>
                  </div>
                  <div>
                    <dt className="text-xs font-medium text-muted-foreground mb-1">Came from</dt>
                    <dd className="text-xs font-semibold text-foreground">{origin.source}</dd>
                  </div>
                  <div>
                    <dt className="text-xs font-medium text-muted-foreground mb-1">Level when the plan was made</dt>
                    <dd className="text-xs font-semibold text-foreground">{origin.startingLevel}</dd>
                  </div>
                  <div>
                    <dt className="text-xs font-medium text-muted-foreground mb-1">Level to reach</dt>
                    <dd className="text-xs font-semibold text-foreground">{origin.targetLevel}</dd>
                  </div>
                </dl>
              </div>
            )}

            <div className="p-4 bg-primary/5 rounded-xl border border-primary/20">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h4 className="text-xs font-medium text-muted-foreground mb-1">Next milestone</h4>
                  {detail.next_milestone ? (
                    <>
                      <p className="text-sm font-semibold text-primary">{detail.next_milestone.title}</p>
                      <p className="text-xs text-muted-foreground mt-1">
                        {detail.next_milestone.due_date ? `Due: ${detail.next_milestone.due_date}` : 'No due date'}
                      </p>
                    </>
                  ) : (
                    <p className="text-sm text-muted-foreground">
                      {detail.action_counts.total === 0 ? 'No actions added yet.' : 'All actions complete.'}
                    </p>
                  )}
                </div>
                {detail.next_milestone && (
                  <StatusBadge variant={actionStatusVariant(detail.next_milestone.status)} label={actionStatusLabel(detail.next_milestone.status)} />
                )}
              </div>
            </div>

            <div>
              <h4 className="text-xs font-medium mb-2 text-muted-foreground">Linked career path</h4>
              {detail.career_path ? (
                <Button
                  variant="link"
                  className="p-0 h-auto text-primary font-semibold"
                  onClick={() => onOpenCareerPath(detail.career_path!.id)}
                >
                  {detail.career_path.name} <ChevronRight className="w-4 h-4 ml-1" />
                </Button>
              ) : (
                <p className="text-sm text-muted-foreground italic">Not linked to a career path.</p>
              )}
            </div>
          </div>
        )}

        {tab === PLAN_TAB_GAPS && (
          <div className="flex flex-col gap-6">
            {!gaps ? (
              <EmptyState icon={<Target className="w-8 h-8" />} title="No gap data" description="Gaps are computed from the employee's job role requirements." />
            ) : (
              <>
                {/* ── THE ASSESSMENT ARM ───────────────────────────────────
                    Competencies the role requires, measured by the one
                    server-side gap engine. This is the half that feeds
                    development actions, because only it has a competency id. */}
                <GapSection
                  title="Competency gaps"
                  subtitle="Measured against this role's competency requirements."
                  summary={gaps.competency_gaps.summary}
                  emptyTitle={
                    !gaps.competency_gaps.jobrole_resolved
                      ? 'Job role could not be identified'
                      : 'No competency requirements yet'
                  }
                  emptyDescription={
                    !gaps.competency_gaps.jobrole_resolved
                      ? `More than one job role is named "${dash(gaps.jobrole)}" in this organisation, so this plan cannot be matched to one. Rename the duplicates, or set the role on the plan.`
                      : `No competencies are mapped to ${dash(gaps.jobrole)} yet, so there is nothing to measure against. Map them in Role Requirements.`
                  }
                  rows={gaps.competency_gaps.items.map((item) => ({
                    key: `c-${item.competency_id}`,
                    name: item.name,
                    required: item.required,
                    current: item.current,
                    gap: item.gap,
                    state: item.state,
                    is_focus: item.is_focus,
                    is_mandatory: item.is_mandatory,
                    coverage: item.coverage,
                    onAddAction: tick.mode === 'manager' ? () => openActionForCompetency(item.competency_id, item.name) : undefined,
                  }))}
                />

                {/* Mandatory ITEMS below target, kept as their own signal: an
                    average can sit above the bar while an item inside it does
                    not, and for a regulated role that is the whole point. */}
                {gaps.competency_gaps.mandatory_below_required.length > 0 && (
                  <div className="rounded-xl border border-destructive/30 bg-destructive/5 p-4">
                    <p className="text-xs font-semibold text-destructive">
                      Mandatory items below target ({gaps.competency_gaps.mandatory_below_required.length})
                    </p>
                    <p className="mt-1 text-xs text-muted-foreground">
                      Inside a competency whose average may look acceptable.
                    </p>
                    <ul className="mt-2 space-y-1">
                      {gaps.competency_gaps.mandatory_below_required.map((m) => (
                        <li key={`${m.competency_id}-${m.kasba_item_id}`} className="text-xs text-foreground/80">
                          <span className="font-medium">{m.item_label ?? `${m.kasba_type} item`}</span>
                          <span className="text-muted-foreground"> — rated {m.rating}, needs {m.required} ({m.competency_name})</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                {/* ── THE GUIDANCE ARM ─────────────────────────────────────
                    Skills the role needs. NOT competency gaps, and no longer
                    labelled as such. No "add action" here: there is no
                    competency id to attach, and inventing one is exactly how
                    61 rows on live ended up holding a skill id in a competency
                    column. */}
                <GapSection
                  title="Skills for this role"
                  subtitle="Execution guidance — not a competency assessment."
                  summary={gaps.skill_gaps.summary}
                  emptyTitle="No skills mapped to this role"
                  emptyDescription={`No skill requirements are recorded for ${dash(gaps.jobrole)}.`}
                  rows={gaps.skill_gaps.items.map((item) => ({
                    key: `s-${item.name}`,
                    name: item.name,
                    required: item.required,
                    requiredRaw: item.required_raw,
                    current: item.current,
                    gap: item.gap,
                    state: item.state,
                    is_focus: item.is_focus,
                  }))}
                />
              </>
            )}
          </div>
        )}

        {tab === PLAN_TAB_ACTIONS && (
          <div className="flex flex-col gap-4">
            <div className="flex items-center justify-between">
              <p className="text-xs text-muted-foreground">
                {detail.action_counts.completed} of {detail.action_counts.total} complete — progress recalculates automatically.
              </p>
              {tick.mode === 'manager' && (
                <Button className="h-8 gap-2 text-xs" onClick={() => setActionDialog({ open: true, action: null, prefill: null })}>
                  <Plus className="w-3.5 h-3.5" /> Add action
                </Button>
              )}
            </div>

            {/* PL2a: the one sentence that says why the status controls are not available (never drawn for a manager) */}
            {tick.reason && (
              <p role="status" className="text-xs font-medium text-muted-foreground">
                {tick.reason}
              </p>
            )}

            {actions.length === 0 ? (
              <EmptyState
                icon={<ClipboardList className="w-8 h-8" />}
                title="No actions yet"
                description={
                  tick.mode === 'manager'
                    ? 'Add milestones, training or projects that make up this plan.'
                    : 'A manager adds the milestones, training or projects that make up this plan.'
                }
              />
            ) : (
              <div className="flex flex-col gap-2">
                {actions.map((action) => (
                  <div key={action.id} className="flex flex-wrap items-start gap-3 p-3 rounded-xl border border-border bg-card hover:bg-muted/20 transition-colors sm:flex-nowrap">
                    {tick.mode === 'manager' && (
                      <Checkbox
                        size="sm"
                        checked={action.status === 'completed'}
                        disabled={saving}
                        onCheckedChange={() => handleToggleAction(action)}
                        aria-label={`Mark ${action.title} as ${action.status === 'completed' ? 'not done' : 'done'}`}
                        className="mt-0.5 shrink-0"
                      />
                    )}
                    <div className="flex-1 min-w-0">
                      <p className={cn('text-sm font-semibold text-foreground', action.status === 'completed' && 'line-through text-muted-foreground')}>
                        {action.title}
                      </p>
                      {action.description && <p className="text-xs text-muted-foreground mt-0.5">{action.description}</p>}
                      <div className="flex items-center gap-2 mt-1.5 flex-wrap">
                        <StatusBadge variant={actionStatusVariant(action.status)} label={actionStatusLabel(action.status)} size="sm" />
                        <span className="text-xs text-muted-foreground capitalize">{action.action_type}</span>
                        {action.due_date_label && <span className="text-xs text-muted-foreground">· Due {action.due_date_label}</span>}
                        {action.owner_name && <span className="text-xs text-muted-foreground">· {action.owner_name}</span>}
                      </div>
                    </div>
                    {tick.mode === 'own' && (
                      <PlanActionStatus
                        title={action.title}
                        status={action.status}
                        rule={tick}
                        saving={saving}
                        onChange={(status) => handleSetStatus(action, status)}
                      />
                    )}
                    {tick.mode === 'manager' && (
                      <PlanActionMenu
                        title={action.title}
                        onEdit={() => setActionDialog({ open: true, action, prefill: null })}
                        onDelete={async () => {
                          await deleteAction(action.id)
                          onChanged()
                        }}
                      />
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {tab === PLAN_TAB_HISTORY && (
          <div className="flex flex-col gap-3">
            {history.length === 0 ? (
              <EmptyState icon={<History className="w-8 h-8" />} title="No history yet" description="Changes to this plan will be recorded here." />
            ) : (
              history.map((entry) => (
                <div key={entry.id} className="flex gap-3 p-3 rounded-xl border border-border bg-card">
                  <div className="w-8 h-8 rounded-full bg-primary/10 flex items-center justify-center text-primary shrink-0">
                    <History className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-sm text-foreground">{dash(entry.description)}</p>
                    <p className="text-xs text-muted-foreground mt-0.5">
                      {entry.by} · {dash(entry.date)}
                    </p>
                  </div>
                </div>
              ))
            )}
          </div>
        )}
      </CardContent>

      <Dialog open={actionDialog.open} onOpenChange={(open) => setActionDialog({ open, action: open ? actionDialog.action : null, prefill: open ? actionDialog.prefill : null })}>
        <DialogContent className="max-w-xl p-0 gap-0 rounded-xl overflow-hidden">
          <ActionForm
            key={actionDialog.action?.id ?? `new-${actionDialog.prefill?.competency_id ?? ''}`}
            initial={actionDialog.action}
            prefill={actionDialog.prefill}
            saving={saving}
            onSubmit={async (payload) => {
              const result = actionDialog.action
                ? await updateAction(actionDialog.action.id, payload)
                : await createAction(payload)
              if (result.ok) onChanged()
              return result
            }}
            onCancel={() => setActionDialog({ open: false, action: null, prefill: null })}
            onSaved={() => setActionDialog({ open: false, action: null, prefill: null })}
          />
        </DialogContent>
      </Dialog>
    </Card>
  )
}

/* ------------------------------------------------------------------ *
 * Career Paths tab
 * ------------------------------------------------------------------ */

function CareerPathsTab({
  departments,
  refreshKey,
  onChanged,
  focusedPathId,
  onFocusPath,
  onPlanThisMove,
}: {
  departments: { value: string; label: string }[]
  refreshKey: number
  onChanged: () => void
  focusedPathId: number | null
  onFocusPath: (id: number | null) => void
  onPlanThisMove?: (prefill: PlanPrefill) => void
}) {
  const [searchInput, setSearchInput] = useState('')
  const [search, setSearch] = useState('')
  const [status, setStatus] = useState('all')
  const [dialog, setDialog] = useState<{ open: boolean; id: number | null }>({ open: false, id: null })
  // UI-1: career paths sit behind the matrix lock, so only the HR and administrator roles are shown the writes.
  const { user } = useAuth()
  const canManage = planWorkspaceRights(user?.role).manageCareerPaths

  useEffect(() => {
    const timer = setTimeout(() => setSearch(searchInput.trim()), 350)
    return () => clearTimeout(timer)
  }, [searchInput])

  const { paths, loading, error, saving, actionError, retry, create, update, remove, clearMessages } = useCareerPaths(
    { search: search || undefined, status: status === 'all' ? undefined : status },
    refreshKey,
  )

  return (
    <div className="flex flex-col gap-6">
      <Card className="flex flex-col overflow-hidden">
        <div className="p-4 border-b border-border flex items-center justify-between bg-card shrink-0">
          <div className="relative w-64">
            <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
            <Input value={searchInput} onChange={(e) => setSearchInput(e.target.value)} placeholder="Search career paths…" aria-label="Search career paths" className="h-9 pl-8 bg-background border-border" />
          </div>
          <div className="flex items-center gap-3">
            <Select
              value={status}
              onChange={setStatus}
              options={[{ label: 'Status: all', value: 'all' }, ...CAREER_PATH_STATUS_OPTIONS]}
              className="h-9 bg-background w-36"
            />
            {canManage && (
              <Button className="h-9 gap-2 text-sm" onClick={() => setDialog({ open: true, id: null })}>
                <Plus className="w-4 h-4" /> New career path
              </Button>
            )}
          </div>
        </div>

        {actionError && <p className="px-4 py-2 text-sm font-medium text-destructive bg-destructive/5">{actionError}</p>}

        <div className="overflow-auto g2g-scrollbar bg-card">
          <Table className="w-full text-sm">
            <TableHeader className="bg-muted/30 border-b border-border sticky top-0 z-20">
              <TableRow className="hover:bg-transparent">
                <TableHead className={HEAD}>Path name</TableHead>
                <TableHead className={HEAD}>Role progression</TableHead>
                <TableHead className={cn(HEAD, 'text-center')}>Steps</TableHead>
                <TableHead className={cn(HEAD, 'text-center')}>Linked plans</TableHead>
                <TableHead className={HEAD}>Status</TableHead>
                <TableHead className={HEAD}>Created</TableHead>
                <TableHead className="w-12"><span className="sr-only">Actions</span></TableHead>
              </TableRow>
            </TableHeader>

            {loading ? (
              <TableSkeleton columns={7} />
            ) : (
              <TableBody className="divide-y divide-border">
                {paths.map((path) => (
                  <TableRow
                    key={path.id}
                    className={cn('hover:bg-muted/30 cursor-pointer', focusedPathId === path.id && 'bg-primary/5')}
                    onClick={() => onFocusPath(path.id)}
                  >
                    <TableCell className="px-4 py-4 font-medium text-foreground">
                      <button type="button" className="text-left font-medium hover:underline" onClick={() => onFocusPath(path.id)}>
                        {path.name}
                      </button>
                    </TableCell>
                    <TableCell className="px-4 py-4 text-xs text-muted-foreground">
                      {path.roles.length ? path.roles.join('  →  ') : '—'}
                      {/* PL3: how many of the steps have requirements (nothing for an older back end) */}
                      <RequirementsSummaryLine summary={path.requirements_summary} className="mt-1 text-xs text-muted-foreground" />
                    </TableCell>
                    <TableCell className="px-4 py-4 text-center text-muted-foreground">{path.step_count}</TableCell>
                    <TableCell className="px-4 py-4 text-center text-muted-foreground">{path.linked_plans}</TableCell>
                    <TableCell className="px-4 py-4">
                      <StatusBadge status={path.status} label={statusText(path.status)} />
                    </TableCell>
                    <TableCell className="px-4 py-4 text-xs text-muted-foreground">{dash(path.created_at)}</TableCell>
                    <TableCell className="px-4 py-4 text-center" onClick={(e) => e.stopPropagation()}>
                      <PathRowMenu
                        path={path}
                        canManage={canManage}
                        onView={() => onFocusPath(path.id)}
                        onEdit={() => setDialog({ open: true, id: path.id })}
                        onDelete={async () => {
                          const result = await remove(path.id)
                          if (result.ok) {
                            if (focusedPathId === path.id) onFocusPath(null)
                            onChanged()
                          }
                        }}
                      />
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            )}
          </Table>

          {!loading && error && <ErrorState title="Could not load career paths" description={error} retry={retry} className="m-4" />}

          {!loading && !error && paths.length === 0 && (
            <EmptyState
              icon={<Route className="w-8 h-8" />}
              title="No career paths yet"
              description={canManage ? 'Create a named path so development plans can point at a target progression.' : 'An administrator or HR creates a named path so development plans can point at a target progression.'}
              action={
                canManage ? (
                  <Button className="gap-2" onClick={() => setDialog({ open: true, id: null })}>
                    <Plus className="w-4 h-4" /> Create career path
                  </Button>
                ) : undefined
              }
              className="m-4 border-0"
            />
          )}
        </div>
      </Card>

      <CareerPathExplorerCard careerPathId={focusedPathId} ownReading showRequirementsSummary={false} onPlanThisMove={onPlanThisMove} onViewFullPath={(id) => onFocusPath(id)} />

      <Dialog
        open={dialog.open}
        onOpenChange={(open) => {
          if (!open) clearMessages()
          setDialog({ open, id: open ? dialog.id : null })
        }}
      >
        <DialogContent className="max-w-2xl p-0 gap-0 rounded-xl overflow-hidden">
          <CareerPathForm
            key={dialog.id ?? 'new'}
            initialId={dialog.id}
            departments={departments}
            saving={saving}
            onSubmit={async (payload) => {
              const result = dialog.id ? await update(dialog.id, payload) : await create(payload)
              if (result.ok) onChanged()
              return result
            }}
            onCancel={() => setDialog({ open: false, id: null })}
            onSaved={() => setDialog({ open: false, id: null })}
          />
        </DialogContent>
      </Dialog>

    </div>
  )
}

/* ------------------------------------------------------------------ *
 * Learning assignments tab
 * ------------------------------------------------------------------ */

function LearningTab({
  employees,
  refreshKey,
  onChanged,
  onAssign,
}: {
  employees: EmployeeOption[]
  refreshKey: number
  onChanged: () => void
  onAssign: () => void
}) {
  const [searchInput, setSearchInput] = useState('')
  const [search, setSearch] = useState('')
  const [status, setStatus] = useState('all')
  const [employeeId, setEmployeeId] = useState('all')
  const [page, setPage] = useState(1)
  const [perPage, setPerPage] = useState(10)
  // UI-1: learning assignments are the people managers' to write (subject:people_managers); everybody else reads the list.
  const { user } = useAuth()
  const canAssign = planWorkspaceRights(user?.role).assignLearning

  useEffect(() => {
    const timer = setTimeout(() => {
      setSearch(searchInput.trim())
      setPage(1)
    }, 350)
    return () => clearTimeout(timer)
  }, [searchInput])

  const { competencyId } = useCompetencyFocus()

  const params = useMemo(
    () => ({
      search: search || undefined,
      status: status === 'all' ? undefined : status,
      employee_id: employeeId === 'all' ? undefined : employeeId,
      // Set when opened from a competency's detail panel ("Learning Assigned").
      competency_id: competencyId ?? undefined,
      page,
      per_page: perPage,
    }),
    [search, status, employeeId, competencyId, page, perPage],
  )

  const { assignments, pagination, loading, error, saving, actionError, retry, update, remove } = useLearningAssignments(params, refreshKey)

  const employeeOptions = useMemo(
    () => [{ label: 'Employee: all', value: 'all' }, ...employees.map((employee) => ({ label: employee.name, value: String(employee.id) }))],
    [employees],
  )

  return (
    <Card className="flex flex-col overflow-hidden">
      <div className="p-4 border-b border-border flex items-center justify-between bg-card shrink-0">
        <div className="relative w-64">
          <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
          <Input value={searchInput} onChange={(e) => setSearchInput(e.target.value)} placeholder="Search courses…" aria-label="Search courses" className="h-9 pl-8 bg-background border-border" />
        </div>
        <div className="flex items-center gap-3">
          <Select value={status} onChange={(value) => { setStatus(value); setPage(1) }} options={LEARNING_STATUS_OPTIONS} className="h-9 bg-background w-36" />
          <Select value={employeeId} onChange={(value) => { setEmployeeId(value); setPage(1) }} options={employeeOptions} className="h-9 bg-background w-44" />
          {canAssign && (
            <Button className="h-9 gap-2 text-sm" onClick={onAssign}>
              <Plus className="w-4 h-4" /> Assign learning
            </Button>
          )}
        </div>
      </div>

      {actionError && <p className="px-4 py-2 text-sm font-medium text-destructive bg-destructive/5">{actionError}</p>}

      <div className="overflow-auto g2g-scrollbar bg-card">
        <Table className="w-full text-sm">
          <TableHeader className="bg-muted/30 border-b border-border sticky top-0 z-20">
            <TableRow className="hover:bg-transparent">
              <TableHead className={HEAD}>Course</TableHead>
              <TableHead className={HEAD}>Employee</TableHead>
              <TableHead className={HEAD}>Type</TableHead>
              <TableHead className={HEAD}>Status</TableHead>
              <TableHead className={HEAD}>Progress</TableHead>
              <TableHead className={HEAD}>Due date</TableHead>
              <TableHead className={HEAD}>Linked plan</TableHead>
              <TableHead className="w-12"><span className="sr-only">Actions</span></TableHead>
            </TableRow>
          </TableHeader>

          {loading ? (
            <TableSkeleton columns={8} />
          ) : (
            <TableBody className="divide-y divide-border">
              {assignments.map((row) => (
                <TableRow key={row.id} className="hover:bg-muted/30">
                  <TableCell className="px-4 py-4">
                    <p className="font-medium text-foreground">{dash(row.course_name)}</p>
                    <p className="text-xs text-muted-foreground">{dash(row.course_type)}</p>
                  </TableCell>
                  <TableCell className="px-4 py-4">
                    <div className="flex items-center gap-2">
                      <Avatar initials={row.employee_initials} />
                      <span className="font-semibold text-xs whitespace-nowrap">{dash(row.employee_name)}</span>
                    </div>
                  </TableCell>
                  <TableCell className="px-4 py-4 text-xs text-muted-foreground">{row.assignment_type}</TableCell>
                  <TableCell className="px-4 py-4">
                    <StatusBadge variant={learningStatusVariant(row.status)} label={statusText(row.status)} />
                  </TableCell>
                  <TableCell className="px-4 py-4">
                    <ProgressCell progress={row.progress} />
                  </TableCell>
                  <TableCell className="px-4 py-4 text-xs text-muted-foreground">{dash(row.due_date_label)}</TableCell>
                  <TableCell className="px-4 py-4 text-xs text-muted-foreground max-w-[200px] truncate" title={row.plan_title ?? ''}>
                    {dash(row.plan_title)}
                  </TableCell>
                  <TableCell className="px-4 py-4 text-center">
                    <LearningRowMenu
                      row={row}
                      canManage={canAssign}
                      statusOptions={LEARNING_STATUS_OPTIONS.filter((option) => option.value !== 'all')}
                      onSetStatus={async (status) => {
                        await update(row.id, { status: status as 'Not Started' | 'In Progress' | 'Completed' | 'Overdue' })
                        onChanged()
                      }}
                      onRemove={async () => {
                        const result = await remove(row.id)
                        if (result.ok) onChanged()
                      }}
                    />
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          )}
        </Table>

        {!loading && error && <ErrorState title="Could not load learning assignments" description={error} retry={retry} className="m-4" />}

        {!loading && !error && assignments.length === 0 && (
          <EmptyState
            icon={<BookOpen className="w-8 h-8" />}
            title="No learning assigned yet"
            description="Assign courses to employees to close the competency gaps their plans target."
            action={
              canAssign ? (
                <Button className="gap-2" onClick={onAssign}>
                  <Plus className="w-4 h-4" /> Assign learning
                </Button>
              ) : undefined
            }
            className="m-4 border-0"
          />
        )}
      </div>

      {pagination && pagination.total > 0 && (
        <Pager
          page={pagination.page}
          lastPage={pagination.last_page}
          total={pagination.total}
          count={assignments.length}
          perPage={pagination.per_page}
          onPage={setPage}
          onPerPage={(value) => {
            setPerPage(value)
            setPage(1)
          }}
          noun="assignments"
        />
      )}

    </Card>
  )
}

/* ------------------------------------------------------------------ *
 * Development & Career Path Workspace
 * ------------------------------------------------------------------ */

export function CmDevelopmentCareer() {
  const [activeTab, setActiveTab] = useState(TAB_PLANS)
  const [selectedPlanId, setSelectedPlanId] = useState<number | null>(null)
  const [focusedPathId, setFocusedPathId] = useState<number | null>(null)

  // Bumped after any mutation so the KPI cards and sibling tabs refetch.
  const [refreshKey, setRefreshKey] = useState(0)
  const refresh = () => setRefreshKey((value) => value + 1)

  /* -- Plans list query state -- */
  const [searchInput, setSearchInput] = useState('')
  const [search, setSearch] = useState('')
  const [status, setStatus] = useState('all')
  const [departmentId, setDepartmentId] = useState('all')
  const [ownerId, setOwnerId] = useState('all')
  const [pendingOnly, setPendingOnly] = useState(false)
  const [sort, setSort] = useState<PlanSortField>('created_at')
  const [direction, setDirection] = useState<'asc' | 'desc'>('desc')
  const [page, setPage] = useState(1)
  const [perPage, setPerPage] = useState(10)

  /* -- Dialogs -- */
  const [planDialog, setPlanDialog] = useState<{ open: boolean; plan: EditablePlan | null; prefill?: PlanPrefill | null }>({ open: false, plan: null })
  const [pathDialogOpen, setPathDialogOpen] = useState(false)
  const [learningDialog, setLearningDialog] = useState<{ open: boolean; employeeId: number | null; planId: number | null }>({
    open: false,
    employeeId: null,
    planId: null,
  })

  // UI-1: a person who may not write is not shown the buttons that would be refused (the server stays the authority).
  const { user } = useAuth()
  const rights = planWorkspaceRights(user?.role)

  useEffect(() => {
    const timer = setTimeout(() => {
      setSearch(searchInput.trim())
      setPage(1)
    }, 350)
    return () => clearTimeout(timer)
  }, [searchInput])

  const { competencyId, competencyName, clearFocus } = useCompetencyFocus()

  const listParams = useMemo(
    () => ({
      search: search || undefined,
      status: status === 'all' ? undefined : status,
      department_id: departmentId === 'all' ? undefined : departmentId,
      approver_id: ownerId === 'all' ? undefined : ownerId,
      ...(pendingOnly ? { pending_approval: '1' } : {}),
      // Set when opened from a competency's detail panel ("Development Plans").
      competency_id: competencyId ?? undefined,
      sort,
      direction,
      page,
      per_page: perPage,
    }),
    [search, status, departmentId, ownerId, pendingOnly, competencyId, sort, direction, page, perPage],
  )

  const { metrics, loading: metricsLoading } = usePlanMetrics(refreshKey)
  const { departments, owners, employees } = useWorkspaceLookups()
  const {
    plans,
    pagination,
    loading,
    error,
    saving,
    actionError,
    retry,
    create,
    update,
    remove,
    clearMessages,
  } = useDevelopmentPlans(listParams)

  // Career paths are needed in the plan form's "Linked Career Path" picker.
  const { paths: careerPaths } = useCareerPaths({}, refreshKey)

  // PL1: the competencies the plan form's picker offers - loaded the first time the form opens.
  const { competencies: planCompetencies } = usePlanCompetencies(planDialog.open)
  // PL3: a plan started from a path's next step names a competency the list may not offer (archived, or the list still loading): the picker must still be able to show it
  const dialogCompetencies = useMemo(() => withPrefillCompetency(planCompetencies, planDialog.prefill), [planCompetencies, planDialog.prefill])
  const planThisMove = (prefill: PlanPrefill) => setPlanDialog({ open: true, plan: null, prefill })

  const selectedPlan = plans.find((plan) => plan.id === selectedPlanId) ?? null

  const handleSort = (field: PlanSortField) => {
    if (sort === field) {
      setDirection((current) => (current === 'asc' ? 'desc' : 'asc'))
    } else {
      setSort(field)
      setDirection('asc')
    }
    setPage(1)
  }

  const activeFilterCount = [status !== 'all', departmentId !== 'all', ownerId !== 'all', pendingOnly].filter(Boolean).length

  return (
    <div className="flex flex-col gap-6 p-6 min-h-max">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-foreground">Development &amp; Career Paths</h1>
          <p className="text-sm text-muted-foreground mt-1">
            Development plans, career paths and the learning that closes each person’s gaps.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          {rights.managePlans && (
            <Button variant="outline" className="gap-2 font-medium" onClick={() => setPlanDialog({ open: true, plan: null })}>
              <FileText className="w-4 h-4" /> Create development plan
            </Button>
          )}
          {rights.manageCareerPaths && (
            <Button variant="outline" className="gap-2 font-medium" onClick={() => setPathDialogOpen(true)}>
              <Route className="w-4 h-4" /> Create career path
            </Button>
          )}
          {rights.assignLearning && (
            <Button className="gap-2 font-medium" onClick={() => setLearningDialog({ open: true, employeeId: null, planId: null })}>
              <BookOpen className="w-4 h-4" /> Assign learning
            </Button>
          )}
        </div>
      </div>

      <CompetencyFocusBanner
        competencyId={competencyId}
        competencyName={competencyName}
        onClear={clearFocus}
      />

      {/* KPI Cards */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-5">
        <KpiCard
          label="Active development plans"
          value={metrics?.active_plans ?? 0}
          delta={metrics?.active_plans_delta ?? 0}
          loading={metricsLoading}
          better="none"
        />

        <RingCard label="Plans in progress" value={metrics?.in_progress ?? 0} percent={metrics?.in_progress_percent ?? 0} loading={metricsLoading} />

        <KpiCard
          label="Plans completed"
          value={metrics?.completed ?? 0}
          delta={metrics?.completed_delta ?? 0}
          loading={metricsLoading}
          better="up"
        />

        <KpiCard
          label="Career paths created"
          value={metrics?.career_paths ?? 0}
          delta={metrics?.career_paths_delta ?? 0}
          loading={metricsLoading}
          better="none"
        />

        <KpiCard
          label="Learning assigned"
          value={metrics?.learning_assigned ?? 0}
          delta={metrics?.learning_delta ?? 0}
          loading={metricsLoading}
          better="none"
        />
      </div>

      {/* Tabs */}
      <div className="flex items-center gap-8 border-b border-border px-2 mt-2">
        {TABS.map((tab) => (
          <button
            key={tab.id}
            onClick={() => {
              setActiveTab(tab.id)
              setSelectedPlanId(null)
            }}
            className={cn(
              'pb-3 text-sm font-semibold transition-colors relative',
              tab.id === activeTab ? 'text-primary' : 'text-muted-foreground hover:text-foreground',
            )}
          >
            {tab.label}
            {tab.id === activeTab && <div className="absolute bottom-0 left-0 w-full h-0.5 bg-primary rounded-t-full" />}
          </button>
        ))}
      </div>

      {activeTab === TAB_PLANS && (
        <div className="w-full flex flex-col gap-6">
          <div className="flex min-h-[480px] flex-col items-stretch gap-6 lg:flex-row">
            {/* Plans list */}
            <Card className={cn('flex w-full flex-col overflow-hidden', selectedPlanId && 'lg:w-1/2')}>
              <div className="p-4 border-b border-border flex items-center justify-between bg-card z-10 shrink-0 gap-3">
                <div className="relative flex-1 max-w-64">
                  <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
                  <Input
                    value={searchInput}
                    onChange={(e) => setSearchInput(e.target.value)}
                    placeholder="Search plans…"
                    aria-label="Search plans"
                    className="h-9 pl-8 bg-background border-border"
                  />
                </div>

                <div className="flex items-center gap-3">
                  <Select
                    value={status}
                    onChange={(value) => {
                      setStatus(value)
                      setPage(1)
                    }}
                    options={PLAN_STATUS_OPTIONS}
                    className="h-9 bg-background w-32"
                  />
                  {!selectedPlanId && (
                    <>
                      <Select
                        value={departmentId}
                        onChange={(value) => {
                          setDepartmentId(value)
                          setPage(1)
                        }}
                        options={[{ label: 'Department: all', value: 'all' }, ...departments]}
                        className="h-9 bg-background w-40"
                      />
                      <Select
                        value={ownerId}
                        onChange={(value) => {
                          setOwnerId(value)
                          setPage(1)
                        }}
                        options={[{ label: 'Approver: all', value: 'all' }, ...owners]}
                        className="h-9 bg-background w-40"
                      />
                    </>
                  )}

                  <Popover>
                    <PopoverTrigger asChild>
                      <Button variant="outline" className="h-9 px-3 gap-2 bg-background border-border text-sm">
                        <Filter className="w-3.5 h-3.5" /> More filters
                        {activeFilterCount > 0 && (
                          <span className="ml-1 rounded-full bg-primary text-primary-foreground text-xs font-semibold px-1.5">
                            {activeFilterCount}
                          </span>
                        )}
                      </Button>
                    </PopoverTrigger>
                    <PopoverContent align="end" className="w-72 p-4 flex flex-col gap-4">
                      <div className="space-y-2">
                        <label className="text-xs font-medium text-muted-foreground">Department</label>
                        <Select
                          value={departmentId}
                          onChange={(value) => {
                            setDepartmentId(value)
                            setPage(1)
                          }}
                          options={[{ label: 'All departments', value: 'all' }, ...departments]}
                          className="h-9 bg-background w-full"
                        />
                      </div>
                      <div className="space-y-2">
                        <label className="text-xs font-medium text-muted-foreground">Approver</label>
                        <Select
                          value={ownerId}
                          onChange={(value) => {
                            setOwnerId(value)
                            setPage(1)
                          }}
                          options={[{ label: 'All approvers', value: 'all' }, ...owners]}
                          className="h-9 bg-background w-full"
                        />
                      </div>
                      <label className="flex items-center gap-2 text-sm text-foreground cursor-pointer">
                        <Checkbox
                          size="sm"
                          checked={pendingOnly}
                          onCheckedChange={(checked) => {
                            setPendingOnly(checked)
                            setPage(1)
                          }}
                        />
                        Pending my approval only
                      </label>
                      <Button
                        variant="outline"
                        className="h-8 text-xs"
                        onClick={() => {
                          setStatus('all')
                          setDepartmentId('all')
                          setOwnerId('all')
                          setPendingOnly(false)
                          setPage(1)
                        }}
                      >
                        Clear all filters
                      </Button>
                    </PopoverContent>
                  </Popover>
                </div>
              </div>

              {actionError && <p className="px-4 py-2 text-sm font-medium text-destructive bg-destructive/5 shrink-0">{actionError}</p>}

              <div className="flex-1 overflow-auto g2g-scrollbar relative z-10 bg-card">
                <Table className="w-full text-sm">
                  <TableHeader className="bg-muted/30 border-b border-border sticky top-0 z-20">
                    <TableRow className="hover:bg-transparent">
                      <SortableHead label="Plan name" field="title" activeField={sort} direction={direction} onSort={handleSort} />
                      <TableHead className={HEAD}>Employee</TableHead>
                      {!selectedPlanId && <TableHead className={HEAD}>Role</TableHead>}
                      <SortableHead label="Status" field="status" activeField={sort} direction={direction} onSort={handleSort} />
                      {!selectedPlanId && (
                        <SortableHead label="Due date" field="due_date" activeField={sort} direction={direction} onSort={handleSort} />
                      )}
                      <SortableHead label="Progress" field="progress" activeField={sort} direction={direction} onSort={handleSort} />
                      {!selectedPlanId && <TableHead className={cn(HEAD, 'text-center')}>Approver</TableHead>}
                      <TableHead className="w-12 text-center"><span className="sr-only">Actions</span></TableHead>
                    </TableRow>
                  </TableHeader>

                  {loading ? (
                    <TableSkeleton columns={selectedPlanId ? 5 : 8} />
                  ) : (
                    <TableBody className="divide-y divide-border">
                      {plans.map((row) => (
                        <TableRow
                          key={row.id}
                          className={cn('hover:bg-muted/30 cursor-pointer', selectedPlanId === row.id && 'bg-primary/5')}
                          onClick={() => setSelectedPlanId(row.id)}
                        >
                          <TableCell className="px-4 py-4 font-medium text-foreground">
                            <button type="button" className="text-left font-medium hover:underline" onClick={() => setSelectedPlanId(row.id)}>
                              {row.title}
                            </button>
                          </TableCell>
                          <TableCell className="px-4 py-4">
                            <div className="flex items-center gap-2">
                              <Avatar initials={row.employee_initials} />
                              <span className="font-semibold text-xs whitespace-nowrap">{dash(row.employee_name)}</span>
                            </div>
                          </TableCell>
                          {!selectedPlanId && (
                            <TableCell className="px-4 py-4 text-muted-foreground text-xs max-w-[220px] truncate" title={row.jobrole ?? ''}>
                              {dash(row.jobrole)}
                            </TableCell>
                          )}
                          <TableCell className="px-4 py-4">
                            <StatusBadge variant={planStatusVariant(row.status)} label={row.status_label} />
                          </TableCell>
                          {!selectedPlanId && (
                            <TableCell className="px-4 py-4 text-muted-foreground text-xs">{dash(row.due_date_label)}</TableCell>
                          )}
                          <TableCell className="px-4 py-4">
                            <ProgressCell progress={row.progress} />
                          </TableCell>
                          {!selectedPlanId && (
                            <TableCell className="px-4 py-4 text-center">
                              <div className="mx-auto w-fit" title={row.owner_name ?? 'No approver named'}>
                                <Avatar initials={row.owner_initials} tone="secondary" />
                              </div>
                            </TableCell>
                          )}
                          <TableCell className="px-4 py-4 text-center" onClick={(e) => e.stopPropagation()}>
                            <PlanRowMenu
                              plan={row}
                              canManage={rights.managePlans}
                              onView={() => setSelectedPlanId(row.id)}
                              onEdit={() => setPlanDialog({ open: true, plan: row })}
                              onAssignLearning={() => setLearningDialog({ open: true, employeeId: row.user_id, planId: row.id })}
                              onDelete={async () => {
                                const result = await remove(row.id)
                                if (result.ok) {
                                  if (selectedPlanId === row.id) setSelectedPlanId(null)
                                  refresh()
                                }
                              }}
                            />
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  )}
                </Table>

                {!loading && error && <ErrorState title="Could not load development plans" description={error} retry={retry} className="m-4" />}

                {!loading && !error && plans.length === 0 && (
                  <EmptyState
                    icon={<ClipboardList className="w-8 h-8" />}
                    title="No development plans found"
                    description={
                      activeFilterCount > 0 || search
                        ? 'No plans match the current filters.'
                        : rights.managePlans
                          ? 'Create the first development plan for an employee.'
                          : 'A manager or HR creates the first development plan for an employee.'
                    }
                    action={
                      rights.managePlans ? (
                        <Button className="gap-2" onClick={() => setPlanDialog({ open: true, plan: null })}>
                          <Plus className="w-4 h-4" /> Create development plan
                        </Button>
                      ) : undefined
                    }
                    className="m-4 border-0"
                  />
                )}
              </div>

              {pagination && pagination.total > 0 && (
                <Pager
                  page={pagination.page}
                  lastPage={pagination.last_page}
                  total={pagination.total}
                  count={plans.length}
                  perPage={pagination.per_page}
                  onPage={setPage}
                  onPerPage={(value) => {
                    setPerPage(value)
                    setPage(1)
                  }}
                  noun="plans"
                />
              )}
            </Card>

            {/* Detail panel */}
            {selectedPlanId !== null && (
              <PlanDetailPanel
                key={selectedPlanId}
                planId={selectedPlanId}
                onClose={() => setSelectedPlanId(null)}
                onEdit={(plan) => setPlanDialog({ open: true, plan })}
                onAssignLearning={(plan) => setLearningDialog({ open: true, employeeId: plan.user_id, planId: plan.id })}
                onOpenCareerPath={(pathId) => {
                  setFocusedPathId(pathId)
                  setActiveTab(TAB_CAREER)
                  setSelectedPlanId(null)
                }}
                onChanged={refresh}
              />
            )}
          </div>

          {/* Career path explorer */}
          <CareerPathExplorerCard
            planId={selectedPlanId}
            employeeId={selectedPlan?.user_id ?? null}
            onPlanThisMove={planThisMove}
            onViewFullPath={(pathId) => {
              setFocusedPathId(pathId)
              setActiveTab(TAB_CAREER)
            }}
          />
        </div>
      )}

      {activeTab === TAB_CAREER && (
        <CareerPathsTab
          departments={departments}
          refreshKey={refreshKey}
          onChanged={refresh}
          focusedPathId={focusedPathId}
          onFocusPath={setFocusedPathId}
          onPlanThisMove={planThisMove}
        />
      )}

      {activeTab === TAB_LEARNING && (
        <LearningTab
          employees={employees}
          refreshKey={refreshKey}
          onChanged={refresh}
          onAssign={() => setLearningDialog({ open: true, employeeId: null, planId: null })}
        />
      )}

      {/* ---------- Dialogs ---------- */}

      <Dialog
        open={planDialog.open}
        onOpenChange={(open) => {
          if (!open) clearMessages()
          setPlanDialog({ open, plan: open ? planDialog.plan : null, prefill: open ? planDialog.prefill : null })
        }}
      >
        <DialogContent className="max-w-2xl p-0 gap-0 rounded-xl overflow-hidden">
          <PlanForm
            key={planDialog.plan?.id ?? (planDialog.prefill ? `move-${planDialog.prefill.employeeId}-${planDialog.prefill.title}` : 'new')}
            initial={planDialog.plan}
            prefill={planDialog.prefill}
            employees={employees}
            owners={owners}
            departments={departments}
            careerPaths={careerPaths}
            competencies={dialogCompetencies}
            saving={saving}
            onSubmit={async (payload) => {
              const result = planDialog.plan ? await update(planDialog.plan.id, payload) : await create(payload)
              if (result.ok) refresh()
              return result
            }}
            onCancel={() => setPlanDialog({ open: false, plan: null, prefill: null })}
            onSaved={() => setPlanDialog({ open: false, plan: null, prefill: null })}
          />
        </DialogContent>
      </Dialog>

      <Dialog open={pathDialogOpen} onOpenChange={setPathDialogOpen}>
        <DialogContent className="max-w-2xl p-0 gap-0 rounded-xl overflow-hidden">
          <CareerPathFormStandalone
            departments={departments}
            onDone={() => {
              setPathDialogOpen(false)
              refresh()
            }}
            onCancel={() => setPathDialogOpen(false)}
          />
        </DialogContent>
      </Dialog>

      <Dialog
        open={learningDialog.open}
        onOpenChange={(open) => setLearningDialog({ open, employeeId: open ? learningDialog.employeeId : null, planId: open ? learningDialog.planId : null })}
      >
        <DialogContent className="max-w-2xl p-0 gap-0 rounded-xl overflow-hidden">
          <AssignLearningStandalone
            employees={employees}
            presetEmployeeId={learningDialog.employeeId}
            presetPlanId={learningDialog.planId}
            onDone={() => {
              setLearningDialog({ open: false, employeeId: null, planId: null })
              refresh()
            }}
            onCancel={() => setLearningDialog({ open: false, employeeId: null, planId: null })}
          />
        </DialogContent>
      </Dialog>

    </div>
  )
}

/* ------------------------------------------------------------------ *
 * Standalone dialog wrappers
 *
 * The header's "Create career path" / "Assign learning" buttons are available
 * from every tab, so they own their own mutation hook instead of borrowing the
 * tab-scoped one (which only exists while that tab is mounted).
 * ------------------------------------------------------------------ */

function CareerPathFormStandalone({
  departments,
  onDone,
  onCancel,
}: {
  departments: { value: string; label: string }[]
  onDone: () => void
  onCancel: () => void
}) {
  const { saving, create } = useCareerPaths({}, 0)

  return (
    <CareerPathForm
      initialId={null}
      departments={departments}
      saving={saving}
      onSubmit={create}
      onCancel={onCancel}
      onSaved={onDone}
    />
  )
}

function AssignLearningStandalone({
  employees,
  presetEmployeeId,
  presetPlanId,
  onDone,
  onCancel,
}: {
  employees: EmployeeOption[]
  presetEmployeeId: number | null
  presetPlanId: number | null
  onDone: () => void
  onCancel: () => void
}) {
  const { saving, assign } = useLearningAssignments({ per_page: 1 }, 0)

  return (
    <AssignLearningForm
      employees={employees}
      presetEmployeeId={presetEmployeeId}
      presetPlanId={presetPlanId}
      saving={saving}
      onSubmit={assign}
      onCancel={onCancel}
      onSaved={onDone}
    />
  )
}
