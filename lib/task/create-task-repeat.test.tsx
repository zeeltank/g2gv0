import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { afterEach, describe, it } from 'node:test'
import { disposeAll } from '../scaffolds/dom-test-kit'
import { textOf } from '../fields/dom-helpers'
import {
  applySeries, beyondHorizon, createFields, endSentence, intervalOf, REPEAT_NO_ID, REPEAT_TOO_SHORT, repeatBlocker, repeatFailureSentence, repeatHasNoCopy, repeatHint,
  seriesRule, upcomingText,
} from './create-repeat'

/**
 * "Repeat" of the Assign Task form really repeats (Chain C2 / W7, 25 Dec 2026).
 *
 * The create route (`POST /task`) has never repeated anything: for several people it writes one row dated `repeat_until` and stops. What repeats is the recurrence engine, so a
 * repeating assignment is two steps, and the form now does both: it makes the task on its START date, then gives each task it made the rule "every N days, up to and including the
 * Repeat until date". The real form and the real task service client in a fake browser; only the network is replaced.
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

/** The create call, as the server's form post: two people, ids 101 and 102. */
const created = (over: Record<string, unknown> = {}) => ({ status_code: '1', message: 'Added successfully', task_id: '102', task_ids: ['101', '102'], ...over })

const saved = (count = 4) => ({ status: 1, message: 'Recurrence saved.', data: { recurrence: { task_id: '101', frequency: 'daily', interval: 2, until: null }, created_count: count } })

/** An answer that creates two tasks and sets every repeat, except what `refuse` says to refuse (by task id, a number of times). */
function server(opts: { refuse?: Record<string, number>; create?: Record<string, unknown>; made?: number } = {}) {
  const refused: Record<string, number> = { ...(opts.refuse ?? {}) }
  return (call: { method: string; path: string }) => {
    if (call.method === 'POST' && call.path.endsWith('/task')) return created(opts.create)
    const recurrence = /\/task-management\/workspace\/(\d+)\/recurrence$/.exec(call.path)
    if (recurrence && call.method === 'PUT') {
      if ((refused[recurrence[1]] ?? 0) > 0) { refused[recurrence[1]] -= 1; return { __status: 500, status: 0, message: 'The server is busy.' } }
      return saved(opts.made ?? 4)
    }

    return undefined
  }
}

