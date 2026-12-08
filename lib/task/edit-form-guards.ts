/**
 * What the task modal may and may not clear while it is open on a SAVED task (Track A7, 8 Dec 2026).
 *
 * The modal is one form with two modes. In create mode the Department, Job Role and Assign To pickers are the first three questions, and answering one again restarts the
 * ones below it: the typed title belongs to the selection being built. In edit mode the same pickers sit on top of a task somebody already wrote, so touching one of them must
 * change who the task is for and nothing else. Two of the three handlers forgot that (Department and Job Role cleared the title and description with no edit-mode guard), and the
 * third guarded the title but still wiped the saved observer. These functions are the one place the rule is written down, so the three handlers cannot drift apart again.
 */

interface ModeFlags {
  /** The modal is open on a saved task. */
  isEdit: boolean
  /** The modal was seeded from a backlog item; its note must survive every picker. */
  isBacklogSeed: boolean
}

/** Does choosing a Department clear the typed title and description? Only while building a new task from scratch. */
export function shouldClearFieldsOnDepartmentChange({ isEdit, isBacklogSeed }: ModeFlags): boolean {
  return !isEdit && !isBacklogSeed
}

/** Does choosing a Job Role clear the typed title and description? Only while building a new task from scratch. */
export function shouldClearFieldsOnJobRoleChange({ isEdit, isBacklogSeed }: ModeFlags): boolean {
  return !isEdit && !isBacklogSeed
}

/**
 * Does choosing a Job Role move the title input to the catalogue picker (or back to free text)?
 * Create: yes, a role with a catalogue should show it. Edit and backlog seed: no, that would swap the input out from under the title already there, which looks exactly like
 * the title vanishing even though the state is untouched.
 */
export function shouldSwapTitleSourceOnJobRoleChange({ isEdit, isBacklogSeed }: ModeFlags): boolean {
  return !isEdit && !isBacklogSeed
}

/** Does choosing an assignee restart the task choice (clear the selected catalogue task, the title and the search box)? Only while building a new task. */
export function shouldClearFieldsOnAssigneeChange({ isEdit, isBacklogSeed }: ModeFlags): boolean {
  return !isEdit && !isBacklogSeed
}

/**
 * When the assignee list empties, is the observer cleared with it?
 * Create: yes (unchanged). Edit: no. A Department change in edit mode empties the assignees on purpose, because the people on offer are now another department's, but the
 * observer is a field of the saved task, not of the department.
 */
export function shouldClearObserverWhenAssigneesEmpty({ isEdit }: { isEdit: boolean }): boolean {
  return !isEdit
}

/**
 * May the supervisor lookup for a newly chosen assignee write the observer?
 * The rule stays what it was: suggest, never overrule a deliberate choice. In edit mode the saved observer IS a choice somebody already made, so it also stands while it is
 * set; only an observer the saved task never had may be filled in.
 */
export function shouldSuggestObserver({ isEdit, observerTouched, observerId }: { isEdit: boolean; observerTouched: boolean; observerId: string }): boolean {
  if (observerTouched) return false
  if (isEdit && observerId !== '') return false
  return true
}

/**
 * The Department to show for a saved task that has no person.
 *
 * A task saved with only a Department stores that department's id where a person would go. The back end now reads such a task as unassigned (assignee_id null) and sends the
 * department's NAME in `department`. The modal's Department select is keyed by department NAME (the keys of the assignment directory), so a name the directory knows is the
 * select's value, and Assign To is enabled without the user having to touch Department first.
 *
 * Returns '' (select nothing) when the task has a person, because the person-based prefill owns that case, including an older back end that still returns a person for a
 * department-only task. Returns the directory's own spelling, so stray case or spaces in the API value still select the right option. Only the directory's own keys count:
 * a name that exists on Object.prototype ("constructor") is not a department.
 */
export function departmentForPrefill({ assigneeId, department, directory }: {
  assigneeId: string | number | null | undefined
  department: string | null | undefined
  directory: Record<string, unknown>
}): string {
  if (String(assigneeId ?? '').trim() !== '') return ''
  const wanted = String(department ?? '').trim()
  if (!wanted) return ''
  const names = Object.keys(directory)
  if (names.includes(wanted)) return wanted
  const lowered = wanted.toLowerCase()
  return names.find((name) => name.trim().toLowerCase() === lowered) ?? ''
}
