'use client'

import React, { useEffect, useState } from 'react'
import {
  Info,
  Plus,
  Search,
  Filter,
  Settings,
  MoreVertical,
  Users,
  CheckCircle2,
  Clock,
  X,
  ChevronRight,
  ChevronLeft,
  FileText,
  Activity,
  ClipboardList,
  Scale
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Select } from '@/components/ui/select'
import { StatusBadge } from '@/components/ui/status-badge'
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
import { useAssessmentWorkspace } from '@/hooks/use-assessment-workspace'
import { CmCandidateAssessments } from './cm-candidate-assessments'
// AI generation, review and publish. Mounted on the Campaigns tab because that
// is where an HR user already comes to create an assessment — a separate menu
// would need its own rights row to say the same thing twice.
import { CmAssessmentGenerator } from './cm-assessment-generator'
import { CmAssessmentAuthor } from './cm-assessment-author'
import { CmAssessmentConsole } from './cm-assessment-console'
import { useCompetencyStudio } from '@/hooks/use-competency-studio'
import { CampaignDetailTabs } from './campaign-detail-tabs'
import type { CampaignDetailTab } from './campaign-detail-tabs'
import { RecordReadersOnly } from './record-readers-only'
import { useRecordReadersGate } from '@/hooks/use-record-readers-gate'
import { MY_ASSESSMENT_LINK } from '@/lib/competency/record-readers'