describe('what the form sends for a repeat', () => {
  it('reads the interval as a whole number from 1 to 14', () => {
    assert.equal(intervalOf('3'), 3)
    assert.equal(intervalOf(7), 7)
    assert.equal(intervalOf(''), 1)
    assert.equal(intervalOf('0'), 1)
    assert.equal(intervalOf('abc'), 1)
    assert.equal(intervalOf('30'), 14, 'the autofill can fill 30 or 365: the select offers 14 at most')
    assert.equal(intervalOf('2.9'), 2)
  })

  it('sends one day and the due date when the task does not repeat, whatever the interval holds', () => {
    assert.deepEqual(createFields({ repeatOn: false, repeatDays: '7', startDate: '2026-12-10', dueDate: '2026-12-20' }), { repeatDays: '1', dueDate: '2026-12-20' })
  })

  it('sends the interval and the START date when the task repeats: the server dates the row it makes by repeat_until', () => {
    assert.deepEqual(createFields({ repeatOn: true, repeatDays: '7', startDate: '2026-12-10', dueDate: '2026-12-20' }), { repeatDays: '7', dueDate: '2026-12-10' })
    assert.deepEqual(seriesRule({ repeatDays: '7', until: '2026-12-20' }), { frequency: 'daily', interval: 7, until: '2026-12-20' }, 'Repeat until goes to the rule')
  })

  it('knows when the rule would make nothing', () => {
    assert.equal(repeatHasNoCopy('2026-12-10', '2026-12-10', 1), true, 'until the first day')
    assert.equal(repeatHasNoCopy('2026-12-10', '2026-12-11', 1), false, 'the first repeat is on the until day')
    assert.equal(repeatHasNoCopy('2026-12-10', '2026-12-12', 3), true, 'the first repeat, 13 Dec, is after it')
    assert.equal(repeatHasNoCopy('2026-12-10', '2026-12-13', 3), false)
    assert.equal(repeatHasNoCopy('2026-12-30', '2027-01-01', 3), true, 'across a year end')
    assert.equal(repeatHasNoCopy('2026-12-30', '2027-01-02', 3), false)
    assert.equal(repeatHasNoCopy('', '2026-12-12', 3), false, 'a missing day is asked for elsewhere')
    assert.equal(repeatHasNoCopy('2026-12-10', '', 3), false)
  })

  it('says why Repeat is not offered, naming what is set', () => {
    assert.equal(repeatBlocker({ projectChosen: false, customerChosen: false, dependencyCount: 0 }), '')
    assert.equal(repeatBlocker({ projectChosen: true, customerChosen: false, dependencyCount: 0 }), 'Repeat is not available with a project: the repeated tasks would not be linked to it.')
    assert.equal(repeatBlocker({ projectChosen: false, customerChosen: true, dependencyCount: 0 }), 'Repeat is not available with a customer: the repeated tasks would not be linked to it.')
    assert.equal(repeatBlocker({ projectChosen: false, customerChosen: false, dependencyCount: 2 }), 'Repeat is not available with “Waits for” tasks: the repeated tasks would not be linked to it.')
    assert.equal(
      repeatBlocker({ projectChosen: true, customerChosen: true, dependencyCount: 1 }),
      'Repeat is not available with a project, a customer and “Waits for” tasks: the repeated tasks would not be linked to them.',
    )
  })

  it('says it plainly that Sundays are not skipped', () => {
    assert.equal(repeatHint(1), 'A task is made every day from the start date, up to and including the Repeat until date. Sundays are not skipped.')
    assert.match(repeatHint(3), /every 3 days/)
  })

  it('says how many upcoming tasks were made, and that the rest of a long series follows by itself', () => {
    assert.equal(upcomingText(1), '1 upcoming task created.')
    assert.equal(upcomingText(8), '8 upcoming tasks created.')
    assert.equal(upcomingText(90, { beyondHorizon: true }), '90 upcoming tasks created. The rest are made automatically as their dates come within 90 days.')
    assert.equal(upcomingText(0, { beyondHorizon: true }), '0 upcoming tasks created.')
    assert.equal(beyondHorizon('2027-03-08', new Date(2026, 11, 8)), false, '8 Dec + 90 days is 8 Mar: that day is still made now')
    assert.equal(beyondHorizon('2027-03-09', new Date(2026, 11, 8)), true)
  })

  it('puts a full stop after the server\'s message, which has none', () => {
    assert.equal(endSentence('Added successfully'), 'Added successfully.')
    assert.equal(endSentence('Added successfully. '), 'Added successfully.')
    assert.equal(endSentence('The customer was not saved: nope.'), 'The customer was not saved: nope.')
  })

  it('says which of the saved tasks did not repeat, and why', () => {
    assert.equal(repeatFailureSentence({ failed: 1, total: 1, reason: new Error('The server is busy.') }), 'The task was saved but could not be set to repeat: The server is busy.')
    assert.equal(repeatFailureSentence({ failed: 2, total: 2, reason: 'no' }), 'The 2 tasks were saved but could not be set to repeat: no.')
    assert.equal(repeatFailureSentence({ failed: 1, total: 3, reason: 'no' }), '1 of the 3 tasks were saved but could not be set to repeat: no.')
  })
})

describe('giving each task its rule', () => {
  const rule = { frequency: 'daily', interval: 2, until: '2026-12-20' }

  it('gives every task the rule, one after the other, and adds up the repeats made', async () => {
    const seen: string[] = []
    const result = await applySeries(['1', '2', '3'], rule, async (id) => { seen.push(id); return { created: 4 } })

    assert.deepEqual(seen, ['1', '2', '3'])
    assert.equal(result.created, 12)
    assert.deepEqual(result.failed, [])
  })

  it('does not stop at a refusal: the rest are tried, and the refused one is named', async () => {
    const seen: string[] = []
    const result = await applySeries(['1', '2', '3'], rule, async (id) => {
      seen.push(id)
      if (id === '2') throw new Error('The server is busy.')
      return { created: 4 }
    })

    assert.deepEqual(seen, ['1', '2', '3'])
    assert.equal(result.created, 8)
    assert.deepEqual(result.failed, ['2'])
    assert.equal((result.reason as Error).message, 'The server is busy.', 'the first refusal is the one that is said')
  })

  it('tries only the failed ones the second time, because it is given only those', async () => {
    let refuseTwo = true
    const seen: string[] = []
    const call = async (id: string) => {
      seen.push(id)
      if (id === '2' && refuseTwo) throw new Error('busy')
      return { created: 4 }
    }
    const first = await applySeries(['1', '2', '3'], rule, call)
    refuseTwo = false
    const second = await applySeries(first.failed, rule, call)

    assert.deepEqual(seen, ['1', '2', '3', '2'], 'tasks 1 and 3 are never given the rule twice')
    assert.deepEqual(second.failed, [])
    assert.equal(first.created + second.created, 12)
  })
})

