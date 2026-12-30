import assert from 'node:assert/strict'
import { afterEach, describe, it } from 'node:test'
import { disposeAll } from '../scaffolds/dom-test-kit'
import { dayFromToday } from './create-task-harness'

/**
 * The Assign Task form opened for a finding of "Needs your attention" (30 Dec 2026): the three props the card gives it (`initialAssigneeId`, `initialDueDate`, `idempotencyKey`) on top of the
 * ones a backlog item already uses (`initialTitle`, `initialDescription`), and `onCreatedTaskId`, which says which task was made.
 *
 * The real form and the real task service client in a fake browser; only the network is replaced (lib/task/create-task-harness.ts), so the create goes to a fake and nothing leaves the test:
 * no push, no webhook. What the form SENDS is read back from the recorded call.
 */

let active: { restore: () => void } | null = null

afterEach(async () => {
  active?.restore()
  active = null
  await disposeAll()
})

const open = async (...args: Parameters<typeof import('./create-task-harness').openCreateTask>) => {
  const { openCreateTask } = await import('./create-task-harness')
  const form = await openCreateTask(...args)
  active = form

  return form
}

const KEY = 'finding:0123456789abcdef01234567:u2:2026-W53'
const TITLE = 'Open tasks are past their due date'
const DESCRIPTION = 'Ask the owners for a new date or close what is done.\n\nFrom Needs your attention: /module/task-management/task-management-dashboard'
const TITLE_BOX = 'input[placeholder="Describe the task to be done"]'

const seeded = (over: Record<string, unknown> = {}) => ({
  initialTitle: TITLE, initialDescription: DESCRIPTION, initialAssigneeId: '2', initialDueDate: dayFromToday(7), idempotencyKey: KEY, ...over,
})

const made = (over: Record<string, unknown> = {}) => ({ status_code: '1', message: 'Added successfully', task_id: '501', task_ids: ['501'], ...over })

describe('the Assign Task form opened for a finding', () => {
  it('starts with the finding\'s title and text, the viewer as the person it is for, and a due date a week away', async () => {
    const form = await open(() => undefined, seeded())

    assert.equal(form.valueOf('Task Title *', TITLE_BOX), TITLE)
    assert.equal(form.valueOf('Task Description', 'textarea'), DESCRIPTION)
    assert.equal(form.valueOf(form.dueLabel()), dayFromToday(7))
    assert.ok(form.k.all('button[aria-label="Remove assignee"]').length === 1, 'one person is on the list')
    assert.match(form.text(), /Ann Assignee/, 'user 2, by name once the people are known')
  })

  it('saves with the key it was given, for that one person, and says which task it made', async () => {
    const made_: string[] = []
    const form = await open((call) => (call.method === 'POST' && call.path.endsWith('/task') ? made() : undefined), seeded({ onCreatedTaskId: (id: string) => made_.push(id) }))
    // The one thing the finding cannot know: who observes it. The person picks, as for any task.
    await form.choose('Observer *', 'Dan Giver')
    await form.save()

    const posts = form.sent('/task', 'POST')
    assert.equal(posts.length, 1)
    assert.equal(posts[0].form?.idempotency_key, KEY, 'the server\'s key, not a random one')
    assert.equal(posts[0].form?.TASK_ALLOCATED_TO, '2')
    assert.equal(posts[0].form?.task_title, TITLE)
    assert.equal(posts[0].form?.task_description, DESCRIPTION)
    assert.equal(posts[0].form?.repeat_until, dayFromToday(7))
    assert.deepEqual(made_, ['501'], 'the form says which task it made')
    assert.equal(form.created.length, 1)
    assert.deepEqual(form.closed, ['closed'])
  })

  it('sends the same key again when a save is refused and pressed again, so a retry gives back the first task', async () => {
    let attempt = 0
    const form = await open((call) => {
      if (call.method !== 'POST' || !call.path.endsWith('/task')) return undefined
      attempt += 1
      return attempt === 1 ? { __status: 500, status_code: 0, message: 'The server is busy.' } : made()
    }, seeded())
    await form.choose('Observer *', 'Dan Giver')

    await form.save()
    assert.deepEqual(form.closed, [], 'the window stays open')
    assert.match(form.text(), /The server is busy\./)

    await form.save()
    const posts = form.sent('/task', 'POST')
    assert.equal(posts.length, 2)
    assert.deepEqual(posts.map((call) => call.form?.idempotency_key), [KEY, KEY])
    assert.deepEqual(form.closed, ['closed'])
  })

  it('still says which task it is when the server answers that the task already exists', async () => {
    const seen: string[] = []
    const form = await open((call) => (call.method === 'POST' && call.path.endsWith('/task') ? made({ message: 'Task already created for this request.', replayed: true }) : undefined), seeded({ onCreatedTaskId: (id: string) => seen.push(id) }))
    await form.choose('Observer *', 'Dan Giver')
    await form.save()

    assert.deepEqual(seen, ['501'])
    assert.equal(form.created[0].message, 'Task already created for this request.', 'the server\'s own words')
  })

  it('is the form it always was when it is given none of this: no person, no date, and a key of its own for each form', async () => {
    const keys: string[] = []
    for (let i = 0; i < 2; i += 1) {
      const form = await open((call) => (call.method === 'POST' && call.path.endsWith('/task') ? made() : undefined))
      assert.equal(form.valueOf(form.dueLabel()), '', 'no due date until one is chosen')
      assert.equal(form.k.all('button[aria-label="Remove assignee"]').length, 0, 'nobody is on the list')
      await form.fill({ people: ['Ann Assignee'], due: dayFromToday(10) })
      await form.save()
      keys.push(form.sent('/task', 'POST')[0].form?.idempotency_key ?? '')
      active?.restore()
      active = null
      await disposeAll()
    }

    for (const key of keys) assert.match(key, /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/, 'a random id, as before')
    assert.notEqual(keys[0], keys[1])
  })
})
