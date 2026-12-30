import assert from 'node:assert/strict'
import { afterEach, describe, it } from 'node:test'
import { disposeAll, kit } from '../scaffolds/dom-test-kit'
import { settle, textOf } from '../fields/dom-helpers'
import { CONTEXT, HANDOVER, PEOPLE, fakeService, refusal, type FakeService } from './exit-access-kit'
import type { ExitHandover, HandoverRow } from '../../services/talent/exit-access'

/**
 * What is waiting on the person leaving (exit closes the doors): the four rows with their real counts, a "Hand over" button only where the server allows it, the people picker (current
 * employees, without the person who is leaving), one plain question before anything moves, every id handed over, and the refused ones listed by their reason. A fake service answers the
 * contract's example; nothing here reaches a network.
 */

afterEach(disposeAll)

type Kit = Awaited<ReturnType<typeof kit>>

async function open(service: FakeService, props: Record<string, unknown> = {}) {
  const k = await kit()
  const { ExitHandoverList } = await import('../../components/domain/talent/offboarding/exit-handover-list')
  await k.render(k.h(ExitHandoverList, { context: CONTEXT, caseId: 3, service, ...props }))
  await settle(k, 6, 8)

  return k
}

const body = (k: Kit) => textOf(k.w.document.body)
const rows = (k: Kit) => k.all('section > ul > li')
const rowOf = (k: Kit, title: string) => rows(k).find((row) => textOf(row.querySelector('h5')) === title)
const handButtons = (k: Kit) => k.all('button').filter((button) => textOf(button) === 'Hand over' && !button.closest('[role="dialog"]') && !button.closest('[role="alertdialog"]'))
const dialog = (k: Kit) => k.one('[role="dialog"]')
const question = (k: Kit) => k.one('[role="alertdialog"]')
const inside = (root: Element | null, label: string) => Array.from(root?.querySelectorAll('button') ?? []).find((button) => textOf(button) === label) as HTMLElement | undefined

const withRows = (list: HandoverRow[], person: ExitHandover['person'] = HANDOVER.person): ExitHandover => ({ person, rows: list })

/** Opens the box of a row, picks a person by name, and presses "Hand over" in the box (which asks the question). */
async function chooseAndAsk(k: Kit, rowTitle: string, person: string) {
  const row = rowOf(k, rowTitle)
  assert.ok(row, `the row "${rowTitle}"`)
  await k.click(row.querySelector('button')!)
  await settle(k, 6, 8)

  const picker = k.one('[role="dialog"] button[role="combobox"]')
  assert.ok(picker, 'the picker is in the box')
  await k.click(picker)
  await settle(k, 3, 5)
  const option = k.all('[role="option"]').find((candidate) => textOf(candidate) === person)
  assert.ok(option, `${person} can be picked`)
  await k.click(option)
  await settle(k, 3, 5)

  await k.click(inside(dialog(k), 'Hand over')!)
  await settle(k, 4, 8)
}

