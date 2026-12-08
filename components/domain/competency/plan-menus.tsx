'use client'

import React from 'react'
import { MoreVertical } from 'lucide-react'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { useConfirm } from '@/components/shared/scaffolds/use-confirm'
import {
  deletePathQuestion,
  deletePlanActionQuestion,
  deletePlanQuestion,
  removeAssignmentQuestion,
} from '@/lib/competency/ask-first-copy'

/**
 * THE ROW MENUS OF THE PLAN WORKSPACE, as props-only parts (UI-1, 7 Dec 2026; owner decisions 3 and 6), so they are tested without a server.
 *
 * `canManage` is the server's own rule (lib/competency/write-rights.ts): plans, actions and learning for the people managers, career paths for the HR and administrator roles. A person
 * who may not write is offered what they can do (open the plan, see the path in the explorer) and no menu of writes at all on the learning rows. Every delete or removal asks first
 * through the project's ConfirmDialog; the three that used to open their own dialog now use the same one.
 */
const TRIGGER =
  'mx-auto flex size-8 shrink-0 items-center justify-center rounded-md text-muted-foreground outline-none transition-colors hover:bg-muted hover:text-foreground'

export function PlanRowMenu({
  plan,
  canManage,
  onView,
  onEdit,
  onAssignLearning,
  onDelete,
}: {
  plan: { title: string; employee_name: string | null }
  canManage: boolean
  onView: () => void
  onEdit: () => void
  onAssignLearning: () => void
  onDelete: () => void | Promise<unknown>
}) {
  const { confirm, confirmDialog } = useConfirm()

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger aria-label={`Actions for ${plan.title}`} className={TRIGGER}>
          <MoreVertical className="size-4" />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuItem onClick={onView}>View details</DropdownMenuItem>
          {canManage && (
            <>
              <DropdownMenuItem onClick={onEdit}>Edit plan</DropdownMenuItem>
              <DropdownMenuItem onClick={onAssignLearning}>Assign learning</DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem
                className="text-destructive"
                onClick={async () => {
                  if (await confirm(deletePlanQuestion(plan.title, plan.employee_name))) await onDelete()
                }}
              >
                Delete plan
              </DropdownMenuItem>
            </>
          )}
        </DropdownMenuContent>
      </DropdownMenu>
      {confirmDialog}
    </>
  )
}

/** One action of the plan being read (a plan manager only: the plan's own person gets a status list instead). */
export function PlanActionMenu({ title, onEdit, onDelete }: { title: string; onEdit: () => void; onDelete: () => void | Promise<unknown> }) {
  const { confirm, confirmDialog } = useConfirm()

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger aria-label={`Actions for ${title}`} className={TRIGGER}>
          <MoreVertical className="size-4" />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuItem onClick={onEdit}>Edit action</DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem
            className="text-destructive"
            onClick={async () => {
              if (await confirm(deletePlanActionQuestion(title))) await onDelete()
            }}
          >
            Delete action
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      {confirmDialog}
    </>
  )
}

export function PathRowMenu({
  path,
  canManage,
  onView,
  onEdit,
  onDelete,
}: {
  path: { name: string; linked_plans: number }
  canManage: boolean
  onView: () => void
  onEdit: () => void
  onDelete: () => void | Promise<unknown>
}) {
  const { confirm, confirmDialog } = useConfirm()

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger aria-label={`Actions for ${path.name}`} className={TRIGGER}>
          <MoreVertical className="size-4" />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuItem onClick={onView}>View in explorer</DropdownMenuItem>
          {canManage && (
            <>
              <DropdownMenuItem onClick={onEdit}>Edit path</DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem
                className="text-destructive"
                onClick={async () => {
                  if (await confirm(deletePathQuestion(path.name, path.linked_plans))) await onDelete()
                }}
              >
                Delete path
              </DropdownMenuItem>
            </>
          )}
        </DropdownMenuContent>
      </DropdownMenu>
      {confirmDialog}
    </>
  )
}

/** Every item of a learning row writes, so a person who may not write gets no menu at all. */
export function LearningRowMenu({
  row,
  canManage,
  statusOptions,
  onSetStatus,
  onRemove,
}: {
  row: { course_name: string | null; employee_name: string | null; status: string }
  canManage: boolean
  /** The statuses that can be set (the row's current one is left out here). */
  statusOptions: { value: string; label: string }[]
  onSetStatus: (status: string) => void | Promise<unknown>
  onRemove: () => void | Promise<unknown>
}) {
  const { confirm, confirmDialog } = useConfirm()
  if (!canManage) return null

  const course = row.course_name ?? 'this course'

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger aria-label={`Actions for ${course}`} className={TRIGGER}>
          <MoreVertical className="size-4" />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          {statusOptions
            .filter((option) => option.value !== row.status)
            .map((option) => (
              <DropdownMenuItem key={option.value} onClick={() => onSetStatus(option.value)}>
                Mark {option.label.toLowerCase()}
              </DropdownMenuItem>
            ))}
          <DropdownMenuSeparator />
          <DropdownMenuItem
            className="text-destructive"
            onClick={async () => {
              if (await confirm(removeAssignmentQuestion(course, row.employee_name))) await onRemove()
            }}
          >
            Remove assignment
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      {confirmDialog}
    </>
  )
}
