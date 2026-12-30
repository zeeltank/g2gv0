import assert from 'node:assert/strict'
import { afterEach, describe, it } from 'node:test'
import { disposeAll, kit } from '../scaffolds/dom-test-kit'
import { settle, textOf } from '../fields/dom-helpers'
import { CONTEXT, FINAL_DUES, finalDues, fakeService, refusal, type FakeService } from './exit-access-kit'
import type { FinalDues } from '../../services/talent/exit-access'

/**
 * The DRAFT final dues of an exit case (exit closes the doors, contract section 5), real in a fake browser with a fake service that answers the contract's example: the label first, the
 * person and the two dates, one row per line (a line that needs input says so and says what is needed, a debt reads as taken off), the quiet lines, the total ONLY when nothing is open, what
 * is not included ALWAYS, no way to save, send, post or export anything, and its own four states. Nothing here reaches a network.
 */

afterEach(disposeAll)

type Kit = Awaited<ReturnType<typeof kit>>

const answering = (data: FinalDues) => fakeService({ getFinalDues: (async () => ({ status: 1, data })) as never })
const failing = (message: string, status: number) => fakeService({ getFinalDues: (async () => { throw refusal(message, status) }) as never })

async function open(service: FakeService, caseId: string | number = 3) {
  const k = await kit()
  const { FinalDuesCard } = await import('../../components/domain/talent/offboarding/final-dues-card')
  await k.render(k.h(FinalDuesCard, { context: CONTEXT, caseId, service }))
  await settle(k, 6, 8)

  return k
}

const body = (k: Kit) => textOf(k.w.document.body)

describe('the draft', () => {
  it('says its label first and prominently: "Draft, to be checked by HR"', async () => {
    const k = await open(answering(FINAL_DUES))
    const first = k.w.document.body.querySelector('p')

    assert.equal(textOf(first), 'Draft, to be checked by HR')
    assert.match(first!.className, /text-base/)
    assert.match(first!.parentElement!.className, /border-primary/, 'in the one accent of the product, not another colour')
  })

  it('says its own label when the server sent none', async () => {
    const k = await open(answering(finalDues({ label: '' })))

    assert.equal(textOf(k.w.document.body.querySelector('p')), 'Draft, to be checked by HR')
  })

  it('names the person, the kind of exit and the two dates the way a person reads them', async () => {
    const k = await open(answering(FINAL_DUES))

    assert.match(body(k), /Asha Patel/)
    assert.match(body(k), /Exit\s*Resignation/)
    assert.match(body(k), /Notice date\s*31 Jul 2026/)
    assert.match(body(k), /Last working day\s*30 Aug 2026/)
  })

  it('says a day it was not given is not set, and does not make one up', async () => {
    const k = await open(answering(finalDues({ notice_date: null, last_working_day: null, day_of_pay: null })))

    assert.match(body(k), /Notice date\s*Not set/)
    assert.match(body(k), /Last working day\s*Not set/)
    assert.doesNotMatch(body(k), /One day of pay/)
  })

  it('says the kind of exit in plain words for an exit the organisation ended', async () => {
    const k = await open(answering(finalDues({ exit_type: 'termination' })))

    assert.match(body(k), /Exit\s*Termination/)
  })
})

