'use client'

import React, { useId, useState, useMemo, useEffect } from 'react'
import {
  MoreVertical,
  Download,
  ChevronDown,
  History,
  Award,
  Folder,
  Target,
  Route,
  FileText,
  Plus,
  ChevronRight,
  Clock,
  Star,
  X,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Select } from '@/components/ui/select'
import { StatusBadge } from '@/components/ui/status-badge'
import { Skeleton } from '@/components/ui/skeleton'
import { ErrorState } from '@/components/ui/error-state'
import { PageTabs, TabPanel, type PageTab } from '@/components/shared/scaffolds/page-tabs'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuItem,
} from '@/components/ui/dropdown-menu'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
  DialogDescription,
} from '@/components/ui/dialog'
import { useCompetencyEmployeeProfile } from '@/hooks/use-employee-profile'
import { fetchEmployeeList, type EmployeeListItem } from '@/services/organization/employee-profile-service'
import { getLaravelContext } from '@/lib/laravel-context'
// KASBA rating capture. The endpoints have been guarded and proved since the
// rating work and NOTHING CALLED THEM — this is the mount that makes the last
// link of the capability chain reachable by a person.
import { KasbaRatingPanel } from './kasba-rating-panel'
import { CmSelfRatingPanel } from './cm-self-rating-panel'
import { ratingPanelFor } from '@/lib/competency/rating-panel'
import { capabilityHeadline, profileCapabilityFor, type GapLoad } from '@/lib/competency/profile-capability'
import { competencyGapService } from '@/services/competency/gap'
import { useProficiencyNames } from '@/hooks/use-proficiency-names'
import { NOT_RECORDED, cardView } from '@/lib/competency/employee-card'
import { EMPLOYEE_DIRECTORY_ACCESS_LINK } from '@/lib/gtg-navigation'
import { isHrAdmin } from '@/types/role'
import { profileActionRights } from '@/lib/competency/profile-actions'
import { NEVER_EXPIRES_HELP } from '@/lib/competency/expiry-window'
import { useAuth } from '@/hooks/use-auth'
import { EmployeeNotesCard } from './employee-notes-card'
import { AskFirstButton } from './ask-first'
import { ReadinessBar } from './profile-readiness-bar'
import { removeEvidenceQuestion } from '@/lib/competency/library-ask-first-copy'
import type { EmployeeCompetencyItem } from '@/services/competency'

// UI-2: the seven sections are real tabs (the shared PageTabs: role=tab, arrow keys, one tab stop, a focus ring), in sentence case, without an icon each (the icons made them wrap onto two lines at 1280 px).
const PROFILE_TABS: PageTab[] = [
  { id: 'ratings', label: 'Competency ratings' },
  { id: 'history', label: 'Competency history' },
  { id: 'certs', label: 'Certifications' },
  { id: 'evidence', label: 'Evidence repository' },
  { id: 'plans', label: 'Development plans' },
  { id: 'career', label: 'Career path' },
  { id: 'profile', label: 'Profile info' },
]

