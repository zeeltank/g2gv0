'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { getLaravelContext, isLaravelContextReady } from '@/lib/laravel-context'
import { taskService } from '@/services/task'
import type { GanttPerson, GanttScopeOption } from './gantt-controller'

/**
 * THE LISTS THE FILTERS CHOOSE FROM, read from the services the task screens already use (nothing is added to the server):
 *
 *   departments and people   `taskService.getProjectOptions`, the same call the project form makes (`users` and `departments`)
 *   projects                 `taskService.getProjectRecords`, the call every project picker makes, 100 at a time; a longer list is searched on the server as the person types
 *
 * Nothing is asked for until the Filters popover is opened, or until the address already carries a choice whose name has to be shown on a chip. A call that fails leaves its list empty: the
 * filter then offers what the feed itself has shown (the controller keeps the people, projects and workstreams of every answer it has read), and nothing else is taken away.
 */

export interface DepartmentOption {
  id: string
  name: string
}

export interface FilterOptions {
  departments: readonly DepartmentOption[] | null
  /** Everybody the organisation has, to choose a person from; the people of the feed are added by the caller. */
  users: readonly GanttPerson[]
  projects: readonly GanttScopeOption[]
  /** More projects exist than the list holds: the search box asks the server. */
  projectsCapped: boolean
}

const PAGE = 100
const SEARCH_DELAY_MS = 250

export function useFilterOptions({ wantProjects }: { wantProjects: boolean }): { options: FilterOptions; ensure: () => void; searchProjects: (text: string) => void } {
  const [departments, setDepartments] = useState<readonly DepartmentOption[] | null>(null)
  const [users, setUsers] = useState<readonly GanttPerson[]>([])
  const [projects, setProjects] = useState<readonly GanttScopeOption[]>([])
  const [capped, setCapped] = useState(false)
  const asked = useRef(false)
  const askedProjects = useRef(false)
  const alive = useRef(true)
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const searchToken = useRef(0)
  // Whether the list on screen is a cut of a longer one, and whether it is a search result: only then does typing in the search box ask the server.
  const cappedRef = useRef(false)
  const searchedRef = useRef(false)

  useEffect(() => {
    alive.current = true
    return () => {
      alive.current = false
      if (timer.current !== null) clearTimeout(timer.current)
    }
  }, [])

  const loadProjects = useCallback((search: string) => {
    const context = getLaravelContext()
    if (!isLaravelContextReady(context)) return
    const token = ++searchToken.current
    taskService
      .getProjectRecords(context, { perPage: PAGE, search: search === '' ? undefined : search })
      .then((response) => {
        if (!alive.current || token !== searchToken.current) return
        const list = response.data.projects.map((project) => ({ id: String(project.id), name: project.name, projectId: null }))
        // A search replaces what the list shows; the names of what was chosen stay known to the caller through the controller's own memory.
        setProjects(list)
        const cut = response.data.pagination.total > list.length
        if (search === '') cappedRef.current = cut
        searchedRef.current = search !== ''
        setCapped(cut)
      })
      .catch(() => {
        if (alive.current && token === searchToken.current && search === '') setProjects([])
      })
  }, [])

  const ensure = useCallback(() => {
    if (!asked.current) {
      asked.current = true
      const context = getLaravelContext()
      if (isLaravelContextReady(context)) {
        taskService
          .getProjectOptions(context)
          .then((response) => {
            if (!alive.current) return
            setDepartments((response.data.departments ?? []).map((department) => ({ id: String(department.id), name: department.name })))
            setUsers((response.data.users ?? []).map((user) => ({ id: String(user.id), name: user.name })))
          })
          .catch(() => {
            if (alive.current) setDepartments([])
          })
      }
    }
    if (wantProjects && !askedProjects.current) {
      askedProjects.current = true
      loadProjects('')
    }
  }, [wantProjects, loadProjects])

  const searchProjects = useCallback(
    (text: string) => {
      if (!wantProjects) return
      const search = text.trim()
      // A list that holds every project is filtered where it is; the server is asked when the list is a cut of a longer one, and again when a search is cleared.
      if (!cappedRef.current && !searchedRef.current) return
      if (timer.current !== null) clearTimeout(timer.current)
      timer.current = setTimeout(() => loadProjects(search), SEARCH_DELAY_MS)
    },
    [wantProjects, loadProjects],
  )

  return { options: { departments, users, projects, projectsCapped: capped }, ensure, searchProjects }
}