describe('the lines', () => {
  it('has one row per line: its title, what it comes to with the project’s money formatter, and how it was worked out', async () => {
    const k = await open(answering(FINAL_DUES))

    assert.match(body(k), /Notice not served\s*₹0\.00\s*30 days of notice are required and 30 days were served, so nothing is short\./)
    assert.match(body(k), /Leave cash-in\s*Needs HR input/)
  })

  it('says "Needs HR input" on a line that has no amount, and each sentence of what is needed on its own row', async () => {
    const k = await open(answering(FINAL_DUES))
    const needs = k.all('li').filter((item) => ['Leave policy is not turned on for your organisation.', 'The joining date is not filled in.'].includes(textOf(item)))

    assert.equal(needs.length, 2, 'one row for each sentence')
    assert.doesNotMatch(body(k), /Leave cash-in\s*₹/, 'and no amount is made up for it')
  })

  it('reads a negative amount as taken off, without a minus sign', async () => {
    const data = finalDues({ lines: [{ key: 'notice', title: 'Notice not served', status: 'ok', amount: -8710, amount_text: '-8,710.00', working: '10 days of notice are short, at 871.00 a day.', needs: [] }], total: { open: false, amount: -8710, amount_text: '-8,710.00', so_far: -8710, so_far_text: '-8,710.00', reason: null } })
    const k = await open(answering(data))

    assert.match(body(k), /Notice not served\s*Taken off ₹8,710\.00\s*10 days of notice are short, at 871\.00 a day\./)
    assert.doesNotMatch(body(k), /-₹|-8,710/, 'no minus sign')
  })

  it('writes a positive amount as it is, with the grouping of the rupee', async () => {
    const data = finalDues({ lines: [{ key: 'leave_cash_in', title: 'Leave cash-in', status: 'ok', amount: 120000, amount_text: '120,000.00', working: '12 days at 10,000.00 a day.', needs: [] }], total: { open: false, amount: 120000, amount_text: '120,000.00', so_far: 120000, so_far_text: '120,000.00', reason: null } })
    const k = await open(answering(data))

    assert.match(body(k), /Leave cash-in\s*₹1,20,000\.00/)
  })

  it('says there is nothing to work out, and still lists what is not included, when there is no line', async () => {
    const k = await open(answering(finalDues({ lines: [], info: [], day_of_pay: null })))

    assert.match(body(k), /There is nothing to work out for this exit yet\./)
    assert.match(body(k), /Not included in this draft/)
    assert.match(body(k), /Gratuity/)
  })
})

describe('the quiet lines', () => {
  it('shows what HR is to read, as it came, quietly', async () => {
    const k = await open(answering(FINAL_DUES))
    const note = k.all('p').find((paragraph) => textOf(paragraph).startsWith('No attendance is recorded'))

    assert.ok(note)
    assert.equal(textOf(note), 'No attendance is recorded for the notice period (21 days working). Shown for HR, not taken off.')
    assert.match(note.className, /text-xs text-muted-foreground/)
  })

  it('says how one day of pay was worked out', async () => {
    const k = await open(answering(FINAL_DUES))

    assert.match(body(k), /One day of pay: Every calendar day of the month, so 31 days in August 2026\./)
  })

  it('says in one quiet line that payroll divides by another number, only when it does', async () => {
    const differs = await open(answering(finalDues({ day_of_pay: { basis: 'fixed_30', label: 'A fixed 30 days', month: '2026-08', divisor: 30, payroll_divisor: 31 } })))
    const line = differs.all('p').find((paragraph) => textOf(paragraph).startsWith('Payroll divides by'))

    assert.ok(line)
    assert.equal(textOf(line), 'Payroll divides by 31 days; this draft uses 30.')
    assert.match(line.className, /text-xs text-muted-foreground/)
    await disposeAll()

    const same = await open(answering(FINAL_DUES))
    assert.doesNotMatch(body(same), /Payroll divides by/)
  })
})