describe('the Assign Task form with Repeat', () => {
  it('makes one task and calls no recurrence when it does not repeat, with a Due date and a repeat of 1 day', async () => {
    const form = await open(server())
    assert.equal(form.shown('Repeat'), "Doesn't repeat", 'the default')
    await form.fill({ people: ['Ann Assignee', 'Bob Colleague'], due: '2027-01-20', start: '2027-01-05' })

    assert.equal(form.dueLabel(), 'Due date *', 'not "Repeat until": the task does not repeat')
    await form.save()

    const posts = form.sent('/task', 'POST')
    assert.equal(posts.length, 1)
    assert.equal(posts[0].query.get('formType'), 'multiUser')
    assert.equal(posts[0].form?.repeat_days, '1', 'the server needs at least one day')
    assert.equal(posts[0].form?.repeat_until, '2027-01-20', 'the due date, as before')
    assert.equal(form.sent('/recurrence').length, 0, 'nothing repeats')
    assert.equal(form.created.length, 1)
    assert.equal(form.created[0].message, 'Added successfully', 'the server\'s own message, untouched')
    assert.equal(form.created[0].outcome, undefined)
    assert.deepEqual(form.closed, ['closed'])
  })

  it('says "Repeat until" while it repeats, and says how often and that Sundays are not skipped', async () => {
    const form = await open(server())
    await form.choose('Repeat', 'Every 3 days')

    assert.equal(form.dueLabel(), 'Repeat until *')
    assert.equal(form.shown('Repeat'), 'Every 3 days')
    assert.match(form.text(), /A task is made every 3 days from the start date, up to and including the Repeat until date\. Sundays are not skipped\./)

    await form.choose('Repeat', "Doesn't repeat")
    assert.equal(form.dueLabel(), 'Due date *')
    assert.doesNotMatch(form.text(), /Sundays are not skipped/)
  })

  it('makes each task on its START date, then gives each task the rule up to and including Repeat until', async () => {
    const start = '2027-01-05'
    const until = '2027-01-20'
    const form = await open(server({ made: 4 }))
    await form.fill({ people: ['Ann Assignee', 'Bob Colleague'], start, due: until })
    await form.choose('Repeat', 'Every 2 days')
    // Choosing it renames the box: the date typed before is still there, and is now the Repeat until date.
    assert.equal(form.dueLabel(), 'Repeat until *')
    await form.save()

    const post = form.sent('/task', 'POST')[0]
    assert.equal(post.form?.repeat_until, start, 'the create dates the task by repeat_until: the start date')
    assert.equal(post.form?.planned_start_date, start)
    assert.equal(post.form?.repeat_days, '2')

    const puts = form.sent('/recurrence', 'PUT')
    assert.deepEqual(puts.map((call) => call.path.replace(/.*workspace\//, '')), ['101/recurrence', '102/recurrence'], 'every task that was made, one after the other')
    for (const call of puts) assert.deepEqual({ frequency: (call.body as Record<string, unknown>).frequency, interval: (call.body as Record<string, unknown>).interval, until: (call.body as Record<string, unknown>).until }, { frequency: 'daily', interval: 2, until })

    assert.equal(form.created.length, 1)
    assert.equal(form.created[0].message, 'Added successfully. 8 upcoming tasks created.', '4 for each of the two tasks')
    assert.equal(form.created[0].outcome, undefined, 'a success, in the success colour')
    assert.deepEqual(form.closed, ['closed'])
  })

  it('says that the rest of a long series follows by itself', async () => {
    const form = await open(server({ made: 90 }))
    await form.fill({ people: ['Ann Assignee'], due: dayFromToday(200) })
    await form.choose('Repeat', 'Every 1 day')
    await form.save()

    assert.match(form.created[0]?.message ?? '', /^Added successfully\. 180 upcoming tasks created\. The rest are made automatically as their dates come within 90 days\.$/)
  })

  it('asks for a later date when the first repeat would fall after Repeat until, and makes nothing', async () => {
    const form = await open(server())
    await form.fill({ people: ['Ann Assignee'], start: dayFromToday(0), due: dayFromToday(2) })
    await form.choose('Repeat', 'Every 3 days')
    await form.save()

    assert.match(form.text(), /Repeat until is before the first repeat\./)
    assert.ok(form.text().includes(REPEAT_TOO_SHORT))
    assert.equal(form.sent('/task', 'POST').length, 0, 'no task was made')
    assert.equal(form.created.length, 0)
  })

  it('keeps the window open when a repeat is refused, and Assign task tries ONLY the refused task again', async () => {
    const form = await open(server({ refuse: { 102: 1 }, made: 4 }))
    await form.fill({ people: ['Ann Assignee', 'Bob Colleague'], due: dayFromToday(10) })
    await form.choose('Repeat', 'Every 2 days')
    await form.save()

    assert.deepEqual(form.closed, [], 'the window stays open')
    assert.equal(form.created.length, 0, 'the screen behind is not told of a success')
    assert.match(form.text(), /1 of the 2 tasks were saved but could not be set to repeat: The server is busy\./)
    assert.match(form.text(), /Press Assign task to try the repeat again; the tasks are not made a second time\./)
    assert.deepEqual(form.sent('/recurrence', 'PUT').map((call) => call.path.replace(/.*workspace\//, '')), ['101/recurrence', '102/recurrence'])

    await form.save()

    assert.equal(form.sent('/task', 'POST').length, 1, 'the tasks were not made a second time')
    assert.deepEqual(form.sent('/recurrence', 'PUT').map((call) => call.path.replace(/.*workspace\//, '')), ['101/recurrence', '102/recurrence', '102/recurrence'], 'only the refused task was given the rule again')
    assert.equal(form.created.length, 1)
    assert.equal(form.created[0].message, 'Added successfully. 8 upcoming tasks created.', 'the repeats of both tries are added up')
    assert.equal(form.created[0].outcome, undefined)
    assert.deepEqual(form.closed, ['closed'])
  })

  it('tells the screen behind, as an error, when the window is closed with a repeat still refused', async () => {
    const form = await open(server({ refuse: { 102: 5 } }))
    await form.fill({ people: ['Ann Assignee', 'Bob Colleague'], due: dayFromToday(10) })
    await form.choose('Repeat', 'Every 2 days')
    await form.save()

    const cancel = form.k.withText('Cancel')
    assert.ok(cancel, 'the form is still open')
    await form.k.click(cancel)
    await form.k.tick(60)

    assert.equal(form.created.length, 1)
    assert.match(form.created[0].message, /^Added successfully\. 1 of the 2 tasks were saved but could not be set to repeat: The server is busy\.$/)
    assert.deepEqual(form.created[0].outcome, { linkFailed: true }, 'an error, not the green success line')
    assert.equal(form.sent('/task', 'POST').length, 1)
  })

  it('says so when the server does not name the task it made, and sets nothing', async () => {
    const form = await open(server({ create: { task_id: undefined, task_ids: [] } }))
    await form.fill({ people: ['Ann Assignee'], due: dayFromToday(10) })
    await form.choose('Repeat', 'Every 2 days')
    await form.save()

    assert.equal(form.sent('/recurrence').length, 0)
    assert.equal(form.created[0]?.message, `Added successfully. ${REPEAT_NO_ID}`)
    assert.deepEqual(form.created[0]?.outcome, { linkFailed: true })
  })

  it('says it when a replayed create names only one of the tasks of several people', async () => {
    const form = await open(server({ create: { replayed: true, task_id: '102', task_ids: ['102'] } }))
    await form.fill({ people: ['Ann Assignee', 'Bob Colleague'], due: dayFromToday(10) })
    await form.choose('Repeat', 'Every 2 days')
    await form.save()

    assert.deepEqual(form.sent('/recurrence', 'PUT').map((call) => call.path.replace(/.*workspace\//, '')), ['102/recurrence'])
    assert.match(form.created[0]?.message ?? '', /^Added successfully\. 4 upcoming tasks created\. 2 people were assigned, but the server named only one of the tasks, so only that many repeat\./)
    assert.deepEqual(form.created[0]?.outcome, { linkFailed: true })
  })

  it('does not offer Repeat with a project, and says why; the task is then made once', async () => {
    const project = { id: '7', name: 'Move the library', code: 'LIB', manager: 'Dan Giver', crm_organization_id: null, crm_organization_name: null }
    const form = await open((call) => {
      if (call.method === 'GET' && call.path.endsWith('/task-management/projects')) return { status: 1, message: 'ok', data: { projects: [project], pagination: {} } }
      if (call.method === 'GET' && call.path.endsWith('/task-management/projects/7')) return { status: 1, message: 'ok', data: { ...project, workstreams: [], task_ids: [] } }
      return server()(call)
    })
    await form.fill({ people: ['Ann Assignee'], due: dayFromToday(10) })
    await form.choose('Repeat', 'Every 2 days')
    assert.equal(form.dueLabel(), 'Repeat until *')

    const group = form.k.all('button').find((button) => /^Project delivery/.test(textOf(button)))
    assert.ok(group, 'the Project delivery group')
    await form.k.click(group)
    await form.choose('Project', 'Move the library')

    assert.match(form.text(), /Repeat is not available with a project: the repeated tasks would not be linked to it\./)
    assert.equal(form.shown('Repeat'), "Doesn't repeat", 'it reads as off while a project is chosen')
    assert.equal(form.dueLabel(), 'Due date *')
    const trigger = form.field('Repeat').querySelector('[role="combobox"]') as HTMLButtonElement
    assert.ok(trigger.disabled, 'and it cannot be turned on')

    await form.save()
    assert.equal(form.sent('/task', 'POST')[0]?.form?.repeat_days, '1')
    assert.equal(form.sent('/recurrence').length, 0, 'the project\'s task is made once, as before')
  })

  it('does not let the autofill switch Repeat on: it fills the interval and nothing more', async () => {
    const form = await open((call) => {
      if (call.method === 'POST' && call.path.endsWith('/gemini_chat')) {
        return [{ task_description: 'Water both greenhouses.', repeat_once_in_every: 'Week', repeat_until_date: dayFromToday(30), task_type: 'High' }]
      }
      return server()(call)
    })
    await form.fill({ people: ['Ann Assignee'], title: 'Water the plants', due: dayFromToday(10) })
    const autofill = form.k.all('button').find((button) => /Autofill details/.test(textOf(button)))
    assert.ok(autofill)
    await form.k.click(autofill)
    await form.k.tick(120)

    assert.equal(form.sent('/gemini_chat').length, 1, 'the autofill ran')
    assert.equal(form.shown('Repeat'), "Doesn't repeat", 'it said "Week", and the task still does not repeat')
    assert.equal(form.dueLabel(), 'Due date *')
    assert.doesNotMatch(form.text(), /Sundays are not skipped/)

    await form.save()
    const post = form.sent('/task', 'POST')[0]
    assert.equal(post.form?.repeat_days, '1', 'the week it filled in is not sent for a task that does not repeat')
    assert.equal(post.form?.repeat_until, dayFromToday(30), 'the due date the autofill gave is the due date')
    assert.equal(form.sent('/recurrence').length, 0)
  })

  it('has no Repeat when a task is edited: repeating is set when a task is made, or from the task itself', async () => {
    const task = {
      id: '55', title: 'Old task', description: '', assignee_id: '2', owner_id: '9', owner: 'Dan Giver', priority: 'Medium', due_date: '2027-02-01', planned_start_date: '2027-01-30',
      department: 'Operations', project_id: null, can: { set_due_date: true, update_status: true, manage: true },
    }
    const form = await open((call) => (call.method === 'GET' && call.path.endsWith('/task-management/workspace/55') ? { status: 1, message: 'ok', data: task } : undefined), { editTaskId: '55' })
    await form.k.tick(200)

    const labels = form.k.all('label > span').map((span) => textOf(span))
    assert.ok(labels.includes('Due date *'), 'the edit form is on screen')
    assert.ok(!labels.includes('Repeat'), 'and it has no Repeat')
  })
})

describe('how the form is wired', () => {
  const source = readFileSync(join(process.cwd(), 'components', 'domain', 'task', 'create-task-modal.tsx'), 'utf8')

  it('keeps whether it repeats apart from the interval the autofill fills in', () => {
    assert.match(source, /const \[repeatMode, setRepeatMode\] = useState\(false\)/, 'its own state, off by default')
    assert.match(source, /const repeatOn = !isEdit && !datesLocked && repeatMode && repeatBlock === ''/, 'repeat is on only by the person\'s own choice, on a new task with nothing that blocks it')
    const generate = source.slice(source.indexOf('async function generateDetails()'), source.indexOf('return <Dialog open={isOpen}'))
    assert.ok(generate.length > 200, 'the autofill handler was found')
    assert.match(generate, /setRepeatDays\(/, 'it still fills the interval')
    assert.doesNotMatch(generate, /setRepeatMode\(/, 'and never switches repeating on')
  })

  it('turns repeating off with the form and forgets a repeat that was refused', () => {
    const reset = source.slice(source.indexOf('  function reset() {'), source.indexOf('async function applyTemplate('))
    assert.match(reset, /pendingRepeat\.current = null; setRepeatMode\(false\)/)
  })
})

/** `YYYY-MM-DD` on the browser's calendar, `days` after today. */
function dayFromToday(days: number): string {
  const date = new Date()
  date.setDate(date.getDate() + days)
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
}