describe('the four rows', () => {
  it('say the real count, the first few items and their days the way a person reads them', async () => {
    const k = await open(fakeService())

    assert.deepEqual(rows(k).map((row) => textOf(row.querySelector('h5'))), ['Open tasks', 'People who report to them', 'Interviews they sit on', 'Approvals waiting on them'])
    assert.match(textOf(rowOf(k, 'Open tasks')), /Open tasks\s*12/)
    assert.match(textOf(rowOf(k, 'Open tasks')), /Prepare Q3 hiring plan\s*Due 5 Sep 2026/)
    assert.match(textOf(rowOf(k, 'Open tasks')), /Hand over the vendor list\s*Due 7 Sep 2026/)
    assert.match(textOf(rowOf(k, 'People who report to them')), /People who report to them\s*3\s*Ravi Shah/)
    assert.match(textOf(rowOf(k, 'Interviews they sit on')), /Round 2 interview\s*On 10 Sep 2026/)
    assert.match(textOf(rowOf(k, 'Approvals waiting on them')), /Approvals waiting on them\s*1\s*Leave request/)
  })

  it('says how many more there are beyond the ones listed', async () => {
    const items = Array.from({ length: 10 }, (_, index) => ({ id: index + 1, title: `Task number ${index + 1}` }))
    const k = await open(fakeService({ getExitHandover: (async () => ({ status: 1, data: withRows([{ key: 'tasks', title: 'Open tasks', count: 12, can_reassign: true, items, ids: items.map((item) => item.id) }]) })) as never }))

    assert.match(textOf(rowOf(k, 'Open tasks')), /Task number 5/)
    assert.doesNotMatch(textOf(rowOf(k, 'Open tasks')), /Task number 6/)
    assert.match(textOf(rowOf(k, 'Open tasks')), /and 7 more/)
  })

  it('offers "Hand over" on the rows the server says can be reassigned, and only those', async () => {
    const k = await open(fakeService())

    assert.equal(handButtons(k).length, 2)
    assert.ok(rowOf(k, 'Open tasks')!.querySelector('button'))
    assert.ok(rowOf(k, 'People who report to them')!.querySelector('button'))
    assert.equal(rowOf(k, 'Interviews they sit on')!.querySelector('button'), null)
    assert.equal(rowOf(k, 'Approvals waiting on them')!.querySelector('button'), null)
  })

  it('gives a row nobody can hand over from here its note, and no button', async () => {
    const k = await open(fakeService())

    assert.match(textOf(rowOf(k, 'Interviews they sit on')), /Change the interviewer on each interview, in Interviews\./)
    assert.match(textOf(rowOf(k, 'Approvals waiting on them')), /They fall to the next approver, or to an administrator, when work access closes\./)
    assert.doesNotMatch(textOf(rowOf(k, 'Open tasks')), /Change the interviewer/)
  })

  it('leaves the choice to the server: tasks it says cannot be reassigned show its note and no button', async () => {
    const locked: HandoverRow = { key: 'tasks', title: 'Open tasks', count: 3, can_reassign: false, items: [{ id: 1, title: 'Prepare Q3 hiring plan' }], ids: [1, 2, 3], note: 'Ask an administrator to move these tasks.' }
    const k = await open(fakeService({ getExitHandover: (async () => ({ status: 1, data: withRows([locked, HANDOVER.rows[1]]) })) as never }))

    assert.match(textOf(rowOf(k, 'Open tasks')), /Ask an administrator to move these tasks\./)
    assert.equal(rowOf(k, 'Open tasks')!.querySelector('button'), null)
    assert.ok(rowOf(k, 'People who report to them')!.querySelector('button'), 'the other row is not affected')
  })

  it('says "Nothing waiting" quietly on an empty row, without a number or a button, beside rows that are not empty', async () => {
    const empty: HandoverRow = { key: 'tasks', title: 'Open tasks', count: 0, can_reassign: true, items: [], ids: [] }
    const k = await open(fakeService({ getExitHandover: (async () => ({ status: 1, data: withRows([empty, HANDOVER.rows[1]]) })) as never }))

    const quiet = rowOf(k, 'Open tasks')!
    assert.match(textOf(quiet), /Open tasks\s*Nothing waiting/)
    assert.equal(quiet.querySelector('button'), null)
    assert.match(quiet.className, /bg-muted/, 'drawn quietly')
    assert.match(textOf(rowOf(k, 'People who report to them')), /3/)
    assert.doesNotMatch(body(k), /Nothing is waiting on this person\./, 'the one calm sentence is for when every row is empty')
  })

  it('says one calm sentence, and no rows, when every row is empty', async () => {
    const all = HANDOVER.rows.map((row) => ({ ...row, count: 0, items: [], ids: [] }))
    const k = await open(fakeService({ getExitHandover: (async () => ({ status: 1, data: withRows(all) })) as never }))

    assert.match(body(k), /Nothing is waiting on this person\./)
    assert.equal(rows(k).length, 0)
    assert.equal(k.all('button').length, 0)
  })

  it('says it too when the server sends no rows at all', async () => {
    const k = await open(fakeService({ getExitHandover: (async () => ({ status: 1, data: withRows([]) })) as never }))

    assert.match(body(k), /Nothing is waiting on this person\./)
  })

  it('is plain: no date as numbers, no system word, never he or she', async () => {
    const k = await open(fakeService())
    const text = body(k)

    assert.doesNotMatch(text, /\d{4}-\d{2}-\d{2}/)
    assert.doesNotMatch(text, /\b(api|token|endpoint|tenant|scheduler|sanctum)\b/i)
    assert.doesNotMatch(text, /\b(he|she|his|hers?|him)\b/i)
  })

  it('has buttons a thumb can reach, and one heading for the list', async () => {
    const k = await open(fakeService())

    assert.equal(textOf(k.one('section > h4')), 'Waiting on this person')
    for (const button of k.all('button')) assert.match(button.className, /(^|\s)h-11(\s|$)/, `"${textOf(button)}" is 44 pixels high`)
  })
})

