import assert from 'node:assert/strict'
import { afterEach, describe, it } from 'node:test'
import { disposeAll } from '../scaffolds/dom-test-kit'
import { screenKit, type Call, type Responder } from '../leads/screen-kit'
import { settle, textOf } from '../fields/dom-helpers'
import type { Kit } from '../fields/dom-helpers'
import type { DutyProposal } from '../../services/task/duty-links'

/**
 * TASKS AND THEIR JOB-ROLE DUTIES, the two screens (S1, 30 Dec 2026, item B): the suggestions under a typed title in Assign Task, and the "Duty links" list a manager works down.
 *
 * The real components in a fake browser, only the network replaced. Pinned: nothing is asked for a title that is still being typed or for several people; a suggestion is only a suggestion (Attach
 * changes what is sent with the task, Ignore hides it, a failed call draws nothing); an attachment belongs to the title and the person it was made for; the list links NOTHING until a person presses
 * Approve, sends the task and the duty the row showed, shows what happened in place, and tells a person who is not a manager so in a sentence.
 */

let active: { restore: () => void } | null = null

afterEach(async () => {
  active?.restore()
  active = null
  await disposeAll()
})

const SUGGESTIONS = '/task-management/duty-suggestions'
const PROPOSALS = '/task-management/duty-link-proposals'
const suggestion = (id: number, duty: string, score = 0.8) => ({ id, duty, jobrole: 'Teacher', score, exact: false })
const proposal = (taskId: number, dutyId: number, over: Partial<DutyProposal> = {}): DutyProposal => ({
  task_id: taskId, title: `Task ${taskId} title`, status: 'PENDING', due_date: '2026-12-20', assignee_id: 4, assignee: 'Meera Shah', duty_id: dutyId, duty: `Duty ${dutyId} text`, jobrole: 'Teacher', score: 0.72, ...over,
})

const pressed = async (k: Kit, label: string | RegExp) => {
  const found = k.all('button').find((button) => (typeof label === 'string' ? button.getAttribute('aria-label') === label || textOf(button) === label : label.test(button.getAttribute('aria-label') ?? textOf(button))))
  assert.ok(found, `the button ${label} is drawn`)
  await k.click(found)
  await settle(k, 8)
}

describe('the duty of a typed title: what travels with the task', async () => {
  const { attachedDutyFor } = await import('../../components/domain/task/duty-suggestions')
  const attachment = { id: '701', duty: 'Prepare lesson plans', title: 'Prepare the lesson plans for next week', assigneeId: '4' }

  it('is the duty only while the title and the one person are still the ones it was attached for', () => {
    assert.equal(attachedDutyFor(attachment, 'Prepare the lesson plans for next week', ['4']), '701')
    assert.equal(attachedDutyFor(attachment, '  Prepare the lesson plans for next week  ', ['4']), '701', 'outer spaces are not an edit')
    assert.equal(attachedDutyFor(attachment, 'Prepare the lesson plans for next month', ['4']), '', 'another sentence')
    assert.equal(attachedDutyFor(attachment, 'Prepare the lesson plans for next week', ['5']), '', 'another person')
    assert.equal(attachedDutyFor(attachment, 'Prepare the lesson plans for next week', ['4', '5']), '', 'two people: a duty belongs to one role')
    assert.equal(attachedDutyFor(attachment, 'Prepare the lesson plans for next week', []), '')
    assert.equal(attachedDutyFor(null, 'anything', ['4']), '')
  })
})