describe('the total', () => {
  it('is NOT shown while a line needs input: the server’s reason is, and, quietly, what is worked out so far', async () => {
    const k = await open(answering(FINAL_DUES))

    assert.match(body(k), /1 line still needs HR input\./)
    assert.match(body(k), /Worked out so far: ₹0\.00/)
    assert.doesNotMatch(body(k), /\bTotal\b/)
  })

  it('is NOT shown while the server says it is open, even if it sent a number with it', async () => {
    const data = finalDues({ total: { open: true, amount: 3500, amount_text: '3,500.00', so_far: 3500, so_far_text: '3,500.00', reason: '1 line still needs HR input.' } })
    const k = await open(answering(data))

    assert.doesNotMatch(body(k), /\bTotal\b/)
    assert.doesNotMatch(body(k), /Total\s*₹3,500\.00/)
    assert.match(body(k), /1 line still needs HR input\./)
    assert.match(body(k), /Worked out so far: ₹3,500\.00/)
  })

  it('is shown once nothing is open, and then there is no reason', async () => {
    const data = finalDues({
      lines: [{ key: 'leave_cash_in', title: 'Leave cash-in', status: 'ok', amount: 3500, amount_text: '3,500.00', working: '5 days at 700.00 a day.', needs: [] }],
      total: { open: false, amount: 3500, amount_text: '3,500.00', so_far: 3500, so_far_text: '3,500.00', reason: null },
    })
    const k = await open(answering(data))

    assert.match(body(k), /Total\s*₹3,500\.00/)
    assert.doesNotMatch(body(k), /Worked out so far/)
    assert.doesNotMatch(body(k), /still needs HR input/)
  })

  it('reads a total that is owed by the person as taken off', async () => {
    const data = finalDues({ total: { open: false, amount: -8710, amount_text: '-8,710.00', so_far: -8710, so_far_text: '-8,710.00', reason: null } })
    const k = await open(answering(data))

    assert.match(body(k), /Total\s*Taken off ₹8,710\.00/)
  })
})

describe('what is not included', () => {
  it('is ALWAYS listed under the lines: while the total is open, once it is closed and with no line at all', async () => {
    const closed = finalDues({ total: { open: false, amount: 0, amount_text: '0.00', so_far: 0, so_far_text: '0.00', reason: null } })

    for (const data of [FINAL_DUES, closed, finalDues({ lines: [] })]) {
      const k = await open(answering(data))
      const heading = k.all('h5').find((candidate) => textOf(candidate) === 'Not included in this draft')

      assert.ok(heading, 'the heading')
      assert.deepEqual(Array.from(heading.parentElement!.querySelectorAll('li')).map(textOf), ['Salary for the days worked in the last month', 'Bonus', 'Gratuity', 'PF and ESI', 'Tax', 'Advances and loans'])
      assert.match(body(k), /Not included in this draft\s*Salary for the days worked in the last month/, 'and it is on the page, not hidden')
      await disposeAll()
    }
  })

  it('comes after the lines and the total', async () => {
    const k = await open(answering(FINAL_DUES))

    assert.ok(body(k).indexOf('Notice not served') < body(k).indexOf('Not included in this draft'))
    assert.ok(body(k).indexOf('1 line still needs HR input.') < body(k).indexOf('Not included in this draft'))
  })
})

describe('what it never does', () => {
  it('offers no button at all: nothing to save, send, post, pay or export', async () => {
    for (const data of [FINAL_DUES, finalDues({ total: { open: false, amount: 3500, amount_text: '3,500.00', so_far: 3500, so_far_text: '3,500.00', reason: null } })]) {
      const k = await open(answering(data))

      assert.equal(k.all('button').length, 0)
      assert.equal(k.all('a').length, 0)
      assert.equal(k.all('input, select, textarea, form').length, 0)
      await disposeAll()
    }
  })

  it('asks the server for nothing but a read, once', async () => {
    const service = answering(FINAL_DUES)
    await open(service)

    assert.deepEqual(service.calls.map((call) => call[0]), ['getFinalDues'])
    assert.deepEqual(service.last('getFinalDues'), [CONTEXT, '3'])
  })
})

describe('the words of the card', () => {
  it('are plain: no date as numbers, no system word, never he or she', async () => {
    const data = finalDues({ lines: [...FINAL_DUES.lines, { key: 'n', title: 'Notice not served', status: 'ok', amount: -8710, amount_text: '-8,710.00', working: '10 days of notice are short.', needs: [] }] })
    const k = await open(answering(data))

    assert.doesNotMatch(body(k), /\d{4}-\d{2}-\d{2}/)
    assert.doesNotMatch(body(k), /\b(api|token|endpoint|tenant|scheduler|sanctum)\b/i)
    assert.doesNotMatch(body(k), /\b(he|she|his|hers?|him)\b/i)
  })

  it('does not set a fixed width that would push a phone sideways', async () => {
    const k = await open(answering(FINAL_DUES))
    const html = k.w.document.body.innerHTML

    assert.doesNotMatch(html, /\b(w-\[\d+px\]|min-w-\[\d+px\]|w-\d{3,})\b/)
  })
})