describe('handing over tasks', () => {
  it('opens a box that asks who takes over, with the organisation’s current employees and not the person who is leaving', async () => {
    const service = fakeService()
    const k = await open(service)
    await k.click(rowOf(k, 'Open tasks')!.querySelector('button')!)
    await settle(k, 6, 8)

    assert.ok(dialog(k), 'a box opens')
    assert.match(textOf(dialog(k)), /Hand over open tasks/)
    assert.match(textOf(dialog(k)), /Asha Patel has 12 open tasks\. Choose who takes over\./)
    assert.equal(service.count('getPeople'), 1)

    await k.click(k.one('[role="dialog"] button[role="combobox"]')!)
    await settle(k, 3, 5)
    assert.deepEqual(k.all('[role="option"]').map((option) => textOf(option)), ['Ravi Shah', 'Meera Joshi'], 'the person who is leaving is not offered')
  })

  it('does not hand anything over until a person is chosen and the question is answered yes', async () => {
    const service = fakeService()
    const k = await open(service)
    await k.click(rowOf(k, 'Open tasks')!.querySelector('button')!)
    await settle(k, 6, 8)

    assert.equal((inside(dialog(k), 'Hand over') as HTMLButtonElement).disabled, true, 'no one chosen yet')
    await k.click(inside(dialog(k), 'Hand over')!)
    await settle(k, 4, 8)

    assert.equal(question(k), null, 'pressing it with no one chosen asks nothing')
    assert.equal(service.count('handOverTasks'), 0)
  })

  it('asks one plain question naming the person and how many, and sends nothing before the answer', async () => {
    const service = fakeService()
    const k = await open(service)
    await chooseAndAsk(k, 'Open tasks', 'Ravi Shah')

    assert.ok(question(k), 'a question is asked')
    assert.match(textOf(question(k)), /Hand over 2 open tasks to Ravi Shah\?/)
    assert.match(textOf(question(k)), /Ravi Shah becomes responsible for each task\./)
    assert.match(textOf(question(k)), /This moves the first 2 of 12\. Do it again for the rest\./)
    assert.equal(service.count('handOverTasks'), 0)
  })

  it('does nothing when the question is answered no', async () => {
    const service = fakeService()
    const k = await open(service)
    await chooseAndAsk(k, 'Open tasks', 'Ravi Shah')
    await k.click(inside(question(k), 'Cancel')!)
    await settle(k, 6, 8)

    assert.equal(service.count('handOverTasks'), 0)
    assert.equal(question(k), null)
    assert.ok(dialog(k), 'the box is still open for another choice')
  })

  it('hands over EVERY id of the row to the person chosen, then says so and reads the list again', async () => {
    const service = fakeService()
    const k = await open(service)
    await chooseAndAsk(k, 'Open tasks', 'Ravi Shah')
    await k.click(inside(question(k), 'Hand over')!)
    await settle(k, 10, 10)

    const [context, ids, assignee] = service.last('handOverTasks')!
    assert.deepEqual(context, CONTEXT)
    assert.deepEqual(ids, [5512, 5513], 'every id of the row, not only the ones listed on screen')
    assert.equal(assignee, '71', 'the person chosen')
    assert.equal(service.count('getExitHandover'), 2, 'the list is read again')
    assert.equal(dialog(k), null, 'the box closes')
    assert.match(textOf(k.all('[role="status"]').find((element) => /Handed over/.test(textOf(element)))), /Handed over 2 tasks to Ravi Shah\./)
  })

  it('lists the tasks the server refused by their reason, and says how many went through', async () => {
    const service = fakeService({
      handOverTasks: (async () => ({
        status: 1,
        data: { results: [{ task_id: 5512, ok: false, reason: 'HR may not hand over this task.' }, { task_id: 5513, ok: true, reason: null }], summary: { succeeded: 1, failed: 1 } },
      })) as never,
    })
    const k = await open(service)
    await chooseAndAsk(k, 'Open tasks', 'Ravi Shah')
    await k.click(inside(question(k), 'Hand over')!)
    await settle(k, 10, 10)

    const notice = k.all('[role="status"]').find((element) => /Handed over/.test(textOf(element)))
    assert.ok(notice)
    assert.match(textOf(notice), /Handed over 1 of 2 tasks to Ravi Shah\. 1 could not be handed over\./)
    assert.match(textOf(notice), /Prepare Q3 hiring plan: HR may not hand over this task\./)
    assert.equal(service.count('getExitHandover'), 2, 'and the list is read again, so the refused one is still there')
  })

  it('shows the server’s sentence in the box when the whole hand over is refused, and keeps the box', async () => {
    const service = fakeService({ handOverTasks: (async () => { throw refusal('You do not have permission to perform this action.', 403) }) as never })
    const k = await open(service)
    await chooseAndAsk(k, 'Open tasks', 'Ravi Shah')
    await k.click(inside(question(k), 'Hand over')!)
    await settle(k, 10, 10)

    assert.match(textOf(dialog(k)), /You do not have permission to perform this action\./)
    assert.equal(service.count('getExitHandover'), 1, 'nothing changed, so the list is not read again')
    assert.equal(question(k), null, 'the question is closed so the sentence can be read')
  })
})

