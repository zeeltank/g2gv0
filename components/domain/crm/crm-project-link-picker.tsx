'use client'

/**
 * "Link project": the popover on the Projects tab of an organization, or of a deal, that connects a Task Management project to it (`owner`).
 *
 * The person types part of a name or a code (the server searches, 250 ms after the last key) and chooses a project. The server's answer says which record already holds each
 * project (`linked_to`): a project held by ANOTHER organization (or deal) is shown, with the sentence "Linked to <name>", and cannot be chosen (a project belongs to one organization and to
 * one deal, so the person can see why it is not on offer); one this record already holds says so too. On a deal a project that belongs to an Organization that is not the deal's own is
 * shown with "Belongs to <name>" and cannot be chosen either. A refusal of the link itself (archived, taken by another record a moment ago, no right to edit) is the server's own
 * sentence, shown inside the popover, which stays open with the list asked for again.
 *
 * It is drawn in place (not through a portal), the way `SearchableSelect` is: a portalled list fights the focus trap of any dialog the page is later shown in. Keys: Down from the
 * search box moves into the list, Up and Down move between projects, Escape closes and returns to the button, Tab leaves.
 */

import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react'
import { Link2, Search } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { SearchInput } from '@/components/ui/search-input'
import { StatusBadge } from '@/components/ui/status-badge'
import { projectStatusVariant } from '@/components/domain/task/workstream-health'
import { getLaravelContext, isLaravelContextReady } from '@/lib/laravel-context'
import { cn } from '@/lib/utils'
import { crmService } from '@/services/crm'
import type { ProjectStatus } from '@/types/task-management'
import type { LinkedProject, LinkedProjectOption, ProjectOwner } from './crm-projects-tab'

/** How long the person must stop typing before the server is asked. */
const WAIT_MS = 250

/** How many projects the server sends at most (it says nothing when there were more, so a full list is read as "there may be more"). */
const SERVER_CAP = 50

/** What a project's row says about its connection: free, held by this record, held by another one (and which), or (on a deal) belonging to an Organization that is not the deal's. */
export type ProjectOptionState = { kind: 'free' } | { kind: 'here' } | { kind: 'taken'; by: string } | { kind: 'elsewhere'; organization: string }

export function optionState(option: LinkedProjectOption, ownerId: string): ProjectOptionState {
  if (option.linked_to) return String(option.linked_to.id) === String(ownerId) ? { kind: 'here' } : { kind: 'taken', by: option.linked_to.name }
  if (option.other_organization) return { kind: 'elsewhere', organization: option.other_organization.name }
  return { kind: 'free' }
}

/** The three calls that connect and disconnect projects, for an organization or for a deal: the same rules and the same answers, at two addresses. */
export const projectCalls = (kind: ProjectOwner['kind']) => (kind === 'organization'
  ? { options: crmService.getOrganizationProjectOptions, link: crmService.linkOrganizationProject, unlink: crmService.unlinkOrganizationProject }
  : { options: crmService.getOpportunityProjectOptions, link: crmService.linkOpportunityProject, unlink: crmService.unlinkOpportunityProject })

/** The server's own sentence for a refusal (a 403, a 422 that says why), or the words to use when it gave none. */
export const apiSentence = (reason: unknown, fallback: string) => (reason instanceof Error && reason.message.trim() !== '' ? reason.message : fallback)

