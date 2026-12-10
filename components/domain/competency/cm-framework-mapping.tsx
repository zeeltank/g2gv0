'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import { usePathname, useRouter, useSearchParams } from 'next/navigation'
import {
  Info, Copy, Download, Upload, Plus, ChevronDown, ChevronRight,
  LayoutGrid, Users, Search, Edit2, Trash2, ListChecks, Send,
  Check, X, Folder, FileText, Map as MapIcon,
  DownloadCloud, Loader2, MoreVertical, Settings, Filter,
} from 'lucide-react'
import { Select } from '@/components/ui/select'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { StatusBadge } from '@/components/ui/status-badge'
import { useSubmitForApproval } from '@/hooks/use-competency-approvals'
import { Switch } from '@/components/ui/switch'
import { Skeleton } from '@/components/ui/skeleton'
import { ErrorState } from '@/components/ui/error-state'
import { EmptyState } from '@/components/ui/empty-state'
import {
  DropdownMenu, DropdownMenuTrigger, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator,
} from '@/components/ui/dropdown-menu'
import {
  Table, TableBody, TableCell, TableHead, TableHeader, TableRow,
} from '@/components/ui/table'
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter,
} from '@/components/ui/dialog'
import { useCompetencyStudio } from '@/hooks/use-competency-studio'
import { competencyLibraryService, competencyLibrariesService } from '@/services/competency'
import { getLaravelContext } from '@/lib/laravel-context'
import { engineScale, hiddenLevelsNote } from '@/lib/competency/proficiency-scale'
import { RoleRequirementsPanel } from './role-requirements-panel'
import { CmReconciliationView } from './cm-reconciliation-view'
import { CmEngineSettings } from './cm-engine-settings'
import { CmGroupWeights } from './cm-group-weights'
import { FrameworkAdoptDialog } from './framework-adopt-dialog'
import { useAdoptionOffered, useFrameworkAdoption } from '@/hooks/use-framework-adoption'
import { useProficiencyNames } from '@/hooks/use-proficiency-names'
import { TaskCompetenciesPanel } from './task-competencies-panel'
import { useAuth } from '@/hooks/use-auth'
import { useConfirm } from '@/components/shared/scaffolds/use-confirm'
import { useReturnFocus } from '@/hooks/use-return-focus'
import { frameworkRights } from '@/lib/competency/framework-rights'
import { deleteFrameworkQuestion, rejectMappingChangeQuestion } from '@/lib/competency/framework-ask-first-copy'
import { adoptionOfferFor } from '@/lib/competency/framework-active-only'
import { FrameworkDefaultLevels } from './framework-default-levels'
import type {
  Framework, FrameworkPayload, MatrixCompetency, ProficiencyLevel,
} from '@/services/competency'

/* ------------------------------------------------------------------ *
 * Presentation helpers
 * ------------------------------------------------------------------ */

const TABS: { id: string; label: string }[] = [
  { id: 'framework', label: 'Framework structure' },
  // Read-only since 2026-08-24 — see MATRIX_IS_READ_ONLY below.
  { id: 'matrix', label: 'Role mapping matrix (view)' },
  // Writes `jobrole_competency_map` through the existing guarded endpoint.
  // Sits beside the matrix because that is where a person looks for "what does
  // this role need" - and until now the matrix was the only thing there, and it
  // writes a different table (`s_user_skill_jobrole`, keyed by text).
  { id: 'requirements', label: 'Role requirements' },
  /*
   * WHICH COMPETENCY EACH TASK EXERCISES.
   *
   * `TaskCompetenciesPanel` and its `CmTaskCompetencies` host have existed for
   * some time and were **never routed** — no entry in content-map-m2.ts, so no
   * menu reached them. The only way to map a task was to be creating one at the
   * time, through the inline panel in create-task-modal. That is why
   * `jobrole_task_competency_map` holds 0 rows on live.
   *
   * Mounted here rather than given its own menu: a new menu row is a schema
   * change on both databases plus a rights grant per tenant, and this belongs
   * beside role requirements anyway — same question, one level down.
   */
  { id: 'task-competencies', label: 'Task competencies' },
  // The broken links between frameworks and roles, as rows you can act on.
  { id: 'reconciliation', label: 'Reconciliation' },
  { id: 'weighting', label: 'Weighting & configuration' },
  { id: 'proficiency', label: 'Proficiency scale' },
  { id: 'workflow', label: 'Workflow & review' },
]

/**
 * The tab the screen opens on, every time it is opened: the framework structure (owner, 10 Dec 2026; it used to open on the role mapping matrix).
 * A link can still name another tab with `?tab=`: the Command Center's shortcuts and the approval queue do. See `tabNamed` and the reset below.
 */
const DEFAULT_TAB = 'framework'

/** The tab a `?tab=` value names, or the default when there is none or it is not one of ours (never a blank pane). */
function tabNamed(value: string | null): string {
  return TABS.some((t) => t.id === value) ? (value as string) : DEFAULT_TAB
}

/**
 * THE ROLE MAPPING MATRIX IS A VIEW, NOT AN AUTHORING SURFACE.
 *
 * ── WHY ─────────────────────────────────────────────────────────────────────
 *
 * Two panels sat on this screen writing DIFFERENT tables for the same idea —
 * "what does this role need":
 *
 *   Role Mapping Matrix  ->  s_user_skill_jobrole    keyed by role NAME + skill NAME
 *   Role Requirements    ->  jobrole_competency_map  keyed by jobrole_id + competency.id
 *
 * The second is the one the product actually resolves against: every gap, every
 * 9-box position and every recommendation reads `jobrole_competency_map`, and
 * `CompetencyGapController` reads nothing else. Under competency-as-source-of-
 * truth the matrix is no longer the requirement surface, and leaving it writable
 * meant two sources of truth drifting apart with no way to tell which was right.
 *
 * ── WHY READ-ONLY RATHER THAN DELETED ───────────────────────────────────────
 *
 * Existing tenants hold real data in `s_user_skill_jobrole`, and this is the
 * only view that shows the whole role x competency grid at once. Keeping the
 * view costs nothing once it cannot write; deleting it would throw away both.
 *
 * Its rows are also `s_users_skills` ids (the 5,171-row flat skill library) and
 * its columns are role NAMES — `Matrix.roles` is `string[]`, because the studio
 * endpoint plucks names without ids. As a read-only view that is merely
 * inelegant. As a writer it was a second, unkeyed source of truth.
 *
 * ── REVERSING THIS ──────────────────────────────────────────────────────────
 *
 * Flip this to `false` and every write path returns. Nothing was deleted, which
 * is deliberate: this is a product decision, and product decisions get revisited.
 */
const MATRIX_IS_READ_ONLY = true

/**
 * The lifecycle the backend already accepts. The dialog used to hardcode
 * 'draft', so a framework could be created but never published.
 */
const FRAMEWORK_STATUS_OPTIONS = [
  { label: 'Draft', value: 'draft' },
  { label: 'Active (published)', value: 'active' },
  { label: 'Archived', value: 'archived' },
]

function frameworkStatusVariant(status: string) {
  if (status === 'active') return 'active'
  if (status === 'archived') return 'inactive'
  return 'pending'
}

