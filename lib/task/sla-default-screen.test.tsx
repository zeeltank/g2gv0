import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { afterEach, describe, it } from 'node:test'
import { useState } from 'react'
import { disposeAll } from '../scaffolds/dom-test-kit'
import { textOf, typeInto } from '../fields/dom-helpers'
import { screenKit, type Call } from '../leads/screen-kit'

/**
 * The due date the server suggests on the Create Task form, in the real form with the real task service client and a fake network. What is checked is what a person sees and what
 * is left alone: a day they typed is never overwritten, a stale answer changes nothing, a priority with no clock takes back only what was filled, a failed call is silent, and an
 * edited task never asks. The fake server writes each answer down; nothing here counts hours.
 */

let active: { restore: () => void } | null = null

afterEach(async () => {
  active?.restore()
  active = null
  await disposeAll()
})

const SESSION = { token: 'test-token', sub_institute_id: 1, user_id: 2, user_profile_id: 16, syear: '2026' }

/** The year of "today" on this machine: the form words a day without its year when it is this year's. */
const YEAR = new Date().getFullYear()
const DAY_A = `${YEAR}-12-30`
const DAY_B = `${YEAR}-12-31`

const option = (name: string, sort_order: number) => ({ id: null, name, sort_order, sla_hours: null, color: null, is_system: true, active: true })
const OFFERED = [option('Urgent', 5), option('High', 10), option('Medium', 20), option('Low', 30)]

const ANSWERS: Record<string, unknown> = {
  Urgent: { hours: 4, due_date: DAY_A, time_end: '11:00', source: 'organisation' },
  High: { hours: 8, due_date: DAY_B, time_end: '15:00', source: 'organisation' },
  Medium: { hours: 24, due_date: DAY_B, time_end: '16:00', source: 'organisation' },
  Low: { hours: null, due_date: null, time_end: null, source: 'default' },
}

const answer = (priority: string) => ({ status: 1, message: 'Default due time.', data: ANSWERS[priority] })

type Responder = (call: Call) => unknown

/** The network of the form: the priorities, and the server's answer for the due date unless a test says otherwise. */
const network = (due: Responder = (call) => answer(call.query.get('priority') ?? '')): Responder => (call) => {
  if (call.path.endsWith('/task-management/sla-default')) return due(call)
  if (call.method === 'GET' && call.path.endsWith('/task-management/priorities')) return { status: 1, message: 'ok', data: { priorities: OFFERED } }

  return undefined
}

async function open(respond: Responder, props: Record<string, unknown> = {}) {
  const screen = await screenKit({ pathname: '/module/task-management', respond })
  active = screen
  screen.k.w.localStorage.setItem('userData', JSON.stringify(SESSION))
  const { CreateTaskModal } = await import('../../components/domain/task/create-task-modal')
  await screen.mount(screen.k.h(CreateTaskModal, { isOpen: true, onClose: () => {}, ...props }), 160)

  const { k } = screen
  const asked = () => screen.to('/task-management/sla-default')
  const priorityButton = (name: string) => {
    const found = (k.all('[role="group"][aria-label="Task priority"] button') as HTMLButtonElement[]).find((button) => textOf(button) === name)
    assert.ok(found, `the priority ${name} is offered`)

    return found
  }
  const pick = async (name: string) => {
    await k.click(priorityButton(name))
    await k.tick(60)
  }
  const dueInput = () => k.all('input[type="date"]')[0] as HTMLInputElement
  const field = (label: string) => {
    const found = k.all('label').find((candidate) => textOf(candidate.querySelector('span')) === label)
    assert.ok(found, `the field ${label} is drawn`)

    return found
  }
  const clock = (label: string) => Array.from(field(label).querySelectorAll('[role="combobox"]')).map(textOf)
  /** The quiet line under the due date: the one live region of the due-date field. */
  const note = () => textOf(dueInput().closest('label')?.querySelector('p[aria-live="polite"]'))

  return { ...screen, asked, pick, priorityButton, dueInput, field, clock, note }
}

