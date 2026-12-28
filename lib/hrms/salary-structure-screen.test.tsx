import assert from 'node:assert/strict'
import { afterEach, describe, it } from 'node:test'
import { disposeAll } from '../scaffolds/dom-test-kit'

/**
 * Salary Structure, the amount boxes. The REAL page, hook, service and API client in a fake browser; only `fetch` is a stand-in.
 *
 * The reported bug: clear an amount and a 0 comes back at once and cannot be erased. Each test below is a thing a person does in a box.
 */

let restore: (() => void) | null = null

afterEach(async () => {
  restore?.()
  restore = null
  await disposeAll()
})

const ABHI = { id: 4301, first_name: 'Abhi', middle_name: '-', last_name: 'Raval', employee_no: 'E-01', department: 'Support', department_id: 1, gender: 'M', status: 1 }
const DEV = { id: 4503, first_name: 'Dev', middle_name: '-', last_name: 'Sheth', employee_no: 'E-03', department: 'Finance', department_id: 2, gender: 'M', status: 1 }

async function open() {
  const { myTalentScreen } = await import('../talent/my-talent-kit')
  const { textOf, typeInto } = await import('../fields/dom-helpers')

  const screen = await myTalentScreen({
    respond: (call) =>
      call.method === 'GET' && call.path.endsWith('/employee-salary-structure')
        ? {
            payrollTypes: [
              { id: 13, payroll_name: 'Basic', payroll_type: 1, amount_type: 1, status: 1, sort_order: 1 },
              { id: 14, payroll_name: 'DA', payroll_type: 1, amount_type: 1, status: 1, sort_order: 2 },
              { id: 15, payroll_name: 'PT', payroll_type: 2, amount_type: 1, status: 1, sort_order: 3 },
            ],
            employees: [ABHI, DEV],
            employeeLists: [ABHI, DEV],
            employeeSalaryStructures: { '4301': { '13': 15000, '14': 8000, '15': 200 }, '4503': { '13': 0, '14': 0, '15': 0 } },
          }
        : undefined,
  })
  restore = () => screen.restore()

  const { default: Page } = await import('../../components/domain/hrms/hrit/payroll-management/salary-structure/page')
  await screen.mount(screen.k.h(Page, null), 200, 'administrator')

  const { k } = screen
  const box = (head: string, person: string) => k.one(`[aria-label="${head} for ${person}"]`) as HTMLInputElement | null
  const row = (person: string) => k.all('tbody tr').find((candidate) => textOf(candidate).includes(person))
  const net = (person: string) => {
    const cells = Array.from((row(person) as HTMLElement).querySelectorAll('td'))
    return textOf(cells[cells.length - 1])
  }
  const type = (head: string, person: string, value: string) => typeInto(k, box(head, person) as Element, value)
  /** Click into the box, then out of it: the two moments a person's focus changes. */
  const focus = (head: string, person: string) => k.act(async () => (box(head, person) as HTMLInputElement).focus())
  // The fake browser's blur() does not move focus, so the event a real browser sends when focus leaves a box (and React's onBlur listens for) is sent itself.
  const leave = (head: string, person: string) =>
    k.act(async () => {
      ;(box(head, person) as HTMLInputElement).dispatchEvent(new k.w.FocusEvent('focusout', { bubbles: true }))
    })

  return { k, box, net, type, focus, leave, text: () => textOf(k.w.document.body) }
}

describe('the amount boxes', () => {
  it('opens with the saved amounts, and a net of earnings less deductions', async () => {
    const { box, net } = await open()

    assert.equal(box('Basic', 'Abhi Raval')?.value, '15000')
    assert.equal(box('DA', 'Abhi Raval')?.value, '8000')
    assert.equal(box('Basic', 'Dev Sheth')?.value, '0')
    assert.equal(net('Abhi Raval'), (15000 + 8000 - 200).toLocaleString())
  })

  it('really empties when a person clears it: the 0 does not come back, and the net counts it as nothing', async () => {
    const { box, net, focus, type } = await open()

    await focus('Basic', 'Abhi Raval')
    await type('Basic', 'Abhi Raval', '')

    assert.equal(box('Basic', 'Abhi Raval')?.value, '', 'the box is empty, not 0')
    assert.equal(net('Abhi Raval'), (8000 - 200).toLocaleString(), 'an empty box is 0 to the arithmetic')
  })

  it('takes a new amount typed into the emptied box, digit by digit, with nothing left over from before', async () => {
    const { box, net, focus, type } = await open()

    await focus('Basic', 'Abhi Raval')
    await type('Basic', 'Abhi Raval', '')
    await type('Basic', 'Abhi Raval', '2')
    assert.equal(box('Basic', 'Abhi Raval')?.value, '2')
    await type('Basic', 'Abhi Raval', '25')
    await type('Basic', 'Abhi Raval', '250')
    await type('Basic', 'Abhi Raval', '25000')

    assert.equal(box('Basic', 'Abhi Raval')?.value, '25000')
    assert.equal(net('Abhi Raval'), (25000 + 8000 - 200).toLocaleString())
  })

  it('does not leave a 0 in front of a number typed over a 0', async () => {
    const { box, net, focus, type } = await open()

    await focus('Basic', 'Dev Sheth')
    await type('Basic', 'Dev Sheth', '05') // what a browser gives when "5" is typed after the 0

    assert.equal(box('Basic', 'Dev Sheth')?.value, '5')
    assert.equal(net('Dev Sheth'), '5')
  })

  it('shows 0 again when the person leaves an emptied box, because 0 is what is saved', async () => {
    const { box, focus, leave, type } = await open()

    await focus('Basic', 'Abhi Raval')
    await type('Basic', 'Abhi Raval', '')
    await leave('Basic', 'Abhi Raval')

    assert.equal(box('Basic', 'Abhi Raval')?.value, '0')
  })

  it('keeps a half-typed amount while typing, and what a spreadsheet paste means', async () => {
    const { box, net, focus, type } = await open()

    await focus('DA', 'Dev Sheth')
    await type('DA', 'Dev Sheth', '1500.')
    assert.equal(box('DA', 'Dev Sheth')?.value, '1500.', 'the point is not eaten before the decimals are typed')

    await type('DA', 'Dev Sheth', '₹ 12,000.505')
    assert.equal(box('DA', 'Dev Sheth')?.value, '12000.50')
    assert.equal(net('Dev Sheth'), (12000.5).toLocaleString())
  })

  it('treats each box on its own: emptying one leaves the others as they were', async () => {
    const { box, focus, type } = await open()

    await focus('Basic', 'Abhi Raval')
    await type('Basic', 'Abhi Raval', '')

    assert.equal(box('DA', 'Abhi Raval')?.value, '8000')
    assert.equal(box('Basic', 'Dev Sheth')?.value, '0')
  })
})