/** Quote-aware CSV field parsing / serialisation for import & export. */
function csvEscape(value: string): string {
  if (/[",\n]/.test(value)) return `"${value.replace(/"/g, '""')}"`
  return value
}
function parseCsv(text: string): string[][] {
  const rows: string[][] = []
  let row: string[] = []
  let field = ''
  let inQuotes = false
  for (let i = 0; i < text.length; i++) {
    const c = text[i]
    if (inQuotes) {
      if (c === '"') {
        if (text[i + 1] === '"') { field += '"'; i++ } else { inQuotes = false }
      } else field += c
    } else if (c === '"') inQuotes = true
    else if (c === ',') { row.push(field); field = '' }
    else if (c === '\r') { /* skip */ }
    else if (c === '\n') { row.push(field); rows.push(row); row = []; field = '' }
    else field += c
  }
  if (field.length > 0 || row.length > 0) { row.push(field); rows.push(row) }
  return rows.filter(r => r.some(cell => cell.trim() !== ''))
}

/* ------------------------------------------------------------------ *
 * Component
 * ------------------------------------------------------------------ */

export function CmFrameworkMapping() {
  const { user } = useAuth()
  const studio = useCompetencyStudio()
  // UI-3 (owner decision 3): a write control is drawn only for the roles the server lets use it (lib/competency/framework-rights.ts). The server still refuses the rest.
  const { write } = frameworkRights(user?.role)
  // UI-3 (owner decision 6): every delete or reject asks first, with the project's one question dialog (Cancel holds the focus).
  const { confirm, confirmDialog } = useConfirm()
  // TE4 (d): a dialog opened from a button has no Radix trigger, so Escape or Cancel dropped the focus to the page. Each remembers the button that opened it and gives focus back.
  const frameworkFocus = useReturnFocus()
  const competencyFocus = useReturnFocus()
  const levelFocus = useReturnFocus()
  const adoptFocus = useReturnFocus()
  const headerMenuTrigger = useRef<HTMLButtonElement>(null)
  const cardMenuTrigger = useRef<HTMLButtonElement>(null)

  // `?tab=requirements` opens that tab, so a shortcut (the capability dashboard's "Set role requirements") lands where the work is. With no `?tab=`, or one that is not a tab of ours,
  // the screen opens on Framework structure (DEFAULT_TAB), never on a blank pane.
  const searchParams = useSearchParams()
  const requestedTab = searchParams?.get('tab') ?? null
  const router = useRouter()
  const pathname = usePathname()
  // QF16: the role a Reconciliation row sends you to; Role Requirements opens on it.
  const [requirementsRoleId, setRequirementsRoleId] = useState<number | null>(null)
  const [activeTab, setActiveTabState] = useState(() => tabNamed(requestedTab))
  // "Framework structure every time": a click on this screen's own sidebar entry goes to the bare path while the screen stays mounted, so the address LOSES its `?tab=`. Only that move
  // (a tab was named, now none is) puts the screen back on the default; opening on a bare path needs nothing, and a click on a tab (state first, address a moment later) is not that move.
  // Done while rendering, from the previous value, as React advises for state that follows a prop (no effect, so no flash of the old tab).
  const [seenRequestedTab, setSeenRequestedTab] = useState(requestedTab)
  if (seenRequestedTab !== requestedTab) {
    setSeenRequestedTab(requestedTab)
    if (requestedTab === null) setActiveTabState(DEFAULT_TAB)
  }
  // UI-3 (UX3): the tab is written back to ?tab=, so refresh and a pasted link land on the same tab. `replace`, not `push`: switching tabs adds no history entry. Nothing is written on open.
  const setActiveTab = (id: string) => {
    setActiveTabState(id)
    const next = new URLSearchParams(searchParams?.toString() ?? '')
    next.set('tab', id)
    router.replace(`${pathname ?? ''}?${next.toString()}`, { scroll: false })
  }
  // Framework ids now, not skill-category names. The Structure tab lists the
  // competency taxonomy (frameworks); it used to list s_users_skills categories.
  const [selectedFrameworkId, setSelectedFrameworkId] = useState<number | null>(null)
  const [structureSearch, setStructureSearch] = useState('')
  const [expandedFrameworkId, setExpandedFrameworkId] = useState<number | null>(null)
  const [openBundleId, setOpenBundleId] = useState<number | null>(null)
  const [requirementsDepartment, setRequirementsDepartment] = useState('')
  const [selectedCompetency, setSelectedCompetency] = useState<MatrixCompetency | null>(null)
  const [showRequired, setShowRequired] = useState(true)

  const [reviewStatus, setReviewStatus] = useState<'pending' | 'approved' | 'rejected'>('pending')
  const [showLegend, setShowLegend] = useState(true)

  // Dialog state
  const [frameworkDialog, setFrameworkDialog] = useState<{ open: boolean; editing: Framework | null }>({ open: false, editing: null })
  const [categoryDialog, setCategoryDialog] = useState(false)
  const [bulkDialog, setBulkDialog] = useState(false)
  const [bulkForm, setBulkForm] = useState<{ role: string; level: string }>({ role: '', level: '' })
  const [levelDialog, setLevelDialog] = useState<{ open: boolean; editing: ProficiencyLevel | null }>({ open: false, editing: null })
  const [levelForm, setLevelForm] = useState<{ name: string; description: string }>({ name: '', description: '' })
  const [importing, setImporting] = useState(false)
  const fileInputRef = useRef<HTMLInputElement>(null)

  const {
    loading, error, summary, structure, structureMeta, proficiency, frameworks, roles, retry, refreshStructure,
    reconciliation, reconciliationMeta, reconciliationLoading, reconciliationError, loadReconciliation,
    requirements, requirementsMeta, requirementsLoading, requirementsError, loadRequirements,
    matrix, matrixLoading, loadMatrix,
    reviews, reviewCounts, reviewsLoading, loadReviews,
    saving, actionMessage, actionError, clearMessages,
    // `clearCell` and `submitReview` are deliberately NOT destructured: their
    // callers went when the Matrix tab became a view. They remain on the hook
    // for the skill matrix and the review workflow that still use them.
    saveCell, createFramework, updateFramework,
    cloneFramework, deleteFramework, approveReview, rejectReview, bulkApproveReviews,
    updateLevel,
  } = studio

  // QF18 (owner points 6 and 19, DEC4 = A): the system rates and requires levels 1-5 only, so that is what is shown, with the organisation's own words or the five defaults
  // (Awareness ... Strategic Leadership). A stored level 6 ("Ecosystem Influence") stays in the data and is mentioned in a note, never offered. See lib/competency/proficiency-scale.ts.
  const scale = engineScale(proficiency?.levels)
  const levels: ProficiencyLevel[] = scale.levels.map(l => ({ id: l.id ?? undefined, level: l.level, label: `Level ${l.level}`, name: l.name, description: l.description }))
  const hiddenLevelsText = hiddenLevelsNote(scale)

  // Derive the effective selections during render (defaults follow the loaded
  // data) so there is no setState-in-effect. Explicit user picks win.
  const effectiveFrameworkId = selectedFrameworkId ?? structure[0]?.framework_id ?? null
  const effectiveFramework = structure.find(n => n.framework_id === effectiveFrameworkId) ?? null
  // QF19 (owner point 13): Clone used to copy `summary.active_framework` - the most recently touched PUBLISHED framework - whatever was on screen. It now copies the framework
  // the person is looking at (the one selected in Framework Structure), falling back to that published one only when nothing is selected. The server copies the framework row
  // as a new draft plus its competency targets (`s_competency_framework_items`); the competencies themselves stay where they are.
  const cloneSource = effectiveFramework
    ? { id: effectiveFramework.framework_id, name: effectiveFramework.name }
    : summary?.active_framework ? { id: summary.active_framework.id, name: summary.active_framework.name } : null
  // QF19: deleting a framework had no question. The server soft-deletes the framework row only; its competencies are not touched and there is no restore on this screen.
  const confirmDeleteFramework = async (fw: { id: number; name: string }) => {
    if (await confirm(deleteFrameworkQuestion(fw.name))) void deleteFramework(fw.id)
  }
  /*
   * The SKILL matrix's columns — the first five roles, always.
   *
   * This was `selectedRoles ?? roles.slice(0, 5)`, but nothing has set
   * `selectedRoles` since the column toggle went with the Matrix rebuild, so
   * the left-hand side was permanently null. Written out as what it is, rather
   * than left looking like a user choice that no longer exists.
   *
   * The COMPETENCY grid does not use this: it narrows by department, by id.
   */
  const effectiveRoles = roles.slice(0, 5).map(r => r.jobrole)

  /* -- Load matrix when its inputs change ----------------------------- */
  const rolesKey = JSON.stringify(effectiveRoles)
  useEffect(() => {
    const rolesList = JSON.parse(rolesKey) as string[]
    /*
     * DECOUPLED FROM THE STRUCTURE TAB.
     *
     * This used to pass `effectiveCategory` - a SKILL category - because the
     * Structure tab supplied one. Structure now lists frameworks, which are the
     * competency taxonomy and mean nothing to a skill-keyed matrix, so passing
     * it would have been a category error dressed as a filter.
     *
     * `category` is optional on the endpoint (RoleMappingController:118 falls
     * back to all approved), so the matrix loads unfiltered until it is itself
     * rebuilt on competencies.
     */
    // The header's Export reads this data (`exportMatrix` is disabled until it is here). It used to be loaded on open because the matrix was the opening tab; the opening tab is now the
    // framework structure, so it is loaded there too: Export stays usable on open, as before. Nothing else on that tab reads it.
    if ((activeTab === 'matrix' || activeTab === DEFAULT_TAB) && rolesList.length > 0) {
      loadMatrix(null, rolesList)
    }
  }, [activeTab, rolesKey, loadMatrix])

  /* -- The competency requirements grid, on demand -------------------- */
  useEffect(() => {
    if (activeTab === 'matrix') {
      loadRequirements(requirementsDepartment ? { department: requirementsDepartment } : {})
    }
  }, [activeTab, requirementsDepartment, loadRequirements])


  /* -- Load reviews when the workflow tab / status changes ------------ */
  useEffect(() => {
    if (activeTab === 'workflow') {
      loadReviews(reviewStatus)
    }
  }, [activeTab, reviewStatus, loadReviews])

  /* -- Reconciliation, on demand -------------------------------------- */
  useEffect(() => {
    if (activeTab === 'reconciliation') {
      loadReconciliation()
    }
  }, [activeTab, loadReconciliation])

  /* -- Auto-dismiss action messages ----------------------------------- */
  useEffect(() => {
    if (actionMessage || actionError) {
      const t = setTimeout(clearMessages, 4000)
      return () => clearTimeout(t)
    }
  }, [actionMessage, actionError, clearMessages])

  const filteredStructure = useMemo(() => {
    const q = structureSearch.trim().toLowerCase()
    if (!q) return structure
    // A competency match keeps its framework visible - searching for a
    // competency should show you where it lives, not hide it.
    return structure.filter(node =>
      node.name.toLowerCase().includes(q) ||
      node.competencies.some(c => c.name.toLowerCase().includes(q)),
    )
  }, [structure, structureSearch])

  const refreshMatrix = () => {
    if (effectiveRoles.length > 0) loadMatrix(null, effectiveRoles)
  }

  /* -- Cell actions ----------------------------------------------------
   *
   * REMOVED 2026-08-24: handleSetCell, handleClearCell, handleClearRow and
   * applyRoleFilter. When the Matrix tab was rebuilt on competencies it became
   * a read-only view with an "Edit in Role Requirements" action, so these four
   * lost their last caller and each was left referenced only by its own
   * declaration - the kind of rot that makes the next reader believe this
   * screen still writes cells.
   *
   * The write path they used is unchanged and still the only one: requirements
   * are authored in Role Requirements, through the guarded POST
   * /competency/role-map.
   * ------------------------------------------------------------------- */

  /* -- Bulk update levels (apply one level to a whole category/role) --- */
  const handleBulkApply = async () => {
    if (MATRIX_IS_READ_ONLY) return
    if (!bulkForm.role || !bulkForm.level || !matrix) return
    for (const comp of matrix.competencies) {
      await saveCell(bulkForm.role, comp.title, bulkForm.level)
    }
    refreshMatrix()
    setBulkDialog(false)
  }

  /* -- Framework dialog ----------------------------------------------- */
  const [fwForm, setFwForm] = useState<FrameworkPayload>({ name: '', description: '', status: 'draft', version: 'v1.0' })

  /**
   * ROLES THAT CARRY THEIR ID — a different source from `roles` above.
   *
   * `roles` comes from the studio endpoint, which does `pluck('jobrole')` and
   * returns NAMES ONLY (StudioController:204). That is fine for the matrix,
   * which is a read-only view, but a framework's link to a role has to be an id
   * or renaming the role silently unhooks it.
   *
   * So this reads `jobroles_by_department` from the libraries meta — the same
   * source RoleRequirementsPanel uses, for the same reason.
   */
  const [roleOptions, setRoleOptions] = useState<{ id: number; jobrole: string; department: string }[]>([])

  /* Departments come from the FULL role list (library meta), not from the
     requirements grid's own roles - those are capped at 40, so deriving the
     filter from them would hide the very departments you need to narrow it. */
  const departmentOptions = useMemo(
    () => Array.from(new Set(roleOptions.map(r => r.department).filter(Boolean))).sort(),
    [roleOptions],
  )

  useEffect(() => {
    const ctx = getLaravelContext(user)
    competencyLibrariesService.meta(ctx).then((res) => {
      const byDept = res?.data?.jobroles_by_department ?? {}
      const flat: { id: number; jobrole: string; department: string }[] = []
      for (const [department, list] of Object.entries(byDept)) {
        for (const r of list) flat.push({ id: r.id, jobrole: r.jobrole, department })
      }
      flat.sort((a, b) => a.department.localeCompare(b.department) || a.jobrole.localeCompare(b.jobrole))
      setRoleOptions(flat)
    }).catch(() => setRoleOptions([]))
  }, [user])

  /* -- FO9: a role adopts a framework (the dialog, and whether it is offered at all) -----------------------------------------------------
     Only HR and administrators are offered it, and only while the back end has the routes (a probe once, with a framework and a role that exist). */
  const adoption = useFrameworkAdoption()
  const levelWords = useProficiencyNames()
  const [adoptDialog, setAdoptDialog] = useState<{ open: boolean; framework: { id: number; name: string; jobrole_id: number | null } | null; roleId: number | null }>({ open: false, framework: null, roleId: null })
  const probeFramework = structure.find(n => n.jobrole_id !== null) ?? structure[0] ?? null
  const probeRoleId = probeFramework ? (probeFramework.jobrole_id ?? roleOptions[0]?.id ?? null) : null
  const adoptionOffered = useAdoptionOffered(probeFramework && probeRoleId !== null ? { frameworkId: probeFramework.framework_id, roleId: probeRoleId } : null)
  const openAdoption = (framework: { id: number; name: string; jobrole_id: number | null }, roleId: number | null, opener?: Element | null) => {
    adoptFocus.remember(opener)
    adoption.reset()
    const start = roleId ?? framework.jobrole_id
    setAdoptDialog({ open: true, framework, roleId: start })
    if (start !== null) void adoption.load(framework.id, start)
  }
  const changeAdoptionRole = (roleId: number) => {
    if (!adoptDialog.framework) return
    setAdoptDialog(prev => ({ ...prev, roleId }))
    void adoption.load(adoptDialog.framework.id, roleId)
  }
  const applyAdoption = async (competencyIds: number[]) => {
    if (!adoptDialog.framework || adoptDialog.roleId === null) return
    const ok = await adoption.apply(adoptDialog.framework.id, adoptDialog.roleId, competencyIds)
    // the lists on the Reconciliation tab changed: read them again (the tab also reads them whenever it is opened)
    if (ok) void loadReconciliation()
  }
  const { submit: submitForApproval, submitting: submittingApproval } = useSubmitForApproval()
  const [publishNote, setPublishNote] = useState<string | null>(null)

  /** Route a draft framework through the approval queue instead of self-publishing. */
  const submitFrameworkForPublish = async (framework: Framework) => {
    const result = await submitForApproval('framework', framework.id)
    setPublishNote(result.message)
    if (result.ok) retry()
  }

  /*
   * `publishNote` held the server's sentence and NOTHING RENDERED IT, so
   * submitting a framework for approval gave no confirmation at all - the
   * approval queue is asynchronous, so the screen looked unchanged and the
   * natural response is to press it again. Shown here, and dismissible.
   */
  const publishNoteBanner = publishNote ? (
    <div className="mb-3 flex items-start justify-between gap-3 rounded-md border border-primary/40 bg-primary/5 px-3 py-2 text-sm">
      <span>{publishNote}</span>
      <button
        onClick={() => setPublishNote(null)}
        className="shrink-0 text-xs font-semibold text-muted-foreground hover:text-foreground"
      >
        Dismiss
      </button>
    </div>
  ) : null

  // Seed the form at open time (no setState-in-effect).
  const openFrameworkDialog = (editing: Framework | null, opener?: Element | null) => {
    frameworkFocus.remember(opener)
    setFwForm(editing
      ? { name: editing.name, description: editing.description ?? '', status: editing.status, version: editing.version, jobrole: editing.jobrole ?? '', jobrole_id: editing.jobrole_id ?? null }
      : { name: '', description: '', status: 'draft', version: 'v1.0', jobrole: '', jobrole_id: null })
    setFrameworkDialog({ open: true, editing })
  }

  const submitFramework = async () => {
    if (!fwForm.name.trim()) return
    const res = frameworkDialog.editing
      ? await updateFramework(frameworkDialog.editing.id, fwForm)
      : await createFramework(fwForm)
    if (res.ok) setFrameworkDialog({ open: false, editing: null })
  }

  /* -- Add competency (QF4, 5 Dec 2026) --------------------------------
   * This dialog was titled "Add Category" and asked for a "Category Name" plus a "First Competency". The create endpoint saves the NAME only: `category` and
   * `status` were thrown away, so the category the user typed was lost and the competency was filed under no framework. It now asks for exactly what the server
   * saves - a name, the framework it is filed under (the active one is preselected) and an optional category (the competency's `competency_type`).
   * The name `catForm` / `categoryDialog` is kept to keep this change small. */
  const [catForm, setCatForm] = useState({ name: '', frameworkId: '', category: '' })
  const [catSaving, setCatSaving] = useState(false)
  const [catError, setCatError] = useState<string | null>(null)
  const openAddCompetency = (opener?: Element | null) => {
    competencyFocus.remember(opener)
    setCatError(null)
    setCatForm({ name: '', frameworkId: summary?.active_framework?.id ? String(summary.active_framework.id) : '', category: '' })
    setCategoryDialog(true)
  }
  const submitCategory = async () => {
    if (!catForm.name.trim()) return
    setCatSaving(true)
    setCatError(null)
    try {
      await competencyLibraryService.create(getLaravelContext(user), {
        name: catForm.name.trim(),
        ...(catForm.frameworkId ? { framework_id: Number(catForm.frameworkId) } : {}),
        ...(catForm.category.trim() ? { competency_type: catForm.category.trim() } : {}),
      })
      setCategoryDialog(false)
      setCatForm({ name: '', frameworkId: '', category: '' })
      retry()
    } catch (e) {
      setCatError(e instanceof Error ? e.message : 'Failed to add the competency.')
    } finally {
      setCatSaving(false)
    }
  }

  /* -- Proficiency scale level dialog --------------------------------- */
  // QF18: a level can be reworded, not added or removed - there are exactly five, because every rating and every requirement runs from 1 to 5. The old "Create New Scale"
  // and "Edit Scale" buttons opened an "Add Proficiency Level" dialog that would have added a sixth level nothing can rate.
  const openLevelDialog = (editing: ProficiencyLevel, opener?: Element | null) => {
    levelFocus.remember(opener)
    setLevelForm({ name: editing.name ?? '', description: editing.description ?? '' })
    setLevelDialog({ open: true, editing })
  }
  const submitLevel = async () => {
    if (!levelForm.name.trim() || !levelDialog.editing?.id) return
    const res = await updateLevel(levelDialog.editing.id, { name: levelForm.name, description: levelForm.description })
    if (res.ok) setLevelDialog({ open: false, editing: null })
  }

  /* -- Weighting ------------------------------------------------------- */
  // QF17 (owner point 18): the editor that stood here listed the SKILL categories (tenant 6: 8, all 0%) under a "competency category" title and saved numbers that nothing
  // reads - no score, gap or dashboard uses a weight, and the total was only coloured. It is replaced by a plain statement; a real per-group weighting feeding a role-fit score
  // is planned with the Competency Taxonomy (FO2 / FO8, decision DEC5). The weights endpoints and their hook functions are left alone.

  /* -- CSV export / import -------------------------------------------- */
  const exportMatrix = () => {
    if (!matrix) return
    const header = ['Competency', ...matrix.roles]
    const lines = [header.map(csvEscape).join(',')]
    for (const comp of matrix.competencies) {
      const cells = matrix.roles.map(r => {
        const cell = matrix.cells[r]?.[comp.title]
        return cell?.level != null ? String(cell.level) : ''
      })
      lines.push([comp.title, ...cells].map(csvEscape).join(','))
    }
    const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = 'role-mapping-matrix.csv'
    a.click()
    URL.revokeObjectURL(url)
  }

  const importMatrix = async (file: File) => {
    // CSV import is a write path like any other. Export stays — reading the grid
    // out is exactly what a read-only view is for.
    if (MATRIX_IS_READ_ONLY) return
    setImporting(true)
    try {
      const rows = parseCsv(await file.text())
      if (rows.length < 2) return
      const header = rows[0]
      const roleCols = header.slice(1)
      let applied = 0
      for (let r = 1; r < rows.length; r++) {
        const skill = rows[r][0]?.trim()
        if (!skill) continue
        for (let c = 0; c < roleCols.length; c++) {
          const raw = (rows[r][c + 1] ?? '').trim()
          if (raw === '' || !/^\d+$/.test(raw)) continue
          const res = await saveCell(roleCols[c].trim(), skill, raw)
          if (res.ok) applied++
        }
      }
      refreshMatrix()
      retry()
      window.alert(`Imported ${applied} mapping${applied === 1 ? '' : 's'}.`)
    } finally {
      setImporting(false)
      if (fileInputRef.current) fileInputRef.current.value = ''
    }
  }

  /*
   * REMOVED 2026-08-24: toggleRole and handleSubmitForReview.
   *
   * `toggleRole` chose which NAME-keyed role columns the old skill matrix
   * showed; the competency grid narrows by department instead, and by id.
   *
   * `handleSubmitForReview` submitted the matrix's pending edits for review -
   * a workflow that ended when the tab stopped accepting edits. It counted
   * `matrix.cells[role]` for a role NAME, which the rebuilt grid no longer
   * keys by, so it would have thrown had anything still called it.
   */

  /* ================================================================== */

  if (loading) {
    return (
      <div className="flex flex-col gap-6 p-6">
        <Skeleton className="h-16 w-full rounded-xl" />
        <div className="grid grid-cols-5 gap-4">
          {Array.from({ length: 5 }).map((_, i) => <Skeleton key={i} className="h-24 rounded-xl" />)}
        </div>
        <Skeleton className="h-96 w-full rounded-xl" />
      </div>
    )
  }

  if (error) {
    return (
      <div className="p-6">
        <ErrorState title="Couldn't load the studio" description={error} retry={retry} />
      </div>
    )
  }

  return (
    <div className="flex flex-col gap-6 p-6 min-h-max">
      {/* The approval-queue confirmation, which had nowhere to appear. */}
      {publishNoteBanner}
      {/* Action message banner */}
      {/* UI-3 (UX3 change 1): the saved notice was white on green (2.30 to 1). It is the card's own colours with a check mark; an error keeps the destructive fill with its own foreground (4.53 to 1). Both are announced. */}
      {(actionMessage || actionError) && (
        <div
          role={actionError ? 'alert' : 'status'}
          data-testid="framework-toast"
          className={`fixed top-4 right-4 z-[60] flex max-w-sm items-start gap-2 rounded-xl px-4 py-3 text-sm font-semibold shadow-lg ${actionError ? 'bg-destructive text-destructive-foreground' : 'border border-border bg-card text-foreground'}`}
        >
          {!actionError && <Check className="mt-0.5 size-4 shrink-0" aria-hidden="true" />}
          <span>{actionError || actionMessage}</span>
        </div>
      )}

      {/* Header */}
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-foreground flex items-center gap-2">
            Competency framework studio <Info className="w-5 h-5 text-muted-foreground" aria-hidden="true" />
          </h1>
          <p className="text-sm text-muted-foreground mt-1">
            Design competency frameworks, set proficiency requirements and map them to job roles.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          {write && (
            <Button
              variant="outline"
              disabled={!cloneSource || saving}
              onClick={() => cloneSource && cloneFramework(cloneSource.id)}
              title={cloneSource ? `Copy "${cloneSource.name}" and its competency targets as a new draft` : undefined}
              className="h-10 px-4 rounded-xl font-semibold border-border bg-background gap-2"
            >
              <Copy className="w-4 h-4" /> Clone framework
            </Button>
          )}
          <input
            ref={fileInputRef}
            type="file"
            accept=".csv"
            className="hidden"
            onChange={e => { const f = e.target.files?.[0]; if (f) importMatrix(f) }}
          />
          {/* Import writes the matrix; Export below only reads it, so Export stays. */}
          {!MATRIX_IS_READ_ONLY && (
            <Button
              variant="outline"
              disabled={importing}
              onClick={() => fileInputRef.current?.click()}
              className="h-10 px-4 rounded-xl font-semibold border-border bg-background gap-2"
            >
              {importing ? <Loader2 className="w-4 h-4 animate-spin" /> : <Upload className="w-4 h-4" />} Import
            </Button>
          )}
          <Button
            variant="outline"
            disabled={!matrix}
            onClick={exportMatrix}
            className="h-10 px-4 rounded-xl font-semibold border-border bg-background gap-2"
          >
            <Download className="w-4 h-4" /> Export
          </Button>
          {write && (
            <Button onClick={(e) => openFrameworkDialog(null, e.currentTarget)} className="bg-primary text-primary-foreground hover:bg-primary/90 font-semibold rounded-xl h-10 px-4 flex items-center gap-2">
              <Plus className="w-4 h-4" /> Create framework
            </Button>
          )}
          {write && (
            <DropdownMenu>
              <DropdownMenuTrigger
                ref={headerMenuTrigger}
                aria-label="More ways to create a framework"
                className="w-10 h-10 p-0 rounded-xl bg-background border border-border flex items-center justify-center hover:bg-accent hover:text-accent-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring transition-colors"
              >
                <ChevronDown className="w-4 h-4" />
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-48">
                <DropdownMenuItem onClick={() => openFrameworkDialog(null, headerMenuTrigger.current)}>New empty framework</DropdownMenuItem>
                <DropdownMenuItem
                  disabled={!cloneSource}
                  onClick={() => cloneSource && cloneFramework(cloneSource.id)}
                >
                  {cloneSource ? `Clone "${cloneSource.name.length > 22 ? `${cloneSource.name.slice(0, 22)}…` : cloneSource.name}"` : 'Clone framework'}
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          )}
        </div>
      </div>

      {/* Summary Cards */}
      <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-5 gap-4">
        {/* Active Framework */}
        <div className="bg-card border border-border rounded-xl p-4 flex flex-col gap-2 shadow-sm">
          <p className="text-xs text-muted-foreground">Latest published framework</p>
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 min-w-0">
              <div className="min-w-0">
                <p className="text-sm font-semibold text-foreground line-clamp-2 break-words">{summary?.active_framework?.name ?? 'No published framework'}</p>
                <div className="flex items-center gap-2 mt-1">
                  {summary?.active_framework && (
                    <StatusBadge variant={frameworkStatusVariant(summary.active_framework.status)} label={summary.active_framework.status === 'active' ? 'Published' : summary.active_framework.status} size="sm" />
                  )}
                  <DropdownMenu>
                    <DropdownMenuTrigger
                      ref={cardMenuTrigger}
                      aria-label="All frameworks"
                      className="rounded-sm outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      <ChevronDown className="w-3.5 h-3.5 text-muted-foreground cursor-pointer hover:text-foreground" />
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="start" className="w-72 max-h-80 overflow-auto">
                      {frameworks.length === 0 && <DropdownMenuItem disabled>No frameworks</DropdownMenuItem>}
                      {frameworks.map(fw => (
                        <div key={fw.id} className="flex items-center justify-between gap-2 px-2 py-1.5 hover:bg-muted rounded-md">
                          <span className="text-sm truncate flex-1">{fw.name}</span>
                          <StatusBadge status={fw.status} label={fw.status} size="sm" />
                          {/* Only a draft has anywhere to go: publishing is what
                              the approval queue decides. */}
                          {write && fw.status === 'draft' && (
                            <button
                              onClick={() => submitFrameworkForPublish(fw)}
                              disabled={submittingApproval}
                              title="Submit for publish"
                              aria-label={`Submit ${fw.name} for publish`}
                              className="text-muted-foreground hover:text-primary disabled:opacity-40"
                            >
                              <Send className="w-3.5 h-3.5" />
                            </button>
                          )}
                          {write && <button onClick={() => openFrameworkDialog(fw, cardMenuTrigger.current)} aria-label={`Edit ${fw.name}`} className="text-muted-foreground hover:text-primary"><Edit2 className="w-3.5 h-3.5" /></button>}
                          {write && <button onClick={() => cloneFramework(fw.id)} disabled={saving} title="Clone as a new draft" aria-label={`Clone ${fw.name}`} className="text-muted-foreground hover:text-primary disabled:opacity-40"><Copy className="w-3.5 h-3.5" /></button>}
                          {write && <button onClick={() => void confirmDeleteFramework(fw)} aria-label={`Delete ${fw.name}`} className="text-muted-foreground hover:text-destructive"><Trash2 className="w-3.5 h-3.5" /></button>}
                        </div>
                      ))}
                    </DropdownMenuContent>
                  </DropdownMenu>
                </div>
              </div>
            </div>
          </div>
        </div>

        <StatCard label="Total competencies" value={summary?.total_competencies ?? 0} />
        <div className="bg-card border border-border rounded-xl p-4 flex flex-col justify-between shadow-sm">
          <p className="text-xs text-muted-foreground">Job roles mapped</p>
          <div className="flex items-center justify-between mt-2">
            <p className="text-2xl font-semibold tabular-nums text-foreground">{summary?.roles_mapped ?? 0} <span className="text-sm font-medium text-muted-foreground">/ {summary?.total_roles ?? 0}</span></p>
          </div>
        </div>
        <div className="bg-card border border-border rounded-xl p-4 flex flex-col justify-between shadow-sm">
          <p className="text-xs text-muted-foreground">Mapping coverage</p>
          <div className="mt-2">
            <p className="text-2xl font-semibold tabular-nums text-foreground">{summary?.coverage_percent ?? 0}%</p>
            <div className="w-full h-1.5 bg-muted rounded-full mt-2 overflow-hidden">
              <div className="h-full bg-primary rounded-full" style={{ width: `${summary?.coverage_percent ?? 0}%` }} />
            </div>
          </div>
        </div>
        <div className="bg-card border border-border rounded-xl p-4 flex flex-col justify-between shadow-sm">
          <p className="text-xs text-muted-foreground">Last updated</p>
          <div className="flex items-center justify-between mt-2">
            <p className="text-lg font-semibold text-foreground">{summary?.last_published ?? '—'}</p>
          </div>
        </div>
      </div>

      {/* Tabs */}
      {/* UI-3 (UX3 change 7): a real tab list (role, selected state, arrow keys), wrapping to a second row instead of hiding the eighth tab behind a sideways scroll. */}
      <div role="tablist" aria-label="Competency framework sections" className="flex flex-wrap items-center gap-x-6 gap-y-1 border-b border-border px-2">
        {TABS.map((tab, index) => {
          const isActive = tab.id === activeTab
          return (
            <button
              key={tab.id}
              id={`framework-tab-${tab.id}`}
              type="button"
              role="tab"
              aria-selected={isActive}
              tabIndex={isActive ? 0 : -1}
              onClick={() => setActiveTab(tab.id)}
              onKeyDown={(event) => {
                const move = event.key === 'ArrowRight' ? index + 1 : event.key === 'ArrowLeft' ? index - 1 : event.key === 'Home' ? 0 : event.key === 'End' ? TABS.length - 1 : null
                if (move === null) return
                event.preventDefault()
                const target = TABS[(move + TABS.length) % TABS.length]
                setActiveTab(target.id)
                document.getElementById(`framework-tab-${target.id}`)?.focus()
              }}
              className={`pb-3 text-sm font-semibold transition-colors relative whitespace-nowrap rounded-sm outline-none focus-visible:ring-2 focus-visible:ring-ring ${isActive ? 'text-foreground' : 'text-muted-foreground hover:text-foreground'}`}
            >
              {tab.label}
              {isActive && <div className="absolute bottom-0 left-0 w-full h-0.5 bg-primary rounded-t-full" />}
            </button>
          )
        })}
      </div>

      {/* ---- Framework Structure ---- */}
      {activeTab === 'framework' && (
        <div className="flex-1 flex flex-col lg:flex-row gap-6 min-h-0">
          <div className="lg:w-96 shrink-0 flex flex-col gap-4 bg-card border border-border rounded-xl p-4 shadow-sm">
            <h2 className="text-base font-semibold text-foreground">Framework structure</h2>
            <div className="relative">
              <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
              <Input placeholder="Search frameworks or competencies…" value={structureSearch} onChange={e => setStructureSearch(e.target.value)} className="h-9 pl-8 bg-background border-border" />
            </div>
            <div className="flex-1 overflow-y-auto g2g-scrollbar pr-2 flex flex-col gap-1 max-h-[420px]">
              {filteredStructure.length === 0 && <p className="text-sm text-muted-foreground p-2">No frameworks found.</p>}
              {filteredStructure.map(node => {
                const isOpen = expandedFrameworkId === node.framework_id
                const isSelected = effectiveFrameworkId === node.framework_id
                return (
                  <div key={node.framework_id} className="flex flex-col gap-1">
                    <div
                      role="button"
                      tabIndex={0}
                      aria-expanded={isOpen}
                      aria-pressed={isSelected}
                      onClick={() => { setSelectedFrameworkId(node.framework_id); setExpandedFrameworkId(isOpen ? null : node.framework_id) }}
                      onKeyDown={(event) => {
                        if (event.key !== 'Enter' && event.key !== ' ') return
                        event.preventDefault()
                        setSelectedFrameworkId(node.framework_id)
                        setExpandedFrameworkId(isOpen ? null : node.framework_id)
                      }}
                      className={`flex items-center justify-between p-2 rounded-lg cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-ring ${isSelected ? 'bg-primary/10 text-foreground' : 'hover:bg-muted text-muted-foreground hover:text-foreground'}`}
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        {isOpen ? <ChevronDown className="w-4 h-4 shrink-0" /> : <ChevronRight className="w-4 h-4 shrink-0" />}
                        <span className="text-sm font-semibold truncate">{node.index}. {node.name}</span>
                      </div>
                      <span className={`text-xs font-semibold px-2 py-0.5 rounded-md ${isSelected ? 'bg-background text-foreground' : 'bg-muted-foreground/10'}`}>{node.count}</span>
                    </div>
                    {isOpen && node.competencies.length > 0 && (
                      <div className="flex flex-col pl-6 border-l border-border ml-3 gap-1 py-1">
                        {node.competencies.map(c => (
                          <div key={c.competency_id} className="flex items-center justify-between p-2 rounded-lg hover:bg-muted text-muted-foreground hover:text-foreground">
                            <div className="flex items-center gap-2 min-w-0">
                              <Folder className="w-3.5 h-3.5 shrink-0" />
                              <span className="text-sm font-medium truncate">{c.name}</span>
                            </div>
                            <span className="text-xs font-medium">{c.items.length}</span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )
              })}
            </div>
            {/* Frameworks ARE the competency taxonomy, so this creates one. It
                used to create a skill category, which is a large part of why
                this screen felt like a different product from the library. */}
            {write && (
              <Button onClick={(e) => openFrameworkDialog(null, e.currentTarget)} variant="outline" className="w-full border-dashed border-2 border-primary/20 text-primary bg-primary/5 hover:bg-primary/10 gap-2 h-10 rounded-xl">
                <Plus className="w-4 h-4" /> Add framework
              </Button>
            )}
          </div>
          <div className="flex-1 bg-card border border-border rounded-xl p-6 overflow-y-auto g2g-scrollbar">
            {/* WHAT THE TREE DOES NOT CONTAIN, said out loud. Both are broken
                links; a structure view that omitted them would show a tidy tree
                while most of the library sat outside it. */}
            {(structureMeta?.unfiled_count ?? 0) > 0 && (
              <div className="mb-4 flex items-start gap-2.5 rounded-xl border border-border bg-muted/40 px-3 py-2.5">
                <Info className="w-4 h-4 mt-0.5 shrink-0 text-foreground" aria-hidden="true" />
                <p className="text-xs leading-relaxed text-muted-foreground">
                  <span className="font-semibold text-foreground">{structureMeta?.unfiled_count} competencies are filed under no framework</span>{' '}
                  and so appear nowhere in this tree. Open each in the Competency Library and pick its framework.
                </p>
              </div>
            )}
            {(structureMeta?.orphan_targets ?? 0) > 0 && (
              <div className="mb-4 flex items-start gap-2.5 rounded-xl border border-destructive/40 bg-destructive/5 px-3 py-2.5">
                <Info className="w-4 h-4 mt-0.5 shrink-0 text-destructive" aria-hidden="true" />
                <p className="text-xs leading-relaxed text-muted-foreground">
                  <span className="font-semibold text-foreground">{structureMeta?.orphan_targets} target levels point at a framework their competency does not claim.</span>{' '}
                  They are reported rather than applied &mdash; the competency&rsquo;s own framework is what counts.
                </p>
              </div>
            )}

            {effectiveFramework ? (
              <div>
                <div className="flex items-center gap-2 flex-wrap">
                  <h3 className="text-lg font-semibold text-foreground">{effectiveFramework.name}</h3>
                  <StatusBadge variant={effectiveFramework.status === 'active' ? 'success' : 'processing'} label={effectiveFramework.status} size="sm" />
                  {effectiveFramework.version && <span className="text-xs font-medium text-muted-foreground">{effectiveFramework.version}</span>}
                </div>
                <p className="text-sm text-muted-foreground mt-1">
                  {effectiveFramework.count} {effectiveFramework.count === 1 ? 'competency' : 'competencies'}, each bundling KASBA atoms.
                </p>

                <div className="flex flex-col gap-3 mt-6">
                  {effectiveFramework.competencies.length === 0 && (
                    <p className="text-sm text-muted-foreground">No competencies filed under this framework yet.</p>
                  )}
                  {effectiveFramework.competencies.map(c => {
                    const open = openBundleId === c.competency_id
                    return (
                      <div key={c.competency_id} className="rounded-xl border border-border bg-background">
                        <div
                          role="button"
                          tabIndex={0}
                          aria-expanded={open}
                          onClick={() => setOpenBundleId(open ? null : c.competency_id)}
                          onKeyDown={(event) => {
                            if (event.key !== 'Enter' && event.key !== ' ') return
                            event.preventDefault()
                            setOpenBundleId(open ? null : c.competency_id)
                          }}
                          className="flex items-center justify-between gap-3 p-3 cursor-pointer rounded-xl outline-none focus-visible:ring-2 focus-visible:ring-ring"
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            {open ? <ChevronDown className="w-4 h-4 shrink-0 text-muted-foreground" /> : <ChevronRight className="w-4 h-4 shrink-0 text-muted-foreground" />}
                            <span className="text-sm font-semibold text-foreground truncate">{c.name}</span>
                            {c.code && <span className="text-xs text-muted-foreground shrink-0">{c.code}</span>}
                          </div>
                          <div className="flex items-center gap-2 shrink-0">
                            {/* The framework DEFAULT. A role may override it. */}
                            <StatusBadge
                              variant={c.framework_target ? 'processing' : 'default'}
                              label={c.framework_target ? `Target L${c.framework_target}` : 'No target set'}
                              size="sm"
                            />
                            <span className="text-xs font-medium text-muted-foreground">{c.items.length} KASBA</span>
                          </div>
                        </div>
                        {open && (
                          <div className="border-t border-border px-3 py-2 flex flex-col gap-1.5">
                            {c.items.length === 0 && (
                              <p className="text-xs text-muted-foreground py-1">Nothing bundled yet &mdash; this competency cannot be measured until it has KASBA items.</p>
                            )}
                            {c.items.map((it, i) => (
                              <div key={`${c.competency_id}-${i}`} className="flex items-center justify-between gap-3 py-1">
                                <div className="flex items-center gap-2 min-w-0">
                                  <span className="text-xs font-semibold capitalize text-muted-foreground w-20 shrink-0">{it.kasba_type}</span>
                                  {/* An id that resolves to nothing is a real
                                      condition, not an empty cell to hide. */}
                                  <span className={`text-sm truncate ${it.title_missing ? 'italic text-destructive' : 'text-foreground'}`}>
                                    {it.title_missing ? 'Library item missing' : it.title}
                                  </span>
                                </div>
                                <span className="text-xs font-medium text-muted-foreground shrink-0" title="Weight in the proficiency roll-up">w{it.weight}</span>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    )
                  })}
                </div>

                {/* P1 (AD request R2): the default level of each member, saved through the framework's items route. `refreshStructure` reads the tree again without a skeleton, so the panel's own "Saved" line stays. */}
                <FrameworkDefaultLevels frameworkId={effectiveFramework.framework_id} members={effectiveFramework.competencies} onSaved={() => { void refreshStructure() }} />

                <div className="mt-6 flex flex-wrap items-center gap-3">
                  <Button onClick={() => setActiveTab('requirements')} className="gap-2"><MapIcon className="w-4 h-4" /> Set role requirements</Button>
                  {/* FO9 + P1: a role adopts this framework - its members are added to the role's requirements at the framework's default levels. HR and administrators only, and only an ACTIVE framework: beside any other the reason is said instead. */}
                  {adoptionOffered && adoptionOfferFor(effectiveFramework.status).offered && (
                    <Button
                      variant="outline"
                      className="gap-2"
                      data-testid="use-for-a-role"
                      onClick={(e) => openAdoption({ id: effectiveFramework.framework_id, name: effectiveFramework.name, jobrole_id: effectiveFramework.jobrole_id }, null, e.currentTarget)}
                    >
                      <Users className="w-4 h-4" /> Use for a role
                    </Button>
                  )}
                  {adoptionOffered && !adoptionOfferFor(effectiveFramework.status).offered && (
                    <p className="text-xs text-muted-foreground" data-testid="use-for-a-role-why">{adoptionOfferFor(effectiveFramework.status).reason}</p>
                  )}
                </div>
              </div>
            ) : (
              <EmptyState icon={<FileText className="w-10 h-10" />} title="Select a framework" description="Choose a framework on the left to see its competencies and their KASBA bundles." />
            )}
          </div>
        </div>
      )}

      {/* ---- Role Requirements — writes jobrole_competency_map ---- */}
      {activeTab === 'requirements' && (
        <div className="w-full flex-1 bg-card border border-border rounded-xl shadow-sm p-4">
          <RoleRequirementsPanel key={requirementsRoleId ?? 'none'} initialRoleId={requirementsRoleId} />
        </div>
      )}

      {/* ---- Role Mapping Matrix ---- */}
      {/* ---- Role Mapping Matrix — COMPETENCIES x JOB ROLES ----
           Rows are the `competency` table, columns are job roles BY ID and
           scoped to a department. It used to be s_users_skills x role NAMES,
           which is why this tab never showed a competency and why its columns
           neither filtered by department nor survived a rename. */}
      {activeTab === 'matrix' && (
        <div className="w-full flex-1 flex flex-col bg-card border border-border rounded-xl shadow-sm overflow-hidden">
          <div className="p-4 border-b border-border flex items-center justify-between gap-3 flex-wrap bg-card">
            <div className="flex items-center gap-2">
              <span className="text-sm text-muted-foreground font-medium">Department:</span>
              <div className="w-56">
                <Select
                  value={requirementsDepartment}
                  onChange={setRequirementsDepartment}
                  options={[{ label: 'All departments', value: '' }, ...departmentOptions.map(d => ({ label: d, value: d }))]}
                  placeholder="All departments"
                  className="h-9 bg-background"
                  aria-label="Filter roles by department"
                />
              </div>
            </div>
            <div className="flex items-center gap-3">
              <span className="text-xs text-muted-foreground">
                {requirementsMeta ? `${requirementsMeta.competencies} competencies × ${requirementsMeta.roles_shown} roles` : ''}
              </span>
              <Button variant="outline" disabled={requirementsLoading} onClick={() => loadRequirements(requirementsDepartment ? { department: requirementsDepartment } : {})} className="gap-2">
                {requirementsLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Filter className="w-4 h-4" />} Refresh
              </Button>
            </div>
          </div>

          {/* COLUMNS WERE DROPPED — say so. A grid that silently truncates reads
              as "these roles have no requirements", which is the most dangerous
              thing a requirements screen can claim. */}
          {requirementsMeta?.roles_truncated && (
            <div className="px-4 py-2.5 border-b border-border bg-muted/40 flex items-start gap-2.5">
              <Info className="w-4 h-4 mt-0.5 shrink-0 text-foreground" aria-hidden="true" />
              <p className="text-xs text-muted-foreground leading-relaxed">
                Showing <span className="font-semibold text-foreground">{requirementsMeta.roles_shown} of {requirementsMeta.role_total}</span> roles.
                The rest are not displayed — pick a department above to narrow the grid rather than assuming those roles have no requirements.
              </p>
            </div>
          )}

          <div className="flex-1 overflow-auto g2g-scrollbar">
            {requirementsLoading ? (
              <div className="space-y-3 p-6">
                {[0, 1, 2, 3, 4].map(i => <Skeleton key={i} className="h-10 w-full rounded-xl" />)}
              </div>
            ) : requirementsError ? (
              <ErrorState title="Couldn't load the requirements grid" description={requirementsError} retry={() => loadRequirements()} className="m-6" />
            ) : !requirements || requirements.competencies.length === 0 ? (
              <EmptyState
                icon={<LayoutGrid className="w-10 h-10" />}
                title="No competencies yet"
                description="Create competencies in the Competency Library and file them under a framework, then set what each role needs here."
                className="m-6"
              />
            ) : (
              <Table>
                <TableHeader>
                  <TableRow className="border-border hover:bg-transparent">
                    <TableHead className="px-4 py-3 sticky left-0 bg-card z-10 min-w-[240px] normal-case">Competency</TableHead>
                    {requirements.roles.map(role => (
                      <TableHead key={role.id} className="px-3 py-3 text-center min-w-[110px]">
                        <span className="text-xs font-semibold text-foreground block truncate max-w-[110px]" title={role.jobrole}>{role.jobrole}</span>
                        {role.department && <span className="text-xs text-muted-foreground block truncate max-w-[110px]">{role.department}</span>}
                      </TableHead>
                    ))}
                  </TableRow>
                </TableHeader>
                <TableBody className="divide-y divide-border">
                  {requirements.competencies.map(comp => (
                    <TableRow key={comp.id} className="hover:bg-muted/30">
                      <TableCell className="px-4 py-3 sticky left-0 bg-card z-10">
                        <span className="font-medium text-foreground block truncate max-w-[240px]" title={comp.name}>{comp.name}</span>
                        {comp.framework_name && (
                          <span className="text-xs text-muted-foreground block truncate max-w-[240px]">{comp.framework_name}</span>
                        )}
                      </TableCell>
                      {requirements.roles.map(role => {
                        const cell = requirements.cells?.[String(role.id)]?.[String(comp.id)]
                        return (
                          <TableCell key={`${role.id}-${comp.id}`} className="px-3 py-3">
                            <div className="flex items-center justify-center">
                              {!cell ? (
                                <span className="text-muted-foreground text-sm">—</span>
                              ) : (
                                /* SOURCE IS VISIBLE. A level inherited from the
                                   framework must not look like one somebody
                                   chose for this role - outlined vs solid. */
                                <span
                                  title={cell.source === 'framework'
                                    ? 'Inherited from this role\u2019s framework — not set for the role itself'
                                    : `Set for this role${cell.is_mandatory ? ' · mandatory' : ''}`}
                                  className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-sm font-semibold ${
                                    cell.source === 'role'
                                      ? 'bg-primary/10 text-foreground border border-primary/20'
                                      : 'border border-dashed border-border text-muted-foreground'
                                  }`}
                                >
                                  L{cell.level}
                                  {cell.is_mandatory && <span className="text-xs font-semibold" title="Mandatory">*</span>}
                                </span>
                              )}
                            </div>
                          </TableCell>
                        )
                      })}
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </div>

          <div className="p-4 border-t border-border bg-card flex items-center justify-between gap-4 flex-wrap">
            <div className="flex items-center gap-4 flex-wrap text-xs text-muted-foreground">
              <span className="flex items-center gap-1.5">
                <span className="inline-block w-6 h-4 rounded bg-primary/10 border border-primary/20" /> set for the role
              </span>
              <span className="flex items-center gap-1.5">
                <span className="inline-block w-6 h-4 rounded border border-dashed border-border" /> inherited from its framework
              </span>
              <span>* mandatory</span>
            </div>
            {/* ONE WRITER. Requirements are authored in Role Requirements, which
                writes jobrole_competency_map through the guarded endpoint. This
                grid reads the same table - it is the wide view, not a second
                way to change it. */}
            <Button variant="outline" onClick={() => setActiveTab('requirements')} className="gap-2">
              <ListChecks className="w-4 h-4" /> {write ? 'Edit in role requirements' : 'Open role requirements'}
            </Button>
          </div>
        </div>
      )}

      {/* ---- Task Competencies — which competency each task exercises ----
           Prop-less and self-contained, so it mounts here unchanged. The map
           carries NO level by design: the task says which competencies it
           exercises, the ROLE says at what level. A level here would be a third
           place a target could disagree. */}
      {activeTab === 'task-competencies' && (
        <div className="w-full flex-1 bg-card border border-border rounded-xl shadow-sm p-4 overflow-y-auto g2g-scrollbar">
          <TaskCompetenciesPanel />
        </div>
      )}

      {/* ---- Reconciliation — the framework/role broken links, as ROWS ----
           A count tells you something is wrong; a list tells you what to fix. The view is its own component (cm-reconciliation-view.tsx, QF16) so it can be tested
           with data the real tenants do not have. */}
      {activeTab === 'reconciliation' && (
        <div className="w-full flex-1 bg-card border border-border rounded-xl shadow-sm p-4 overflow-y-auto g2g-scrollbar">
          <CmReconciliationView
            loading={reconciliationLoading}
            error={reconciliationError}
            onRetry={loadReconciliation}
            data={reconciliation}
            meta={reconciliationMeta}
            onOpenRoleRequirements={(roleId) => { setRequirementsRoleId(roleId); setActiveTab('requirements') }}
            onOpenCompetencyLibrary={() => router.push('/module/capability-intelligence/competency-library')}
            onAdoptFramework={adoptionOffered ? (frameworkId, frameworkName, roleId) => openAdoption({ id: frameworkId, name: frameworkName, jobrole_id: roleId }, roleId) : undefined}
          />
        </div>
      )}

      {activeTab === 'weighting' && (
        <div className="flex-1 flex flex-col lg:flex-row gap-6 min-h-0">
          <div className="lg:w-96 shrink-0 flex flex-col gap-4">
            {/* Mapping summary donut */}
            <div className="bg-card border border-border rounded-xl p-5 shadow-sm">
              <h3 className="text-sm font-semibold text-foreground mb-4">Mapping summary</h3>
              <div className="flex items-center gap-4">
                <DonutRing
                  total={summary?.mapping_summary.total_roles ?? 0}
                  segments={[
                    { pct: summary?.mapping_summary.fully_pct ?? 0, cls: 'stroke-primary' },
                    { pct: summary?.mapping_summary.partial_pct ?? 0, cls: 'stroke-warning' },
                    { pct: summary?.mapping_summary.not_pct ?? 0, cls: 'stroke-destructive' },
                  ]}
                />
                <div className="flex flex-col gap-2">
                  <LegendRow color="bg-primary" label="Fully mapped" count={summary?.mapping_summary.fully_mapped ?? 0} pct={summary?.mapping_summary.fully_pct ?? 0} />
                  <LegendRow color="bg-warning" label="Partially mapped" count={summary?.mapping_summary.partially_mapped ?? 0} pct={summary?.mapping_summary.partial_pct ?? 0} />
                  <LegendRow color="bg-destructive" label="Not mapped" count={summary?.mapping_summary.not_mapped ?? 0} pct={summary?.mapping_summary.not_pct ?? 0} />
                </div>
              </div>
            </div>
            {/* Quick actions */}
            <div className="bg-card border border-border rounded-xl p-5 shadow-sm">
              <h3 className="text-sm font-semibold text-foreground mb-4">Quick actions</h3>
              <div className="flex flex-col gap-2">
                {write && <Button variant="ghost" onClick={(e) => openAddCompetency(e.currentTarget)} className="justify-start gap-3 p-2 text-sm font-medium text-foreground"><Plus className="w-4 h-4 text-primary" /> Add competency</Button>}
                {/* Points at Role Requirements, not the Matrix: that is the tab
                    that writes `jobrole_competency_map`, which is what a gap or a
                    9-box position is actually calculated from. */}
                <Button variant="ghost" onClick={() => setActiveTab(MATRIX_IS_READ_ONLY ? 'requirements' : 'matrix')} className="justify-start gap-3 p-2 text-sm font-medium text-foreground"><MapIcon className="w-4 h-4 text-primary" /> Map to role</Button>
                {!MATRIX_IS_READ_ONLY && (
                  <Button variant="ghost" onClick={() => { setActiveTab('matrix'); setBulkForm({ role: effectiveRoles[0] ?? '', level: '' }); setBulkDialog(true) }} className="justify-start gap-3 p-2 text-sm font-medium text-foreground"><Copy className="w-4 h-4 text-primary" /> Bulk Update Levels</Button>
                )}
                <Button variant="ghost" disabled={!matrix} onClick={exportMatrix} className="justify-start gap-3 p-2 text-sm font-medium text-foreground"><DownloadCloud className="w-4 h-4 text-primary" /> Download mapping template</Button>
              </div>
            </div>
          </div>
          <div className="flex-1 min-w-0 flex flex-col gap-4">
          {/* FO8: the weight of each competency group and the role-fit switch. The QF17 card stays as the fallback while the back end cannot answer (an older deploy, no competency taxonomy yet). */}
          <CmGroupWeights
            fallback={
              <>
                {/* Weighting: not active yet (QF17) */}
                <div className="bg-card border border-border rounded-xl shadow-sm p-6" data-testid="weighting-not-active">
                  <div className="flex items-center gap-3 mb-3">
                    <h2 className="text-lg font-semibold text-foreground">Weighting</h2>
                    <StatusBadge status="inactive" label="Not active yet" />
                  </div>
                  <p className="text-sm text-foreground">Nothing in the system reads a weight today, so there is nothing to set here.</p>
                  <p className="text-sm text-muted-foreground mt-2">
                    A gap compares each requirement with the level measured for it, on its own. A weight per group of competencies, feeding an overall role-fit score, is planned
                    together with the competency taxonomy. The list that used to stand here showed skill categories, not competency categories, and saving it changed nothing.
                  </p>
                </div>
              </>
            }
          />
          {/* FO1d: the three capability-engine switches, beside the weighting configuration (GAP31). Hidden when the back end cannot answer. */}
          <CmEngineSettings />
          </div>
        </div>
      )}

      {/* ---- Proficiency Scale ---- */}
      {activeTab === 'proficiency' && (
        <div className="flex-1 flex flex-col lg:flex-row gap-6 min-h-0">
          <div className="lg:w-80 shrink-0 bg-card border border-border rounded-xl p-4 shadow-sm">
            <div className="flex items-center justify-between mb-3">
              <h2 className="text-base font-semibold text-foreground">Proficiency scale</h2>
            </div>
            <div className="p-3 border border-primary text-foreground bg-primary/10 rounded-xl">
              <div className="flex justify-between items-start mb-1">
                <span className="font-semibold text-sm">Your organisation</span>
              </div>
              <p className="text-xs text-muted-foreground">{levels.length} levels, used by every rating and requirement</p>
            </div>
          </div>
          <div className="flex-1 bg-card border border-border rounded-xl shadow-sm overflow-hidden">
            <div className="p-6 border-b border-border flex items-center justify-between gap-3">
              <div>
                <h2 className="text-xl font-semibold text-foreground">Proficiency scale</h2>
                <p className="text-sm text-muted-foreground mt-1">The five levels every rating and every requirement uses. Use the pencil to reword a level.</p>
                {hiddenLevelsText && <p className="text-xs text-muted-foreground mt-1" data-testid="hidden-levels-note">{hiddenLevelsText}</p>}
              </div>
            </div>
            <div className="p-6 flex flex-col gap-4">
              {levels.map(lvl => (
                <div key={lvl.level} className="flex gap-6 p-4 rounded-xl border border-border bg-background group">
                  <div className="flex flex-col items-center gap-2 shrink-0 w-24">
                    <div className="size-12 rounded-full border border-border bg-background text-foreground flex items-center justify-center font-semibold text-xl">{lvl.level}</div>
                    <span className="font-semibold text-sm text-foreground text-center">{lvl.name ?? lvl.label}</span>
                  </div>
                  <div className="flex-1 border-l border-border pl-6 flex flex-col justify-center">
                    <p className="text-sm text-muted-foreground leading-relaxed">{lvl.description || 'No description.'}</p>
                  </div>
                  {lvl.id && write && (
                    <div className="flex flex-col gap-2 shrink-0">
                      <button onClick={(e) => openLevelDialog(lvl, e.currentTarget)} className="w-8 h-8 rounded-md flex items-center justify-center hover:bg-muted text-muted-foreground hover:text-primary" title="Reword this level" aria-label={`Reword level ${lvl.level}`}><Edit2 className="w-4 h-4" /></button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* ---- Workflow & Review ---- */}
      {activeTab === 'workflow' && (
        <div className="flex-1 flex flex-col bg-card border border-border rounded-xl shadow-sm overflow-hidden">
          <div className="p-4 border-b border-border flex items-center justify-between gap-3 flex-wrap bg-card">
            <div className="flex items-center gap-4 flex-wrap">
              <h2 className="text-lg font-semibold text-foreground">Review &amp; approvals</h2>
              <div className="flex bg-muted p-1 rounded-lg">
                {(['pending', 'approved', 'rejected'] as const).map(s => (
                  <button
                    key={s}
                    onClick={() => setReviewStatus(s)}
                    className={`px-4 py-1.5 text-sm font-semibold rounded-md capitalize ${reviewStatus === s ? 'bg-background shadow-sm text-foreground' : 'text-muted-foreground'}`}
                  >
                    {s} ({reviewCounts[s]})
                  </button>
                ))}
              </div>
            </div>
            {write && (
              <Button variant="outline" disabled={saving || reviewCounts.pending === 0} onClick={async () => { const r = await bulkApproveReviews(); if (r.ok) loadReviews(reviewStatus) }} className="gap-2">
                <ListChecks className="w-4 h-4" /> Bulk approve
              </Button>
            )}
          </div>
          <div className="flex-1 overflow-auto g2g-scrollbar p-6 min-h-[300px]">
            {reviewsLoading ? (
              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">{Array.from({ length: 3 }).map((_, i) => <Skeleton key={i} className="h-48 rounded-xl" />)}</div>
            ) : reviews.length === 0 ? (
              <EmptyState icon={<ListChecks className="w-10 h-10" />} title={`No ${reviewStatus} reviews`} description="Mapping changes submitted for review will appear here." />
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
                {reviews.map(item => (
                  <div key={item.id} className="bg-background border border-border rounded-xl p-5 shadow-sm flex flex-col">
                    <div className="flex justify-between items-start mb-4 gap-2">
                      <div className="min-w-0">
                        <h3 className="font-semibold text-foreground text-base truncate">{item.jobrole}</h3>
                        <p className="text-xs text-muted-foreground truncate">{item.department || '—'}</p>
                      </div>
                      <StatusBadge status={item.status} size="sm" />
                    </div>
                    {item.approval?.pending && (
                      <p className="mb-2 text-xs text-muted-foreground">
                        Awaiting {item.approval.step_name || item.approval.approver_role || 'approval'}
                        {item.approval.of ? ` (step ${item.approval.step} of ${item.approval.of})` : ''}
                      </p>
                    )}
                    <div className="bg-muted/50 rounded-lg p-3 mb-4 flex-1 space-y-2">
                      <RowKV k="Mapped by" v={item.submitted_by_name || 'System'} />
                      <RowKV k="Submitted" v={item.submitted_at || '—'} />
                      <div className="flex justify-between items-center text-sm">
                        <span className="text-muted-foreground">Modifications</span>
                        <span className="font-semibold text-foreground">{item.changes_count} competencies</span>
                      </div>
                      {item.note && <p className="text-xs text-muted-foreground italic pt-1">“{item.note}”</p>}
                    </div>
                    {write && item.status === 'pending' && (
                      <div className="flex gap-2">
                        <Button variant="outline" disabled={saving} onClick={async () => { const r = await approveReview(item.id); if (r.ok) loadReviews(reviewStatus) }} className="flex-1">
                          <Check className="w-4 h-4 mr-2" /> Approve
                        </Button>
                        <Button variant="outline" disabled={saving} onClick={async () => { if (!(await confirm(rejectMappingChangeQuestion(item.jobrole)))) return; const r = await rejectReview(item.id); if (r.ok) loadReviews(reviewStatus) }} className="flex-1 border-destructive/40">
                          <X className="w-4 h-4 mr-2" /> Reject
                        </Button>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* FO9: a role adopts a framework. Nothing is written until the dialog's last button. */}
      <FrameworkAdoptDialog
        open={adoptDialog.open}
        onOpenChange={open => { setAdoptDialog(prev => ({ ...prev, open })); if (!open) adoption.reset() }}
        framework={adoptDialog.framework}
        roles={roleOptions}
        roleId={adoptDialog.roleId}
        onRoleChange={changeAdoptionRole}
        loading={adoption.loading}
        preview={adoption.preview}
        error={adoption.error}
        applying={adoption.applying}
        applyError={adoption.applyError}
        result={adoption.result}
        levelName={(level) => levelWords[level] ?? `Level ${level}`}
        onApply={ids => { void applyAdoption(ids) }}
        onOpenRoleRequirements={roleId => { setAdoptDialog(prev => ({ ...prev, open: false })); adoption.reset(); setRequirementsRoleId(roleId); setActiveTab('requirements') }}
        onStartOver={() => { adoption.reset(); setAdoptDialog(prev => ({ ...prev, roleId: null })) }}
        onCloseAutoFocus={adoptFocus.onCloseAutoFocus}
      />

      {/* Create / Edit Framework Dialog */}
      <Dialog open={frameworkDialog.open} onOpenChange={open => setFrameworkDialog(prev => ({ ...prev, open }))}>
        <DialogContent className="sm:max-w-[500px] p-0 overflow-hidden" onCloseAutoFocus={frameworkFocus.onCloseAutoFocus}>
          <DialogHeader className="p-6 pb-4 border-b border-border m-0">
            <DialogTitle className="text-xl font-semibold text-foreground">{frameworkDialog.editing ? 'Edit framework' : 'Create framework'}</DialogTitle>
          </DialogHeader>
          <div className="p-6 flex flex-col gap-4">
            <div className="space-y-2">
              <label htmlFor="fw-name" className="text-sm font-semibold text-foreground">Framework name</label>
              <Input id="fw-name" placeholder="Enter framework name" value={fwForm.name} onChange={e => setFwForm(p => ({ ...p, name: e.target.value }))} className="bg-background border-border" />
            </div>
         
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <label htmlFor="fw-version" className="text-sm font-semibold text-foreground">Version</label>
                <Input id="fw-version" placeholder="v1.0" value={fwForm.version ?? ''} onChange={e => setFwForm(p => ({ ...p, version: e.target.value }))} className="bg-background border-border" />
              </div>
              <div className="space-y-2">
                <label className="text-sm font-semibold text-foreground">Status</label>
                {/* Was hardcoded to draft, so a framework could never be
                    published. Active is reachable directly here or through the
                    approval queue via Submit for Publish. */}
                <Select
                  value={fwForm.status ?? 'draft'}
                  onChange={value => setFwForm(p => ({ ...p, status: value }))}
                  options={FRAMEWORK_STATUS_OPTIONS}
                  className="bg-background border-border h-9"
                  aria-label="Framework status"
                />
              </div>
            </div>

            {/* JOB ROLE — the field this dialog never had.
                `s_competency_frameworks.jobrole` was populated by imports and
                legacy data but was not editable here, so a framework created in
                the product could not be scoped to a role at all. The option
                VALUE is the id, and the name is sent beside it only as a label. */}
            <div className="space-y-2">
              <label className="text-sm font-semibold text-foreground">
                Job role <span className="font-normal text-muted-foreground">(optional)</span>
              </label>
              <Select
                value={fwForm.jobrole_id != null ? String(fwForm.jobrole_id) : ''}
                onChange={value => {
                  const id = value === '' ? null : Number(value)
                  setFwForm(p => ({
                    ...p,
                    jobrole_id: id,
                    jobrole: id === null ? '' : (roleOptions.find(r => r.id === id)?.jobrole ?? ''),
                  }))
                }}
                options={[
                  { label: 'Not role-specific', value: '' },
                  ...roleOptions.map(r => ({
                    label: r.department ? `${r.department} — ${r.jobrole}` : r.jobrole,
                    value: String(r.id),
                  })),
                ]}
                placeholder={roleOptions.length ? 'Select a job role' : 'No job roles yet'}
                className="bg-background border-border h-9"
                aria-label="Framework job role"
              />
              {/* The 2 frameworks whose name matched more than one role were left
                  unkeyed by the backfill rather than guessed. This is where that
                  gets corrected, and it says so instead of looking like a blank. */}
              {fwForm.jobrole_id == null && (fwForm.jobrole ?? '') !== '' && (
                <p className="text-xs text-foreground">
                  Currently stored as the name &ldquo;{fwForm.jobrole}&rdquo;, which matches more than one role —
                  pick the intended one above to link it properly.
                </p>
              )}
            </div>

            <div className="space-y-2">
              <label htmlFor="fw-description" className="text-sm font-semibold text-foreground">Description</label>
              <textarea id="fw-description" value={fwForm.description ?? ''} onChange={e => setFwForm(p => ({ ...p, description: e.target.value }))} className="flex w-full rounded-md border border-input bg-background px-3 py-2 text-sm min-h-[90px] resize-none" placeholder="Describe the framework" />
            </div>
          </div>
          <DialogFooter className="p-6 pt-4 border-t border-border bg-muted/10 m-0">
            <Button variant="outline" onClick={() => setFrameworkDialog({ open: false, editing: null })} className="h-9 px-6 rounded-lg font-semibold border-border bg-background">Cancel</Button>
            <Button onClick={submitFramework} disabled={saving || !fwForm.name.trim()} className="h-9 px-6 rounded-lg font-semibold bg-primary text-primary-foreground hover:bg-primary/90">
              {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : (frameworkDialog.editing ? 'Save' : 'Create')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Add Competency Dialog (QF4: was titled "Add Category" and lost the category typed into it) */}
      <Dialog open={categoryDialog} onOpenChange={setCategoryDialog}>
        <DialogContent className="sm:max-w-[460px] p-0 overflow-hidden" onCloseAutoFocus={competencyFocus.onCloseAutoFocus}>
          <DialogHeader className="p-6 pb-4 border-b border-border m-0">
            <DialogTitle className="text-xl font-semibold text-foreground">Add competency</DialogTitle>
          </DialogHeader>
          <div className="p-6 flex flex-col gap-4">
            <p className="text-xs text-muted-foreground">
              Adds the competency to the library, not yet submitted for approval. Add its knowledge, skill and other items afterwards in the Competency Library.
            </p>
            <div className="space-y-2">
              <label htmlFor="cat-name" className="text-sm font-semibold text-foreground">Competency name<span className="text-destructive"> *</span></label>
              <Input id="cat-name" placeholder="e.g. Data Governance" value={catForm.name} onChange={e => setCatForm(p => ({ ...p, name: e.target.value }))} className="bg-background border-border" />
            </div>
            <div className="space-y-2">
              <label className="text-sm font-semibold text-foreground">Framework</label>
              <Select
                value={catForm.frameworkId}
                onChange={(v) => setCatForm(p => ({ ...p, frameworkId: v }))}
                options={[{ label: 'No framework', value: '' }, ...frameworks.map(fw => ({ label: fw.name, value: String(fw.id) }))]}
                placeholder="Select framework"
                className="bg-background border-border h-9"
                aria-label="Framework"
              />
            </div>
            <div className="space-y-2">
              <label htmlFor="cat-category" className="text-sm font-semibold text-foreground">Category (optional)</label>
              <Input id="cat-category" placeholder="e.g. technical" value={catForm.category} onChange={e => setCatForm(p => ({ ...p, category: e.target.value }))} className="bg-background border-border" />
            </div>
            {catError && <p className="text-xs text-destructive">{catError}</p>}
          </div>
          <DialogFooter className="p-6 pt-4 border-t border-border bg-muted/10 m-0">
            <Button variant="outline" onClick={() => setCategoryDialog(false)} className="h-9 px-6 rounded-lg font-semibold border-border bg-background">Cancel</Button>
            <Button onClick={submitCategory} disabled={catSaving || !catForm.name.trim()} className="h-9 px-6 rounded-lg font-semibold bg-primary text-primary-foreground hover:bg-primary/90">
              {catSaving ? <Loader2 className="w-4 h-4 animate-spin" /> : 'Add competency'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Bulk Update Levels Dialog */}
      <Dialog open={bulkDialog} onOpenChange={setBulkDialog}>
        <DialogContent className="sm:max-w-[460px] p-0 overflow-hidden">
          <DialogHeader className="p-6 pb-4 border-b border-border m-0">
            <DialogTitle className="text-xl font-semibold text-foreground">Bulk update levels</DialogTitle>
          </DialogHeader>
          <div className="p-6 flex flex-col gap-4">
            <p className="text-xs text-muted-foreground">Sets the required level for every competency shown in the matrix, for the chosen role.</p>
            <div className="space-y-2">
              <label className="text-sm font-semibold text-foreground">Job role</label>
              <Select
                value={bulkForm.role}
                onChange={v => setBulkForm(p => ({ ...p, role: v }))}
                options={roles.map(r => ({ label: r.jobrole, value: r.jobrole }))}
                placeholder="Select a role"
                className="h-9 bg-background"
                aria-label="Job role"
              />
            </div>
            <div className="space-y-2">
              <label className="text-sm font-semibold text-foreground">Required level</label>
              <Select
                value={bulkForm.level}
                onChange={v => setBulkForm(p => ({ ...p, level: v }))}
                options={levels.map(l => ({ label: `${l.level} - ${l.name ?? l.label}`, value: String(l.level) }))}
                placeholder="Select a level"
                className="h-9 bg-background"
                aria-label="Required level"
              />
            </div>
          </div>
          <DialogFooter className="p-6 pt-4 border-t border-border bg-muted/10 m-0">
            <Button variant="outline" onClick={() => setBulkDialog(false)} className="h-9 px-6 rounded-lg font-semibold border-border bg-background">Cancel</Button>
            <Button onClick={handleBulkApply} disabled={saving || !bulkForm.role || !bulkForm.level} className="h-9 px-6 rounded-lg font-semibold bg-primary text-primary-foreground hover:bg-primary/90">
              {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : 'Apply to all'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Proficiency Level Dialog */}
      <Dialog open={levelDialog.open} onOpenChange={open => setLevelDialog(prev => ({ ...prev, open }))}>
        <DialogContent className="sm:max-w-[460px] p-0 overflow-hidden" onCloseAutoFocus={levelFocus.onCloseAutoFocus}>
          <DialogHeader className="p-6 pb-4 border-b border-border m-0">
            <DialogTitle className="text-xl font-semibold text-foreground">{levelDialog.editing ? `Edit level ${levelDialog.editing.level}` : 'Edit level'}</DialogTitle>
          </DialogHeader>
          <div className="p-6 flex flex-col gap-4">
            <div className="space-y-2">
              <label htmlFor="level-name" className="text-sm font-semibold text-foreground">Level name</label>
              <Input id="level-name" placeholder="e.g. Advanced Practice" value={levelForm.name} onChange={e => setLevelForm(p => ({ ...p, name: e.target.value }))} className="bg-background border-border" />
            </div>
            <div className="space-y-2">
              <label htmlFor="level-description" className="text-sm font-semibold text-foreground">Description</label>
              <textarea id="level-description" value={levelForm.description} onChange={e => setLevelForm(p => ({ ...p, description: e.target.value }))} className="flex w-full rounded-md border border-input bg-background px-3 py-2 text-sm min-h-[90px] resize-none" placeholder="What this level means" />
            </div>
          </div>
          <DialogFooter className="p-6 pt-4 border-t border-border bg-muted/10 m-0">
            <Button variant="outline" onClick={() => setLevelDialog({ open: false, editing: null })} className="h-9 px-6 rounded-lg font-semibold border-border bg-background">Cancel</Button>
            <Button onClick={submitLevel} disabled={saving || !levelForm.name.trim()} className="h-9 px-6 rounded-lg font-semibold bg-primary text-primary-foreground hover:bg-primary/90">
              {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : 'Save'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      {/* The one question every delete and reject asks. */}
      {confirmDialog}
    </div>
  )
}

/* ------------------------------------------------------------------ *
 * Small presentational helpers
 * ------------------------------------------------------------------ */

function StatCard({ label, value }: { label: string; value: number }) {
  return (
    <div className="bg-card border border-border rounded-xl p-4 flex flex-col justify-between shadow-sm">
      <p className="text-xs text-muted-foreground">{label}</p>
      <div className="flex items-center justify-between mt-2">
        <p className="text-2xl font-semibold tabular-nums text-foreground">{value.toLocaleString()}</p>
      </div>
    </div>
  )
}

/** A proportional donut ring; segments are drawn as stroked arcs (pct 0..100). */
function DonutRing({ total, segments }: { total: number; segments: { pct: number; cls: string }[] }) {
  const r = 40
  const c = 2 * Math.PI * r
  // Pure prefix sums (no post-render mutation) for each segment's start offset.
  const priorPct = segments.map((_, i) => segments.slice(0, i).reduce((a, s) => a + s.pct, 0))
  return (
    <div className="relative w-24 h-24 shrink-0">
      <svg viewBox="0 0 100 100" className="w-full h-full -rotate-90">
        <circle cx="50" cy="50" r={r} fill="none" strokeWidth="12" className="stroke-muted" />
        {segments.map((s, i) => {
          const len = (c * Math.max(0, Math.min(s.pct, 100))) / 100
          const dash = `${len} ${c - len}`
          const offset = -(c * priorPct[i]) / 100
          return (
            <circle
              key={i}
              cx="50" cy="50" r={r}
              fill="none" strokeWidth="12" strokeLinecap="butt"
              className={s.cls}
              strokeDasharray={dash}
              strokeDashoffset={offset}
            />
          )
        })}
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
        <span className="text-xl font-semibold text-foreground leading-none">{total}</span>
        <span className="text-xs text-muted-foreground mt-0.5">Total roles</span>
      </div>
    </div>
  )
}

function LegendRow({ color, label, count, pct }: { color: string; label: string; count: number; pct: number }) {
  return (
    <div className="flex items-start gap-1.5">
      <div className={`w-2 h-2 rounded-sm mt-1 shrink-0 ${color}`} />
      <div className="text-xs">
        <span className="font-semibold text-foreground">{label}</span>
        <span className="text-muted-foreground block">({count}) {pct}%</span>
      </div>
    </div>
  )
}

function RowKV({ k, v }: { k: string; v: string }) {
  return (
    <div className="flex justify-between items-center text-sm">
      <span className="text-muted-foreground">{k}</span>
      <span className="font-semibold text-foreground truncate max-w-[60%]">{v}</span>
    </div>
  )
}
