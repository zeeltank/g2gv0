import { strict as assert } from 'node:assert'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, it } from 'node:test'
import {
  departmentForPrefill,
  shouldClearFieldsOnAssigneeChange,
  shouldClearFieldsOnDepartmentChange,
  shouldClearFieldsOnJobRoleChange,
  shouldClearObserverWhenAssigneesEmpty,
  shouldSuggestObserver,
  shouldSwapTitleSourceOnJobRoleChange,
} from './edit-form-guards'

/**
 * "EDITING A SAVED TASK NEVER WIPES THE FORM" - Track A7, 8 Dec 2026 (acceptance line A7).
 *
 * Which KIND of check this is: pure-rule tests of the decisions the task modal makes (the modal itself needs a session, a server and a browser, so it cannot be rendered under
 * `node --test`), plus a handful of SOURCE-SHAPE tests at the end that prove the modal actually asks those rules instead of clearing the fields on its own. The lead's
 * real-browser check is the proof of the whole; this file is the proof of each rule and of the wiring.
 */

const CREATE = { isEdit: false, isBacklogSeed: false }
const EDIT = { isEdit: true, isBacklogSeed: false }
const SEED = { isEdit: false, isBacklogSeed: true }

describe('Department change: which fields it may clear', () => {
  it('create mode still clears the title and description (behaviour unchanged)', () => {
    assert.equal(shouldClearFieldsOnDepartmentChange(CREATE), true)
  })
  it('edit mode never clears them', () => {
    assert.equal(shouldClearFieldsOnDepartmentChange(EDIT), false)
  })
  it('a backlog seed never loses its note', () => {
    assert.equal(shouldClearFieldsOnDepartmentChange(SEED), false)
  })
  it('edit of a seeded form is still protected', () => {
    assert.equal(shouldClearFieldsOnDepartmentChange({ isEdit: true, isBacklogSeed: true }), false)
  })
})

describe('Job Role change: which fields it may clear, and whether it swaps the title input', () => {
  it('create mode still clears the title and description (behaviour unchanged)', () => {
    assert.equal(shouldClearFieldsOnJobRoleChange(CREATE), true)
  })
  it('edit mode never clears them', () => {
    assert.equal(shouldClearFieldsOnJobRoleChange(EDIT), false)
  })
  it('a backlog seed never loses its note', () => {
    assert.equal(shouldClearFieldsOnJobRoleChange(SEED), false)
  })
  it('create mode still swaps the title input to the catalogue picker when the role has one', () => {
    assert.equal(shouldSwapTitleSourceOnJobRoleChange(CREATE), true)
  })
  it('edit mode never swaps the title input out from under the saved title', () => {
    assert.equal(shouldSwapTitleSourceOnJobRoleChange(EDIT), false)
  })
  it('a backlog seed never has its title input swapped', () => {
    assert.equal(shouldSwapTitleSourceOnJobRoleChange(SEED), false)
  })
})

describe('Assignee change: which fields it may clear', () => {
  it('create mode still restarts the task choice (behaviour unchanged)', () => {
    assert.equal(shouldClearFieldsOnAssigneeChange(CREATE), true)
  })
  it('edit mode keeps the saved title', () => {
    assert.equal(shouldClearFieldsOnAssigneeChange(EDIT), false)
  })
  it('a backlog seed keeps its note', () => {
    assert.equal(shouldClearFieldsOnAssigneeChange(SEED), false)
  })
})

