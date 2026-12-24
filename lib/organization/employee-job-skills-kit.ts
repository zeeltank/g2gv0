import assert from 'node:assert/strict'
import { settle, textOf, type Kit } from '../fields/dom-helpers'
import type { EmployeeProfileFullResponse } from '../../services/organization/employee-profile-service'
import { CAPABILITY_LIBRARY_ACCESS_LINK, COMPETENCY_LIBRARY_ACCESS_LINK, TASK_MY_TASKS_ACCESS_LINK } from '../gtg-navigation'

/**
 * What the Job role and the Skills and competencies tests share: one invented role with its responsibilities and tasks, a menu that does or does not hold the Library, and the
 * way an inner tab is opened. Not a test file (the runner picks up only `*.test.ts(x)`). Everything invented.
 */

export const RESPONSIBILITY_TEXT = [
  'Plan lessons for each class', '- Mark and return work', '* Report progress to parents', '1. Keep attendance records', '2) Join staff meetings', 'Supervise the science club', 'Order laboratory supplies',
].join('\n')

export const TASKS = [
  { id: 1, critical_work_function: 'Teaching', task: 'Plan a lesson' },
  { id: 2, critical_work_function: 'Teaching', task: 'Mark a test' },
  { id: 3, critical_work_function: 'Records', task: 'Write a report card' },
]

/** The edit payload of a person with a job role: the role's own row, its tasks and skills, and the levels the person was given. */
export function roleProfile(over: Partial<EmployeeProfileFullResponse> = {}): EmployeeProfileFullResponse {
  return {
    status: 1,
    data: { userJobrole: 'Teacher', userDepartment: 'Science', allocated_standards: 5 },
    usersJobroleComponent: { id: 5, jobrole: 'Teacher', department: 'Science', responsibilities: RESPONSIBILITY_TEXT },
    jobroleTasks: TASKS,
    jobroleSkills: [
      { jobrole_skill_id: 1, jobrole: 'Teacher', skill: 'Classroom management', skill_id: 21, title: 'Classroom management', category: 'Teaching', sub_category: null, description: null, proficiency_level: '3' },
      { jobrole_skill_id: 2, jobrole: 'Teacher', skill: 'Assessment design', skill_id: 22, title: 'Assessment design', category: 'Teaching', sub_category: null, description: null, proficiency_level: 4 },
    ],
    userRatedSkills: [
      { id: 301, user_id: 7, skill_id: 21, skill_level: 2, title: 'Classroom management', category: 'Teaching', sub_category: null, description: null },
      { id: 302, user_id: 7, skill_id: 31, skill_level: 4, title: 'Public speaking', category: 'Communication', sub_category: null, description: null },
    ],
    ...over,
  }
}

/** A readiness answer for the three tasks above: one cleared, one not cleared, one not assessed. */
export function readinessAnswer() {
  const competency = (id: number, name: string, over: Record<string, unknown> = {}) => ({ id, name, code: null, required: 3, level: 3, coverage: 1, is_mandatory: false, state: 'met', reason: null, ...over })
  return {
    status: 1,
    data: {
      user_id: 7, jobrole_id: 5, jobrole: 'Teacher',
      tasks: [
        { user_jobrole_task_id: 1, jobrole_task_id: null, task: 'Plan a lesson', critical_work_function: 'Teaching', task_type: null, state: 'cleared', competencies: [competency(1, 'Lesson design')] },
        { user_jobrole_task_id: 2, jobrole_task_id: null, task: 'Mark a test', critical_work_function: 'Teaching', task_type: null, state: 'not_cleared', competencies: [competency(2, 'Assessment', { level: 2.8, state: 'below', is_mandatory: true, coverage: 0.4 })] },
        { user_jobrole_task_id: 3, jobrole_task_id: null, task: 'Write a report card', critical_work_function: 'Records', task_type: null, state: 'unknown', competencies: [competency(3, 'Writing', { level: null, state: 'unknown', reason: 'not_assessed' })] },
      ],
    },
    counts: { total: 3, cleared: 1, not_cleared: 1, unknown: 1, unmapped: 0 },
    note: null,
  }
}

