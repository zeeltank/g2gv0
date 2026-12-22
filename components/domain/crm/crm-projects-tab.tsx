'use client'

/**
 * "Linked Task-Management Projects" list for a CRM record's own Projects tab. One component, used by both Organization and Opportunity detail pages: the row shape is identical on both
 * sides (`GET crm/organizations/{id}/projects` and `GET crm/opportunities/{id}/projects` return the same rows).
 *
 * A row opens THAT project: the Projects & Workstreams screen reads `?project=<id>` once on mount and opens it (`components/domain/task/project-link.ts`). The screen still keeps the open
 * project in memory (it has no route of its own per project), so the address is only a way in; an id the person may not see leaves them on the list.
 *
 * ── CONNECTING FROM THE ORGANIZATION'S SIDE ─────────────────────────────────
 *
 * On an organization the person who may edit it also gets "Link project" (a popover that searches the tenant's open projects, see `crm-project-link-picker.tsx`) and "Unlink" on every row
 * (one inline question first: the project stays, only the connection goes). `canEdit` is off by default and the opportunity page passes nothing, so a tab without an organization to connect
 * to never shows either action. After a change the tab says so (a polite status line for a screen reader, the same words in the header for everyone) and asks its page to read the list again.
 */

import { useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { Briefcase, Unlink } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { EmptyState } from '@/components/ui/empty-state'
import { Spinner } from '@/components/ui/spinner'
import { StatusBadge } from '@/components/ui/status-badge'
import { projectHref, PROJECTS_ACCESS_LINK } from '@/components/domain/task/project-link'
import { projectStatusVariant } from '@/components/domain/task/workstream-health'
import { useSidebarNavigation } from '@/hooks/use-sidebar-navigation'
import { getLaravelContext } from '@/lib/laravel-context'
import { crmService } from '@/services/crm'
import type { ProjectStatus } from '@/types/task-management'
import { ProjectLinkPicker, apiSentence } from './crm-project-link-picker'

/** One row of `GET crm/organizations/{id}/projects` / `GET crm/opportunities/{id}/projects`. */
export interface LinkedProject {
  id: string
  code: string
  name: string
  status: string
  priority: string | null
}

/** One row of `GET crm/organizations/{id}/projects/options`: a project the person may connect, with the organization that already holds it (this one included), if any. */
export interface LinkedProjectOption extends LinkedProject {
  linked_to: null | { id: string | number; name: string }
}

interface Props {
  projects: LinkedProject[]
  loading: boolean
  /** The person may edit the organization: "Link project" and "Unlink" are shown. Off unless the page says so (the opportunity page passes nothing). */
  canEdit?: boolean
  /** The organization the projects are connected to; the actions need it. */
  organizationId?: string
  /** A project was linked or unlinked: the page reads the list again. */
  onChanged?: () => void | Promise<void>
}

export function CrmProjectsTab({ projects, loading, canEdit = false, organizationId, onChanged }: Props) {
  const { resolveAccessLink } = useSidebarNavigation()
  const root = useRef<HTMLDivElement>(null)
  // Where focus goes once the list has been read again (the row that was linked, the button after an unlink): the thing that held it may be gone.
  const refocus = useRef<string | null>(null)
  const [notice, setNotice] = useState('')
  const [confirming, setConfirming] = useState<string | null>(null)
  const [unlinking, setUnlinking] = useState<string | null>(null)
  const [unlinkProblem, setUnlinkProblem] = useState('')

  const editable = canEdit && organizationId !== undefined && organizationId !== ''
  const projectsScreen = resolveAccessLink(PROJECTS_ACCESS_LINK)

  useEffect(() => {
    const selector = refocus.current
    if (!selector) return
    const target = root.current?.querySelector<HTMLElement>(selector)
    if (target) { refocus.current = null; target.focus() }
  }, [projects, confirming, loading])

  const linked = (project: LinkedProject) => {
    refocus.current = `[data-project-row="${project.id}"]`
    setNotice('Project linked.')
    void onChanged?.()
  }

  const ask = (project: LinkedProject) => { setUnlinkProblem(''); setNotice(''); setConfirming(project.id) }
  const cancel = (project: LinkedProject) => { refocus.current = `[data-unlink="${project.id}"]`; setUnlinkProblem(''); setConfirming(null) }

  async function unlink(project: LinkedProject) {
    if (!editable || unlinking !== null) return
    setUnlinking(project.id)
    setUnlinkProblem('')
    let done = false
    try {
      await crmService.unlinkOrganizationProject(getLaravelContext(), organizationId as string, project.id)
      done = true
    } catch (reason) {
      setUnlinkProblem(apiSentence(reason, 'The project could not be unlinked. Try again.'))
    } finally {
      setUnlinking(null)
    }
    if (!done) return
    refocus.current = '[data-link-project-trigger]'
    setConfirming(null)
    setNotice('Project unlinked.')
    await onChanged?.()
  }

  const first = loading && projects.length === 0

  return (
    <div ref={root} className="space-y-3">
      {/* Always in the page, so a change of its words is announced; the same words are written in the header for everyone else. */}
      <p role="status" data-announcement="" className="sr-only">{notice}</p>

      {first && (
        <div className="flex items-center gap-2 py-6 text-sm text-muted-foreground">
          <Spinner className="size-4" aria-hidden="true" />
          Loading projects…
        </div>
      )}

      {!loading && projects.length === 0 && (
        <EmptyState
          icon={<Briefcase className="size-8" strokeWidth={1.5} aria-hidden="true" />}
          title="No projects are connected yet."
          description={editable ? 'Link a Task Management project to this organization, or choose the organization on the project’s own form.' : 'Link this record to a Task Management project from the project’s own edit form.'}
          action={editable ? <ProjectLinkPicker organizationId={organizationId as string} onLinked={linked} align="center" /> : undefined}
        />
      )}

      {editable && projects.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-sm tabular-nums text-muted-foreground">
            {projects.length === 1 ? '1 project' : `${projects.length} projects`}
            {notice !== '' && <span aria-hidden="true" className="text-success"> · {notice}</span>}
          </p>
          <ProjectLinkPicker organizationId={organizationId as string} onLinked={linked} />
        </div>
      )}

      {projects.length > 0 && (
        <ul className="divide-y divide-border rounded-lg border border-border">
          {projects.map((project) => (
            <li key={project.id}>
              {editable && confirming === project.id ? (
                <div
                  role="group"
                  aria-label={`Unlink ${project.name}`}
                  onKeyDown={(event) => { if (event.key === 'Escape' && unlinking === null) { event.preventDefault(); event.stopPropagation(); cancel(project) } }}
                  className="flex flex-wrap items-center gap-x-3 gap-y-2 bg-muted/40 p-3"
                >
                  <p className="min-w-0 flex-1 text-sm text-foreground">Unlink {project.name}? The project stays; only the connection is removed.</p>
                  <div className="flex gap-2">
                    <Button type="button" size="sm" className="max-sm:h-10" disabled={unlinking !== null} onClick={() => void unlink(project)}>
                      {unlinking === project.id ? 'Unlinking…' : 'Unlink'}
                    </Button>
                    <Button type="button" size="sm" variant="outline" className="max-sm:h-10" autoFocus disabled={unlinking !== null} onClick={() => cancel(project)}>Cancel</Button>
                  </div>
                  {unlinkProblem !== '' && <p role="alert" className="basis-full text-sm text-destructive">{unlinkProblem}</p>}
                </div>
              ) : (
                <div className="flex items-center gap-1 pr-2">
                  <Link
                    href={projectHref(project.id, projectsScreen)}
                    prefetch={false}
                    data-project-row={project.id}
                    className="flex min-w-0 flex-1 items-center gap-3 p-3 text-left hover:bg-muted/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring/50"
                    title={`Open ${project.name}`}
                  >
                    <div className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-muted text-muted-foreground">
                      <Briefcase className="size-4" strokeWidth={1.5} aria-hidden="true" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium text-foreground">{project.name}</p>
                      <p className="truncate text-xs text-muted-foreground">{project.code}{project.priority ? ` · ${project.priority} priority` : ''}</p>
                    </div>
                    <StatusBadge status={project.status} variant={projectStatusVariant(project.status as ProjectStatus)} size="sm">{project.status}</StatusBadge>
                  </Link>
                  {editable && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      className="max-sm:size-10"
                      data-unlink={project.id}
                      aria-label={`Unlink ${project.name}`}
                      title="Unlink project"
                      onClick={() => ask(project)}
                    >
                      <Unlink className="size-4" strokeWidth={1.5} aria-hidden="true" />
                    </Button>
                  )}
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