describe('handing over the people who report to them', () => {
  it('asks who they report to now, then hands over every id to that person', async () => {
    const service = fakeService()
    const k = await open(service)
    await chooseAndAsk(k, 'People who report to them', 'Meera Joshi')

    assert.match(textOf(question(k)), /Make Meera Joshi the manager of 3 people\?/)
    assert.match(textOf(question(k)), /Their reporting line changes now\. Nothing else about them changes\./)
    assert.equal(service.count('handOverReports'), 0)

    await k.click(inside(question(k), 'Hand over')!)
    await settle(k, 10, 10)

    const [context, ids, manager] = service.last('handOverReports')!
    assert.deepEqual(context, CONTEXT)
    assert.deepEqual(ids, [71, 72, 73])
    assert.equal(manager, '55')
    assert.match(textOf(k.all('[role="status"]').find((element) => /now report to/.test(textOf(element)))), /3 people now report to Meera Joshi\./)
    assert.equal(service.count('getExitHandover'), 2)
  })
})

describe('the people picker', () => {
  it('says so, and offers "Try again", when the people could not be loaded', async () => {
    let works = false
    const service = fakeService({ getPeople: (async () => { if (!works) throw refusal('The list of people is not available right now.', 500); return PEOPLE }) as never })
    const k = await open(service)
    await k.click(rowOf(k, 'Open tasks')!.querySelector('button')!)
    await settle(k, 6, 8)

    assert.match(textOf(k.one('[role="dialog"] [role="alert"]')), /The list of people is not available right now\./)

    works = true
    await k.click(inside(dialog(k), 'Try again')!)
    await settle(k, 6, 8)

    assert.equal(service.count('getPeople'), 2)
    assert.ok(k.one('[role="dialog"] button[role="combobox"]'), 'the picker is there')
  })

  it('says there is nobody to hand over to when the list holds only the person who is leaving', async () => {
    const service = fakeService({ getPeople: (async () => [{ value: '98', label: 'Asha Patel' }]) as never })
    const k = await open(service)
    await k.click(rowOf(k, 'Open tasks')!.querySelector('button')!)
    await settle(k, 6, 8)

    assert.match(textOf(dialog(k)), /There is nobody to hand over to\./)
    assert.equal(k.one('[role="dialog"] button[role="combobox"]'), null)
  })

  it('closes with Cancel and sends nothing', async () => {
    const service = fakeService()
    const k = await open(service)
    await k.click(rowOf(k, 'Open tasks')!.querySelector('button')!)
    await settle(k, 6, 8)
    await k.click(inside(dialog(k), 'Cancel')!)
    await settle(k, 6, 8)

    assert.equal(dialog(k), null)
    assert.equal(service.count('handOverTasks'), 0)
  })
})