export function CmEmployeeProfiles({ userId }: { userId?: string }) {
  const { user } = useAuth()
  const [activeTab, setActiveTab] = useState('ratings')
  const [categoryFilter, setCategoryFilter] = useState('all')

  // Dialog states
  const [detailItem, setDetailItem] = useState<(EmployeeCompetencyItem & { category: string }) | null>(null)
  const [historyItem, setHistoryItem] = useState<(EmployeeCompetencyItem & { category: string }) | null>(null)

  // ── THE EMPLOYEE PICKER ────────────────────────────────────────────────
  // This screen took a `userId` prop and NOTHING COULD SUPPLY ONE — the backend
  // had show/{id} and no index — so it fell back to the caller's own id and HR
  // only ever saw themselves. The list endpoint exists now.
  //
  // A picked employee wins over the prop, and the prop over "me". Falling back
  // to the caller is still right when nobody is chosen: an empty screen would
  // read as broken.
  const [pickedId, setPickedId] = useState<string>('')
  const [people, setPeople] = useState<EmployeeListItem[]>([])
  const [peopleNote, setPeopleNote] = useState<string | null>(null)

  useEffect(() => {
    // QF10: the list is HR/admin-only on the server (profile:admin,hr). For anyone else the call was only a refusal (a 403 on every open), and they see their own profile.
    if (!isHrAdmin(user?.role)) return
    let cancelled = false
    fetchEmployeeList(getLaravelContext(user))
      .then((res) => {
        if (cancelled) return
        setPeople(res.employees ?? [])
        // Truncation is SAID, never silent — 500 is not "all of them".
        setPeopleNote(res.truncated ? `Showing the first ${res.shown} of ${res.total}. Search to narrow it.` : res.empty_reason)
      })
      .catch(() => {
        if (cancelled) return
        // An employee reaching this screen is refused by profile:admin,hr. That
        // is not an error worth shouting about — the picker simply does not
        // appear and they see their own profile, which is correct for them.
        setPeople([])
      })
    return () => { cancelled = true }
  }, [user])

  const effectiveUserId = pickedId || userId || user?.id?.toString()
  // QF7: which rating panel this record gets (own record -> self-rating, someone else's -> HR panel for HR/admin only). See lib/competency/rating-panel.ts.
  const ratingPanel = ratingPanelFor({ viewerId: user?.id, subjectId: effectiveUserId, canRateOthers: isHrAdmin(user?.role) })
  // QF10: a write button is drawn only for the roles the server lets use it. See lib/competency/profile-actions.ts.
  const rights = profileActionRights(user?.role)
  const {
    data, loading, error, retry,
    saving,
    skillHistory, skillHistoryLoading, loadSkillHistory, clearSkillHistory,
    notes, notesLoading, saveNotes, assignDevelopmentPlan, addCertification,
    certifications, developmentPlans, evidence, careerPath, addEvidence, removeEvidence,
  } = useCompetencyEmployeeProfile(effectiveUserId || null)

  // QF8 (owner point 20, gap GAP3): the person's REQUIRED competencies come from the engine - the same endpoint My Capability reads (GET /competency/gap), so the two screens
  // cannot disagree. The old skill matrix this grid used to show (matched to the role by name) is empty for the active tenant-6 people. The result is stored with the person it
  // belongs to, so switching person shows "loading" at once instead of the previous person's numbers; no state is set synchronously in the effect.
  const [gapResult, setGapResult] = useState<{ forId: string; load: GapLoad } | null>(null)
  const [gapRefresh, setGapRefresh] = useState(0)
  useEffect(() => {
    if (!effectiveUserId) return
    let cancelled = false
    const forId = String(effectiveUserId)
    competencyGapService
      .mine(getLaravelContext(user), Number(effectiveUserId))
      .then((res) => {
        if (!cancelled) setGapResult({ forId, load: { status: 'ready', gap: res.data ?? null } })
      })
      .catch((err) => {
        if (cancelled) return
        // 422 = this person has no job role (a state, not a failure); 409 = a readiness gate answered, in its own words.
        const load: GapLoad =
          err?.status === 422 ? { status: 'no-role' }
          : err?.status === 409 ? { status: 'gated', message: String(err?.message ?? 'This is waiting on a readiness gate.') }
          : { status: 'error', message: err?.message ? String(err.message) : undefined }
        setGapResult({ forId, load })
      })
    return () => { cancelled = true }
  }, [effectiveUserId, user, gapRefresh])
  const levelWords = useProficiencyNames()
  const capability = profileCapabilityFor(gapResult && gapResult.forId === String(effectiveUserId ?? '') ? gapResult.load : { status: 'loading' })
  const headline = capabilityHeadline(capability)

  // Quick-action dialogs
  const [planOpen, setPlanOpen] = useState(false)
  const [planForm, setPlanForm] = useState({ title: '', due_date: '' })
  const [certOpen, setCertOpen] = useState(false)
  const [certForm, setCertForm] = useState({ name: '', issuing_body: '', issued_date: '', expiry_date: '' })
  const [notesEditing, setNotesEditing] = useState(false)
  const [notesDraft, setNotesDraft] = useState('')
  const [evidenceOpen, setEvidenceOpen] = useState(false)
  const [evidenceForm, setEvidenceForm] = useState({ title: '', evidence_type: 'document', description: '', link: '' })
  // UI-2: a failed save or removal is said in the page (role="alert"), not in a browser alert box; the dialogs that were open keep their own copy of the line.
  const [actionError, setActionError] = useState<string | null>(null)
  const ids = useId()

  // View Details
  const handleViewDetails = (item: EmployeeCompetencyItem, category: string) => {
    setDetailItem({ ...item, category })
  }

  // History
  const handleViewHistory = (item: EmployeeCompetencyItem, category: string) => {
    setHistoryItem({ ...item, category })
    loadSkillHistory(item.skill_id)
  }

  // QF8: the "Update rating" write on the OLD skill matrix is gone - it changed numbers no gap, dashboard or My Capability reads. Ratings are given in the panels above.

  // QF10: the two actions that never worked are gone - one wrote the old skill matrix (nothing reads it), the other made a row nothing can finish.
  // Ratings are given in the panels on the Competency Ratings tab.

  // Quick actions
  const openPlan = () => {
    setPlanForm({ title: `Development Plan: ${data?.employee.name ?? ''}`, due_date: '' })
    setActionError(null)
    setPlanOpen(true)
  }
  const submitPlan = async () => {
    if (!planForm.title.trim()) return
    const res = await assignDevelopmentPlan({ title: planForm.title, jobrole: data?.employee.role, due_date: planForm.due_date || undefined })
    if (res.ok) { setActionError(null); setPlanOpen(false) } else setActionError(res.message)
  }

  const openCert = () => {
    setCertForm({ name: '', issuing_body: '', issued_date: '', expiry_date: '' })
    setActionError(null)
    setCertOpen(true)
  }
  const submitCert = async () => {
    if (!certForm.name.trim()) return
    const res = await addCertification({
      name: certForm.name,
      jobrole: data?.employee.role,
      issuing_body: certForm.issuing_body || undefined,
      issued_date: certForm.issued_date || undefined,
      expiry_date: certForm.expiry_date || undefined,
    })
    if (res.ok) { setActionError(null); setCertOpen(false) } else setActionError(res.message)
  }

  const openNotesEdit = () => { setNotesDraft(notes); setActionError(null); setNotesEditing(true) }
  const submitNotes = async () => {
    const res = await saveNotes(notesDraft)
    if (res.ok) { setActionError(null); setNotesEditing(false) } else setActionError(res.message)
  }

  const openEvidence = () => { setEvidenceForm({ title: '', evidence_type: 'document', description: '', link: '' }); setActionError(null); setEvidenceOpen(true) }
  const submitEvidence = async () => {
    if (!evidenceForm.title.trim()) return
    const res = await addEvidence({ ...evidenceForm, status: 'pending' })
    if (res.ok) { setActionError(null); setEvidenceOpen(false) } else setActionError(res.message)
  }
  // The question ("Remove this evidence?") is asked by the button itself (AskFirstButton); this runs only after the destructive answer.
  const handleRemoveEvidence = async (id: number) => {
    setActionError(null)
    const res = await removeEvidence(id)
    if (!res.ok) setActionError(res.message)
  }

  // The sign says which way the gap goes; the colour does not carry it (small success green and destructive red text fail contrast on a card).
  const getGapColor = (gap: number) => (gap === 0 ? 'text-muted-foreground' : 'text-foreground font-semibold')

  const getLevelColor = (level: number) => {
    const colors: Record<number, string> = { 1: 'bg-destructive', 2: 'bg-warning', 3: 'bg-success', 4: 'bg-primary', 5: 'bg-foreground' }
    return colors[level] || 'bg-muted'
  }

  // QF18: the level words are the organisation's own (default Awareness ... Strategic Leadership), not a third set (Beginner ... Expert).
  const getLevelLabel = (level: number) => levelWords[level] || 'N/A'

  const proficiencySummary = useMemo(() => {
    if (!data) return []
    const counts = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 }
    let total = 0
    data.competencies.forEach(cat => { cat.items.forEach(item => { if (item.current >= 1 && item.current <= 5) { counts[item.current as keyof typeof counts]++ } total++ }) })
    if (total === 0) return []
    return [
      { label: 'Expert (5)', count: counts[5], percent: ((counts[5] / total) * 100).toFixed(1), color: 'bg-foreground' },
      { label: 'Advanced (4)', count: counts[4], percent: ((counts[4] / total) * 100).toFixed(1), color: 'bg-primary' },
      { label: 'Proficient (3)', count: counts[3], percent: ((counts[3] / total) * 100).toFixed(1), color: 'bg-success' },
      { label: 'Basic (2)', count: counts[2], percent: ((counts[2] / total) * 100).toFixed(1), color: 'bg-warning' },
      { label: 'Beginner (1)', count: counts[1], percent: ((counts[1] / total) * 100).toFixed(1), color: 'bg-destructive' },
    ]
  }, [data])

  const totalCompetencies = proficiencySummary.reduce((acc, stat) => acc + stat.count, 0)

  // Flat, date-sorted list of the employee's competency assessments for the History tab.
  const competencyTimeline = useMemo(() => {
    if (!data) return []
    const items = data.competencies.flatMap(cat => cat.items.map(item => ({ ...item, category: cat.category })))
    return items.sort((a, b) => {
      const tb = new Date(b.date).getTime()
      const ta = new Date(a.date).getTime()
      return (isNaN(tb) ? 0 : tb) - (isNaN(ta) ? 0 : ta)
    })
  }, [data])

  const certStatusVariant = (status: string) => {
    if (status === 'valid') return 'success'
    if (status === 'expiring') return 'warning'
    return 'error'
  }
  const planStatusVariant = (status: string) => {
    if (status === 'completed') return 'success'
    if (status === 'overdue') return 'error'
    if (status === 'on_hold') return 'warning'
    return 'processing'
  }

  const categoryOptions = useMemo(() => {
    if (!data) return [{ label: 'All categories', value: 'all' }]
    return [{ label: 'All categories', value: 'all' }, ...data.competencies.map(cat => ({ label: cat.category, value: cat.category }))]
  }, [data])

  const filteredCompetencies = useMemo(() => {
    if (!data) return []
    if (categoryFilter === 'all') return data.competencies
    return data.competencies.filter(c => c.category === categoryFilter)
  }, [data, categoryFilter])

  if (!effectiveUserId) return <div className="p-12 text-center text-muted-foreground">No user ID provided or authenticated.</div>
  if (loading) {
    return (
      <div className="flex flex-col gap-4 p-6" role="status" aria-label="Loading employee profile">
        <Skeleton className="h-8 w-72" />
        <Skeleton className="h-36 w-full rounded-xl" />
        <Skeleton className="h-64 w-full rounded-xl" />
      </div>
    )
  }
  if (error || !data) {
    return (
      <div className="p-6">
        <ErrorState title="The employee profile could not be loaded" description={error || 'Failed to load data'} retry={retry} />
      </div>
    )
  }

  const { employee, metrics } = data
  // QF9 (owner point 21, DEC10): the card's facts come from the Employee Directory; a fact nobody recorded says "Not recorded" (and where to add it) instead of N/A.
  const card = cardView(employee, { canEditDirectory: isHrAdmin(user?.role) })
  const notRecorded = <span className="font-normal">{NOT_RECORDED}</span>

  return (
    <div className="flex flex-col gap-6 p-6 min-h-max">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-foreground">Employee competency profile</h1>
          <p className="text-sm text-muted-foreground mt-1">
            View competency ratings, history, certifications, evidence and development plans for the employee.
          </p>
        </div>
        <div className="flex items-center gap-3">
          {/* WAS A DEAD EXPORT BUTTON. It writes the profile that is already
              on screen to CSV - no endpoint needed, because the data is loaded.
              A server-side export would be a different feature; this is the one
              the button has always claimed to be. */}
          <Button
            variant="outline"
            className="h-10 gap-2"
            onClick={() => {
              const rows = [
                ['Field', 'Value'],
                ['Name', employee?.name ?? ''],
                ['Employee ID', card.employeeId ?? ''],
                ['Role', employee?.role ?? ''],
                ['Department', employee?.department ?? ''],
                ['Location', card.location ?? ''],
                ['Joined', card.joined ?? ''],
                ['Reports to', card.reportsTo ?? ''],
                ['Experience', card.experience ?? ''],
                // QF8: the old matrix average (`overall_score`) is left out; the engine's own summary and one line per requirement go in instead.
                ...Object.entries(metrics ?? {}).filter(([k]) => k !== 'overall_score').map(([k, v]) => [k.replace(/_/g, ' '), String(v ?? '') === 'N/A' ? '' : String(v ?? '')]),   // QF9: nothing recorded is a blank cell, not "N/A"
                ['Required competencies', [headline.primary, headline.caption, headline.detail && `(${headline.detail})`].filter(Boolean).join(' ')],
                ...(capability.kind === 'ready'
                  ? capability.rows.map((r) => [`Requirement: ${r.name}`, `${r.currentText} of ${r.required} required — ${r.statusLabel}${r.gapText !== '—' ? ` (${r.gapText})` : ''}`])
                  : []),
              ]
              // Quotes doubled per RFC 4180, so a designation containing a comma
              // does not split into two columns in Excel.
              const csv = rows
                .map((r) => r.map((cell) => `"${String(cell).replace(/"/g, '""')}"`).join(','))
                .join('\n')
              const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8;' }))
              const link = document.createElement('a')
              link.href = url
              link.download = `profile-${card.employeeId || employee?.name || 'employee'}.csv`
              link.click()
              URL.revokeObjectURL(url)
            }}
          >
            <Download className="w-4 h-4" /> Export profile
          </Button>
          {/* QF10: the header "Actions" menu is gone - its four items were copies of the sidebar card and of the tab buttons, and every one failed for an Employee. */}
        </div>
      </div>

      {actionError && !planOpen && !certOpen && !evidenceOpen && (
        <p role="alert" className="rounded-xl border border-destructive/30 bg-destructive/5 px-4 py-2.5 text-sm font-medium text-foreground">{actionError}</p>
      )}

      {/* Employee Summary Card */}
      <div className="bg-card border border-border rounded-xl p-6 shadow-sm flex flex-wrap items-center justify-between gap-6">
        <div className="flex items-center gap-6">
          <div className="w-20 h-20 shrink-0 rounded-full bg-primary/10 flex items-center justify-center text-primary font-semibold text-3xl">{employee.initials}</div>
          <div>
            <div className="flex flex-wrap items-center gap-3 mb-1">
              <h2 className="text-2xl font-semibold text-foreground">{employee.name}</h2>
              <StatusBadge status="success" label="Active" />
            </div>
            <p className="text-sm font-medium text-foreground mb-2">{employee.role}</p>
            <div className="flex items-center gap-3 text-xs text-muted-foreground font-medium">
              <span>{employee.department}</span><span className="w-1 h-1 rounded-full bg-border" /><span>{card.location ?? notRecorded}</span>
            </div>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-0.5 text-xs text-muted-foreground font-medium mt-1">
              <span className="whitespace-nowrap">Employee ID: {card.employeeId ?? notRecorded}</span><span className="whitespace-nowrap">Joined: {card.joined ?? notRecorded}</span>
            </div>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-x-10 gap-y-5">
          <div className="flex flex-col gap-4">
            <div className="flex flex-wrap gap-x-10 gap-y-3">
              <div><p className="text-xs font-medium text-muted-foreground mb-1">Reports to</p><p className="text-sm font-semibold text-foreground">{card.reportsTo ?? <span className="text-muted-foreground">{notRecorded}</span>}</p></div>
              <div><p className="text-xs font-medium text-muted-foreground mb-1">Experience</p><p className="text-sm font-semibold text-foreground">{card.experience ?? <span className="text-muted-foreground">{notRecorded}</span>}</p></div>
            </div>
            <div><p className="text-xs font-medium text-muted-foreground mb-1">Latest assessment</p>{metrics.latest_assessment && metrics.latest_assessment !== 'N/A' ? (<><p className="text-sm font-semibold text-foreground">{metrics.latest_assessment}</p><p className="text-xs text-muted-foreground">(Cycle: {metrics.latest_cycle})</p></>) : (<p className="text-sm font-semibold text-muted-foreground">No assessment yet</p>)}</div>
          </div>
          {/* QF8: counts from the engine ("2 of 3 required competencies met"), not an average of the old skill matrix ("0 / 5").
              UI-2: ONE sentence and a three-step bar (met, below target, not rated yet) in place of the ring and the label that repeated the sentence's own words. */}
          <div className="flex min-w-52 flex-col gap-2 md:border-l md:border-border md:pl-10" data-testid="capability-headline">
            <p className="flex flex-wrap items-baseline gap-x-2">
              <span className="text-3xl font-semibold text-foreground leading-none tabular-nums">{headline.primary}</span>
              <span className="text-sm font-medium text-foreground">{headline.caption}</span>
            </p>
            <ReadinessBar capability={capability} />
            {headline.detail && <p className="text-xs text-muted-foreground">{headline.detail}</p>}
          </div>
        </div>
      </div>

      {/* QF9: what the card could not fill, and where it is added. */}
      {card.hint && (
        <p className="-mt-2 px-2 text-xs text-muted-foreground" data-testid="card-not-recorded">
          {card.hint}{' '}
          {card.hintLinksToDirectory && (
            <a href={EMPLOYEE_DIRECTORY_ACCESS_LINK} className="font-medium text-primary underline-offset-2 hover:underline">Open the Employee Directory</a>
          )}
        </p>
      )}

      <PageTabs tabs={PROFILE_TABS} active={activeTab} onChange={setActiveTab} label="Employee profile sections" idPrefix="profile" />

      {people.length > 1 && (
        <div className="mb-4 flex flex-wrap items-center gap-2">
          <label htmlFor={`${ids}-viewing`} className="text-sm font-medium">Viewing</label>
          <Select
            id={`${ids}-viewing`}
            aria-label="Viewing"
            options={[
              { label: 'Myself', value: '' },
              ...people.map((p) => ({
                label: [p.first_name, p.last_name].filter(Boolean).join(' ') || p.email || `#${p.id}`,
                value: String(p.id),
              })),
            ]}
            value={pickedId}
            onChange={setPickedId}
            placeholder="Select an employee"
            className="h-9 w-72 bg-background"
          />
          {peopleNote && <span className="text-xs text-muted-foreground">{peopleNote}</span>}
        </div>
      )}

      <TabPanel id="ratings" active={activeTab} idPrefix="profile">
      {/* QF7 (owner point 20): this tab used to mount the HR rating panel for EVERYONE, so an employee on their own profile met a red "You do not have permission to
          perform this action" (the panel calls an HR-only endpoint). Now: own record -> the self-rating panel from My Capability (saved as a self-rating, subject-less);
          someone else's record -> the HR panel, for HR/admin only; anyone else -> a plain sentence. Rendered only when a person is actually selected. */}
      {ratingPanel === 'self' && (
        <div className="mb-4">
          <CmSelfRatingPanel onSaved={() => setGapRefresh((n) => n + 1)} />
        </div>
      )}
      {ratingPanel === 'others' && effectiveUserId && (
        <div className="mb-4">
          <KasbaRatingPanel userId={Number(effectiveUserId)} onSaved={() => setGapRefresh((n) => n + 1)} />
        </div>
      )}
      {ratingPanel === 'none' && effectiveUserId && (
        <p className="mb-4 rounded-xl border border-border bg-muted/30 px-4 py-3 text-sm text-muted-foreground">
          Ratings for other people are given by HR. To rate your own capability, open your own profile or My Capability.
        </p>
      )}

      <div className="flex flex-col lg:flex-row gap-6 items-start">
        {/* Main Content */}
        <div className="flex-1 min-w-0 flex flex-col gap-4">
        {/* QF8: what this person's role requires, read from the engine (the same endpoint My Capability uses). */}
        <div className="flex flex-col bg-card border border-border rounded-xl shadow-sm overflow-hidden" data-testid="engine-requirements">
          <div className="p-4 border-b border-border flex items-center justify-between gap-3">
            <h3 className="font-semibold text-foreground">Required competencies</h3>
            {employee.role && employee.role !== 'N/A' && <p className="text-xs text-muted-foreground">For the role {employee.role}</p>}
          </div>
          {capability.kind === 'ready' ? (
            <>
              <div className="overflow-x-auto g2g-scrollbar" tabIndex={0} role="region" aria-label="Required competencies table">
                <Table className="w-full text-sm">
                  <TableHeader className="bg-muted/30 border-b border-border">
                    <TableRow className="hover:bg-transparent">
                      <TableHead className="px-4 py-3 font-medium text-foreground">Competency</TableHead>
                      <TableHead className="px-4 py-3 font-medium text-foreground text-center">Required</TableHead>
                      <TableHead className="px-4 py-3 font-medium text-foreground text-center">Current</TableHead>
                      <TableHead className="px-4 py-3 font-medium text-foreground">Status</TableHead>
                      <TableHead className="px-4 py-3 font-medium text-foreground text-center">Gap</TableHead>
                      <TableHead className="px-4 py-3 font-medium text-foreground text-right">Rated</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {capability.rows.map((r) => (
                      <TableRow key={r.competencyId} className="hover:bg-muted/30" data-testid="engine-row">
                        <TableCell className="px-4 py-3 font-medium text-foreground">
                          {r.name}
                          {r.isMandatory && <span className="ml-2 text-xs font-normal text-muted-foreground">Mandatory</span>}
                        </TableCell>
                        <TableCell className="px-4 py-3 text-center font-semibold text-foreground tabular-nums">{r.required}</TableCell>
                        <TableCell className="px-4 py-3 text-center font-semibold text-foreground tabular-nums whitespace-nowrap">{r.currentText}</TableCell>
                        <TableCell className="px-4 py-3 whitespace-nowrap">
                          <StatusBadge variant={r.status === 'met' ? 'success' : r.status === 'below' ? 'warning' : 'inactive'} label={r.statusLabel} className="whitespace-nowrap" />
                        </TableCell>
                        <TableCell className="px-4 py-3 text-center text-xs text-muted-foreground tabular-nums whitespace-nowrap">{r.gapText}</TableCell>
                        <TableCell className="px-4 py-3 text-right text-xs text-muted-foreground tabular-nums">{r.ratedPercent}%</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
              {capability.mandatoryBelow.length > 0 && (
                <div className="border-t border-border bg-warning/10 px-4 py-3">
                  <p className="text-sm font-semibold text-foreground">Specific items below the required level</p>
                  <p className="mb-2 text-xs text-muted-foreground">These sit inside a mandatory competency, so they matter even where its overall level looks met.</p>
                  <ul className="flex flex-col gap-1 text-xs text-foreground">
                    {capability.mandatoryBelow.map((m) => (
                      <li key={m.kasba_item_id}>{m.competency_name} — {m.kasba_type} “{m.item_label ?? 'item'}”: {m.rating} of {m.required}</li>
                    ))}
                  </ul>
                </div>
              )}
            </>
          ) : (
            <div className="px-4 py-10 text-center text-sm text-muted-foreground" data-testid="engine-state">
              {capability.kind === 'loading' && 'Loading requirements…'}
              {capability.kind === 'error' && `The requirements could not be loaded.${capability.message ? ` ${capability.message}` : ''}`}
              {capability.kind === 'no-role' && 'This person has no job role yet, so nothing is required of them. Set one in the Employee Directory.'}
              {capability.kind === 'gated' && capability.message}
              {capability.kind === 'no-requirements' && (
                <>
                  <p className="font-medium text-foreground">No requirements defined yet</p>
                  <p className="mt-1">Their job role does not have competency requirements set up. This is not a gap in their record — there is nothing to compare against yet.</p>
                </>
              )}
            </div>
          )}
        </div>

        {/* QF8: the OLD skill matrix is kept for reference, collapsed and read only. Nothing in a gap, a dashboard or My Capability reads it, and there is no longer a way to change it from here. */}
        {data.competencies.length > 0 && (
        <details className="rounded-xl border border-border bg-card" data-testid="legacy-matrix">
          <summary className="cursor-pointer select-none px-4 py-3 text-sm font-semibold text-foreground">
            Old skill matrix <span className="font-normal text-muted-foreground">— read only, not used for gaps · {totalCompetencies} rows</span>
          </summary>
        <div className="m-3 flex flex-col bg-card border border-border rounded-xl shadow-sm overflow-hidden">
          <div className="p-4 border-b border-border flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Select options={categoryOptions} value={categoryFilter} onChange={setCategoryFilter} placeholder="All categories" className="w-44 bg-background" />
            </div>
            <div className="flex items-center gap-4 text-xs font-semibold text-foreground">
              {([[1, 'bg-destructive'], [2, 'bg-warning'], [3, 'bg-success'], [4, 'bg-primary'], [5, 'bg-foreground']] as const).map(([n, color]) => (
                <div key={n} className="flex items-center gap-1.5"><div className={`w-2 h-2 rounded-full ${color}`} /> {n}-{levelWords[n]}</div>
              ))}
            </div>
          </div>
          <div className="flex-1 overflow-x-auto g2g-scrollbar" tabIndex={0} role="region" aria-label="Old skill matrix table">
            <Table className="w-full text-sm">
              <TableHeader className="bg-muted/30 border-b border-border">
                <TableRow className="hover:bg-transparent">
                  <TableHead className="px-4 py-3 font-medium text-foreground">Competency</TableHead>
                  <TableHead className="px-4 py-3 font-medium text-foreground">Category</TableHead>
                  <TableHead className="px-4 py-3 font-medium text-foreground text-center">Required</TableHead>
                  <TableHead className="px-4 py-3 font-medium text-foreground text-center">Current</TableHead>
                  <TableHead className="px-4 py-3 font-medium text-foreground w-32">Score</TableHead>
                  <TableHead className="px-4 py-3 font-medium text-foreground text-center">Gap</TableHead>
                  <TableHead className="px-4 py-3 font-medium text-foreground">Assessed on</TableHead>
                  <TableHead className="px-4 py-3 font-medium text-foreground">Assessed by</TableHead>
                  <TableHead className="w-12"></TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filteredCompetencies.map((group, gIdx) => (
                  <React.Fragment key={gIdx}>
                    <TableRow className="bg-muted/50 hover:bg-muted/50">
                      <TableCell colSpan={9} className="px-4 py-2 font-semibold text-foreground text-xs">
                        <div className="flex items-center gap-2"><ChevronDown className="w-4 h-4" /> {group.category}</div>
                      </TableCell>
                    </TableRow>
                    {group.items.map((item, iIdx) => (
                      <TableRow key={iIdx} className="hover:bg-muted/30">
                        <TableCell className="px-4 py-3 font-medium text-foreground pl-10">{item.name}</TableCell>
                        <TableCell className="px-4 py-3 text-muted-foreground text-xs">{group.category.split(' ')[0]}</TableCell>
                        <TableCell className="px-4 py-3 text-center font-semibold text-foreground">{item.required}</TableCell>
                        <TableCell className="px-4 py-3 text-center font-semibold text-foreground">{item.current}</TableCell>
                        <TableCell className="px-4 py-3">
                          <div className="flex items-center gap-2">
                            <div className="flex-1 h-1.5 bg-muted rounded-full overflow-hidden"><div className={`h-full rounded-full ${getLevelColor(item.current)}`} style={{ width: `${(item.current / 5) * 100}%` }} /></div>
                            <span className="text-xs font-semibold w-6">{item.current.toFixed(1)}</span>
                          </div>
                        </TableCell>
                        <TableCell className={`px-4 py-3 text-center text-xs ${getGapColor(item.gap)}`}>{item.gap > 0 ? `+${item.gap}` : item.gap === 0 ? '—' : item.gap}</TableCell>
                        <TableCell className="px-4 py-3 text-muted-foreground text-xs">{item.date}</TableCell>
                        <TableCell className="px-4 py-3 text-muted-foreground text-xs">{item.assessor}</TableCell>
                        <TableCell className="px-4 py-3 text-center">
                          <DropdownMenu>
                            <DropdownMenuTrigger className="w-8 h-8 flex items-center justify-center rounded-md hover:bg-muted text-muted-foreground hover:text-foreground outline-none transition-colors mx-auto"><MoreVertical className="w-4 h-4" /></DropdownMenuTrigger>
                            <DropdownMenuContent align="end">
                              <DropdownMenuItem onClick={() => handleViewDetails(item, group.category)}>View details</DropdownMenuItem>
                              <DropdownMenuItem onClick={() => handleViewHistory(item, group.category)}>History</DropdownMenuItem>
                            </DropdownMenuContent>
                          </DropdownMenu>
                        </TableCell>
                      </TableRow>
                    ))}
                  </React.Fragment>
                ))}
                {filteredCompetencies.length === 0 && (
                  <TableRow><TableCell colSpan={9} className="h-32 text-center text-muted-foreground">No competencies found for this user.</TableCell></TableRow>
                )}
              </TableBody>
            </Table>
          </div>
          <div className="p-3 border-t border-border text-xs text-muted-foreground bg-card">Showing {totalCompetencies} competencies</div>
        </div>
        </details>
        )}
        </div>

        {/* Right Sidebar */}
        <div className="w-full lg:w-80 shrink-0 flex flex-col gap-6">
          {/* QF8: counts of this person's requirements by state, from the engine (the old card counted rows of the old skill matrix by level). */}
          {capability.kind === 'ready' && (
            <div className="bg-card border border-border rounded-xl shadow-sm p-5" data-testid="requirements-summary">
              <div className="flex items-center gap-2 mb-4"><h3 className="font-semibold text-foreground">Requirements</h3></div>
              <div className="flex flex-col gap-3">
                {([
                  ['Met', 'bg-success', capability.met, capability.shares.met],
                  ['Below target', 'bg-warning', capability.below, capability.shares.below],
                  ['Not rated yet', 'bg-muted-foreground', capability.notRated, capability.shares.notRated],
                ] as const).map(([label, color, count, pct]) => (
                  <div key={label} className="flex items-center justify-between text-xs">
                    <div className="flex items-center gap-2 w-28"><div className={`w-2 h-2 rounded-full ${color}`} /><span className="text-foreground font-medium">{label}</span></div>
                    <div className="flex-1 mx-3 h-1.5 bg-muted rounded-full overflow-hidden"><div className={`h-full ${color}`} style={{ width: `${pct}%` }} /></div>
                    <span className="text-muted-foreground w-16 whitespace-nowrap text-right tabular-nums">{count} ({pct}%)</span>
                  </div>
                ))}
              </div>
              <div className="mt-4 pt-4 border-t border-border flex items-center justify-between font-semibold text-sm text-foreground"><span>Required competencies</span><span className="tabular-nums">{capability.total}</span></div>
            </div>
          )}

          {/* QF10: only the two actions that work, and only for the roles the server lets use them; an Employee does not get the card at all. */}
          {rights.anyQuickAction && (
            <div className="bg-card border border-border rounded-xl shadow-sm overflow-hidden" data-testid="quick-actions">
              <div className="p-4 border-b border-border bg-muted/30"><h3 className="font-semibold text-foreground">Quick actions</h3></div>
              <div className="flex flex-col divide-y divide-border">
                {rights.assignPlan && (
                  <button onClick={openPlan} className="flex items-center justify-between p-4 hover:bg-muted/50 transition-colors text-sm text-foreground font-medium">
                    <span className="flex items-center gap-3"><Target className="w-4 h-4 text-primary" /> Assign development plan</span><ChevronRight className="w-4 h-4 text-muted-foreground" />
                  </button>
                )}
                {rights.addCredential && (
                  <button onClick={openCert} className="flex items-center justify-between p-4 hover:bg-muted/50 transition-colors text-sm text-foreground font-medium">
                    <span className="flex items-center gap-3"><Award className="w-4 h-4 text-primary" /> Add professional credential</span><ChevronRight className="w-4 h-4 text-muted-foreground" />
                  </button>
                )}
              </div>
            </div>
          )}

          {/* P1 (owner decision 2): HR's private note is not the subject's to read. The card draws itself only for somebody who may read it (lib/competency/notes-visibility.ts), and the profile hook
              makes no request for it either. */}
          <EmployeeNotesCard
            role={user?.role}
            viewerId={user?.id}
            subjectId={effectiveUserId}
            notes={notes}
            loading={notesLoading}
            canEdit={rights.editNotes}
            editing={notesEditing}
            draft={notesDraft}
            saving={saving}
            onDraftChange={setNotesDraft}
            onEdit={openNotesEdit}
            onCancel={() => setNotesEditing(false)}
            onSave={submitNotes}
          />
        </div>
      </div>
      </TabPanel>

      {/* ===== COMPETENCY HISTORY ===== */}
      <TabPanel id="history" active={activeTab} idPrefix="profile">
      <div className="bg-card border border-border rounded-xl shadow-sm p-6 min-h-[400px]">
        <h3 className="font-semibold text-foreground mb-4 flex items-center gap-2"><History className="w-4 h-4 text-muted-foreground" /> Competency assessment history</h3>
        {competencyTimeline.length === 0 ? (
          <p className="text-sm text-muted-foreground text-center py-12">No competency history for this employee yet.</p>
        ) : (
          <div className="relative flex flex-col gap-0 pl-2">
            <div className="absolute left-[9px] top-2 bottom-2 w-0.5 bg-border" />
            {competencyTimeline.map((item, i) => (
              <div key={`${item.skill_id}-${i}`} className="flex items-start gap-4 relative pl-8 pb-5">
                <div className={`absolute left-0 top-1 w-4 h-4 rounded-full border-2 border-background ${getLevelColor(item.current)}`} />
                <div className="flex-1 flex items-center justify-between gap-4">
                  <div>
                    <p className="text-sm font-semibold text-foreground">{item.name}</p>
                    <p className="text-xs text-muted-foreground">{item.category} · Assessed by {item.assessor || 'System'}</p>
                  </div>
                  <div className="flex items-center gap-4 shrink-0">
                    <StatusBadge status="processing" label={`Level ${item.current} · ${getLevelLabel(item.current)}`} size="sm" />
                    <span className="text-xs text-muted-foreground w-24 text-right">{item.date || '—'}</span>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
      </TabPanel>

      {/* ===== CERTIFICATIONS ===== */}
      <TabPanel id="certs" active={activeTab} idPrefix="profile">
      <div className="bg-card border border-border rounded-xl shadow-sm p-6 min-h-[400px]">
        <div className="flex items-center justify-between mb-4">
          <h3 className="font-semibold text-foreground flex items-center gap-2"><Award className="w-4 h-4 text-muted-foreground" /> Certifications</h3>
          {rights.addCredential && <Button onClick={openCert} className="gap-2"><Plus className="w-4 h-4" /> Add credential</Button>}
        </div>
        {certifications.length === 0 ? (
          <p className="text-sm text-muted-foreground text-center py-12">No professional credentials recorded for this employee.</p>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            {certifications.map(cert => (
              <div key={cert.id} className="bg-background border border-border rounded-xl p-5 shadow-sm flex flex-col gap-3">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-10 h-10 rounded-lg bg-primary/10 flex items-center justify-center text-primary shrink-0"><Award className="w-4 h-4 text-muted-foreground" /></div>
                    <div className="min-w-0">
                      <p className="font-semibold text-foreground text-sm truncate">{cert.name}</p>
                      <p className="text-xs text-muted-foreground truncate">{cert.issuing_body || '—'}</p>
                    </div>
                  </div>
                  <StatusBadge status={cert.status} label={cert.status} size="sm" />
                </div>
                <div className="flex items-center justify-between text-xs text-muted-foreground border-t border-border pt-3">
                  <span>Issued: <span className="text-foreground font-medium">{cert.issued_date || '—'}</span></span>
                  <span>Expires: <span className="text-foreground font-medium">{cert.expiry_date || '—'}</span></span>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
      </TabPanel>

      {/* ===== DEVELOPMENT PLANS ===== */}
      <TabPanel id="plans" active={activeTab} idPrefix="profile">
      <div className="bg-card border border-border rounded-xl shadow-sm p-6 min-h-[400px]">
        <div className="flex items-center justify-between mb-4">
          <h3 className="font-semibold text-foreground flex items-center gap-2"><Target className="w-4 h-4 text-muted-foreground" /> Development plans</h3>
          {rights.assignPlan && <Button onClick={openPlan} className="gap-2"><Plus className="w-4 h-4" /> Assign plan</Button>}
        </div>
        {developmentPlans.length === 0 ? (
          <p className="text-sm text-muted-foreground text-center py-12">No development plans assigned to this employee.</p>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {developmentPlans.map(plan => (
              <div key={plan.id} className="bg-background border border-border rounded-xl p-5 shadow-sm flex flex-col gap-3">
                <div className="flex items-start justify-between gap-2">
                  <p className="font-semibold text-foreground text-sm">{plan.title}</p>
                  <StatusBadge status={planStatusVariant(plan.status)} label={plan.status.replace('_', ' ')} size="sm" />
                </div>
                <div>
                  <div className="flex items-center justify-between text-xs mb-1"><span className="text-muted-foreground">Progress</span><span className="font-semibold text-foreground">{plan.progress}%</span></div>
                  <div className="w-full h-2 bg-muted rounded-full overflow-hidden"><div className="h-full bg-primary rounded-full" style={{ width: `${plan.progress}%` }} /></div>
                </div>
                <div className="flex items-center justify-between text-xs text-muted-foreground border-t border-border pt-3">
                  <span>Start: <span className="text-foreground font-medium">{plan.start_date || '—'}</span></span>
                  <span>Due: <span className="text-foreground font-medium">{plan.due_date || '—'}</span></span>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
      </TabPanel>

      {/* ===== PROFILE INFO ===== */}
      <TabPanel id="profile" active={activeTab} idPrefix="profile">
      <div className="bg-card border border-border rounded-xl shadow-sm p-6 min-h-[400px]">
        <h3 className="font-semibold text-foreground mb-4 flex items-center gap-2"><FileText className="w-4 h-4 text-muted-foreground" /> Profile information</h3>
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-x-8 gap-y-5">
          {[
            { label: 'Full name', value: employee.name },
            { label: 'Employee ID', value: card.employeeId },
            { label: 'Job role', value: employee.role },
            { label: 'Department', value: employee.department },
            { label: 'Location', value: card.location },
            { label: 'Reports to', value: card.reportsTo },
            { label: 'Experience', value: card.experience },
            { label: 'Joined', value: card.joined },
          ].map(f => (
            <div key={f.label}>
              <p className="text-xs font-medium text-muted-foreground mb-1">{f.label}</p>
              <p className="text-sm font-semibold text-foreground">{f.value || <span className="font-normal text-muted-foreground">{NOT_RECORDED}</span>}</p>
            </div>
          ))}
        </div>
      </div>
      </TabPanel>

      {/* ===== EVIDENCE REPOSITORY ===== */}
      <TabPanel id="evidence" active={activeTab} idPrefix="profile">
      <div className="bg-card border border-border rounded-xl shadow-sm p-6 min-h-[400px]">
        <div className="flex items-center justify-between mb-4">
          <h3 className="font-semibold text-foreground flex items-center gap-2"><Folder className="w-4 h-4 text-muted-foreground" /> Evidence repository</h3>
          {rights.addEvidence && <Button onClick={openEvidence} className="gap-2"><Plus className="w-4 h-4" /> Add evidence</Button>}
        </div>
        {evidence.length === 0 ? (
          <p className="text-sm text-muted-foreground text-center py-12">No evidence uploaded for this employee.</p>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            {evidence.map(ev => (
              <div key={ev.id} className="bg-background border border-border rounded-xl p-5 shadow-sm flex flex-col gap-3 group">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-10 h-10 rounded-lg bg-primary/10 flex items-center justify-center text-primary shrink-0"><FileText className="w-4 h-4 text-muted-foreground" /></div>
                    <div className="min-w-0">
                      <p className="font-semibold text-foreground text-sm truncate">{ev.title}</p>
                      <p className="text-xs text-muted-foreground capitalize">{ev.evidence_type}</p>
                    </div>
                  </div>
                  <StatusBadge status={ev.status === 'verified' ? 'success' : 'warning'} label={ev.status} />
                </div>
                {ev.competency_name && <p className="text-xs text-muted-foreground">Competency: <span className="text-foreground font-medium">{ev.competency_name}</span></p>}
                {ev.description && <p className="text-xs text-muted-foreground line-clamp-2">{ev.description}</p>}
                <div className="flex items-center justify-between text-xs text-muted-foreground border-t border-border pt-3 mt-auto">
                  <span>{ev.date || '—'}</span>
                  {rights.addEvidence && (
                    <AskFirstButton
                      ariaLabel={`Remove ${ev.title}`}
                      question={removeEvidenceQuestion(ev.title)}
                      onConfirm={() => handleRemoveEvidence(ev.id)}
                      disabled={saving}
                      className="h-8 w-8 p-0 text-muted-foreground hover:text-destructive"
                    >
                      <X className="w-4 h-4" />
                    </AskFirstButton>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
      </TabPanel>

      {/* ===== CAREER PATH ===== */}
      <TabPanel id="career" active={activeTab} idPrefix="profile">
      <div className="bg-card border border-border rounded-xl shadow-sm p-6 min-h-[400px]">
        <h3 className="font-semibold text-foreground mb-6 flex items-center gap-2"><Route className="w-4 h-4 text-muted-foreground" /> Career path</h3>
        {!careerPath?.current ? (
          <p className="text-sm text-muted-foreground text-center py-12">No role assigned — a career path can&apos;t be mapped yet.</p>
        ) : (
          <div className="flex flex-col gap-6">
            {/* Current role */}
            <div>
              <p className="text-xs font-medium text-muted-foreground mb-2">Current role</p>
              <div className="rounded-2xl border-2 border-primary/30 bg-primary/5 p-5">
                <p className="text-lg font-semibold text-foreground">{careerPath.current.jobrole}</p>
                <p className="text-xs text-muted-foreground mt-0.5">{careerPath.current.department || '—'}{careerPath.current.job_level ? ` · ${careerPath.current.job_level}` : ''}</p>
              </div>
            </div>
            {/* Next roles */}
            <div>
              <p className="text-xs font-medium text-muted-foreground mb-2">
                {careerPath.path_source === 'related' ? 'Recommended next roles' : 'Progression roles in department'}
              </p>
              {careerPath.next_roles.length === 0 ? (
                <p className="text-sm text-muted-foreground py-6">No onward roles are defined for this position.</p>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
                  {careerPath.next_roles.map((r, i) => (
                    <div key={i} className="rounded-xl border border-border bg-background p-5 shadow-sm hover:border-primary/40 transition-colors flex flex-col gap-2">
                      <div className="flex items-center gap-2 text-primary">
                        <ChevronRight className="w-4 h-4" />
                        <p className="font-semibold text-foreground text-sm">{r.jobrole}</p>
                      </div>
                      {r.department && <p className="text-xs text-muted-foreground">{r.department}</p>}
                      {r.description && <p className="text-xs text-muted-foreground line-clamp-2">{r.description}</p>}
                      <div className="mt-auto pt-2">
                        <StatusBadge status="processing" size="sm">{r.required_skills} required skills</StatusBadge>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </div>
      </TabPanel>

      {/* ===== VIEW DETAILS DIALOG ===== */}
      <Dialog open={!!detailItem} onOpenChange={() => setDetailItem(null)}>
        <DialogContent className="rounded-xl max-w-lg">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-3">{detailItem?.name} <StatusBadge status={detailItem && detailItem.gap >= 0 ? 'success' : 'warning'} label={detailItem ? getLevelLabel(detailItem.current) : ''} /></DialogTitle>
            <DialogDescription>{detailItem?.category}</DialogDescription>
          </DialogHeader>
          {detailItem && (
            <div className="flex flex-col gap-4 py-4">
              {detailItem.description && <p className="text-sm text-muted-foreground">{detailItem.description}</p>}
              <div className="grid grid-cols-3 gap-4">
                <div className="bg-muted/30 rounded-xl p-4 text-center">
                  <p className="text-xs font-medium text-muted-foreground mb-1">Required</p>
                  <p className="text-2xl font-semibold text-foreground">{detailItem.required}</p>
                  <p className="text-xs text-muted-foreground">{getLevelLabel(detailItem.required)}</p>
                </div>
                <div className="bg-muted/30 rounded-xl p-4 text-center">
                  <p className="text-xs font-medium text-muted-foreground mb-1">Current</p>
                  <p className="text-2xl font-semibold text-foreground">{detailItem.current}</p>
                  <p className="text-xs text-muted-foreground">{getLevelLabel(detailItem.current)}</p>
                </div>
                <div className="bg-muted/30 rounded-xl p-4 text-center">
                  <p className="text-xs font-medium text-muted-foreground mb-1">Gap</p>
                  <p className={`text-2xl font-semibold ${getGapColor(detailItem.gap)}`}>{detailItem.gap > 0 ? `+${detailItem.gap}` : detailItem.gap === 0 ? '—' : detailItem.gap}</p>
                  <p className="text-xs text-muted-foreground">{detailItem.gap > 0 ? 'Exceeds' : detailItem.gap < 0 ? 'Needs improvement' : 'On target'}</p>
                </div>
              </div>
              <div className="border-t border-border pt-4 flex flex-col gap-2 text-sm">
                <div className="flex justify-between"><span className="text-muted-foreground">Assessed on</span><span className="font-semibold text-foreground">{detailItem.date}</span></div>
                <div className="flex justify-between"><span className="text-muted-foreground">Assessed by</span><span className="font-semibold text-foreground">{detailItem.assessor}</span></div>
                <div className="flex justify-between"><span className="text-muted-foreground">Interest level</span><span className="font-semibold text-foreground">{detailItem.interest_level}/5</span></div>
              </div>
              <div className="flex gap-2 mt-2">
                <Button variant="outline" className="flex-1 gap-2" onClick={() => { setDetailItem(null); handleViewHistory(detailItem, detailItem.category) }}><History className="w-4 h-4" /> View history</Button>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* ===== HISTORY DIALOG ===== */}
      <Dialog open={!!historyItem} onOpenChange={() => { setHistoryItem(null); clearSkillHistory() }}>
        <DialogContent className="rounded-xl max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2"><Clock className="w-5 h-5" /> {historyItem?.name} — History</DialogTitle>
            <DialogDescription>{historyItem?.category}</DialogDescription>
          </DialogHeader>
          <div className="py-4">
            {skillHistoryLoading ? (
              <p className="text-sm text-muted-foreground text-center py-8">Loading history...</p>
            ) : skillHistory ? (
              <div className="flex flex-col gap-4">
                <div className="bg-muted/30 rounded-xl p-4">
                  <p className="text-xs font-semibold text-muted-foreground mb-2">Current state</p>
                  <div className="flex items-center gap-4">
                    <div className="flex items-center gap-1">
                      {[1, 2, 3, 4, 5].map(s => (
                        <Star key={s} className={`w-5 h-5 ${s <= skillHistory.skill.current_level ? 'text-primary fill-primary' : 'text-muted'}`} />
                      ))}
                    </div>
                    <span className="text-sm font-semibold">{getLevelLabel(skillHistory.skill.current_level)}</span>
                  </div>
                  <p className="text-xs text-muted-foreground mt-2">Last assessed by: {skillHistory.skill.assessor || 'System'}</p>
                </div>
                <div>
                  <p className="text-xs font-semibold text-muted-foreground mb-3">Timeline</p>
                  <div className="flex flex-col gap-0 relative">
                    <div className="absolute left-[7px] top-2 bottom-2 w-0.5 bg-border" />
                    {skillHistory.timeline.map((entry, i) => (
                      <div key={i} className="flex items-start gap-4 relative pl-6 pb-4">
                        <div className={`absolute left-0 top-1.5 w-4 h-4 rounded-full border-2 ${i === 0 ? 'bg-primary border-primary' : 'bg-background border-border'}`} />
                        <div>
                          <p className="text-sm font-semibold text-foreground">{entry.action}</p>
                          <p className="text-xs text-muted-foreground">Level {entry.level} — {entry.date} — by {entry.by}</p>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            ) : (
              <p className="text-sm text-muted-foreground text-center py-8">No history available.</p>
            )}
          </div>
        </DialogContent>
      </Dialog>

      {/* ===== ASSIGN DEVELOPMENT PLAN DIALOG ===== */}
      <Dialog open={planOpen} onOpenChange={setPlanOpen}>
        <DialogContent className="rounded-xl max-w-md">
          <DialogHeader>
            <DialogTitle>Assign development plan</DialogTitle>
            <DialogDescription>Creates an active development plan for {data?.employee.name}.</DialogDescription>
          </DialogHeader>
          <div className="flex flex-col gap-4 py-4">
            <div className="flex flex-col gap-1.5">
              <label htmlFor={`${ids}-plan-title`} className="text-xs font-medium text-muted-foreground">Plan title</label>
              <Input id={`${ids}-plan-title`} value={planForm.title} onChange={e => setPlanForm(p => ({ ...p, title: e.target.value }))} placeholder="Plan title" />
            </div>
            <div className="flex flex-col gap-1.5">
              <label htmlFor={`${ids}-plan-due`} className="text-xs font-medium text-muted-foreground">Target date</label>
              <Input id={`${ids}-plan-due`} type="date" value={planForm.due_date} onChange={e => setPlanForm(p => ({ ...p, due_date: e.target.value }))} />
            </div>
          </div>
          {actionError && <p role="alert" className="text-sm font-medium text-destructive">{actionError}</p>}
          <DialogFooter>
            <Button variant="outline" onClick={() => setPlanOpen(false)}>Cancel</Button>
            <Button onClick={submitPlan} disabled={saving || !planForm.title.trim()}>{saving ? 'Assigning...' : 'Assign'}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ===== ADD PROFESSIONAL CREDENTIAL DIALOG (QF14 wording) ===== */}
      <Dialog open={certOpen} onOpenChange={setCertOpen}>
        <DialogContent className="rounded-xl max-w-md">
          <DialogHeader>
            <DialogTitle>Add professional credential</DialogTitle>
            <DialogDescription>Records a professional credential for {data?.employee.name}.</DialogDescription>
          </DialogHeader>
          <div className="flex flex-col gap-4 py-4">
            <div className="flex flex-col gap-1.5">
              <label htmlFor={`${ids}-cert-name`} className="text-xs font-medium text-muted-foreground">Credential name</label>
              <Input id={`${ids}-cert-name`} value={certForm.name} onChange={e => setCertForm(p => ({ ...p, name: e.target.value }))} placeholder="e.g. AWS Solutions Architect" />
            </div>
            <div className="flex flex-col gap-1.5">
              <label htmlFor={`${ids}-cert-body`} className="text-xs font-medium text-muted-foreground">Issuing body</label>
              <Input id={`${ids}-cert-body`} value={certForm.issuing_body} onChange={e => setCertForm(p => ({ ...p, issuing_body: e.target.value }))} placeholder="e.g. Amazon Web Services" />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="flex flex-col gap-1.5">
                <label htmlFor={`${ids}-cert-issued`} className="text-xs font-medium text-muted-foreground">Issued date</label>
                <Input id={`${ids}-cert-issued`} type="date" value={certForm.issued_date} onChange={e => setCertForm(p => ({ ...p, issued_date: e.target.value }))} />
              </div>
              <div className="flex flex-col gap-1.5">
                <label htmlFor={`${ids}-cert-expiry`} className="text-xs font-medium text-muted-foreground">Expiry date</label>
                <Input id={`${ids}-cert-expiry`} type="date" value={certForm.expiry_date} onChange={e => setCertForm(p => ({ ...p, expiry_date: e.target.value }))} />
                <p className="text-xs text-muted-foreground">{NEVER_EXPIRES_HELP}</p>
              </div>
            </div>
          </div>
          {actionError && <p role="alert" className="text-sm font-medium text-destructive">{actionError}</p>}
          <DialogFooter>
            <Button variant="outline" onClick={() => setCertOpen(false)}>Cancel</Button>
            <Button onClick={submitCert} disabled={saving || !certForm.name.trim()}>{saving ? 'Adding...' : 'Add credential'}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ===== ADD EVIDENCE DIALOG ===== */}
      <Dialog open={evidenceOpen} onOpenChange={setEvidenceOpen}>
        <DialogContent className="rounded-xl max-w-md">
          <DialogHeader>
            <DialogTitle>Add evidence</DialogTitle>
            <DialogDescription>Attach supporting evidence for {data?.employee.name}.</DialogDescription>
          </DialogHeader>
          <div className="flex flex-col gap-4 py-4">
            <div className="flex flex-col gap-1.5">
              <label htmlFor={`${ids}-ev-title`} className="text-xs font-medium text-muted-foreground">Title</label>
              <Input id={`${ids}-ev-title`} value={evidenceForm.title} onChange={e => setEvidenceForm(p => ({ ...p, title: e.target.value }))} placeholder="e.g. Project portfolio" />
            </div>
            <div className="flex flex-col gap-1.5">
              <label htmlFor={`${ids}-ev-type`} className="text-xs font-medium text-muted-foreground">Type</label>
              <Select
                id={`${ids}-ev-type`}
                aria-label="Type"
                value={evidenceForm.evidence_type}
                onChange={v => setEvidenceForm(p => ({ ...p, evidence_type: v }))}
                options={[
                  { label: 'Document', value: 'document' },
                  { label: 'Certification', value: 'certification' },
                  { label: 'Project', value: 'project' },
                  { label: 'Endorsement', value: 'endorsement' },
                  { label: 'Training', value: 'training' },
                ]}
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <label htmlFor={`${ids}-ev-link`} className="text-xs font-medium text-muted-foreground">Link (optional)</label>
              <Input id={`${ids}-ev-link`} value={evidenceForm.link} onChange={e => setEvidenceForm(p => ({ ...p, link: e.target.value }))} placeholder="https://…" />
            </div>
            <div className="flex flex-col gap-1.5">
              <label htmlFor={`${ids}-ev-description`} className="text-xs font-medium text-muted-foreground">Description</label>
              <textarea id={`${ids}-ev-description`} value={evidenceForm.description} onChange={e => setEvidenceForm(p => ({ ...p, description: e.target.value }))} className="flex w-full rounded-md border border-input bg-background px-3 py-2 text-sm min-h-[80px] resize-none" placeholder="Notes about this evidence..." />
            </div>
          </div>
          {actionError && <p role="alert" className="text-sm font-medium text-destructive">{actionError}</p>}
          <DialogFooter>
            <Button variant="outline" onClick={() => setEvidenceOpen(false)}>Cancel</Button>
            <Button onClick={submitEvidence} disabled={saving || !evidenceForm.title.trim()}>{saving ? 'Adding...' : 'Add evidence'}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
