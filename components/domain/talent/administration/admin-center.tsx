'use client'

import React, { useState, useEffect, useCallback, useRef } from 'react'
import {
  Search,
  Plus,
  Filter,
  MoreHorizontal,
  ChevronLeft,
  ChevronRight,
  GitMerge,
  FileText,
  Users,
  Plug,
  ShieldCheck,
  Settings,
  X,
  ChevronDown,
  ArrowRight,
  Loader2,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Select } from '@/components/ui/select'
import { Card } from '@/components/ui/card'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { StatusBadge } from '@/components/ui/status-badge'
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuItem,
} from '@/components/ui/dropdown-menu'
import { Sheet, SheetContent } from '@/components/ui/sheet'
import { cn } from '@/lib/utils'
import { AdminService, type AdminAuditEvent, type AdminSummary, type AdminWorkflowsResponse } from '@/services/talent/admin-service'
import { HiringTeamPanel } from './hiring-team-panel'
import { ScreenLoadError, isPermissionRefusal } from '../onboarding/screen-access'

import {
  type Workflow
} from './admin-data'

export function AdminCenter() {
  const [activeTab, setActiveTab] = useState('workflows')
  const [activeWorkflowId, setActiveWorkflowId] = useState<string | null>(null)
  const [activeWorkflow, setActiveWorkflow] = useState<Workflow | null>(null)
  
  const [workflows, setWorkflows] = useState<AdminWorkflowsResponse['data']>([])
  const [isLoading, setIsLoading] = useState(true)
  /*
   * WHY THIS EXISTS.
   *
   * Every load here was `if (res.status === 1) { ...set state... }` with no
   * else, and a catch block that only called console.error. So a refused or
   * failed load produced an empty table reading "No workflows found" - the
   * same thing it shows when the organisation genuinely has none.
   *
   * That is how the workflow 404 stayed invisible: the route was constrained
   * whereNumber while index() hands out 'wf-' ids, so every detail click
   * 404'd, and the screen swallowed it silently. A read that fails must not
   * look like a read that returned nothing.
   */
  const [loadError, setLoadError] = useState<string | null>(null)
  const [isDetailLoading, setIsDetailLoading] = useState(false)
  
  // Pagination & Filtering
  const [page, setPage] = useState(1)
  // What is typed, and what has been applied to the list. The list is fetched for the
  // APPLIED value only, 400 ms after typing stops (or at once on Enter), so a keystroke
  // is not a request and a slow early answer cannot overwrite a newer one.
  const [searchInput, setSearchInput] = useState('')
  const [search, setSearch] = useState('')
  const latestWorkflowRequest = useRef(0)
  const [module, setModule] = useState('all')
  /*
   * Modules the rows have actually contained.
   *
   * The options here were a fixed list offering Onboarding and Performance,
   * and AdminWorkflowController's registry yields only Recruitment,
   * Offboarding and Mobility - so 2 of 5 choices returned an empty table that
   * read as "no workflows found" rather than "this module has no workflow
   * points". The controller's own docblock had already conceded the point.
   *
   * This ACCUMULATES rather than replacing, because the list is filtered
   * server-side: deriving it from the current rows would shrink the dropdown
   * to the one module already selected and strand the user there. Same
   * reasoning as the audit-event filter 180 lines below, which this screen
   * got right first - its comment reads "A fixed list would offer filters
   * that can never match."
   */
  const [seenModules, setSeenModules] = useState<string[]>([])
  const [totalPages, setTotalPages] = useState(1)
  const [totalItems, setTotalItems] = useState(0)

  /*
   * Real headline counts, from the same call that fills the table below them.
   * These tiles used to be five hardcoded numbers (audit F-28) sitting directly
   * above live data, which lent the invented figures credibility. Null until the
   * first response arrives, so the tiles show a dash rather than a stale zero.
   */
  const [summary, setSummary] = useState<AdminSummary | null>(null)
  /*
   * THE AUDIT TRAIL, read from the event store.
   *
   * The "Audit Logs" button had no destination and the "Audit & Compliance" tab
   * fell through to "Module Under Construction", while `g2g_event` had been
   * recording every talent state change all along - hires, assessment gradings,
   * task transitions - with nothing reading it back.
   *
   * The event store rather than a log table, because it is written in the same
   * transaction as the change it describes and has no UPDATE or DELETE path: a
   * mistake is corrected by a compensating event, so it cannot be quietly
   * rewritten. That is what makes it worth calling an audit trail.
   */
  const [auditEvents, setAuditEvents] = useState<AdminAuditEvent[]>([])
  const [auditTypes, setAuditTypes] = useState<string[]>([])
  const [auditType, setAuditType] = useState('')
  const [auditPage, setAuditPage] = useState(1)
  const [auditLastPage, setAuditLastPage] = useState(1)
  const [auditTotal, setAuditTotal] = useState(0)
  const [auditLoading, setAuditLoading] = useState(false)
  // Why the audit trail is not showing, when it is not. A failed load is never "Nothing recorded".
  const [auditError, setAuditError] = useState<string | null>(null)
  // Bumped by every click on the tab (and on "Try again"), so choosing the tab that is
  // already open fetches again instead of leaving a spinner that nothing will clear.
  const [auditRefresh, setAuditRefresh] = useState(0)
  const [detailError, setDetailError] = useState<string | null>(null)

  const openAuditLogs = () => {
    setActiveTab('audit')
    setAuditPage(1)
    setAuditRefresh((count) => count + 1)
  }

  const fetchWorkflows = useCallback(async () => {
    const mine = ++latestWorkflowRequest.current
    try {
      // Yield before the loading transition when this is invoked by an effect.
      await Promise.resolve()
      if (mine !== latestWorkflowRequest.current) return
      setIsLoading(true)
      const res = await AdminService.getWorkflows({
        page,
        module: module === 'all' ? undefined : module,
        search: search || undefined,
      })
      // A newer request has been made since this one left: its answer is the one to show.
      if (mine !== latestWorkflowRequest.current) return
      if (res.status === 1) {
        setWorkflows(res.data)
        setSeenModules((known) => {
          const merged = new Set(known)
          res.data.forEach((row) => { if (row.module) merged.add(row.module) })

          return merged.size === known.length ? known : Array.from(merged).sort()
        })
        setSummary(res.summary ?? null)
        setTotalPages(res.pagination.last_page)
        setTotalItems(res.pagination.total)
        setLoadError(null)
      } else {
        setLoadError((res as { message?: string })?.message || 'The workflow list could not be loaded.')
      }
    } catch (error) {
      if (mine !== latestWorkflowRequest.current) return
      console.error('Failed to fetch workflows:', error)
      setLoadError(error instanceof Error ? error.message : 'The workflow list could not be loaded.')
    } finally {
      if (mine === latestWorkflowRequest.current) setIsLoading(false)
    }
  }, [module, page, search])

  useEffect(() => {
    if (activeTab === 'workflows') {
      void (async () => {
        await Promise.resolve()
        await fetchWorkflows()
      })()
    }
  }, [activeTab, fetchWorkflows])

  /*
   * Every setState here runs AFTER an await, which react-hooks/set-state-in-effect
   * requires in this repo (it is an error, not a warning). `cancelled` keeps a
   * slow response from a tab the user has already left out of the table.
   */
  useEffect(() => {
    if (activeTab !== 'audit') return
    const signal = { cancelled: false }
    void (async () => {
      await Promise.resolve()
      if (signal.cancelled) return
      setAuditLoading(true)
      setAuditError(null)
      try {
        const res = await AdminService.getAuditLogs({
          page: auditPage,
          per_page: 25,
          ...(auditType ? { type: auditType } : {}),
        })
        if (signal.cancelled) return
        setAuditEvents(res.data ?? [])
        setAuditTypes(res.types ?? [])
        setAuditTotal(res.pagination?.total ?? 0)
        setAuditLastPage(res.pagination?.last_page ?? 1)
      } catch (cause) {
        if (signal.cancelled) return
        console.error('Audit log failed to load:', cause)
        // Said, not swallowed: an empty table would read as "nothing happened".
        setAuditEvents([])
        setAuditError(cause instanceof Error && cause.message ? cause.message : 'The audit trail could not be loaded.')
      } finally {
        if (!signal.cancelled) setAuditLoading(false)
      }
    })()
    return () => { signal.cancelled = true }
  }, [activeTab, auditPage, auditType, auditRefresh])

  // Typing waits 400 ms; the list is fetched once the applied value changes.
  useEffect(() => {
    if (searchInput === search) return
    const handle = window.setTimeout(() => {
      setSearch(searchInput)
      setPage(1)
    }, 400)
    return () => window.clearTimeout(handle)
  }, [searchInput, search])

  /** "candidate.assessment.graded" -> "Assessment graded". */
  const readableEvent = (eventType: string) => {
    const tail = eventType.split('.').slice(-2).join(' ').replace(/_/g, ' ')
    return tail.charAt(0).toUpperCase() + tail.slice(1)
  }

  // Enter applies what is typed straight away. It does not fetch by itself: the list
  // follows the applied value, so Enter plus the debounce can never fetch twice.
  const handleSearch = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      setSearch(searchInput)
      setPage(1)
    }
  }

  const loadWorkflowDetails = async (id: string) => {
    setActiveWorkflowId(id)
    setActiveWorkflow(null)
    setDetailError(null)
    setIsDetailLoading(true)
    try {
      const res = await AdminService.getWorkflowById(id)
      if (res.status === 1) {
        setActiveWorkflow(res.data)
      } else {
        // This is the branch that hid the 404 for as long as it existed.
        setDetailError((res as { message?: string })?.message || 'That workflow could not be opened.')
      }
    } catch (error) {
      console.error('Failed to load workflow details:', error)
      setDetailError(error instanceof Error ? error.message : 'That workflow could not be opened.')
    } finally {
      setIsDetailLoading(false)
    }
  }

  const getStatusVariant = (status: Workflow['status']) => {
    switch (status) {
      case 'Active': return 'success'
      case 'Draft': return 'warning'
      case 'Inactive': return 'default'
      default: return 'default'
    }
  }

  // A refusal is shown once, with nothing to press: "Try again" cannot produce a different answer.
  if (loadError && isPermissionRefusal(loadError)) {
    return (
      <div className="flex-1 flex flex-col h-full bg-background">
        <div className="flex flex-col gap-1 p-6 border-b border-border/40 bg-surface">
          <h1 className="text-2xl font-bold tracking-tight text-foreground">Administration & Governance</h1>
          <p className="text-sm text-muted-foreground max-w-2xl mt-1">
            Configure workflows, the hiring team and governance for the Talent Management module.
          </p>
        </div>
        <div className="p-6">
          <ScreenLoadError screen="Administration" message={loadError} />
        </div>
      </div>
    )
  }

  return (
    <div className="flex-1 flex flex-col h-full bg-background overflow-hidden">
      {/* Header */}
      <div className="flex flex-col gap-4 p-6 border-b border-border/40 bg-surface">
        <div className="flex items-start justify-between">
          <div className="flex flex-col gap-1">
            <div className="flex items-center gap-3">
              <h1 className="text-2xl font-bold tracking-tight text-foreground">Administration & Governance</h1>
            </div>
            <p className="text-sm text-muted-foreground max-w-2xl mt-1">
              Configure workflows, the hiring team and governance for the Talent Management module.
            </p>
          </div>
          <div className="flex items-center gap-3">
            {/* Now goes where its label says. */}
            <Button
              variant="outline"
              className="gap-2 shadow-sm"
              onClick={openAuditLogs}
            >
              <FileText className="size-4" /> Audit Logs
            </Button>
          </div>
        </div>

        {/* Counts only. These were four cards with "View all" links that went to
            the tab strip a few pixels below them; what is worth keeping is the
            number. "Templates" is not counted: that tab is not built. */}
        <dl className="mt-1 flex flex-wrap gap-x-8 gap-y-2" aria-label="Administration summary">
          {([
            { title: 'Active workflows', value: summary?.active_workflows },
            { title: 'User roles', value: summary?.user_roles },
            { title: 'Audit events, last 30 days', value: summary?.audit_events_30d },
          ] as const).map((stat) => (
            <div key={stat.title} className="flex items-baseline gap-2">
              <dd className="order-first text-xl font-bold tabular-nums text-foreground">
                {stat.value === undefined ? '—' : stat.value.toLocaleString()}
              </dd>
              <dt className="text-sm text-muted-foreground">{stat.title}</dt>
            </div>
          ))}
        </dl>
      </div>

      {/* Tabs */}
      <div className="border-b border-border/60 px-6 bg-surface/50">
        <div className="flex gap-6">
          {[
            { id: 'workflows', label: 'Workflows', icon: GitMerge },
            { id: 'templates', label: 'Templates', icon: FileText },
            { id: 'hiring-team', label: 'Hiring team', icon: Users },
            { id: 'integrations', label: 'Integrations', icon: Plug },
            { id: 'configuration', label: 'Configuration', icon: Settings },
            { id: 'audit', label: 'Audit & Compliance', icon: ShieldCheck },
          ].map((tab) => (
            <button
              key={tab.id}
              onClick={() => tab.id === 'audit' ? openAuditLogs() : setActiveTab(tab.id)}
              className={cn(
                "flex items-center gap-2 py-4 text-sm font-semibold transition-all border-b-2",
                activeTab === tab.id
                  ? "border-primary text-primary"
                  : "border-transparent text-muted-foreground hover:text-foreground hover:border-muted-foreground/30"
              )}
            >
              <tab.icon className={cn("size-4", activeTab === tab.id ? "text-primary" : "text-muted-foreground")} />
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* Main Content Area */}
      <div className="flex-1 overflow-y-auto p-6 bg-muted/10">
        {activeTab === 'workflows' ? (
          <div className="flex flex-col gap-6 max-w-[1400px]">
            <Card className="shadow-sm overflow-hidden border-border/60">
              <div className="p-4 border-b border-border flex items-center justify-between bg-surface">
                <div className="flex flex-col">
                  <h2 className="text-base font-bold text-foreground">Workflows</h2>
                  <p className="text-xs text-muted-foreground">Manage and configure all talent management workflows.</p>
                </div>
                <div className="flex items-center gap-3">
                  <div className="w-[150px]">
                    {/* WAS `onValueChange`, WHICH THIS Select DOES NOT HAVE.
                        The prop was silently ignored, so the Module filter never
                        fired - a dead dropdown that tsc had been reporting as an
                        error the whole time. The component's prop is `onChange`. */}
                    <Select
                      value={module}
                      onChange={(val: string) => { setModule(val); setPage(1); }} 
                      options={[
                        { label: 'All Modules', value: 'all' },
                        // Only modules that have produced a workflow point, plus
                        // whatever is currently selected so a live selection can
                        // never disappear out from under the user.
                        ...Array.from(new Set([...seenModules, ...(module !== 'all' ? [module] : [])]))
                          .sort()
                          .map((name) => ({ label: name, value: name })),
                      ]}
                      size="sm" 
                    />
                  </div>
                  <div className="relative w-[250px]">
                    <Search className="absolute left-2.5 top-2 size-4 text-muted-foreground" />
                    <Input 
                      placeholder="Search workflows" aria-label="Search workflows" 
                      className="pl-9 h-8 text-sm" 
                      value={searchInput}
                      onChange={(e) => setSearchInput(e.target.value)}
                      onKeyDown={handleSearch}
                    />
                  </div>
                  {/* Had no handler. The only filters this list has are the
                      search box to its left and the Module select, so it clears
                      both rather than opening a panel of filters that do not
                      exist. Disabled when there is nothing to clear. */}
                  <Button
                    variant="outline"
                    size="icon"
                    className="h-8 w-8"
                    title="Clear search and module filter"
                    disabled={!search && !searchInput && module === 'all'}
                    onClick={() => { setSearch(''); setSearchInput(''); setModule('all'); setPage(1) }}
                  >
                    <Filter className="size-4" />
                  </Button>
                </div>
              </div>
              
              <div className="overflow-x-auto">
                <Table>
                  <TableHeader className="bg-muted/30">
                    <TableRow>
                      <TableHead className="font-semibold text-foreground">Workflow Name</TableHead>
                      <TableHead className="font-semibold text-foreground">Module</TableHead>
                      <TableHead className="font-semibold text-foreground">Status</TableHead>
                      <TableHead className="font-semibold text-foreground">Version</TableHead>
                      <TableHead className="font-semibold text-foreground">Last Updated</TableHead>
                      <TableHead className="font-semibold text-foreground w-[80px] text-center">Actions</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {/* A failed load, said out loud. Without this the row below
                        reports "No workflows found" for a request that never
                        succeeded. */}
                    {!isLoading && loadError ? (
                      <TableRow>
                        <TableCell colSpan={6} className="h-24 text-center">
                          <ScreenLoadError compact screen="Administration" message={loadError} onRetry={() => void fetchWorkflows()} />
                        </TableCell>
                      </TableRow>
                    ) : isLoading ? (
                      <TableRow>
                        <TableCell colSpan={6} className="h-24 text-center">
                          <Loader2 className="size-6 animate-spin text-muted-foreground mx-auto" />
                        </TableCell>
                      </TableRow>
                    ) : workflows.length === 0 ? (
                      <TableRow>
                        <TableCell colSpan={6} className="h-24 text-center text-muted-foreground">
                          No workflows found.
                        </TableCell>
                      </TableRow>
                    ) : (
                      workflows.map((workflow) => (
                        <TableRow 
                          key={workflow.id} 
                          className={cn(
                            "cursor-pointer hover:bg-muted/50 transition-colors",
                            activeWorkflowId === workflow.id ? 'bg-primary/5' : ''
                          )}
                          onClick={() => loadWorkflowDetails(workflow.id)}
                        >
                          <TableCell>
                            <div className="flex flex-col">
                              <span className="font-semibold text-sm text-foreground">{workflow.name}</span>
                              <span className="text-xs text-muted-foreground">{workflow.description}</span>
                            </div>
                          </TableCell>
                          <TableCell>
                            <span className="text-sm">{workflow.module}</span>
                          </TableCell>
                          <TableCell>
                            <StatusBadge 
                              variant={getStatusVariant(workflow.status)} 
                              className={cn(
                                "px-2 py-0.5 text-[10px] border-0 h-5",
                                workflow.status === 'Active' ? 'bg-success/10 text-success' :
                                workflow.status === 'Draft' ? 'bg-warning/10 text-warning-foreground' :
                                'bg-muted text-muted-foreground'
                              )}
                            >
                              {workflow.status}
                            </StatusBadge>
                          </TableCell>
                          <TableCell>
                            <span className="text-sm font-medium">{workflow.version}</span>
                          </TableCell>
                          <TableCell>
                            <div className="flex flex-col">
                              <span className="text-sm">{workflow.lastUpdated}</span>
                              <span className="text-xs text-muted-foreground">by {workflow.updatedBy}</span>
                            </div>
                          </TableCell>
                          <TableCell className="text-center" onClick={(e) => e.stopPropagation()}>
                            {/* Had no handler on every workflow row. The detail
                                drawer already exists and the row itself opens it;
                                this offers the same, plus the module filter, so
                                the menu is not a second way to do nothing. */}
                            <DropdownMenu>
                              <DropdownMenuTrigger asChild>
                                <Button variant="ghost" size="icon" className="h-8 w-8 text-muted-foreground">
                                  <MoreHorizontal className="size-4" />
                                </Button>
                              </DropdownMenuTrigger>
                              <DropdownMenuContent align="end">
                                <DropdownMenuItem onSelect={() => void loadWorkflowDetails(workflow.id)}>
                                  View workflow
                                </DropdownMenuItem>
                                <DropdownMenuItem
                                  onSelect={() => { setModule(workflow.module); setPage(1) }}
                                >
                                  Filter to {workflow.module}
                                </DropdownMenuItem>
                              </DropdownMenuContent>
                            </DropdownMenu>
                          </TableCell>
                        </TableRow>
                      ))
                    )}
                  </TableBody>
                </Table>
              </div>
              
              <div className="p-3 border-t flex items-center justify-between bg-muted/5">
                <span className="text-xs text-muted-foreground">
                  Showing {workflows.length > 0 ? (page - 1) * 10 + 1 : 0} to {Math.min(page * 10, totalItems)} of {totalItems} workflows
                </span>
                <div className="flex items-center gap-4">
                  <div className="flex items-center gap-1">
                    <Button 
                      variant="outline" 
                      size="icon" 
                      className="h-7 w-7 text-muted-foreground"
                      onClick={() => setPage(p => Math.max(1, p - 1))}
                      disabled={page === 1}
                    >
                      <ChevronLeft className="size-4" />
                    </Button>
                    <div className="text-xs font-medium px-2">Page {page} of {totalPages}</div>
                    <Button 
                      variant="outline" 
                      size="icon" 
                      className="h-7 w-7 text-muted-foreground"
                      onClick={() => setPage(p => Math.min(totalPages, p + 1))}
                      disabled={page === totalPages}
                    >
                      <ChevronRight className="size-4" />
                    </Button>
                  </div>
                </div>
              </div>
            </Card>
          </div>
        ) : activeTab === 'audit' ? (
          <div className="flex max-w-[1400px] flex-col gap-4">
            <div className="flex flex-wrap items-center gap-3">
              {/* Only the event types this organisation has actually produced.
                  A fixed list would offer filters that can never match. */}
              <Select
                value={auditType}
                onChange={(val: string) => { setAuditType(val); setAuditPage(1) }}
                options={[
                  { label: 'All events', value: '' },
                  ...auditTypes.map((t) => ({ label: readableEvent(t), value: t })),
                ]}
                size="sm"
                className="h-9 w-[240px]"
              />
              <span className="ml-auto text-xs text-muted-foreground">
                {auditTotal} recorded event{auditTotal === 1 ? '' : 's'}
              </span>
            </div>

            <div className="overflow-hidden rounded-xl border border-border bg-surface">
              <div className="overflow-x-auto">
                <Table>
                  <TableHeader className="bg-muted/10">
                    <TableRow>
                      <TableHead className="h-10 text-xs font-semibold">When</TableHead>
                      <TableHead className="h-10 text-xs font-semibold">Event</TableHead>
                      <TableHead className="h-10 text-xs font-semibold">Record</TableHead>
                      <TableHead className="h-10 text-xs font-semibold">By</TableHead>
                      <TableHead className="h-10 text-xs font-semibold">Detail</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {auditLoading ? (
                      <TableRow>
                        <TableCell colSpan={5} className="py-10 text-center text-sm text-muted-foreground">
                          Loading the audit trail...
                        </TableCell>
                      </TableRow>
                    ) : auditError ? (
                      <TableRow>
                        <TableCell colSpan={5} className="py-8">
                          <ScreenLoadError compact screen="the audit log" message={auditError} onRetry={() => setAuditRefresh((count) => count + 1)} />
                        </TableCell>
                      </TableRow>
                    ) : auditEvents.length === 0 ? (
                      <TableRow>
                        <TableCell colSpan={5} className="py-10 text-center text-sm text-muted-foreground">
                          {auditType ? 'No events match that filter.' : 'Nothing has been recorded for this organisation yet.'}
                        </TableCell>
                      </TableRow>
                    ) : (
                      auditEvents.map((e) => (
                        <TableRow key={e.id} className="hover:bg-muted/10">
                          <TableCell className="whitespace-nowrap py-2.5 text-xs tabular-nums text-muted-foreground">
                            {e.occurred_at?.slice(0, 19).replace('T', ' ')}
                          </TableCell>
                          <TableCell className="py-2.5">
                            <span className="text-xs font-semibold text-foreground">{readableEvent(e.type)}</span>
                            <span className="block text-[10px] text-muted-foreground">{e.type}</span>
                          </TableCell>
                          <TableCell className="py-2.5 text-xs text-muted-foreground">
                            {e.entity_type ? `${e.entity_type.replace(/_/g, ' ')} #${e.entity_id ?? '-'}` : '-'}
                          </TableCell>
                          <TableCell className="py-2.5">
                            {/* 'System' is a real actor, not a missing one. */}
                            <StatusBadge variant={e.actor === 'System' ? 'default' : 'active'} size="sm">
                              {e.actor}
                            </StatusBadge>
                          </TableCell>
                          <TableCell className="max-w-[320px] py-2.5">
                            {e.payload ? (
                              <span
                                className="block truncate font-mono text-[10px] text-muted-foreground"
                                title={JSON.stringify(e.payload)}
                              >
                                {Object.entries(e.payload).slice(0, 3)
                                  .map(([k, v]) => `${k}=${typeof v === 'object' ? '...' : String(v)}`)
                                  .join('  ')}
                              </span>
                            ) : (
                              <span className="text-[10px] text-muted-foreground">-</span>
                            )}
                          </TableCell>
                        </TableRow>
                      ))
                    )}
                  </TableBody>
                </Table>
              </div>

              <div className="flex items-center justify-between border-t bg-muted/5 p-3">
                <span className="text-xs text-muted-foreground">Page {auditPage} of {auditLastPage}</span>
                <div className="flex items-center gap-1">
                  <Button
                    variant="outline" size="icon" className="h-7 w-7"
                    disabled={auditPage <= 1}
                    onClick={() => setAuditPage((prev) => Math.max(1, prev - 1))}
                  >
                    <ChevronLeft className="size-4" />
                  </Button>
                  <Button
                    variant="outline" size="icon" className="h-7 w-7"
                    disabled={auditPage >= auditLastPage}
                    onClick={() => setAuditPage((prev) => Math.min(auditLastPage, prev + 1))}
                  >
                    <ChevronRight className="size-4" />
                  </Button>
                </div>
              </div>
            </div>

            <p className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
              <ShieldCheck className="size-3.5 shrink-0" aria-hidden="true" />
              Append-only. Entries cannot be edited or deleted - a correction is recorded as its own event.
            </p>
          </div>
        ) : activeTab === 'hiring-team' ? (
          /* The hiring team roster. It was labelled "Permissions" and is not one:
             it lists who recruits, screens and interviews, and grants nothing. */
          <HiringTeamPanel />
        ) : (
          /*
           * Templates, Integrations and Configuration have NO backend: there is no
           * integrations or configuration endpoint under /talent/admin, and the one
           * templates table (talent_offer_templates) is empty on every tenant with
           * only a read endpoint. So each says so in one line and nothing more - no
           * card, no illustration, no promise.
           */
          <p className="max-w-[1400px] text-sm text-muted-foreground">
            {activeTab === 'templates'
              ? 'Templates: not available yet. An offer letter is chosen when the offer is drafted in Recruitment.'
              : activeTab === 'integrations'
                ? 'Integrations: not available yet. Talent Management does not read or write integration settings.'
                : 'Configuration: not available yet. Organisation-wide settings live in Settings.'}
          </p>
        )}
      </div>

      {/* Detail Drawer (Sheet) */}
      <Sheet open={!!activeWorkflowId} onOpenChange={(open) => {
        if (!open) {
          setActiveWorkflowId(null);
          setActiveWorkflow(null);
          setDetailError(null);
        }
      }}>
        <SheetContent side="right" className="w-[95vw] sm:max-w-4xl p-0 flex flex-col gap-0 border-l border-border/80">
          {isDetailLoading ? (
            <div className="flex h-full items-center justify-center">
              <Loader2 className="size-8 animate-spin text-primary" />
            </div>
          ) : !activeWorkflow ? (
            <div className="p-6">
              <ScreenLoadError
                compact
                screen="this workflow"
                message={detailError ?? 'That workflow could not be opened.'}
                onRetry={activeWorkflowId ? () => void loadWorkflowDetails(activeWorkflowId) : undefined}
              />
            </div>
          ) : (
            <div className="flex flex-col h-full bg-background overflow-hidden">
              {/* Header */}
              <div className="px-6 py-5 border-b flex items-center justify-between bg-surface relative">
                <div className="flex flex-col gap-1">
                  <h2 className="text-lg font-bold text-foreground flex items-center gap-3">
                    Workflow Details
                  </h2>
                </div>
                <Button variant="ghost" size="icon" className="h-8 w-8 text-muted-foreground" onClick={() => setActiveWorkflowId(null)}>
                  <X className="size-5" />
                </Button>
              </div>

              {/* Scrollable Content */}
              <div className="flex-1 overflow-y-auto p-6 bg-surface">
                
                {/* Workflow Summary Header inside sheet */}
                <div className="flex items-start justify-between mb-8">
                  <div className="flex flex-col gap-1">
                    <div className="flex items-center gap-3">
                      <h3 className="text-xl font-bold text-foreground">{activeWorkflow.name}</h3>
                      <StatusBadge 
                        variant={getStatusVariant(activeWorkflow.status)} 
                        className={cn(
                          "px-2 py-0.5 text-[10px] border-0 h-5",
                          activeWorkflow.status === 'Active' ? 'bg-success/10 text-success' :
                          activeWorkflow.status === 'Draft' ? 'bg-warning/10 text-warning-foreground' :
                          'bg-muted text-muted-foreground'
                        )}
                      >
                        {activeWorkflow.status}
                      </StatusBadge>
                    </div>
                  </div>
                  {/* Had no handler. It offers the two things this screen can
                      actually do from here; anything else would need endpoints
                      that do not exist. */}
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <Button variant="outline" className="gap-2 text-sm shadow-sm">
                        More Actions <ChevronDown className="size-3.5" />
                      </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end">
                      <DropdownMenuItem onSelect={openAuditLogs}>
                        View audit trail
                      </DropdownMenuItem>
                      <DropdownMenuItem onSelect={() => setActiveTab('workflows')}>
                        Back to workflows
                      </DropdownMenuItem>
                    </DropdownMenuContent>
                  </DropdownMenu>
                </div>
                
                {/* Info Grid */}
                <div className="grid grid-cols-[100px_1fr] gap-y-4 text-sm mb-10 max-w-xl">
                  <span className="text-muted-foreground">Module</span>
                  <span className="font-semibold text-foreground">{activeWorkflow.module}</span>
                  
                  <span className="text-muted-foreground">Description</span>
                  <span className="text-foreground">{activeWorkflow.description}</span>
                  
                  <span className="text-muted-foreground">Version</span>
                  <span className="text-foreground">{activeWorkflow.version}</span>
                  
                  <span className="text-muted-foreground">Created By</span>
                  <span className="text-foreground">{activeWorkflow.createdBy}</span>
                  
                  <span className="text-muted-foreground">Last Updated</span>
                  <span className="text-foreground">{activeWorkflow.lastUpdated} by {activeWorkflow.updatedBy}</span>
                </div>

                {activeWorkflow.stages.length > 0 && (
                  <>
                    {/* Workflow Stages */}
                    <div className="flex flex-col gap-4 mb-10">
                      <h4 className="text-base font-bold text-foreground">Workflow Stages</h4>
                      <div className="flex items-center">
                        {activeWorkflow.stages.map((stage, i) => (
                          <React.Fragment key={stage.step}>
                            <div className={cn(
                              "flex flex-col items-center justify-center p-3 border rounded-lg min-w-[120px] min-h-[70px] bg-card text-center gap-1 shadow-sm",
                              stage.step === activeWorkflow.stages.length ? 'border-success/30 bg-success/5' : 'border-border/60'
                            )}>
                              <span className={cn(
                                "text-sm font-medium whitespace-pre-line leading-tight",
                                stage.step === activeWorkflow.stages.length ? 'text-success' : 'text-primary'
                              )}>
                                {stage.step}<br/>
                                <span className={cn(
                                  "text-xs mt-1",
                                  stage.step === activeWorkflow.stages.length ? 'text-success font-semibold' : 'text-foreground'
                                )}>{stage.label}</span>
                              </span>
                            </div>
                            
                            {i < activeWorkflow.stages.length - 1 && (
                              <div className="w-8 flex items-center justify-center text-muted-foreground mx-1">
                                <ArrowRight className="size-4" />
                              </div>
                            )}
                          </React.Fragment>
                        ))}
                      </div>
                    </div>

                    {/* Approvers Table */}
                    <div className="flex flex-col gap-4">
                      <h4 className="text-base font-bold text-foreground">Approvers</h4>
                      
                      <div className="rounded-lg border border-border/60 overflow-hidden">
                        <Table>
                          <TableHeader className="bg-muted/20">
                            <TableRow className="border-b-border/60">
                              <TableHead className="font-semibold text-muted-foreground py-3">Approver</TableHead>
                              <TableHead className="font-semibold text-muted-foreground py-3">Approval Type</TableHead>
                              <TableHead className="font-semibold text-muted-foreground py-3">Escalation</TableHead>
                            </TableRow>
                          </TableHeader>
                          <TableBody>
                            {activeWorkflow.approvers.map((approver) => (
                              <TableRow key={approver.id} className="border-b-border/40 hover:bg-transparent">
                                <TableCell className="py-4">
                                  <div className="flex items-center gap-3">
                                    <div className="size-8 rounded-full bg-muted flex items-center justify-center text-xs font-bold text-muted-foreground shrink-0 border">
                                      {approver.initials}
                                    </div>
                                    <div className="flex flex-col">
                                      <span className="text-sm font-semibold text-foreground">{approver.role}</span>
                                      <span className="text-xs text-muted-foreground">{approver.title}</span>
                                    </div>
                                  </div>
                                </TableCell>
                                <TableCell className="py-4">
                                  <span className="text-sm text-foreground">{approver.approvalType}</span>
                                </TableCell>
                                <TableCell className="py-4">
                                  <span className="text-sm text-foreground">{approver.escalation}</span>
                                </TableCell>
                              </TableRow>
                            ))}
                          </TableBody>
                        </Table>
                      </div>
                    </div>
                  </>
                )}
                
              </div>
            </div>
          )}
        </SheetContent>
      </Sheet>
    </div>
  )
}