describe('picking a priority on a new task', () => {
  it('asks the server and fills the due date and the end time, and says so in one line', async () => {
    const s = await open(network())
    assert.equal(s.asked().length, 0, 'nothing is asked until a person picks')
    assert.equal(s.dueInput().value, '')

    await s.pick('Urgent')

    assert.equal(s.asked().length, 1)
    assert.equal(s.asked()[0].query.get('priority'), 'Urgent')
    assert.equal(s.asked()[0].query.has('assignee_id'), false, 'nobody is named when no one is chosen yet')
    assert.equal(s.dueInput().value, DAY_A)
    assert.deepEqual(s.clock('End time (optional)'), ['11', '00'])
    assert.match(s.note(), /Due 30 Dec, 11:00 AM: 4 working hours after you create it\. You can change it\./)
  })

  it('follows the next pick: the new day and hours replace what it filled', async () => {
    const s = await open(network())
    await s.pick('Urgent')
    await s.pick('High')
    assert.equal(s.dueInput().value, DAY_B)
    assert.deepEqual(s.clock('End time (optional)'), ['15', '00'])
    assert.match(s.note(), /Due 31 Dec, 3:00 PM: 8 working hours after you create it\./)
    assert.doesNotMatch(s.note(), /4 working hours/)
  })

  it('never overwrites a day the person typed', async () => {
    const s = await open(network())
    await typeInto(s.k, s.dueInput(), `${YEAR}-12-15`)
    await s.pick('Urgent')

    assert.equal(s.asked().length, 1, 'it still asks: the answer is simply not used')
    assert.equal(s.dueInput().value, `${YEAR}-12-15`)
    assert.doesNotMatch(s.note(), /working hours after you create it/)
  })

  it('never overwrites a day the person changed after it was filled, and the line goes', async () => {
    const s = await open(network())
    await s.pick('Urgent')
    assert.match(s.note(), /4 working hours/)

    await typeInto(s.k, s.dueInput(), `${YEAR}-12-20`)
    assert.doesNotMatch(s.note(), /working hours after you create it/, 'a day the person picked says nothing')

    await s.pick('High')
    assert.equal(s.dueInput().value, `${YEAR}-12-20`)
    assert.doesNotMatch(s.note(), /working hours after you create it/)
  })

  it('keeps an end time the person chose, and says only the day', async () => {
    const s = await open(network())
    const start = (s.field('Start time (optional)').querySelectorAll('[role="combobox"]')[0]) as HTMLElement
    await s.k.click(start)
    await s.k.tick(40)
    const hour = s.k.all('[role="listbox"] [role="option"]').find((element) => textOf(element) === '14')
    assert.ok(hour, 'the hour 14 is an option')
    await s.k.act(async () => { hour.dispatchEvent(new s.k.w.MouseEvent('pointerdown', { bubbles: true, cancelable: true })) })
    await s.k.tick(40)
    assert.deepEqual(s.clock('End time (optional)'), ['15', '00'], 'the form follows the start by an hour, as it always has')

    await s.pick('Urgent')

    assert.equal(s.dueInput().value, DAY_A, 'the day is filled')
    assert.deepEqual(s.clock('End time (optional)'), ['15', '00'], 'the time a person chose is kept')
    assert.match(s.note(), /^Due 30 Dec: 4 working hours after you create it\. You can change it\.$/)
  })

  it('drops the answer to a pick that a later pick has replaced', async () => {
    let release: (() => void) | null = null
    const slow = new Promise<void>((resolve) => { release = resolve })
    const s = await open(network(async (call) => {
      const name = call.query.get('priority') ?? ''
      if (name === 'Urgent') await slow

      return answer(name)
    }))

    await s.pick('Urgent')
    await s.pick('High')
    assert.equal(s.dueInput().value, DAY_B, 'High answered first')

    release!()
    await s.k.tick(80)

    assert.equal(s.dueInput().value, DAY_B, 'the late answer for Urgent changes nothing')
    assert.deepEqual(s.clock('End time (optional)'), ['15', '00'])
    assert.match(s.note(), /8 working hours/)
    assert.doesNotMatch(s.note(), /4 working hours/)
  })

  it('takes back only what it filled when the next priority has no clock, and says nothing', async () => {
    const s = await open(network())
    await s.pick('Urgent')
    assert.equal(s.dueInput().value, DAY_A)

    await s.pick('Low')

    assert.equal(s.dueInput().value, '')
    assert.doesNotMatch(s.note(), /working hours after you create it/)
  })

  it('leaves a day the person picked alone when the next priority has no clock', async () => {
    const s = await open(network())
    await s.pick('Urgent')
    await typeInto(s.k, s.dueInput(), `${YEAR}-12-20`)
    await s.pick('Low')
    assert.equal(s.dueInput().value, `${YEAR}-12-20`)
  })

  it('says and changes nothing when the call fails', async () => {
    const s = await open(network(() => ({ __status: 500, status: 0, message: 'The server is busy.' })))
    await s.pick('Urgent')

    assert.equal(s.asked().length, 1)
    assert.equal(s.dueInput().value, '')
    assert.doesNotMatch(s.note(), /working hours after you create it/)
    assert.doesNotMatch(textOf(s.k.one('[role="dialog"]')), /The server is busy/, 'no error on the form for a suggestion that did not come')
  })

  it('says and changes nothing when the answer is not an answer', async () => {
    const s = await open(network(() => ({ status: 1, message: 'ok', data: { hours: 'soon' } })))
    await s.pick('Urgent')
    assert.equal(s.dueInput().value, '')
  })

  it('asks again for the same pick after a failure: the next pick still works', async () => {
    let calls = 0
    const s = await open(network((call) => {
      calls += 1

      return calls === 1 ? { __status: 500, status: 0, message: 'The server is busy.' } : answer(call.query.get('priority') ?? '')
    }))
    await s.pick('Urgent')
    assert.equal(s.dueInput().value, '')
    await s.pick('High')
    assert.equal(s.dueInput().value, DAY_B)
  })
})

describe('editing a task', () => {
  it('never asks the server for a due date', async () => {
    const s = await open(network(), { editTaskId: '5' })
    await s.pick('High')
    await s.pick('Urgent')

    assert.equal(s.asked().length, 0, 'an existing task’s due date is its own')
    assert.equal(s.dueInput().value, '')
    assert.doesNotMatch(s.note(), /working hours after you create it/)
  })
})

