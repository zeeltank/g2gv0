'use client'

import { useCallback, useMemo, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { Plus } from 'lucide-react'

import { Button } from '@/components/ui/button'
import { EmptyState } from '@/components/ui/empty-state'
import { ErrorState } from '@/components/ui/error-state'
import { SearchableSelect } from '@/components/ui/searchable-select'
import { Skeleton } from '@/components/ui/skeleton'
import { ListSearch } from '@/components/shared/scaffolds'
import { choiceFromFilter, choiceWords, groupsFor, parseWhere, resolvePin, starterTemplates, whereSections } from '@/lib/process/catalog'
import { claimStep, fetchCatalog, fetchProcesses, fetchQueue } from '@/lib/process/client'
import { messageOf } from '@/lib/process/errors'
import { EMPTY_HUB_QUERY, PER_PAGE, STATUS_CHOICES, hubParams, isNarrowed, navValue, rangeWords, type HubPin, type HubQuery } from '@/lib/process/hub-query'
import type { CatalogGroup, ProcessDetail, QueueItem } from '@/lib/process/types'
import { ViewOnlyChip } from '../chips'
import { Glyph } from '../glyph'
import { NoAccess } from '../no-access'
import { Notice } from '../notice'
import { useLoad } from '../use-load'
import { useNotice } from '../use-notice'
import { ChoiceChips } from './choice-chips'
import { EmptyHub } from './empty-hub'
import { NewProcessSheet, type NewProcessDefaults } from './new-process-sheet'
import { ProcessTable } from './process-table'
import { WaitingList } from './waiting-list'
import { WhereNav } from './where-nav'

export interface ProcessHubProps {
  /** Which processes this hub is for: all of them, one module's (with `moduleKey`), or one department's (with `departmentId`). */
  scope: 'all' | 'module' | 'department'
  /** The module a tab is pinned to, as the tab writes it (`hrms`) or as the catalogue does (`hrit-solutions`). */
  moduleKey?: string | null
  departmentId?: number | null
  /** False hides the way to make a process. The server still decides who may. */
  canManage: boolean
  /** The search, place, group, status and page, when the screen keeps them in the address. Omit them and the hub keeps its own. */
  query?: HubQuery
  onQueryChange?: (patch: Partial<HubQuery>) => void
  /** Where a row goes. By default the process's own page, carrying the module a tab is pinned to. */
  hrefFor?: (id: number) => string
  /** Opens a process in place of going to its page, for a hub that sits inside another screen. */
  onOpen?: (id: number) => void
  perPage?: number
  now?: Date
  /** How long typing in the pasted list pauses before it is read again. */
  importDelayMs?: number
}

/**
 * The Process builder's front page: every process in one table, a column of places on the left, a search, a group and a status filter, and one button to make a new one.
 *
 * The same component is the central page, a module tab (`scope="module"`) and a department's Process tab (`scope="department"`): the scope decides what is asked of the
 * server and which controls make sense, nothing else. The list is searched, filtered and paged by the server, so a hundred processes cost the same as ten. When there is
 * nothing at all yet it says what a process is in one sentence and offers the way in.
 */
export function ProcessHub({ scope, moduleKey = null, departmentId = null, canManage, query: controlled, onQueryChange, hrefFor, onOpen, perPage = PER_PAGE, now, importDelayMs }: ProcessHubProps) {
  const router = useRouter()
  const [local, setLocal] = useState<HubQuery>(EMPTY_HUB_QUERY)
  const query = controlled ?? local
  const change = useCallback(
    (patch: Partial<HubQuery>) => {
      if (onQueryChange) onQueryChange(patch)
      else setLocal((previous) => ({ ...previous, ...patch, page: patch.page ?? 1 }))
    },
    [onQueryChange],
  )

  const catalog = useLoad(fetchCatalog, 'The places and templates could not be loaded.')
  const pin = useMemo(() => (scope === 'module' ? resolvePin(catalog.data, moduleKey) : null), [scope, moduleKey, catalog.data])
  const pinned: HubPin = useMemo(() => ({ scope, pin, departmentId }), [scope, pin, departmentId])
  const params = hubParams(pinned, query, catalog.data, perPage)
  const list = useLoad(() => fetchProcesses(params), 'The processes could not be loaded.', JSON.stringify(params))
  const queue = useLoad(() => (scope === 'department' ? Promise.resolve<QueueItem[]>([]) : fetchQueue()), 'The steps waiting for your role could not be loaded.')

  const [sheet, setSheet] = useState<{ key: number; open: boolean; defaults: NewProcessDefaults | null }>({ key: 0, open: false, defaults: null })
  const { notice, say } = useNotice()
  const [claiming, setClaiming] = useState<string | null>(null)
  const [claimError, setClaimError] = useState<string | null>(null)

  const href = hrefFor ?? ((id: number) => `/platform-services/add-process/${id}${moduleKey ? `?module=${encodeURIComponent(moduleKey)}` : ''}`)
  const runHref = (runId: number) => `/platform-services/add-process/runs/${runId}`
  const goTo = (id: number) => (onOpen ? onOpen(id) : router.push(href(id)))

  const rows = list.data?.rows ?? []
  const total = list.data?.total ?? 0
  const narrowed = isNarrowed(pinned, query)
  const catalogData = catalog.data
  // Until the catalogue has answered nothing is known about the person's rights, so the button is drawn (switched off) and nothing is said.
  const mayCreate = canManage && (catalogData?.can_add ?? true)
  const showNav = scope !== 'department' && catalogData !== null && !(scope === 'module' && (pin?.module?.submodules.length ?? 0) === 0)
  const sections = useMemo(() => (catalogData ? whereSections(catalogData, pin) : []), [catalogData, pin])
  const groups = useMemo(() => (catalogData ? (pin?.module ? groupsFor(catalogData, pin.module.key) : catalogData.groups) : []), [catalogData, pin])

  // The sheet is opened from state, not from a trigger the dialog knows about, so nothing hands the keyboard back when it closes and a person using it would land on the page
  // and start again from the top: whatever had the focus when it opened gets it back.
  const opener = useRef<HTMLElement | null>(null)

  const openSheet = (templateKey?: string) => {
    if (!catalogData) return
    opener.current = document.activeElement instanceof HTMLElement && document.activeElement !== document.body ? document.activeElement : null
    const choice = choiceFromFilter(parseWhere(query.where), catalogData, pin, scope === 'department' ? departmentId : null)
    const template = templateKey ? catalogData.templates.find((candidate) => candidate.key === templateKey) : undefined

    setSheet((previous) => ({ key: previous.key + 1, open: true, defaults: { choice, groupKey: query.group || template?.group_key || '', templateKey, name: template?.name } }))
  }

  const addGroup = (group: CatalogGroup) => {
    if (catalogData) catalog.set({ ...catalogData, groups: [...catalogData.groups.filter((candidate) => candidate.key !== group.key), group] })
  }

  const closeSheet = () => {
    setSheet((previous) => ({ ...previous, open: false }))
    const element = opener.current
    opener.current = null
    if (element) window.setTimeout(() => { if (element.isConnected) element.focus() }, 0)
  }

  const created = (process: ProcessDetail) => {
    setSheet((previous) => ({ ...previous, open: false }))
    goTo(process.id)
  }

  const claim = async (item: QueueItem) => {
    const key = `${item.run_id}:${item.node_key}`
    setClaiming(key)
    setClaimError(null)

    try {
      await claimStep(item.run_id, item.node_key)
      say(`You took “${item.step_title}”.`)
      queue.reload()
    } catch (cause) {
      setClaimError(messageOf(cause, 'The step could not be taken.'))
    } finally {
      setClaiming(null)
    }
  }

  const lockedWhere = scope === 'department' ? (catalogData?.departments.find((department) => department.id === departmentId)?.name ?? 'This department') : pin ? (sheet.defaults ? choiceWords(sheet.defaults.choice, catalogData) || pin.label : pin.label) : null

  if (catalog.denied || list.denied) {
    return <NoAccess>You do not have access to the Process builder. Your role has no right to see processes here. Ask an administrator to give it to your role.</NoAccess>
  }

  const firstVisit = !list.loading && list.data !== null && total === 0 && !narrowed && !list.error
  const starters = catalogData ? starterTemplates(catalogData, pin?.slug ?? '') : []

  const sheetNode =
    catalogData && sheet.defaults ? (
      <NewProcessSheet key={sheet.key} open={sheet.open} onClose={closeSheet} catalog={catalogData} defaults={sheet.defaults} lockedWhere={lockedWhere} onGroupCreated={addGroup} onCreated={created} importDelayMs={importDelayMs} />
    ) : null

  if (firstVisit) {
    return (
      <div className="space-y-4">
        {notice ? <Notice tone="success">{notice}</Notice> : null}
        <WaitingList items={queue.data ?? []} onClaim={claim} busyKey={claiming} error={claimError} runHref={runHref} now={now} />
        <EmptyHub starters={mayCreate ? starters : []} canManage={mayCreate} onNew={() => openSheet()} onStart={(key) => openSheet(key)} />
        {sheetNode}
      </div>
    )
  }

  return (
    <div className="space-y-4">
      {notice ? <Notice tone="success">{notice}</Notice> : null}
      <WaitingList items={queue.data ?? []} onClaim={claim} busyKey={claiming} error={claimError} runHref={runHref} now={now} />

      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <div className="w-full min-w-48 sm:w-64">
          <ListSearch value={query.q} onSearch={(q) => change({ q })} placeholder="Search processes" label="Search processes" />
        </div>
        {groups.length > 0 ? (
          <div className="w-full sm:w-52">
            <SearchableSelect
              aria-label="Filter by group"
              placeholder="All groups"
              searchPlaceholder="Search groups"
              emptyMessage="No group has that name"
              options={[{ value: '', label: 'All groups' }, ...groups.map((group) => ({ value: group.key, label: group.label, hint: group.is_custom ? 'Your group' : null }))]}
              value={query.group}
              onChange={(group) => change({ group })}
            />
          </div>
        ) : null}
        <ChoiceChips legend="Status" hideLegend name="hub-status" options={STATUS_CHOICES.map((choice) => ({ value: choice.value, label: choice.label }))} value={query.status} onChange={(status) => change({ status })} />
        {mayCreate ? (
          <Button type="button" className="order-first w-full sm:order-none sm:ml-auto sm:w-auto" onClick={() => openSheet()} disabled={!catalogData || !mayCreate} title={catalog.error ?? undefined}>
            <Glyph icon={Plus} />
            New process
          </Button>
        ) : (
          /* Where the button would be, a person who may not make a process anywhere is told so once, without a paragraph. */
          <ViewOnlyChip className="order-first sm:order-none sm:ml-auto" />
        )}
      </div>

      <div className={showNav ? 'grid gap-6 md:grid-cols-[14rem_minmax(0,1fr)]' : ''}>
        {showNav ? <WhereNav sections={sections} value={navValue(pinned, query)} onChange={(value) => change({ where: value })} /> : null}

        <div className="min-w-0 space-y-4">
          {catalog.error && !catalogData ? (
            <Notice tone="warning" action={<Button type="button" size="sm" variant="outline" onClick={catalog.reload}>Try again</Button>}>
              {catalog.error}
            </Notice>
          ) : null}

          {list.error && list.data ? (
            <Notice tone="warning" action={<Button type="button" size="sm" variant="outline" onClick={list.reload}>Try again</Button>}>
              {list.error} Showing the last result.
            </Notice>
          ) : null}

          {list.error && !list.data ? (
            <ErrorState title="The processes could not be loaded" description={list.error} retry={list.reload} className="py-12" />
          ) : list.loading && !list.data ? (
            <div role="status" aria-label="Loading processes" className="space-y-2">
              {Array.from({ length: 5 }, (_value, index) => (
                <Skeleton key={index} className="h-12 w-full" />
              ))}
            </div>
          ) : rows.length === 0 ? (
            <EmptyState
              title="No process matches"
              description="Try different words, or clear the filters."
              className="py-12"
              action={
                <Button type="button" variant="outline" size="sm" onClick={() => change({ q: '', where: 'all', group: '', status: '', page: 1 })}>
                  Clear the filters
                </Button>
              }
            />
          ) : (
            <>
              <ProcessTable rows={rows} hrefFor={href} onOpen={onOpen ? goTo : undefined} busy={list.loading} showWhere={scope === 'all' || showNav} now={now} />
              {total > perPage ? (
                <nav aria-label="Pages" className="flex flex-wrap items-center justify-between gap-3">
                  <p className="text-xs tabular-nums text-muted-foreground">{rangeWords(query.page, perPage, rows.length, total)}</p>
                  <div className="flex gap-2">
                    <Button type="button" variant="outline" size="sm" disabled={query.page <= 1} onClick={() => change({ page: query.page - 1 })}>
                      Previous
                    </Button>
                    <Button type="button" variant="outline" size="sm" disabled={!list.data?.has_more} onClick={() => change({ page: query.page + 1 })}>
                      Next
                    </Button>
                  </div>
                </nav>
              ) : null}
            </>
          )}
        </div>
      </div>

      {sheetNode}
    </div>
  )
}