type Leaf = { id: number; label: string; access_link: string }

/** A menu holding the screens the tabs link to; `with` names which of the three. */
export function menuWith(links: ReadonlyArray<'capability' | 'competency' | 'tasks'> = ['capability', 'competency', 'tasks']) {
  const all: Record<string, Leaf> = {
    capability: { id: 11, label: 'Capability Library', access_link: CAPABILITY_LIBRARY_ACCESS_LINK },
    competency: { id: 12, label: 'Competency Library', access_link: COMPETENCY_LIBRARY_ACCESS_LINK },
    tasks: { id: 13, label: 'My tasks', access_link: TASK_MY_TASKS_ACCESS_LINK },
  }
  const leaf = (entry: Leaf, parent: number) => ({ ...entry, icon: null, page_type: 'page', sort_order: entry.id, parent_id: parent, children: [] })
  const chosen = links.map((name) => all[name])
  return [{
    id: 10, label: 'Capability', icon: null, access_link: '/module/capability-intelligence', page_type: null, sort_order: 1, parent_id: null,
    children: chosen.filter((entry) => entry.id !== 13).map((entry) => leaf(entry, 10)),
  }, {
    id: 14, label: 'Tasks', icon: null, access_link: '/module/task-management', page_type: null, sort_order: 2, parent_id: null,
    children: chosen.filter((entry) => entry.id === 13).map((entry) => leaf(entry, 14)),
  }].filter((module) => module.children.length > 0)
}

/** Puts a menu where the sidebar hook looks first, for the signed-in person screenKit makes (organisation 1, profile 16). Call before the tab is mounted. */
export function seedMenu(k: Kit, menu: unknown) {
  k.w.sessionStorage.setItem('gtg-sidebar-cache-v3:1:16', JSON.stringify({ status_code: 200, message: 'ok', data: menu }))
}

/** Opens an inner tab by its name. */
export async function openInner(k: Kit, name: string): Promise<void> {
  const tab = k.all('[role="tab"]').find((candidate) => textOf(candidate) === name)
  assert.ok(tab, `the inner tab "${name}" is drawn`)
  await k.click(tab)
  await settle(k, 8)
}

export const buttonNamed = (k: Kit, name: string): HTMLButtonElement | undefined => k.all('button').find((candidate) => textOf(candidate) === name) as HTMLButtonElement | undefined

/** The button whose accessible name (its aria-label) is this one. */
export const buttonLabelled = (k: Kit, label: string): HTMLButtonElement | null => k.one(`button[aria-label="${label}"]`) as HTMLButtonElement | null

/** Presses the button of this name and lets what follows finish. */
export async function press(k: Kit, name: string): Promise<void> {
  const found = buttonNamed(k, name)
  assert.ok(found, `the button "${name}" is drawn`)
  await k.click(found)
  await settle(k, 8)
}

/** The fold (a card that opens) whose title starts with this: the button that opens and closes it. */
export const foldNamed = (k: Kit, title: string): HTMLButtonElement | undefined =>
  k.all('button[aria-expanded]').find((candidate) => textOf(candidate).startsWith(title)) as HTMLButtonElement | undefined

/** Opens the fold of this title, and says so if it was not drawn or was already open. */
export async function openFold(k: Kit, title: string): Promise<void> {
  const fold = foldNamed(k, title)
  assert.ok(fold, `the fold "${title}" is drawn`)
  assert.equal(fold.getAttribute('aria-expanded'), 'false', `the fold "${title}" starts closed`)
  await k.click(fold)
  await settle(k, 8)
}

/** The radio of one level in the level picker. */
export const levelRadio = (k: Kit, number: number): HTMLInputElement | null => k.one(`input[type="radio"][value="${number}"]`) as HTMLInputElement | null