describe('the person the task is for', () => {
  /** The hook on its own, with a box for each field: what it asks, and what it does with the answer. */
  function Harness({ enabled }: { enabled: boolean }) {
    // Imported inside the test, after the fake browser is installed.
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { useSlaDefault } = require('../../hooks/use-sla-default') as typeof import('../../hooks/use-sla-default')
    const [dueDate, setDueDate] = useState('')
    const [timeEnd, setTimeEnd] = useState('')
    const sla = useSlaDefault({ enabled, dueDate, timeEnd, setDueDate, setTimeEnd })

    return (
      <div>
        <input data-field="due" value={dueDate} onChange={(event) => setDueDate(event.target.value)} />
        <input data-field="end" value={timeEnd} onChange={(event) => setTimeEnd(event.target.value)} />
        <button type="button" data-ask="alone" onClick={() => sla.ask('Urgent')}>ask alone</button>
        <button type="button" data-ask="person" onClick={() => sla.ask('Urgent', '41')}>ask for 41</button>
        <button type="button" data-ask="blank" onClick={() => sla.ask('  ')}>ask blank</button>
        <button type="button" data-ask="reset" onClick={() => sla.reset()}>reset</button>
        <p data-note>{sla.note ? `${sla.note.dueDate} ${sla.note.timeEnd ?? ''} ${sla.note.hours}` : ''}</p>
      </div>
    )
  }

  async function mount(enabled = true) {
    const screen = await screenKit({ pathname: '/module/task-management', respond: network() })
    active = screen
    screen.k.w.localStorage.setItem('userData', JSON.stringify(SESSION))
    await screen.mount(screen.k.h(Harness as never, { enabled } as never), 40)
    const press = async (key: string) => {
      await screen.k.click(screen.k.one(`[data-ask="${key}"]`) as Element)
      await screen.k.tick(60)
    }

    return { ...screen, press, due: () => (screen.k.one('[data-field="due"]') as HTMLInputElement).value, end: () => (screen.k.one('[data-field="end"]') as HTMLInputElement).value, note: () => textOf(screen.k.one('[data-note]')) }
  }

  it('names the person when exactly one is chosen, and nobody otherwise', async () => {
    const h = await mount()
    await h.press('alone')
    await h.press('person')
    const calls = h.to('/task-management/sla-default')
    assert.equal(calls.length, 2)
    assert.equal(calls[0].query.has('assignee_id'), false)
    assert.equal(calls[1].query.get('assignee_id'), '41')
    assert.equal(calls[1].query.get('priority'), 'Urgent')
  })

  it('fills the form’s own fields and remembers them', async () => {
    const h = await mount()
    await h.press('person')
    assert.equal(h.due(), DAY_A)
    assert.equal(h.end(), '11:00')
    assert.equal(h.note(), `${DAY_A} 11:00 4`)
  })

  it('asks nothing for a blank priority, or when it is not enabled', async () => {
    const h = await mount()
    await h.press('blank')
    assert.equal(h.to('/task-management/sla-default').length, 0)
    await disposeAll()
    active?.restore()

    const off = await mount(false)
    await off.press('person')
    assert.equal(off.to('/task-management/sla-default').length, 0)
    assert.equal(off.due(), '')
  })

  it('forgets what it filled on reset, so a later pick no longer treats the day as its own', async () => {
    const h = await mount()
    await h.press('person')
    assert.equal(h.note(), `${DAY_A} 11:00 4`)
    await h.press('reset')
    assert.equal(h.note(), '', 'the line goes')
    assert.equal(h.due(), DAY_A, 'and the day is left where it is: it is now a day like any other')
  })
})

describe('how the form is wired', () => {
  const source = readFileSync(join(__dirname, '..', '..', 'components', 'domain', 'task', 'create-task-modal.tsx'), 'utf8')

  it('asks only on a new task, when a priority is picked and when the one person changes', () => {
    assert.match(source, /useSlaDefault\(\{ enabled: !isEdit,/)
    assert.match(source, /onChange=\{pickPriority\}/)
    assert.match(source, /sla\.ask\(name, assignees\.length === 1 \? assignees\[0\] : undefined\)/)
    assert.match(source, /next\.length === 1 && !\(assignees\.length === 1 && assignees\[0\] === next\[0\]\)\) sla\.ask\(priority, next\[0\]\)/)
  })

  it('picks the priority of a template as any other pick, so the server is asked for its due date', () => {
    assert.match(source, /if \(fill\.priority\) pickPriority\(fill\.priority\)/)
  })

  it('does not work out a due time itself', () => {
    const hook = readFileSync(join(__dirname, '..', '..', 'hooks', 'use-sla-default.ts'), 'utf8')
    const lib = readFileSync(join(__dirname, 'sla-default.ts'), 'utf8')
    for (const text of [hook, lib]) assert.doesNotMatch(text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, ''), /setHours|setDate\(|getTime\(|Date\.now|new Date|\+ *hours|hours *\*/, 'no clock')
  })
})