describe('the suggestions under a typed title', () => {
  async function open(props: { title: string; assigneeId: string | null; attached?: unknown }, respond?: Responder) {
    const screen = await screenKit({ pathname: '/module/task-management/task-management-dashboard', respond })
    active = screen
    const { DutySuggestions } = await import('../../components/domain/task/duty-suggestions')
    const attached: unknown[] = []
    await screen.mount(screen.k.h(DutySuggestions, { ...props, attached: props.attached ?? null, onAttach: (value: unknown) => attached.push(value) } as never), 20)
    await settle(screen.k, 10, 60)
    return { ...screen, attached, asked: () => screen.to(SUGGESTIONS) }
  }

  it('asks nothing for a title that is still being typed, or for several people, or for nobody', async () => {
    for (const props of [{ title: 'Prep', assigneeId: '4' }, { title: 'Prepare the lesson plans', assigneeId: null }, { title: '        ', assigneeId: '4' }]) {
      const s = await open(props)
      assert.equal(s.asked().length, 0)
      assert.equal(s.k.all('button').length, 0)
      await disposeAll()
      s.restore()
      active = null
    }
  })

  it('asks for the title and the person, draws what the server proposes, and Attach hands the duty over with the title it was made for', async () => {
    const s = await open({ title: 'Prepare the lesson plans for next week', assigneeId: '4' }, (call: Call) => (call.path.endsWith(SUGGESTIONS) ? { status: 1, message: 'ok', data: [suggestion(701, 'Prepare lesson plans for the week'), suggestion(702, 'Mark student answer sheets', 0.6)] } : undefined))

    assert.equal(s.asked().length, 1)
    assert.equal(s.asked()[0].query.get('title'), 'Prepare the lesson plans for next week')
    assert.equal(s.asked()[0].query.get('assignee_id'), '4')
    assert.match(s.k.bodyText(), /Prepare lesson plans for the week/)
    assert.match(s.k.bodyText(), /Mark student answer sheets/)

    await pressed(s.k, 'Attach the duty: Prepare lesson plans for the week')
    assert.deepEqual(s.attached, [{ id: '701', duty: 'Prepare lesson plans for the week', title: 'Prepare the lesson plans for next week', assigneeId: '4' }])
  })

  it('Ignore hides that one suggestion and attaches nothing', async () => {
    const s = await open({ title: 'Prepare the lesson plans for next week', assigneeId: '4' }, (call: Call) => (call.path.endsWith(SUGGESTIONS) ? { status: 1, message: 'ok', data: [suggestion(701, 'Prepare lesson plans for the week'), suggestion(702, 'Mark student answer sheets', 0.6)] } : undefined))

    await pressed(s.k, 'Ignore the duty: Prepare lesson plans for the week')

    assert.doesNotMatch(s.k.bodyText(), /Prepare lesson plans for the week/)
    assert.match(s.k.bodyText(), /Mark student answer sheets/)
    assert.deepEqual(s.attached, [])
  })

  it('says what is attached and takes it back with Remove link', async () => {
    const attached = { id: '701', duty: 'Prepare lesson plans for the week', title: 'Prepare the lesson plans for next week', assigneeId: '4' }
    const s = await open({ title: 'Prepare the lesson plans for next week', assigneeId: '4', attached })

    assert.match(s.k.bodyText(), /Linked to the duty Prepare lesson plans for the week/)
    await pressed(s.k, 'Remove link')
    assert.deepEqual(s.attached, [null])
  })

  it('draws nothing, and does not get in the way, when the server cannot answer', async () => {
    const s = await open({ title: 'Prepare the lesson plans for next week', assigneeId: '4' }, (call: Call) => (call.path.endsWith(SUGGESTIONS) ? { status: 0, message: 'broken', __status: 500 } : undefined))
    assert.equal(s.asked().length, 1)
    assert.equal(s.k.all('button').length, 0)
  })
})