describe('The observer', () => {
  it('create mode still clears the observer when the assignee list empties (behaviour unchanged)', () => {
    assert.equal(shouldClearObserverWhenAssigneesEmpty({ isEdit: false }), true)
  })
  it('edit mode keeps the saved observer when a Department change empties the assignees', () => {
    assert.equal(shouldClearObserverWhenAssigneesEmpty({ isEdit: true }), false)
  })

  it('create mode never silently assigns the employee\'s supervisor as observer', () => {
    assert.equal(shouldSuggestObserver({ isEdit: false, observerTouched: false, observerId: '' }), false)
  })
  it('create mode keeps the explicitly selected observer unchanged', () => {
    assert.equal(shouldSuggestObserver({ isEdit: false, observerTouched: false, observerId: '55' }), false)
  })
  it('create mode never overrules a deliberate choice', () => {
    assert.equal(shouldSuggestObserver({ isEdit: false, observerTouched: true, observerId: '55' }), false)
  })
  it('edit mode never overwrites the saved observer with the new assignee\'s supervisor', () => {
    assert.equal(shouldSuggestObserver({ isEdit: true, observerTouched: false, observerId: '55' }), false)
  })
  it('edit mode never fills a missing observer from the supervisor', () => {
    assert.equal(shouldSuggestObserver({ isEdit: true, observerTouched: false, observerId: '' }), false)
  })
  it('edit mode never overrules a deliberate choice made in the form', () => {
    assert.equal(shouldSuggestObserver({ isEdit: true, observerTouched: true, observerId: '' }), false)
  })
})

describe('Prefilling the Department of a saved task (bug 1.2.2, department-only tasks)', () => {
  // The Department select's values are department NAMES: the keys of the assignment directory.
  const directory = {
    Development: [{ id: '9', departmentId: '117' }],
    'Therapeutic Services': [{ id: '4', departmentId: '12' }],
    'Empty Department': [],
  }

  it('a department-only task (no person, a department name) selects that department', () => {
    assert.equal(departmentForPrefill({ assigneeId: null, department: 'Development', directory }), 'Development')
  })
  it('an empty assignee id counts as no person', () => {
    assert.equal(departmentForPrefill({ assigneeId: '', department: 'Development', directory }), 'Development')
    assert.equal(departmentForPrefill({ assigneeId: undefined, department: 'Development', directory }), 'Development')
  })
  it('a task with a real person is left to the existing person-based prefill', () => {
    assert.equal(departmentForPrefill({ assigneeId: '28', department: 'Development', directory }), '')
    assert.equal(departmentForPrefill({ assigneeId: 28, department: 'Development', directory }), '')
  })
  it('an older back end that still returns a stranger as assignee keeps working as today', () => {
    assert.equal(departmentForPrefill({ assigneeId: '117', department: 'Therapeutic Services', directory }), '')
  })
  it('a department name the directory does not know selects nothing', () => {
    assert.equal(departmentForPrefill({ assigneeId: null, department: 'Marketing', directory }), '')
  })
  it('a missing or blank department selects nothing', () => {
    assert.equal(departmentForPrefill({ assigneeId: null, department: null, directory }), '')
    assert.equal(departmentForPrefill({ assigneeId: null, department: undefined, directory }), '')
    assert.equal(departmentForPrefill({ assigneeId: null, department: '   ', directory }), '')
  })
  it('stray case and spaces still find the directory\'s own spelling, which is what the select needs', () => {
    assert.equal(departmentForPrefill({ assigneeId: null, department: '  development ', directory }), 'Development')
  })
  it('a department with no job roles is still selected, so the form shows it', () => {
    assert.equal(departmentForPrefill({ assigneeId: null, department: 'Empty Department', directory }), 'Empty Department')
  })
  it('names that exist only on Object.prototype are not departments', () => {
    assert.equal(departmentForPrefill({ assigneeId: null, department: 'constructor', directory }), '')
    assert.equal(departmentForPrefill({ assigneeId: null, department: '__proto__', directory }), '')
    assert.equal(departmentForPrefill({ assigneeId: null, department: 'toString', directory }), '')
  })
  it('an empty directory selects nothing', () => {
    assert.equal(departmentForPrefill({ assigneeId: null, department: 'Development', directory: {} }), '')
  })
})

/*
 * SOURCE-SHAPE TESTS. They read the modal as text, cut out the handler by its anchor, and assert it asks the rule. They exist because the rules above cost nothing if the modal
 * goes on clearing the fields by itself. Each cut is asserted non-empty first, so a renamed handler fails loudly instead of passing on nothing.
 */