describe('the four states', () => {
  it('shows a loading state while the draft is on its way, and then the draft', async () => {
    let release: (value: unknown) => void = () => undefined
    const service = fakeService({ getFinalDues: (() => new Promise((resolve) => { release = resolve })) as never })
    const k = await kit()
    const { FinalDuesCard } = await import('../../components/domain/talent/offboarding/final-dues-card')
    await k.render(k.h(FinalDuesCard, { context: CONTEXT, caseId: 3, service }))
    await settle(k, 2, 5)

    assert.equal(k.one('[aria-busy="true"]')?.getAttribute('aria-label'), 'Loading final dues')
    assert.equal(k.all('button').length, 0)

    await k.act(async () => { release({ status: 1, data: FINAL_DUES }) })
    await settle(k, 4, 5)

    assert.equal(k.one('[aria-busy="true"]'), null)
    assert.match(body(k), /Draft, to be checked by HR/)
  })

  it('shows the server’s own sentence with "Try again" when it fails, and tries again', async () => {
    let works = false
    const service = fakeService({ getFinalDues: (async () => { if (!works) throw refusal('The final dues could not be read right now.', 500); return { status: 1, data: FINAL_DUES } }) as never })
    const k = await open(service)

    assert.match(textOf(k.one('[role="alert"]')), /The final dues could not be read right now\./)
    assert.deepEqual(k.all('button').map(textOf), ['Try again'])

    works = true
    await k.click(k.withText('Try again')!)
    await settle(k, 6, 8)

    assert.equal(service.count('getFinalDues'), 2)
    assert.match(body(k), /Draft, to be checked by HR/)
    assert.equal(k.all('[role="alert"]').length, 0)
  })

  it('says it plainly when the server gave no sentence of its own', async () => {
    const k = await open(failing('API Error: 500 Internal Server Error', 500))

    assert.match(textOf(k.one('[role="alert"]')), /The final dues could not be loaded\./)
  })

  it('says in one plain sentence that there is no permission, for an auditor or an executive, and nothing to press', async () => {
    const k = await open(failing('This action is unauthorized.', 403))

    assert.match(body(k), /You do not have permission to see a person's final dues\./)
    assert.equal(k.all('button').length, 0)
    assert.equal(k.all('[role="alert"]').length, 0, 'a refusal is not drawn as a fault')
    assert.doesNotMatch(body(k), /Not included in this draft/, 'and nothing of the draft leaks')
  })

  it('shows the server’s own sentence for a withdrawn exit, calmly, with nothing to retry', async () => {
    const k = await open(failing('This exit was withdrawn, so there are no final dues.', 422))

    assert.match(body(k), /This exit was withdrawn, so there are no final dues\./)
    assert.equal(k.all('button').length, 0, 'trying again cannot change it')
    assert.equal(k.all('[role="alert"]').length, 0)
    assert.doesNotMatch(body(k), /Draft, to be checked by HR/)
  })

  it('says a case that is not there, calmly', async () => {
    const k = await open(failing('API Error: 404 Not Found', 404))

    assert.match(body(k), /This exit case could not be found\./)
    assert.equal(k.all('button').length, 0)
  })

  it('reads again for another case, and does not show the old person', async () => {
    const service = fakeService({ getFinalDues: (async (_context: unknown, id: string) => ({ status: 1, data: id === '3' ? FINAL_DUES : finalDues({ person: { id: 5, name: 'Meera Joshi' } }) })) as never })
    const k = await kit()
    const { FinalDuesCard } = await import('../../components/domain/talent/offboarding/final-dues-card')
    await k.render(k.h(FinalDuesCard, { context: CONTEXT, caseId: 3, service }))
    await settle(k, 4, 6)
    await k.render(k.h(FinalDuesCard, { context: CONTEXT, caseId: 4, service }))
    await settle(k, 4, 6)

    assert.deepEqual(service.calls.map((call) => call[2]), ['3', '4'])
    assert.match(body(k), /Meera Joshi/)
    assert.doesNotMatch(body(k), /Asha Patel/)
  })
})

describe('the way in: the "Final Dues Calculation" row', () => {
  async function opener(task: { id?: string | number | null; item?: string | null }, service: FakeService) {
    const k = await kit()
    const { FinalDuesOpener } = await import('../../components/domain/talent/offboarding/final-dues-opener')
    await k.render(k.h(FinalDuesOpener, { task, context: CONTEXT, caseId: 11, service }))
    await settle(k, 4, 6)

    return k
  }

  it('draws nothing on any other row of the checklist', async () => {
    const service = answering(FINAL_DUES)
    const k = await opener({ id: 'c1', item: 'Return laptop' }, service)

    assert.equal(k.all('button').length, 0)
    assert.equal(textOf(k.w.document.body), '')
  })

  it('draws one button, "Open draft", 44 pixels high, on the row with id c7 and on a row whose words say final dues', async () => {
    for (const task of [{ id: 'c7', item: 'Final Dues Calculation' }, { id: 'x9', item: 'final dues calculation' }]) {
      const k = await opener(task, answering(FINAL_DUES))

      assert.deepEqual(k.all('button').map(textOf), ['Open draft'])
      assert.match(k.all('button')[0].className, /(^|\s)h-11(\s|$)/)
      await disposeAll()
    }
  })

  it('reads nothing until the button is pressed, then opens the draft in a box with a name', async () => {
    const service = answering(FINAL_DUES)
    const k = await opener({ id: 'c7', item: 'Final Dues Calculation' }, service)

    assert.equal(service.count('getFinalDues'), 0, 'nothing is read before it is asked for')
    await k.click(k.withText('Open draft')!)
    await settle(k, 6, 8)

    const box = k.one('[role="dialog"]')
    assert.ok(box, 'a box opens')
    assert.match(textOf(box), /Final dues/)
    assert.match(textOf(box), /A draft for HR to check\. Nothing here is saved, sent or paid\./)
    assert.match(textOf(box), /Draft, to be checked by HR/)
    assert.deepEqual(service.last('getFinalDues'), [CONTEXT, '11'])
  })

  it('has one button in the box, "Close", and nothing that saves, sends, posts, pays or exports', async () => {
    const k = await opener({ id: 'c7', item: 'Final Dues Calculation' }, answering(FINAL_DUES))
    await k.click(k.withText('Open draft')!)
    await settle(k, 6, 8)

    const names = Array.from(k.one('[role="dialog"]')!.querySelectorAll('button')).map(textOf)
    assert.ok(names.includes('Close'))
    for (const name of names) assert.doesNotMatch(name, /save|send|post|pay|export|download|print|approve|submit/i, name)
  })

  it('closes with "Close"', async () => {
    const k = await opener({ id: 'c7', item: 'Final Dues Calculation' }, answering(FINAL_DUES))
    await k.click(k.withText('Open draft')!)
    await settle(k, 6, 8)
    await k.click(Array.from(k.one('[role="dialog"]')!.querySelectorAll('button')).find((button) => textOf(button) === 'Close')!)
    await settle(k, 6, 8)

    assert.equal(k.one('[role="dialog"]'), null)
  })

  it('reads the draft again each time it is opened, so it is never an old one', async () => {
    const service = answering(FINAL_DUES)
    const k = await opener({ id: 'c7', item: 'Final Dues Calculation' }, service)

    for (let time = 0; time < 2; time += 1) {
      await k.click(k.withText('Open draft')!)
      await settle(k, 6, 8)
      await k.click(Array.from(k.one('[role="dialog"]')!.querySelectorAll('button')).find((button) => textOf(button) === 'Close')!)
      await settle(k, 6, 8)
    }

    assert.equal(service.count('getFinalDues'), 2)
  })
})