describe('the Duty links list', () => {
  async function open(respond: Responder, onOpenTask?: (id: string) => void) {
    const screen = await screenKit({ pathname: '/module/task-management/task-management-dashboard', respond })
    active = screen
    const { DutyLinksView } = await import('../../components/domain/task/duty-links/duty-links-view')
    await screen.mount(screen.k.h(DutyLinksView, { onOpenTask } as never), 40)
    await settle(screen.k, 6)
    return { ...screen, posts: () => screen.calls.filter((call) => call.method === 'POST') }
  }
  const page = (items: DutyProposal[], more = false) => ({ status: 1, message: 'Success', data: items, meta: { more, scanned: items.length, next_offset: items.length, threshold: 0.5 } })

  it('lists each task with the duty it looks like and links nothing by itself', async () => {
    const s = await open((call) => (call.path.endsWith(PROPOSALS) && call.method === 'GET' ? page([proposal(100, 701), proposal(101, 702, { assignee: '', assignee_id: 9, score: 0.55 })]) : undefined))

    assert.match(s.k.bodyText(), /Task 100 title/)
    assert.match(s.k.bodyText(), /Meera Shah · due 2026-12-20 · pending/)
    assert.match(s.k.bodyText(), /Looks like the duty: Duty 701 text/)
    assert.match(s.k.bodyText(), /72% alike/)
    assert.match(s.k.bodyText(), /Person 9/, 'a missing name is not drawn as nothing')
    assert.match(s.k.bodyText(), /Nothing is linked until you approve it/)
    assert.equal(s.posts().length, 0, 'looking at the list wrote nothing')
  })

  it('Approve sends the task and the duty the row showed, and the row says Linked in place', async () => {
    const s = await open((call) => {
      if (call.path.endsWith(PROPOSALS) && call.method === 'GET') return page([proposal(100, 701), proposal(101, 702)])
      if (call.path.endsWith(`${PROPOSALS}/approve`)) return { status: 1, message: 'Done.', data: [{ task_id: 100, duty_id: 701, status: 'linked' }] }
      return undefined
    })

    await pressed(s.k, 'Approve the duty for Task 100 title')

    assert.equal(s.posts().length, 1)
    assert.deepEqual((s.posts()[0].body as { items: unknown }).items, [{ task_id: 100, duty_id: 701 }])
    const row = s.k.one('[data-duty-row="100"]') as HTMLElement
    assert.match(textOf(row), /Linked/)
    assert.equal(row.querySelectorAll('button').length, 0, 'a decided row has no buttons left')
    assert.ok(s.k.one('[data-duty-row="101"]')?.querySelectorAll('button').length, 'the other row is as it was')
    assert.match(s.k.bodyText(), /1 task linked to a duty\./)
  })

  it('Skip sends only the task and the row says Skipped', async () => {
    const s = await open((call) => {
      if (call.path.endsWith(PROPOSALS) && call.method === 'GET') return page([proposal(100, 701)])
      if (call.path.endsWith(`${PROPOSALS}/skip`)) return { status: 1, message: 'Skipped.', data: [{ task_id: 100, duty_id: 0, status: 'skipped' }] }
      return undefined
    })

    await pressed(s.k, 'Skip Task 100 title')

    assert.deepEqual((s.posts()[0].body as { items: unknown }).items, [{ task_id: 100 }])
    assert.match(textOf(s.k.one('[data-duty-row="100"]')), /Skipped/)
  })

  it('approves the ticked rows together, each with its own duty', async () => {
    const s = await open((call) => {
      if (call.path.endsWith(PROPOSALS) && call.method === 'GET') return page([proposal(100, 701), proposal(101, 702), proposal(102, 703)])
      if (call.path.endsWith(`${PROPOSALS}/approve`)) return { status: 1, message: 'Done.', data: [{ task_id: 100, duty_id: 701, status: 'linked' }, { task_id: 102, duty_id: 703, status: 'already' }] }
      return undefined
    })

    for (const title of ['Task 100 title', 'Task 102 title']) {
      const box = s.k.all('[role="checkbox"], input[type="checkbox"]').find((candidate) => candidate.getAttribute('aria-label') === `Select ${title}`)
      assert.ok(box, `${title} can be ticked`)
      await s.k.click(box)
      await settle(s.k, 4)
    }
    await pressed(s.k, /^Approve selected \(2\)$/)

    assert.deepEqual((s.posts()[0].body as { items: unknown }).items, [{ task_id: 100, duty_id: 701 }, { task_id: 102, duty_id: 703 }])
    assert.match(textOf(s.k.one('[data-duty-row="102"]')), /Already linked/)
    assert.ok(s.k.one('[data-duty-row="101"]')?.querySelectorAll('button').length, 'the row nobody ticked is untouched')
  })

  it('puts the server\'s refusal of one row under that row, and keeps the row open', async () => {
    const s = await open((call) => {
      if (call.path.endsWith(PROPOSALS) && call.method === 'GET') return page([proposal(100, 701)])
      if (call.path.endsWith(`${PROPOSALS}/approve`)) return { status: 0, message: 'That task belongs to somebody you do not manage.', data: [], __status: 403 }
      return undefined
    })

    await pressed(s.k, 'Approve the duty for Task 100 title')

    assert.match(textOf(s.k.one('[data-duty-row="100"]')), /That task belongs to somebody you do not manage\./)
    assert.ok(s.k.one('[data-duty-row="100"]')?.querySelectorAll('button').length, 'the buttons are back: it can be tried again or skipped')
  })

  it('tells a person who is not a manager so, and tells a failed load with a way to try again', async () => {
    const refused = await open((call) => (call.path.endsWith(PROPOSALS) ? { status: 0, message: 'Duty links are for managers and HR.', __status: 403 } : undefined))
    assert.match(refused.k.bodyText(), /Duty links are for managers and HR\./)
    assert.equal(refused.posts().length, 0)
    refused.restore()
    active = null
    await disposeAll()

    let answers = 0
    const failed = await open((call) => {
      if (!call.path.endsWith(PROPOSALS)) return undefined
      answers += 1
      return answers === 1 ? { status: 0, message: 'broken', __status: 500 } : page([proposal(100, 701)])
    })
    assert.match(failed.k.bodyText(), /The duty links could not be loaded\./)
    await pressed(failed.k, 'Try again')
    assert.match(failed.k.bodyText(), /Task 100 title/)
  })

  it('says so when there is nothing to link, and loads the next page on request', async () => {
    const empty = await open((call) => (call.path.endsWith(PROPOSALS) ? page([]) : undefined))
    assert.match(empty.k.bodyText(), /Nothing to link/)
    empty.restore()
    active = null
    await disposeAll()

    const many = await open((call) => (call.path.endsWith(PROPOSALS) ? (call.query.get('offset') === '0' ? page([proposal(100, 701)], true) : page([proposal(101, 702)])) : undefined))
    assert.match(many.k.bodyText(), /Task 100 title/)
    assert.doesNotMatch(many.k.bodyText(), /Task 101 title/)
    await pressed(many.k, 'Show more')
    assert.match(many.k.bodyText(), /Task 101 title/)
    assert.equal(many.calls.filter((call) => call.method === 'GET' && call.path.endsWith(PROPOSALS)).at(-1)?.query.get('offset'), '1')
  })

  it('opens the task behind a row when the screen offers that', async () => {
    const opened: string[] = []
    const s = await open((call) => (call.path.endsWith(PROPOSALS) ? page([proposal(100, 701)]) : undefined), (id) => opened.push(id))
    await pressed(s.k, 'Task 100 title')
    assert.deepEqual(opened, ['100'])
  })
})
