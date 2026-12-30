/**
 * WHO IS OFFERED "ASSIGN TASK" AND "CREATE TASK" (30 Dec 2026): Role and Permissions decides.
 *
 * The right is "Add" on the Task Management Dashboard row (the screen whose "Assign Task" button opens the form); an administrator always holds it, as for every other right of the product.
 * It decides every button that opens the Assign Task form to CREATE a task: "Create task" on the "Needs your attention" card, "Assign Task" on the Task Management Dashboard and on the Task
 * Calendar, and "Assign" on a backlog item (on the dashboard and inside a project). The person's own quick add and "Add Task" (always for themselves) and the form in edit mode are not it.
 *
 * The SERVER answers (`data.can_create`: the card's task lookup carries it, and `GET /task-management/create-right` gives it to the other screens; services/task/create-right.ts): it asks the same
 * rights table the write routes ask, with the same precedence, on every call, and it does not need the dashboard row to be in the person's sidebar (a Department Head or Reporting Manager has no
 * Task Management module in the sidebar at all, so a flag read from the sidebar would ignore a tick made for them).
 *
 * WHEN THE SERVER HAS NOT SAID (the answer has not come back, it failed, or it is an older server) the page decides from the menu the person already holds: an administrator, or a row of the
 * sidebar that gives the role Add on that screen. That is the best guess the page has; the server's word replaces it the moment it arrives.
 *
 * This is only who is OFFERED a button. `POST /task` is shared by every screen that makes a task and has no menu-right rule of its own: see App\Services\TaskManagement\TaskCreateRight.
 */

/** The Role and Permissions row whose Add right is the right. The same address as the dashboard's entry in hooks/content-map-m6.ts and as the server's TaskCreateRight::ACCESS_LINK. */
export const TASK_CREATE_ACCESS_LINK = '/module/task-management/task-management-dashboard'

/** What a person without the right reads under the findings of the card: what they cannot do, and exactly what to ask for, in the screen's own words. */
export const NO_TASK_RIGHT_SENTENCE = 'Your role cannot create tasks from here. Ask an administrator to give your role Add on Task Management Dashboard in Role and Permissions.'

export interface TaskCreateRightInput {
  /** The server's word (`can_create`), or null when it has not answered or did not say. */
  serverSays: boolean | null
  /** The role the person signed in with. */
  role: string | null | undefined
  /** Whether the menu the person already holds gives their role Add on the dashboard row. */
  sidebarAdd: boolean
}

/** May a screen offer this person a button that creates a task? The server's word when there is one, the menu's best guess when there is not. Pure. */
export function mayCreateTask({ serverSays, role, sidebarAdd }: TaskCreateRightInput): boolean {
  if (serverSays !== null) return serverSays

  return role === 'administrator' || sidebarAdd
}