describe('The modal asks the rules instead of clearing fields itself', () => {
  const source = readFileSync(join(__dirname, '..', '..', 'components', 'domain', 'task', 'create-task-modal.tsx'), 'utf8')

  /** The text from `start` up to (not including) the next occurrence of `end` after it. */
  function between(start: string, end: string): string {
    const from = source.indexOf(start)
    assert.ok(from >= 0, `anchor not found: ${start}`)
    const to = source.indexOf(end, from + start.length)
    assert.ok(to > from, `end anchor not found after: ${start}`)
    return source.slice(from, to)
  }

  /** The handler with every statement the named rule guards taken out: what is left is what runs in EVERY mode, edit included. */
  function withoutGuarded(text: string, rule: string): string {
    const braced = new RegExp(String.raw`if \([^\n]*?${rule}\([^\n]*?\) \{[^}]*\}`, 'g')
    const bare = new RegExp(String.raw`if \([^\n]*?${rule}\([^\n]*`, 'g')
    return text.replace(braced, '').replace(bare, '')
  }

  it('the Department select clears the text fields only when the rule allows', () => {
    const handler = between('<Field label="Department *">', '<Field label="Job Role">')
    assert.match(handler, /shouldClearFieldsOnDepartmentChange\(/)
    const everyMode = withoutGuarded(handler, 'shouldClearFieldsOnDepartmentChange')
    assert.doesNotMatch(everyMode, /set(Title|Description|ObserverId|ObserverName)\(/, 'a field is cleared whatever the mode')
  })

  it('choosing a job role clears the text fields and swaps the title input only when the rules allow', () => {
    const handler = between('async function chooseJobRole(', 'async function chooseAssignees(')
    assert.match(handler, /shouldClearFieldsOnJobRoleChange\(/)
    assert.match(handler, /shouldSwapTitleSourceOnJobRoleChange\(/)
    const everyMode = withoutGuarded(withoutGuarded(handler, 'shouldClearFieldsOnJobRoleChange'), 'shouldSwapTitleSourceOnJobRoleChange')
    assert.doesNotMatch(everyMode, /set(Title|Description|TitleSource|ObserverId|ObserverName)\(/, 'a field is cleared or the title input is swapped whatever the mode')
  })

  it('choosing an assignee clears fields, clears the observer and suggests an observer only when the rules allow', () => {
    const handler = between('async function chooseAssignees(', 'function reset()')
    assert.match(handler, /shouldClearFieldsOnAssigneeChange\(/)
    assert.match(handler, /shouldClearObserverWhenAssigneesEmpty\(/)
    assert.match(handler, /shouldSuggestObserver\(/)
    const everyMode = withoutGuarded(withoutGuarded(withoutGuarded(handler, 'shouldClearFieldsOnAssigneeChange'), 'shouldClearObserverWhenAssigneesEmpty'), 'shouldSuggestObserver')
    assert.doesNotMatch(everyMode, /set(Title|Description|ObserverId|ObserverName)\(/, 'a field is cleared or the observer is written whatever the mode')
  })

  it('applying a template writes the task\'s own fields and never a person', () => {
    const apply = between('async function applyTemplate(', 'const templatePayload = ')
    assert.match(apply, /planTemplateFill\(/, 'what is filled in is decided by the rule, not by the modal')
    assert.doesNotMatch(apply, /setAssignees\(|chooseAssignees\(|setObserverId\(|setObserverName\(|observerTouched/, 'a template has no person in it')
    // The one thing that could clear the people, choosing a department or job role, is only done while the form has no place, no person and no observer yet.
    assert.match(apply, /hasPlaceOrPeople: Boolean\(department \|\| jobRole \|\| assignees\.length \|\| observerId\)/)
    assert.match(apply, /const spot = fill\.place \? resolvePlace\(fill\.place, directory\) : null/)
  })

  it('the edit prefill asks departmentForPrefill when there is no person', () => {
    const prefill = between('taskService.getWorkspaceTask(context, editTaskId)', 'The observer is `task_allocated`')
    assert.match(prefill, /departmentForPrefill\(\{[^}]*assigneeId[^}]*department: task\.department[^}]*directory[^}]*\}\)/)
    assert.match(prefill, /if \(named\) setDepartment\(named\)/)
  })
})