function AssessmentWorkspaceScreen() {
  const [activeTab, setActiveTab] = useState('campaigns')
  // Frameworks come from the studio hook so the picker offers exactly what
  // Framework & Role Mapping publishes.
  const { frameworks } = useCompetencyStudio()
  const frameworkOptions = React.useMemo(
    () => [
      { label: 'No framework (ad-hoc)', value: '' },
      ...frameworks.map((framework) => ({ label: framework.name, value: String(framework.id) })),
    ],
    [frameworks],
  )
  // Opens on Overview: it is the first tab in the strip, and it is the one
  // that answers "how is this campaign going" without scanning a table.
  const [campaignTab, setCampaignTab] = useState('overview')
  
  const [createDialogOpen, setCreateDialogOpen] = useState(false)
  const [newCampaignName, setNewCampaignName] = useState('')
  // Was a hardcoded value="self" with a no-op onChange, so the picker looked
  // real but every campaign was created with whatever the server defaulted to.
  const [newCampaignType, setNewCampaignType] = useState('self')
  // Which framework the campaign assesses against - every assessment row
  // already carried a framework_id, the campaign that groups them did not.
  const [newCampaignFramework, setNewCampaignFramework] = useState('')
  const [newCampaignStartDate, setNewCampaignStartDate] = useState('')
  const [newCampaignEndDate, setNewCampaignEndDate] = useState('')

  const {
    metrics,
    campaigns,
    participants,
    selectedCycleId,
    loadParticipants,
    clearSelectedCycle,
    createCampaign,
    creating,
    error,
    tabLoading,
    tabRows,
    closedCampaigns,
    loadTab,
    reviewAssessment,
    reviewing,
  } = useAssessmentWorkspace()

  // ── FILTER OPTIONS COME FROM THE DATA ──────────────────────────────────────
  // Both of these were hardcoded lists. Deriving them means a status that exists
  // can always be filtered for, and a type that does not exist is never offered.
  //
  // `type` is null on every campaign today, so typeOptions correctly collapses to
  // "All Types" plus "Not set". THAT IS THE HONEST VIEW — the backend stopped
  // substituting a default for it, and the screen must not reintroduce one.
  const statusOptions = React.useMemo(() => {
    const seen = Array.from(new Set((campaigns ?? []).map((c) => c.status).filter(Boolean)))
    return [
      { label: 'All Status', value: 'all' },
      ...seen.map((s) => ({
        label: String(s).replace(/_/g, ' ').replace(/\b\w/g, (m) => m.toUpperCase()),
        value: String(s),
      })),
    ]
  }, [campaigns])

  const typeOptions = React.useMemo(() => {
    const seen = Array.from(new Set((campaigns ?? []).map((c) => c.type).filter(Boolean)))
    const hasUnset = (campaigns ?? []).some((c) => !c.type)
    return [
      { label: 'All Types', value: 'all' },
      ...seen.map((t) => ({ label: String(t), value: String(t) })),
      // Named, not hidden. A campaign with no type is a real state, and the only
      // state any campaign is currently in.
      ...(hasUnset ? [{ label: 'Not set', value: '__unset' }] : []),
    ]
  }, [campaigns])

  // Load the list for the active top tab (Participant Ratings / Calibration / Approvals / Closed).
  useEffect(() => {
    if (['participant', 'calibration', 'approvals', 'closed'].includes(activeTab)) {
      queueMicrotask(() => loadTab(activeTab))
    }
  }, [activeTab, loadTab])

  const handleCampaignClick = (id: string) => {
    loadParticipants(id)
  }

  const handleReview = async (id: string, action: 'approve' | 'calibrate' | 'reject') => {
    const res = await reviewAssessment(id, action)
    if (res.ok) loadTab(activeTab)
    else alert(res.message)
  }

  const handleCreateSubmit = async () => {
    if (!newCampaignName.trim()) return
    const res = await createCampaign({
      name: newCampaignName,
      type: newCampaignType,
      framework_id: newCampaignFramework ? Number(newCampaignFramework) : undefined,
      start_date: newCampaignStartDate || undefined,
      end_date: newCampaignEndDate || undefined,
    })
    if (res.ok) {
      setCreateDialogOpen(false)
      setNewCampaignName('')
      setNewCampaignType('self')
      setNewCampaignFramework('')
      setNewCampaignStartDate('')
      setNewCampaignEndDate('')
    } else {
      alert(res.message)
    }
  }

  /*
   * THE FILTERS THAT WERE NEVER WIRED.
   *
   * statusOptions and typeOptions above are carefully DERIVED from the data,
   * with a long comment explaining why a hardcoded list was wrong - and then
   * neither Select was given a `value` or an `onChange`, and neither search box
   * was given either. All four opened, accepted a choice, and did nothing.
   *
   * A filter that visibly accepts input and does not filter is worse than none:
   * the reader believes the list in front of them is the filtered one.
   */
  const [cycleSearch, setCycleSearch] = useState('')
  const [cycleStatus, setCycleStatus] = useState('all')
  const [cycleType, setCycleType] = useState('all')
  const [participantSearch, setParticipantSearch] = useState('')

  const visibleCampaigns = React.useMemo(() => {
    const term = cycleSearch.trim().toLowerCase()
    return (campaigns ?? []).filter((c) => {
      if (cycleStatus !== 'all' && String(c.status) !== cycleStatus) return false
      // '__unset' is the sentinel typeOptions emits for a campaign with no
      // type - which is every campaign today. It matches a null, not a string.
      if (cycleType === '__unset' && c.type) return false
      if (cycleType !== 'all' && cycleType !== '__unset' && String(c.type ?? '') !== cycleType) return false
      if (term && !String(c.name ?? '').toLowerCase().includes(term)) return false
      return true
    })
  }, [campaigns, cycleSearch, cycleStatus, cycleType])

  const visibleParticipants = React.useMemo(() => {
    const term = participantSearch.trim().toLowerCase()
    if (!term) return participants ?? []
    return (participants ?? []).filter((person) =>
      String(person.name ?? '').toLowerCase().includes(term)
      || String(person.role ?? '').toLowerCase().includes(term),
    )
  }, [participants, participantSearch])

  const activeCampaign = campaigns.find(c => c.id === selectedCycleId)

  return (
    <div className="flex flex-col gap-6 p-6 min-h-max">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-foreground flex items-center gap-2">
            Assessment & Calibration Workspace <Info className="w-5 h-5 text-muted-foreground" />
          </h1>
          <p className="text-sm text-muted-foreground mt-1">
            Manage assessment campaigns, ratings, and calibration for competency evaluations.
          </p>
        </div>
        <div className="flex items-center gap-3">
          {/* No configuration screen exists for assessment campaigns - there is
              no route, no table and no dialog behind this. Disabled and labelled
              rather than removed, so the intent survives for whoever builds it. */}
          <Button
            variant="outline"
            className="h-10 px-4 rounded-xl font-semibold border-border bg-background gap-2"
            disabled
            title="Not available yet - campaigns have no configuration screen."
          >
            <Settings className="w-4 h-4" /> View Configuration
          </Button>
          
          <Button 
            className="bg-primary text-primary-foreground hover:bg-primary/90 font-bold h-10 px-4 flex items-center gap-2 rounded-xl shadow-md shadow-primary/20"
            onClick={() => setCreateDialogOpen(true)}
          >
            <Plus className="w-4 h-4 stroke-[3]" /> New Assessment Campaign
          </Button>
        </div>
      </div>

      {error && (
        <div className="bg-destructive/10 text-destructive p-3 rounded-lg text-sm font-medium">
          {error}
        </div>
      )}

      {/* Summary Cards */}
      <div className="grid grid-cols-4 gap-4">
        <div className="bg-card/50 backdrop-blur-xl border border-primary/10 rounded-2xl p-5 shadow-sm flex items-center gap-4">
          <div className="w-12 h-12 rounded-xl bg-primary/10 flex items-center justify-center text-primary">
            <ClipboardList className="w-6 h-6" />
          </div>
          <div>
            <p className="text-sm font-semibold text-muted-foreground">Active Campaigns</p>
            <p className="text-2xl font-bold text-foreground">{metrics?.active_campaigns || 0}</p>
          </div>
        </div>
        
        <div className="bg-card/50 backdrop-blur-xl border border-primary/10 rounded-2xl p-5 shadow-sm flex items-center gap-4">
          <div className="relative w-12 h-12 rounded-full flex items-center justify-center shrink-0">
            <svg className="absolute inset-0 w-full h-full -rotate-90">
              <circle cx="50%" cy="50%" r="46%" className="stroke-muted fill-none stroke-[4px]" />
              <circle cx="50%" cy="50%" r="46%" className="stroke-green-500 fill-none stroke-[4px]" strokeDasharray={`${metrics?.overall_completion_percent || 0}, 100`} />
            </svg>
            <span className="text-sm font-bold text-foreground z-10">{metrics?.overall_completion_percent || 0}%</span>
          </div>
          <div>
            <p className="text-sm font-semibold text-muted-foreground">Overall Completion</p>
            <p className="text-xs font-bold text-foreground mt-1">{metrics?.completed_assessments || 0} / {metrics?.total_assessments || 0} Completed</p>
          </div>
        </div>

        <div className="bg-card/50 backdrop-blur-xl border border-primary/10 rounded-2xl p-5 shadow-sm flex items-center gap-4">
          <div className="w-12 h-12 rounded-xl bg-primary/10 flex items-center justify-center text-primary">
            <Users className="w-6 h-6" />
          </div>
          <div>
            <p className="text-sm font-semibold text-muted-foreground">Pending Manager Ratings</p>
            <p className="text-2xl font-bold text-foreground">{metrics?.pending_manager_ratings || 0}</p>
          </div>
        </div>

        <div className="bg-card/50 backdrop-blur-xl border border-primary/10 rounded-2xl p-5 shadow-sm flex items-center gap-4">
          <div className="w-12 h-12 rounded-xl bg-orange-500/10 flex items-center justify-center text-warning">
            <Scale className="w-6 h-6" />
          </div>
          <div>
            <p className="text-sm font-semibold text-muted-foreground">Pending Calibration</p>
            <p className="text-2xl font-bold text-foreground">{metrics?.pending_calibration || 0}</p>
          </div>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex items-center gap-8 border-b border-border px-2 mt-2">
        {/* THE ID IS EXPLICIT, NOT DERIVED FROM THE LABEL.
            It used to be `tab.toLowerCase().split(' ')[0]`, so renaming
            "Campaigns" to "Review Cycles" silently changed the id from
            `campaigns` to `review` and every `activeTab === 'campaigns'` check
            stopped matching - the tab would render and show nothing. A display
            string is not a key. */}
        {([
          ['campaigns', 'Review Cycles'],
          ['candidates', 'Candidate Assessments'],
          ['participant', 'Participant Ratings'],
          ['calibration', 'Calibration'],
          ['approvals', 'Approvals'],
          ['closed', 'Closed Cycles'],
        ] as [string, string][]).map(([id, tab]) => {
          const isActive = id === activeTab
          return (
            <button
              key={id}
              onClick={() => { setActiveTab(id); clearSelectedCycle(); }}
              className={`pb-3 text-sm font-semibold transition-colors relative ${isActive ? 'text-primary' : 'text-muted-foreground hover:text-foreground'}`}
            >
              {tab}
              {isActive && (
                <div className="absolute bottom-0 left-0 w-full h-0.5 bg-primary rounded-t-full" />
              )}
            </button>
          )
        })}
      </div>

      {/* CANDIDATES — the recruitment side of assessment.
          Everything below this tab (paper generation, the magic link, the AI
          marking, the pass decision) already existed and had no way in: an
          invitation needs an exam template for the job role, and there was no
          screen to create one. */}
      {activeTab === 'candidates' && <CmCandidateAssessments />}

      {/* Main Studio Area */}
      {activeTab === 'campaigns' && (
        <div className="mb-4 flex flex-col gap-6">
          <CmAssessmentGenerator />
          {/* The same draft, written by a person: no AI key, no cost. It lands in the console below like a generated one. */}
          <CmAssessmentAuthor />
          {/* The generator only ever showed a four-row summary of what it wrote.
              This is where the questions themselves become readable, where a
              test gets assigned, where a written answer gets marked, and where
              a result becomes a rating. */}
          <CmAssessmentConsole />
        </div>
      )}

      {/* The ratings table below belongs to the four review-cycle tabs. The
          candidate tab renders its own screen above and nothing else, or this
          would show an empty Participant Ratings table underneath it. */}
      {activeTab === 'candidates' ? null : activeTab === 'campaigns' ? (
        <div className="w-full overflow-x-auto pb-4 g2g-scrollbar">
          <div className="flex gap-6 items-stretch min-w-[1000px] h-[700px]">
            
            {/* Left/Main Area: Campaigns List */}
            <div className={`flex flex-col bg-card/90 backdrop-blur-2xl border border-primary/10 rounded-2xl shadow-sm overflow-hidden h-full transition-all duration-300 ${selectedCycleId ? 'w-1/2' : 'w-full'}`}>
              <div className="p-4 border-b border-primary/10 flex items-center justify-between bg-card z-10 shrink-0">
                <div className="flex items-center gap-2 w-64">
                  <div className="relative flex-1">
                    <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
                    <Input
                      placeholder="Search review cycles..."
                      className="h-9 pl-8 bg-background border-border"
                      value={cycleSearch}
                      onChange={(event) => setCycleSearch(event.target.value)}
                    />
                  </div>
                </div>
                <div className="flex items-center gap-3">
                  {/* DERIVED FROM THE DATA, NOT LISTED HERE.
                      The status list was hardcoded to two values when the data
                      holds four (open, in_progress, completed, overdue), so two
                      real states could never be filtered for. The type list
                      offered "Self + Manager" — a value NO campaign has, because
                      `type` is null on every one of them. A filter that offers a
                      value nothing matches is worse than no filter: it reports an
                      empty result as "none found" rather than "never set". */}
                  <Select
                    options={statusOptions}
                    placeholder="Status"
                    className="h-9 bg-background w-32"
                    value={cycleStatus}
                    onChange={setCycleStatus}
                  />
                  <Select
                    options={typeOptions}
                    placeholder="Assessment Type"
                    className="h-9 bg-background w-44"
                    value={cycleType}
                    onChange={setCycleType}
                  />
                  {/* The two selects to the left ARE the filters this list has,
                      so there were no more to show. */}
                  <Button
                    variant="outline"
                    className="h-9 px-3 gap-2 bg-background border-border text-sm"
                    disabled
                    title="No further filters - status and type are the only ones this list supports."
                  >
                    <Filter className="w-3.5 h-3.5" /> More Filters
                  </Button>
                </div>
              </div>

              <div className="flex-1 overflow-auto g2g-scrollbar relative z-10">
                <Table className="w-full text-sm">
                  <TableHeader className="bg-muted/30 border-b border-primary/10 sticky top-0 z-20">
                    <TableRow className="hover:bg-transparent">
                      <TableHead className="px-4 py-3 font-bold text-foreground">Campaign Name</TableHead>
                      {!selectedCycleId && <TableHead className="px-4 py-3 font-bold text-foreground">Assessment Type</TableHead>}
                      <TableHead className="px-4 py-3 font-bold text-foreground text-center">Participants</TableHead>
                      {!selectedCycleId && <TableHead className="px-4 py-3 font-bold text-foreground">Completion</TableHead>}
                      <TableHead className="px-4 py-3 font-bold text-foreground">Status</TableHead>
                      {!selectedCycleId && <TableHead className="px-4 py-3 font-bold text-foreground">Due Date</TableHead>}
                      <TableHead className="w-16 text-center font-bold text-foreground"></TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody className="divide-y divide-primary/5">
                    {visibleCampaigns.map((row) => (
                      <TableRow key={row.id} className={`hover:bg-muted/30 cursor-pointer ${selectedCycleId === row.id ? 'bg-primary/5' : ''}`} onClick={() => handleCampaignClick(row.id)}>
                        <TableCell className="px-4 py-4 font-medium text-foreground">
                          <div className="flex items-center gap-3">
                            <div className={`w-2 h-2 rounded-full ${row.status === 'Completed' ? 'bg-success' : 'bg-primary'}`} />
                            {row.name}
                          </div>
                        </TableCell>
                        {!selectedCycleId && (
                          <TableCell className="px-4 py-4 text-muted-foreground">
                            {row.type}
                          </TableCell>
                        )}
                        <TableCell className="px-4 py-4 text-center font-semibold">
                          {row.participants}
                        </TableCell>
                        {!selectedCycleId && (
                          <TableCell className="px-4 py-4">
                            <div className="flex items-center gap-3">
                              <span className="text-xs font-bold w-8">{row.completion}%</span>
                              <div className="flex-1 h-1.5 bg-muted rounded-full overflow-hidden">
                                <div className={`h-full rounded-full ${row.completion === 100 ? 'bg-success' : 'bg-primary'}`} style={{ width: `${row.completion}%` }} />
                              </div>
                            </div>
                          </TableCell>
                        )}
                        <TableCell className="px-4 py-4">
                          <StatusBadge status={row.status === 'Completed' ? 'success' : 'info'} label={row.status} />
                        </TableCell>
                        {!selectedCycleId && (
                          <TableCell className="px-4 py-4 text-muted-foreground">
                            {row.date}
                          </TableCell>
                        )}
                        <TableCell className="px-4 py-4 text-center" onClick={(e) => e.stopPropagation()}>
                          <DropdownMenu>
                            <DropdownMenuTrigger className="w-8 h-8 flex items-center justify-center rounded-md hover:bg-muted text-muted-foreground hover:text-foreground outline-none transition-colors mx-auto">
                              <MoreVertical className="w-4 h-4" />
                            </DropdownMenuTrigger>
                            <DropdownMenuContent align="end">
                              {/* Opens the cycle the row describes. Editing a
                                  campaign has no endpoint - the API creates and
                                  reviews cycles but does not update them - so that
                                  item says so instead of opening a form that
                                  cannot save. */}
                              <DropdownMenuItem onSelect={() => setActiveTab('participant')}>
                                View participants
                              </DropdownMenuItem>
                              <DropdownMenuItem disabled>
                                Edit campaign (no endpoint yet)
                              </DropdownMenuItem>
                            </DropdownMenuContent>
                          </DropdownMenu>
                        </TableCell>
                      </TableRow>
                    ))}
                    {visibleCampaigns.length === 0 && (
                      <TableRow>
                        {/* NOT "no campaigns found". Two instruments on this
                            screen measure capability and they are easily
                            confused, so the empty state says which one this is
                            and how it differs from the other. */}
                        <TableCell colSpan={7} className="py-12 text-center">
                          <p className="text-sm font-semibold text-foreground">No review cycles yet</p>
                          <p className="mx-auto mt-1 max-w-md text-xs text-muted-foreground">
                            A review cycle asks managers to rate their team against a framework over a
                            set period. That is different from an <strong>assessment</strong>, which
                            people sit and answer themselves — a cycle can use one as its evidence.
                          </p>
                        </TableCell>
                      </TableRow>
                    )}
                  </TableBody>
                </Table>
              </div>
              <div className="p-3 border-t border-border flex items-center justify-between text-xs text-muted-foreground bg-card">
                <span className="tabular-nums">
                  Showing {visibleCampaigns.length} review cycle{visibleCampaigns.length === 1 ? '' : 's'}
                  {/* Named explicitly when filtered, so an empty list reads as
                      "nothing matches" rather than "there is nothing". */}
                  {visibleCampaigns.length !== campaigns.length && ` of ${campaigns.length}`}
                </span>
                <div className="flex items-center gap-2">
                  {/* THIS LIST IS NOT PAGINATED - the line to the left says
                      "Showing {campaigns.length}", i.e. all of them. Three live-
                      looking pager buttons implied pages that do not exist, so
                      they are disabled and the page number is an indicator. */}
                  <Button variant="outline" size="sm" className="h-7 w-7 p-0" disabled title="All cycles are shown"><ChevronLeft className="w-4 h-4" /></Button>
                  <span
                    aria-current="page"
                    className="flex h-7 w-7 items-center justify-center rounded-md border border-primary bg-primary text-xs font-semibold tabular-nums text-primary-foreground"
                  >
                    1
                  </span>
                  <Button variant="outline" size="sm" className="h-7 w-7 p-0" disabled title="All cycles are shown"><ChevronRight className="w-4 h-4" /></Button>
                </div>
              </div>
            </div>

            {/* Right Sidebar: Campaign Details */}
            {selectedCycleId && (
              <div className="flex-1 flex flex-col bg-card/90 backdrop-blur-2xl border border-primary/10 rounded-2xl shadow-sm overflow-hidden h-full">
                <div className="p-5 border-b border-primary/10 flex flex-col gap-3 bg-card z-10 shrink-0 relative">
                  <Button 
                    variant="ghost" 
                    className="absolute top-4 right-4 h-8 w-8 p-0 text-muted-foreground hover:text-foreground"
                    onClick={clearSelectedCycle}
                  >
                    <X className="w-4 h-4" />
                  </Button>
                  <div className="flex justify-between items-start pr-8">
                    <div>
                      <h2 className="text-xl font-bold text-foreground">
                        {activeCampaign?.name}
                      </h2>
                      <p className="text-sm text-muted-foreground mt-1">
                        {activeCampaign?.type} • {activeCampaign?.framework_name || 'No framework'} • {activeCampaign?.participants} Participants • Due: {activeCampaign?.date}
                      </p>
                    </div>
                    <StatusBadge status={activeCampaign?.status === 'Completed' ? 'success' : 'info'} label={activeCampaign?.status || 'In Progress'} />
                  </div>
                  
                  {/* Internal Tabs */}
                  <div className="flex items-center gap-6 mt-2 border-b border-border/50">
                    {/*
                      * IDS ARE DECLARED, NOT DERIVED FROM THE LABEL.
                      *
                      * This read `tab.toLowerCase().split(' ')[0]`, so "Audit
                      * Trail" became "audit" and the placeholder below printed
                      * "we are currently building the audit functionality" — a
                      * tab that could not say its own name. Renaming any label
                      * silently repointed its tab.
                      *
                      * The count badges that used to sit here rendered a
                      * literal 5 on Ratings and Calibration, in every campaign,
                      * in every tenant. There is no count in the campaign list
                      * response to put there, so there is no badge.
                      */}
                    {([
                      { id: 'overview', label: 'Overview' },
                      { id: 'participants', label: 'Participants' },
                      { id: 'ratings', label: 'Ratings' },
                      { id: 'calibration', label: 'Calibration' },
                      { id: 'audit', label: 'Audit Trail' },
                    ] as const).map(tab => {
                      const isActive = tab.id === campaignTab
                      return (
                        <button
                          key={tab.id}
                          onClick={() => setCampaignTab(tab.id)}
                          className={`pb-2 text-xs font-semibold transition-colors relative ${isActive ? 'text-primary' : 'text-muted-foreground hover:text-foreground'}`}
                        >
                          {tab.label}
                          {isActive && (
                            <div className="absolute bottom-0 left-0 w-full h-0.5 bg-primary rounded-t-full" />
                          )}
                        </button>
                      )
                    })}
                  </div>
                </div>

                <div className="flex-1 overflow-auto g2g-scrollbar relative z-10 p-4">
                  {campaignTab === 'participants' ? (
                    <div className="flex flex-col h-full">
                      <div className="flex items-center justify-between mb-4">
                        <div className="relative w-64">
                          <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
                          <Input
                            placeholder="Search employee..."
                            className="h-9 pl-8 bg-background border-border"
                            value={participantSearch}
                            onChange={(event) => setParticipantSearch(event.target.value)}
                          />
                        </div>
                        <div className="flex items-center gap-2">
                          {/* The search box to the left is this table's only
                              filter; there is no second filter set behind this. */}
                          <Button
                            variant="outline"
                            className="h-9 text-xs gap-2"
                            disabled
                            title="No further filters - search is the only one this table supports."
                          >
                            <Filter className="w-3.5 h-3.5" /> Filters
                          </Button>
                          {/* A DEAD CONTROL, NOW HONEST ABOUT IT. This was a
                              dropdown whose only option was its own placeholder —
                              it looked operable and did nothing. Disabled and
                              labelled rather than removed, so the intent stays
                              visible: a control that looks live and does nothing
                              is worse than one that says it is unavailable. */}
                          {/* A DEAD CONTROL, HONEST ABOUT IT. Rendered as a
                              disabled button rather than a Select, because Select
                              has no `disabled` prop — a disabled-looking dropdown
                              that still opens is worse than one that plainly
                              cannot be pressed. */}
                          <Button
                            variant="outline"
                            disabled
                            title="Bulk actions are not implemented yet"
                            className="h-9 w-52 justify-start text-muted-foreground"
                          >
                            Bulk actions — not available yet
                          </Button>
                        </div>
                      </div>

                      <div className="border border-border rounded-xl overflow-hidden">
                        <Table className="w-full text-sm">
                          <TableHeader className="bg-muted/30 border-b border-primary/10">
                            <TableRow className="hover:bg-transparent">
                              <TableHead className="w-10 text-center"><input type="checkbox" className="rounded border-border" /></TableHead>
                              <TableHead className="px-4 py-3 font-bold text-foreground">Employee</TableHead>
                              <TableHead className="px-4 py-3 font-bold text-foreground">Role</TableHead>
                              <TableHead className="px-4 py-3 text-center font-bold text-foreground">Self</TableHead>
                              <TableHead className="px-4 py-3 text-center font-bold text-foreground">Manager</TableHead>
                              <TableHead className="px-4 py-3 font-bold text-foreground">Status</TableHead>
                              <TableHead className="w-10"></TableHead>
                            </TableRow>
                          </TableHeader>
                          <TableBody className="divide-y divide-primary/5">
                            {visibleParticipants.map((row, i) => (
                              <TableRow key={row.assessment_id} className="hover:bg-muted/30">
                                <TableCell className="text-center">
                                  <input type="checkbox" className="rounded border-border" />
                                </TableCell>
                                <TableCell className="px-4 py-3">
                                  <div className="flex items-center gap-3">
                                    <div className="w-8 h-8 rounded-full bg-primary/10 flex items-center justify-center text-xs font-bold text-primary shrink-0">
                                      {row.initials}
                                    </div>
                                    <div>
                                      <p className="font-bold text-foreground text-xs leading-none">{row.name}</p>
                                      <p className="text-[10px] text-muted-foreground mt-1">{row.emp_id}</p>
                                    </div>
                                  </div>
                                </TableCell>
                                <TableCell className="px-4 py-3 text-xs text-muted-foreground">
                                  {row.role}
                                </TableCell>
                                <TableCell className="px-4 py-3 text-center">
                                  {row.self ? <CheckCircle2 className="w-4 h-4 text-success mx-auto" /> : <Clock className="w-4 h-4 text-warning mx-auto" />}
                                  {row.self && row.self_date && <span className="text-[10px] text-muted-foreground block mt-1">{row.self_date}</span>}
                                </TableCell>
                                <TableCell className="px-4 py-3 text-center">
                                  {row.manager ? <CheckCircle2 className="w-4 h-4 text-success mx-auto" /> : <Clock className="w-4 h-4 text-warning mx-auto" />}
                                  {row.manager && row.manager_date ? <span className="text-[10px] text-muted-foreground block mt-1">{row.manager_date}</span> : <span className="text-[10px] text-muted-foreground block mt-1">--</span>}
                                </TableCell>
                                <TableCell className="px-4 py-3">
                                  <StatusBadge 
                                    status={row.status.includes('Calibration') ? 'default' : row.status === 'Completed' ? 'success' : 'warning'} 
                                    label={row.status} 
                                  />
                                </TableCell>
                                <TableCell className="px-4 py-3 text-center">
                                  {/* Per-participant actions need a participant
                                      endpoint that does not exist; the row's own
                                      Approve/Calibrate buttons are the real
                                      actions and they are wired. */}
                                  <Button
                                    variant="ghost"
                                    className="h-6 w-6 p-0 text-muted-foreground"
                                    disabled
                                    title="No per-participant actions yet - use Approve or Calibrate on the row."
                                  >
                                    <MoreVertical className="w-3.5 h-3.5" />
                                  </Button>
                                </TableCell>
                              </TableRow>
                            ))}
                            {visibleParticipants.length === 0 && (
                              <TableRow>
                                <TableCell colSpan={7} className="h-32 text-center text-muted-foreground">
                                  No participants found for this campaign.
                                </TableCell>
                              </TableRow>
                            )}
                          </TableBody>
                        </Table>
                      </div>

                      <div className="mt-auto pt-4 flex items-center justify-between">
                        <span className="text-xs text-muted-foreground">0 participants selected</span>
                        <div className="flex items-center gap-2">
                          {/* Send Reminder has no endpoint - there is no bulk
                              notification route for campaign participants. The other
                              two do: both are tabs of this same screen, and this is
                              simply the shortcut the buttons always implied. */}
                          <Button
                            variant="outline"
                            className="h-8 text-xs"
                            disabled
                            title="Not available yet - there is no reminder endpoint for participants."
                          >
                            <FileText className="w-3.5 h-3.5 mr-2" /> Send Reminder
                          </Button>
                          <Button
                            variant="outline"
                            className="h-8 text-xs"
                            onClick={() => setActiveTab('participant')}
                          >
                            <Activity className="w-3.5 h-3.5 mr-2" /> View Ratings
                          </Button>
                          <Button
                            className="h-8 text-xs bg-primary text-primary-foreground hover:bg-primary/90"
                            onClick={() => setActiveTab('calibration')}
                          >
                            Start Calibration
                          </Button>
                        </div>
                      </div>
                    </div>
                  ) : (
                    /* The four tabs that said "coming soon" for four endpoints
                       that were already finished. Each loads only its own, and
                       only once opened. */
                    <CampaignDetailTabs
                      cycleId={selectedCycleId}
                      tab={campaignTab as CampaignDetailTab}
                    />
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
      ) : (
        <div className="bg-card/90 backdrop-blur-2xl border border-primary/10 rounded-2xl shadow-sm overflow-hidden mt-2">
          <div className="p-4 border-b border-primary/10 flex items-center justify-between">
            <h2 className="text-base font-bold text-foreground">
              {activeTab === 'participant' ? 'Participant Ratings'
                : activeTab === 'calibration' ? 'Calibration Queue'
                : activeTab === 'approvals' ? 'Approvals'
                : 'Closed Campaigns'}
            </h2>
            <span className="text-xs text-muted-foreground">
              {activeTab === 'closed' ? `${closedCampaigns.length} cycle(s)` : `${tabRows.length} record(s)`}
            </span>
          </div>

          {tabLoading ? (
            <div className="p-12 text-center text-muted-foreground text-sm">Loading…</div>
          ) : activeTab === 'closed' ? (
            closedCampaigns.length === 0 ? (
              <div className="p-12 text-center text-muted-foreground text-sm">No closed campaigns yet.</div>
            ) : (
              <div className="overflow-x-auto g2g-scrollbar">
                <Table className="w-full text-sm">
                  <TableHeader className="bg-muted/30 border-b border-primary/10">
                    <TableRow className="hover:bg-transparent">
                      <TableHead className="px-4 py-3 font-bold text-foreground">Campaign</TableHead>
                      <TableHead className="px-4 py-3 font-bold text-foreground">Framework</TableHead>
                      <TableHead className="px-4 py-3 font-bold text-foreground text-center">Participants</TableHead>
                      <TableHead className="px-4 py-3 font-bold text-foreground">Completion</TableHead>
                      <TableHead className="px-4 py-3 font-bold text-foreground">Period</TableHead>
                      <TableHead className="px-4 py-3 font-bold text-foreground">Status</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody className="divide-y divide-primary/5">
                    {closedCampaigns.map(c => (
                      <TableRow key={c.id} className="hover:bg-muted/30">
                        <TableCell className="px-4 py-4 font-medium text-foreground">{c.name}</TableCell>
                        <TableCell className="px-4 py-4 text-muted-foreground">{c.framework_name || '—'}</TableCell>
                        <TableCell className="px-4 py-4 text-center font-semibold">{c.participants}</TableCell>
                        <TableCell className="px-4 py-4">
                          <div className="flex items-center gap-3">
                            <span className="text-xs font-bold w-8">{c.completion}%</span>
                            <div className="flex-1 h-1.5 bg-muted rounded-full overflow-hidden max-w-[120px]">
                              <div className="h-full rounded-full bg-success" style={{ width: `${c.completion}%` }} />
                            </div>
                          </div>
                        </TableCell>
                        <TableCell className="px-4 py-4 text-muted-foreground text-xs">{c.start_date || '—'} → {c.date}</TableCell>
                        <TableCell className="px-4 py-4"><StatusBadge status="success" label="Closed" /></TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            )
          ) : tabRows.length === 0 ? (
            <div className="p-12 text-center text-muted-foreground text-sm">
              {activeTab === 'calibration' ? 'No assessments awaiting calibration.'
                : activeTab === 'approvals' ? 'No assessments awaiting approval.'
                : 'No participant ratings found.'}
            </div>
          ) : (
            <div className="overflow-x-auto g2g-scrollbar">
              <Table className="w-full text-sm">
                <TableHeader className="bg-muted/30 border-b border-primary/10">
                  <TableRow className="hover:bg-transparent">
                    <TableHead className="px-4 py-3 font-bold text-foreground">Employee</TableHead>
                    <TableHead className="px-4 py-3 font-bold text-foreground">Role</TableHead>
                    <TableHead className="px-4 py-3 font-bold text-foreground">Campaign</TableHead>
                    <TableHead className="px-4 py-3 text-center font-bold text-foreground">Score</TableHead>
                    <TableHead className="px-4 py-3 text-center font-bold text-foreground">Self</TableHead>
                    <TableHead className="px-4 py-3 text-center font-bold text-foreground">Manager</TableHead>
                    <TableHead className="px-4 py-3 font-bold text-foreground">Status</TableHead>
                    {(activeTab === 'calibration' || activeTab === 'approvals') && <TableHead className="px-4 py-3 text-center font-bold text-foreground">Action</TableHead>}
                  </TableRow>
                </TableHeader>
                <TableBody className="divide-y divide-primary/5">
                  {tabRows.map(row => (
                    <TableRow key={row.assessment_id} className="hover:bg-muted/30">
                      <TableCell className="px-4 py-3">
                        <div className="flex items-center gap-3">
                          <div className="w-8 h-8 rounded-full bg-primary/10 flex items-center justify-center text-xs font-bold text-primary shrink-0">{row.initials}</div>
                          <div>
                            <p className="font-bold text-foreground text-xs leading-none">{row.name}</p>
                            <p className="text-[10px] text-muted-foreground mt-1">{row.emp_id}</p>
                          </div>
                        </div>
                      </TableCell>
                      <TableCell className="px-4 py-3 text-xs text-muted-foreground max-w-[220px] truncate">{row.role}</TableCell>
                      <TableCell className="px-4 py-3 text-xs text-muted-foreground">{row.campaign}</TableCell>
                      <TableCell className="px-4 py-3 text-center font-semibold text-foreground">{row.score != null ? row.score.toFixed(1) : '—'}</TableCell>
                      <TableCell className="px-4 py-3 text-center">
                        {row.self ? <CheckCircle2 className="w-4 h-4 text-success mx-auto" /> : <Clock className="w-4 h-4 text-warning mx-auto" />}
                      </TableCell>
                      <TableCell className="px-4 py-3 text-center">
                        {row.manager ? <CheckCircle2 className="w-4 h-4 text-success mx-auto" /> : <Clock className="w-4 h-4 text-warning mx-auto" />}
                      </TableCell>
                      <TableCell className="px-4 py-3">
                        <StatusBadge
                          status={row.review_status === 'reviewed' ? 'success' : row.review_status === 'pending_review' ? 'warning' : row.status === 'completed' ? 'info' : 'default'}
                          label={row.review_status === 'reviewed' ? 'Reviewed' : row.review_status === 'pending_review' ? 'Pending Calibration' : row.status.replace('_', ' ')}
                        />
                      </TableCell>
                      {(activeTab === 'calibration' || activeTab === 'approvals') && (
                        <TableCell className="px-4 py-3 text-center">
                          <div className="flex items-center gap-2 justify-center">
                            <Button
                              size="sm" disabled={reviewing}
                              onClick={() => handleReview(row.assessment_id, activeTab === 'calibration' ? 'calibrate' : 'approve')}
                              className="h-7 text-xs bg-success/10 text-success border border-success/20 hover:bg-success/20"
                            >
                              {activeTab === 'calibration' ? 'Mark Calibrated' : 'Approve'}
                            </Button>
                          </div>
                        </TableCell>
                      )}
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </div>
      )}

      {/* Create Campaign Dialog */}
      <Dialog open={createDialogOpen} onOpenChange={setCreateDialogOpen}>
        <DialogContent className="rounded-2xl">
          <DialogHeader>
            <DialogTitle>New Assessment Campaign</DialogTitle>
            <DialogDescription>
              Create a new assessment cycle to evaluate competencies.
            </DialogDescription>
          </DialogHeader>
          <div className="flex flex-col gap-4 py-4">
            <div className="flex flex-col gap-1.5">
              <label className="text-xs font-semibold text-muted-foreground">Campaign Name</label>
              <Input 
                value={newCampaignName} 
                onChange={e => setNewCampaignName(e.target.value)} 
                placeholder="e.g. Q3 2025 Performance Review" 
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <label className="text-xs font-semibold text-muted-foreground">Type</label>
              <Select
                options={[
                  { label: 'Self + Manager', value: 'self' },
                  { label: '360 Degree Review', value: '360' },
                ]}
                value={newCampaignType}
                onChange={setNewCampaignType}
                aria-label="Campaign type"
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <label className="text-xs font-semibold text-muted-foreground">Framework</label>
              <Select
                options={frameworkOptions}
                value={newCampaignFramework}
                onChange={setNewCampaignFramework}
                placeholder="Select framework"
                aria-label="Framework"
              />
              <p className="text-[11px] text-muted-foreground">
                Sets which competencies the campaign rates against. Leave blank for an ad-hoc campaign.
              </p>
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div className="flex flex-col gap-1.5">
                <label className="text-xs font-semibold text-muted-foreground">Start Date</label>
                <Input 
                  type="date" 
                  value={newCampaignStartDate} 
                  onChange={e => setNewCampaignStartDate(e.target.value)} 
                />
              </div>
              <div className="flex flex-col gap-1.5">
                <label className="text-xs font-semibold text-muted-foreground">End Date</label>
                <Input 
                  type="date" 
                  value={newCampaignEndDate} 
                  onChange={e => setNewCampaignEndDate(e.target.value)} 
                />
              </div>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setCreateDialogOpen(false)}>Cancel</Button>
            <Button onClick={handleCreateSubmit} disabled={!newCampaignName.trim() || creating}>
              {creating ? 'Creating...' : 'Create Campaign'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}

/**
 * The campaigns, their participants and the review queue are everybody's assessments, so the server answers them only to the people who read people records (QF24). Somebody else is told
 * where their own assessments are (My Assessment) and this screen never starts, so it never asks for what it would be refused.
 */
export function CmAssessmentWorkspace() {
  const { allowed, openOwn } = useRecordReadersGate(MY_ASSESSMENT_LINK)

  return (
    <RecordReadersOnly allowed={allowed} screen="The assessment workspace" own={{ label: 'My Assessment', holds: 'the assessments assigned to you', onOpen: openOwn }}>
      <AssessmentWorkspaceScreen />
    </RecordReadersOnly>
  )
}
