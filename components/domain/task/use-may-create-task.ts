'use client'

import { useMemo } from 'react'
import { useQuery } from '@tanstack/react-query'
import { useAuth } from '@/components/auth/gtg-auth'
import { menuRightsFrom, useRawMenu } from '@/components/domain/crm/people/people-rights'
import { getLaravelContext, isLaravelContextReady } from '@/lib/laravel-context'
import { TASK_CREATE_ACCESS_LINK, mayCreateTask } from '@/lib/task/create-right'
import { taskCreateRightService } from '@/services/task/create-right'

/**
 * May the signed-in person create a task: is the "Assign Task" button, or "Assign" on a backlog item, theirs to be offered? (30 Dec 2026; the rule and its reasons are in lib/task/create-right.ts.)
 *
 * Role and Permissions answers, through the server (`GET /task-management/create-right`, once per page load and kept for half a minute, so moving between the task screens costs no new question). Until the
 * answer is there, or when it cannot come (the question failed, an older server), the menu the person already holds decides: an administrator, or a row that gives the role Add on the dashboard.
 * So a person without the right never sees the button flash, and an administrator never loses it for a slow answer. No retry: a failed question is already answered by the menu.
 */
export function useMayCreateTask(): boolean {
  const { user } = useAuth()
  const context = getLaravelContext(user)
  const { nodes } = useRawMenu()
  const sidebarAdd = useMemo(() => menuRightsFrom(nodes, [TASK_CREATE_ACCESS_LINK]).add, [nodes])
  const answer = useQuery({
    queryKey: ['task-create-right', context.token, context.subInstituteId, context.profileId],
    queryFn: () => taskCreateRightService.get(),
    enabled: isLaravelContextReady(context),
    staleTime: 30_000,
    retry: false,
  })

  return mayCreateTask({ serverSays: answer.data ?? null, role: user?.role, sidebarAdd })
}