describe('the four states', () => {
  it('shows a loading state while the list is on its way', async () => {
    let release: (value: unknown) => void = () => undefined
    const service = fakeService({ getExitHandover: (() => new Promise((resolve) => { release = resolve })) as never })
    const k = await kit()
    const { ExitHandoverList } = await import('../../components/domain/talent/offboarding/exit-handover-list')
    await k.render(k.h(ExitHandoverList, { context: CONTEXT, caseId: 3, service }))
    await settle(k, 2, 5)

    assert.equal(k.one('[aria-busy="true"]')?.getAttribute('aria-label'), 'Loading what is waiting')
    assert.equal(k.all('button').length, 0)

    await k.act(async () => { release({ status: 1, data: HANDOVER }) })
    await settle(k, 4, 5)

    assert.equal(k.one('[aria-busy="true"]'), null)
    assert.equal(rows(k).length, 4)
  })

  it('shows the server’s own sentence with "Try again" when it fails, and tries again', async () => {
    let works = false
    const service = fakeService({ getExitHandover: (async () => { if (!works) throw refusal('What is waiting could not be read right now.', 500); return { status: 1, data: HANDOVER } }) as never })
    const k = await open(service)

    assert.match(textOf(k.one('[role="alert"]')), /What is waiting could not be read right now\./)

    works = true
    await k.click(k.withText('Try again')!)
    await settle(k, 6, 8)

    assert.equal(rows(k).length, 4)
    assert.equal(service.count('getExitHandover'), 2)
  })

  it('says it plainly when the server gave no sentence of its own', async () => {
    const k = await open(fakeService({ getExitHandover: (async () => { throw refusal('API Error: 500 Internal Server Error', 500) }) as never }))

    assert.match(textOf(k.one('[role="alert"]')), /What is waiting on this person could not be loaded\./)
  })

  it('says in one plain sentence that there is no permission, with nothing to press', async () => {
    const k = await open(fakeService({ getExitHandover: (async () => { throw refusal('This action is unauthorized.', 403) }) as never }))

    assert.match(body(k), /You do not have permission to see what is waiting on this person\./)
    assert.equal(k.all('button').length, 0)
    assert.equal(k.all('[role="alert"]').length, 0)
  })

  it('reads again when something beside it changed', async () => {
    const service = fakeService()
    const k = await kit()
    const { ExitHandoverList } = await import('../../components/domain/talent/offboarding/exit-handover-list')
    await k.render(k.h(ExitHandoverList, { context: CONTEXT, caseId: 3, service, reloadKey: 0 }))
    await settle(k, 4, 6)
    await k.render(k.h(ExitHandoverList, { context: CONTEXT, caseId: 3, service, reloadKey: 1 }))
    await settle(k, 4, 6)

    assert.equal(service.count('getExitHandover'), 2)
  })
})

describe('the case file', () => {
  it('shows the card and the list together, and each fails on its own', async () => {
    const service = fakeService({ getExitAccess: (async () => { throw refusal('The access could not be read right now.', 500) }) as never })
    const k = await kit()
    const { ExitAccessSection } = await import('../../components/domain/talent/offboarding/exit-access-section')
    await k.render(k.h(ExitAccessSection, { context: CONTEXT, caseId: 3, service }))
    await settle(k, 8, 8)

    assert.match(body(k), /Access after leaving/)
    assert.match(body(k), /The access could not be read right now\./)
    assert.match(body(k), /Waiting on this person/)
    assert.equal(rows(k).length, 4, 'the list is there although the card failed')
  })

  it('reads the list again after the card closed work access', async () => {
    const service = fakeService({
      getExitAccess: (async () => ({ status: 1, data: { ...(await import('./exit-access-kit')).CARD, can: { close_work: true, switch_off_login: false, restore: false }, why_not: {} } })) as never,
    })
    const k = await kit()
    const { ExitAccessSection } = await import('../../components/domain/talent/offboarding/exit-access-section')
    await k.render(k.h(ExitAccessSection, { context: CONTEXT, caseId: 3, service }))
    await settle(k, 8, 8)
    assert.equal(service.count('getExitHandover'), 1)

    await k.click(k.withText('Close work access')!)
    await settle(k, 4, 8)
    await k.click(inside(k.one('[role="alertdialog"]'), 'Close work access')!)
    await settle(k, 10, 10)

    assert.equal(service.count('closeWorkAccess'), 1)
    assert.equal(service.count('getExitHandover'), 2, 'what is waiting can have changed')
  })
})