export function ProjectLinkPicker({ owner, onLinked, align = 'end' }: {
  /** The organization or deal the project is connected to. */
  owner: ProjectOwner
  /** The project was linked. The tab says so and reads its list again. */
  onLinked: (project: LinkedProject) => void
  /** Which edge of the button the list lines up with: `end` under a button at the right of a row, `center` under one in the middle of the empty state. */
  align?: 'end' | 'center'
}) {
  const context = useMemo(() => getLaravelContext(), [])
  const panelId = useId()
  const root = useRef<HTMLDivElement>(null)
  const trigger = useRef<HTMLButtonElement>(null)
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [options, setOptions] = useState<LinkedProjectOption[] | null>(null)
  const [searching, setSearching] = useState(false)
  const [failure, setFailure] = useState('')
  const [problem, setProblem] = useState('')
  const [busyId, setBusyId] = useState<string | null>(null)
  // Raised after a refusal, so the list is asked for again (what was refused may be why the list was out of date).
  const [asked, setAsked] = useState(0)

  const typed = query.trim()
  const { kind: ownerKind, id: ownerId } = owner

  // One search at a time, after a short pause in typing; an answer that arrives after the popover closed or a newer word was typed is dropped.
  useEffect(() => {
    if (!open) return
    let active = true
    const timer = setTimeout(() => {
      if (!isLaravelContextReady(context)) { setFailure('Your session has run out. Sign in again to link a project.'); setOptions([]); return }
      setSearching(true)
      setFailure('')
      projectCalls(ownerKind).options(context, ownerId, typed)
        .then((response) => { if (active) setOptions(Array.isArray(response.data) ? response.data : []) })
        .catch((reason: unknown) => { if (active) { setOptions([]); setFailure(apiSentence(reason, 'The projects could not be loaded.')) } })
        .finally(() => { if (active) setSearching(false) })
    }, typed === '' ? 0 : WAIT_MS)
    return () => { active = false; clearTimeout(timer) }
  }, [open, typed, ownerKind, ownerId, context, asked])

  const close = useCallback((returnFocus: boolean) => {
    setOpen(false)
    setQuery('')
    setOptions(null)
    setSearching(false)
    setFailure('')
    setProblem('')
    if (returnFocus) trigger.current?.focus()
  }, [])

  useEffect(() => {
    if (!open) return
    const onDown = (event: MouseEvent) => { if (!root.current?.contains(event.target as Node)) close(false) }
    document.addEventListener('mousedown', onDown)
    return () => document.removeEventListener('mousedown', onDown)
  }, [open, close])

  async function link(option: LinkedProjectOption) {
    if (busyId !== null) return
    setBusyId(String(option.id))
    setProblem('')
    try {
      const response = await projectCalls(ownerKind).link(context, ownerId, String(option.id))
      close(false)
      onLinked(response.data ?? { id: String(option.id), code: option.code, name: option.name, status: option.status, priority: option.priority })
    } catch (reason) {
      setProblem(apiSentence(reason, 'The project could not be linked. Try again.'))
      setAsked((value) => value + 1)
    } finally {
      setBusyId(null)
    }
  }

  const onKeyDown = (event: React.KeyboardEvent) => {
    if (!open) return
    if (event.key === 'Escape') {
      event.preventDefault()
      event.stopPropagation()
      close(true)
      return
    }
    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return
    const stops = Array.from(root.current?.querySelectorAll<HTMLElement>('[data-picker-stop]') ?? [])
    if (stops.length === 0) return
    event.preventDefault()
    const at = stops.indexOf(document.activeElement as HTMLElement)
    const next = event.key === 'ArrowDown' ? Math.min(stops.length - 1, at + 1) : Math.max(0, at - 1)
    stops[next]?.focus()
  }

  const shown = options ?? []
  const waiting = options === null && failure === ''

  return (
    <div ref={root} className="relative inline-block" onKeyDown={onKeyDown}>
      <Button
        ref={trigger}
        type="button"
        variant="outline"
        size="sm"
        data-link-project-trigger
        className="max-sm:h-10"
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        onClick={() => (open ? close(false) : setOpen(true))}
      >
        <Link2 className="size-4" strokeWidth={1.5} aria-hidden="true" />
        Link project
      </Button>

      {open && (
        <div
          id={panelId}
          role="dialog"
          aria-label="Link a project"
          className={cn(
            'absolute top-full z-20 mt-1 w-[min(26rem,calc(100vw-4rem))] rounded-lg border border-border bg-popover text-popover-foreground shadow-md',
            align === 'end' ? 'right-0' : 'left-1/2 -translate-x-1/2',
          )}
        >
          <div className="border-b border-border p-2">
            <SearchInput
              autoFocus
              autoComplete="off"
              spellCheck={false}
              name="project-search"
              aria-label="Search projects"
              placeholder="Search by name or code…"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              icon={<Search className="size-4" strokeWidth={1.5} aria-hidden="true" />}
              data-picker-stop=""
            />
          </div>

          <div className="max-h-72 overflow-y-auto overscroll-contain p-1">
            {shown.length > 0 && (
              <ul aria-label="Projects" className="space-y-0.5">
                {shown.map((option) => {
                  const state = optionState(option, ownerId)
                  const free = state.kind === 'free'
                  const id = String(option.id)
                  return (
                    <li key={id}>
                      <button
                        type="button"
                        data-project-option={id}
                        data-picker-stop={free ? '' : undefined}
                        aria-disabled={free ? undefined : true}
                        onClick={() => { if (free) void link(option) }}
                        className={cn(
                          'flex w-full flex-col gap-0.5 rounded-md px-3 py-1.5 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring/50',
                          free ? 'hover:bg-muted' : 'cursor-not-allowed text-muted-foreground',
                          busyId === id && 'opacity-60',
                        )}
                      >
                        <span className="flex items-center justify-between gap-2">
                          <span className={cn('min-w-0 truncate text-sm', free ? 'font-medium text-foreground' : 'text-muted-foreground')}>{option.name}</span>
                          <StatusBadge status={option.status} variant={projectStatusVariant(option.status as ProjectStatus)} size="sm">{option.status}</StatusBadge>
                        </span>
                        <span className="truncate text-xs text-muted-foreground">
                          {option.code}
                          {state.kind === 'taken' && ` · Linked to ${state.by}`}
                          {state.kind === 'here' && ' · Already linked here'}
                          {state.kind === 'elsewhere' && ` · Belongs to ${state.organization}`}
                        </span>
                      </button>
                    </li>
                  )
                })}
              </ul>
            )}

            {(searching || waiting) && <p role="status" className="px-3 py-3 text-center text-sm text-muted-foreground">Searching…</p>}
            {failure !== '' && <p role="alert" className="px-3 py-3 text-center text-sm text-destructive">{failure} Type again to retry.</p>}
            {!searching && !waiting && failure === '' && shown.length === 0 && (
              <p role="status" className="px-3 py-3 text-center text-sm text-muted-foreground">{typed === '' ? 'There are no open projects to link.' : 'No project has that in its name or code.'}</p>
            )}
          </div>

          {shown.length >= SERVER_CAP && !searching && failure === '' && (
            <p className="border-t border-border px-3 py-1.5 text-xs text-muted-foreground">Showing the first {SERVER_CAP}. Type more of the name or code to narrow it down.</p>
          )}
          {/* What the search found, for a screen reader: the list changes under the person's hands while they type. */}
          <p role="status" className="sr-only">{options !== null && !searching && failure === '' ? `${shown.length} ${shown.length === 1 ? 'project' : 'projects'} found.` : ''}</p>
          {problem !== '' && <p role="alert" className="border-t border-border px-3 py-2 text-sm text-destructive">{problem}</p>}
        </div>
      )}
    </div>
  )
}
