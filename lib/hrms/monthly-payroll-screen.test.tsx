import assert from 'node:assert/strict'
import { afterEach, describe, it } from 'node:test'
import { disposeAll } from '../scaffolds/dom-test-kit'
import { ABHI, DEV, failure, helpers, monthLength, openPayroll, type Call } from './monthly-payroll-kit'

/**
 * Monthly Payroll, the screen. The REAL page, hook, scheduler, service and API client in a fake browser; only `fetch` is a stand-in, and it answers by the
 * rules of PayrollController (see monthly-payroll-kit.ts), so a figure on screen is a figure the server would stand behind.
 */

let active: Awaited<ReturnType<typeof openPayroll>> | null = null
const releases: Array<() => void> = []

afterEach(async () => {
  for (const release of releases.splice(0)) release()
  active?.screen.restore()
  active = null
  await disposeAll()
})

async function open(options: Parameters<typeof openPayroll>[0] = {}) {
  active = await openPayroll(options)
  return { ...active, ui: await helpers(active) }
}

function hold() {
  let release!: () => void
  const promise = new Promise<void>((resolve) => {
    release = resolve
  })
  releases.push(release)
  return { promise, release }
}

const money = (value: number) => Math.round(value).toLocaleString('en-IN')
const asked = (calls: Call[], employee: number) => calls.filter((call) => call.query.get('emp_id') === String(employee)).map((call) => call.query.get('totalDay'))

/** The month and year the page searched for: it opens on today's, so the tests read it back instead of assuming one. */
const searched = (calls: Call[]) => {
  const first = calls[0]
  return { month: first.query.get('month') ?? 'Apr', year: first.query.get('year') ?? '2026' }
}

describe('opening the register', () => {
  it('works out each draft row from the days it already has: a part month pays part of a pro-rated head, and the flat head stays flat', async () => {
    const { ui } = await open()
    await ui.pause(300)

    const { month, year } = searched(ui.calls('/monthly-payroll/create'))
    const length = monthLength(month, year)
    const abhi = ui.cells('Abhi Raval')

    assert.equal(abhi[2], money((15000 / length) * 2), 'Basic follows the 2 days attended')
    assert.notEqual(abhi[2], '15,000', 'it is not the full month')
    assert.equal(abhi[3], '8,000', 'DA is a flat amount, whatever the days')
    assert.equal(abhi[5], money((15000 / length) * 2 + 8000), 'net pay is the two together')
    assert.ok(abhi[7].includes('Draft'))
  })

  it('says which employee has no salary structure, on the row and above it, and points at where it is set', async () => {
    const { ui, k } = await open()
    await ui.pause(300)

    const darshna = ui.cells('Darshna Hirani')
    assert.ok(darshna[7].includes('No salary structure'))
    assert.deepEqual(darshna.slice(2, 6), ['-', '-', '-', '-'], 'dashes, not zeros that read as an answer')
    assert.ok(ui.text().includes('1 employee has no salary structure for'))
    assert.ok(k.all('a').some((link) => link.getAttribute('href') === '/module/hrit-solutions/payroll-management/salary-structure'))
  })

  it('shows zero for an employee with a structure and no days, not a dash', async () => {
    const { ui } = await open()
    await ui.pause(300)

    const dev = ui.cells('Dev Sheth')
    assert.deepEqual(dev.slice(2, 6), ['0', '0', '0', '0'])
    assert.ok(dev[7].includes('Draft'))
  })

  it('captions the pay heads: which follow the days and which are flat, and says why a flat one did not move', async () => {
    const { ui } = await open()
    await ui.pause(300)

    const header = ui.textOf(active!.k.one('thead') as Element)
    assert.ok(header.includes('Basic') && header.includes('by days'))
    assert.ok(header.includes('DA') && header.includes('fixed'))
    assert.ok(ui.text().includes('DA is set as a fixed amount, so changing the days attended does not change it'))
  })

  it('reads the register once and the lock once, and then leaves the page alone', async () => {
    const { ui } = await open()
    await ui.pause(1200)

    assert.equal(ui.calls('/monthly-payroll/create').length, 1, 'the register was not re-read by itself')
    assert.equal(ui.calls('/monthly-payroll-lock').filter((call) => call.method === 'GET').length, 1, 'the lock was read once')
  })
})

describe('typing the days', () => {
  it('keeps both digits of 17, and asks the server once, for 17', async () => {
    const { ui } = await open()
    await ui.pause(300)

    await ui.type('Abhi Raval', '1')
    assert.equal(ui.days('Abhi Raval')?.disabled, false, 'the box is not switched off while the pay is worked out')
    assert.equal(ui.days('Abhi Raval')?.value, '1')

    await ui.type('Abhi Raval', '17')
    assert.equal(ui.days('Abhi Raval')?.value, '17', 'the second digit arrived')
    await ui.pause()

    assert.deepEqual(asked(ui.calls('/getMonthlyData'), ABHI.id), ['2', '17'], 'the opening answer for 2 days, then one question for 17: none for the 1 in between')

    const { month, year } = searched(ui.calls('/monthly-payroll/create'))
    const abhi = ui.cells('Abhi Raval')
    assert.equal(abhi[1], '/ ' + monthLength(month, year), 'the box says how many days the month has')
    assert.equal(abhi[2], money((15000 / monthLength(month, year)) * 17))
    assert.equal(abhi[5], money((15000 / monthLength(month, year)) * 17 + 8000))
  })

  it('never lets the box hold more days than the month has, and keeps only a number', async () => {
    const { ui } = await open()
    await ui.pause(300)
    const { month, year } = searched(ui.calls('/monthly-payroll/create'))

    await ui.type('Abhi Raval', '45')
    assert.equal(ui.days('Abhi Raval')?.value, String(monthLength(month, year)))

    await ui.type('Abhi Raval', '1x2')
    assert.equal(ui.days('Abhi Raval')?.value, '12')

    await ui.type('Abhi Raval', '2.5')
    assert.equal(ui.days('Abhi Raval')?.value, '2.5', 'half days are allowed')
  })

  it('shows the figures dimmed and the row as calculating while it waits, and does not offer Generate yet', async () => {
    const { ui } = await open()
    await ui.pause(300)

    await ui.type('Abhi Raval', '9')
    assert.ok(ui.cells('Abhi Raval')[7].includes('Calculating'))
    assert.equal(ui.button('Generate payslip for Abhi Raval')?.disabled, true)
    assert.equal(ui.button('Calculating...')?.disabled, true, 'the whole-month button waits too')

    await ui.pause()
    assert.ok(ui.cells('Abhi Raval')[7].includes('Draft'))
    assert.equal(ui.button('Generate payslip for Abhi Raval')?.disabled, false)
  })

  it('ignores an answer that arrives late for an earlier number', async () => {
    const gate = hold()
    const { ui } = await open({
      respond: async (call) => {
        if (call.path.endsWith('/getMonthlyData') && call.query.get('emp_id') === String(ABHI.id) && call.query.get('totalDay') === '1') await gate.promise
        return undefined
      },
    })
    await ui.pause(300)
    const { month, year } = searched(ui.calls('/monthly-payroll/create'))

    await ui.type('Abhi Raval', '1')
    await ui.pause() // the question for 1 day is on its way and held
    await ui.type('Abhi Raval', '17')
    await ui.pause() // the question for 17 days is answered
    gate.release() // and now the old answer for 1 day lands
    await ui.pause(100)

    assert.equal(ui.cells('Abhi Raval')[2], money((15000 / monthLength(month, year)) * 17), 'the row shows 17 days, not the stale 1')
    assert.ok(ui.cells('Abhi Raval')[7].includes('Draft'))
  })
})

describe('a row that could not be worked out', () => {
  it('says so on the row, and a second try works it out', async () => {
    let down = true
    const { ui } = await open({
      respond: (call) =>
        down && call.path.endsWith('/getMonthlyData') && call.query.get('emp_id') === String(DEV.id) ? failure(500, 'The pay service is down.') : undefined,
    })
    await ui.type('Dev Sheth', '5')
    await ui.pause()

    assert.ok(ui.cells('Dev Sheth')[7].includes('Calculation failed'))
    assert.ok(ui.cells('Dev Sheth')[7].includes('The pay service is down.'))

    down = false
    await ui.press('Try again', 200)
    assert.ok(ui.cells('Dev Sheth')[7].includes('Draft'))
  })
})

describe('generating payslips', () => {
  it('generates one row on its own button: only that row is sent, with figures the server agrees to, and the others keep what was typed', async () => {
    const { ui, backend } = await open()
    await ui.pause(300)

    await ui.type('Dev Sheth', '5')
    await ui.pause()
    await ui.press('Generate payslip for Abhi Raval', 300)

    assert.equal(backend.state.stores.length, 1)
    assert.deepEqual(Object.keys(backend.state.stores[0]), [String(ABHI.id)], 'one row, not the month')

    assert.ok(ui.cells('Abhi Raval')[7].includes('Generated'))
    assert.ok(ui.button('Download payslip for Abhi Raval'), 'a payslip can be downloaded from a generated row')
    assert.ok(ui.text().includes('Payslip generated for Abhi Raval.'))
    assert.equal(ui.days('Dev Sheth')?.value, '5', 'the days typed for another row survived the re-read')
    assert.ok(ui.cells('Dev Sheth')[7].includes('Draft'))
  })

  it('generates every row that is ready, and skips the one with no salary structure, saying so', async () => {
    const { ui, backend } = await open()
    await ui.pause(300)

    await ui.press('Generate Payroll (2)', 300)

    assert.deepEqual(Object.keys(backend.state.stores[0]).sort(), [String(ABHI.id), String(DEV.id)].sort())
    assert.ok(ui.text().includes('2 payslips generated; 1 skipped'))
    assert.ok(ui.cells('Darshna Hirani')[7].includes('No salary structure'))
  })

  it('does not offer to generate a row with no salary structure: it offers to set one up', async () => {
    const { ui } = await open()
    await ui.pause(300)

    assert.equal(ui.button('Generate payslip for Darshna Hirani'), undefined)
    const link = Array.from(ui.row('Darshna Hirani')!.querySelectorAll('a')).map((a) => a.getAttribute('href'))
    assert.deepEqual(link, ['/module/hrit-solutions/payroll-management/salary-structure'])
  })

  it('refreshes the figures and says so when the server refuses them, instead of leaving stale ones to be refused again', async () => {
    let drift = true
    const { ui, backend } = await open({
      // The structure changed after the screen worked the row out: the answer it was given is not what the server will compute at save.
      respond: (call) => {
        if (drift && call.path.endsWith('/getMonthlyData') && call.query.get('emp_id') === String(ABHI.id)) {
          return { salaryData: { '13': 1, '14': 1, total_deduction: 0, total_payment: 2 } }
        }
        // By the time the server refuses, the structure it holds is the one the screen should have been shown.
        if (call.path.endsWith('/monthly-payroll-store')) drift = false
        return undefined
      },
    })
    await ui.pause(300)

    await ui.press('Generate payslip for Abhi Raval', 200)
    assert.equal(backend.state.stores.length, 0, 'nothing was saved')
    assert.ok(ui.text().includes('do not match the salary structure'))
    assert.ok(ui.text().includes('The figures have been refreshed'))

    await ui.pause(300)
    await ui.press('Generate payslip for Abhi Raval', 300)
    assert.equal(backend.state.stores.length, 1, 'the second try used the refreshed figures')
  })
})

describe('a locked month', () => {
  it('cannot be generated from any button, and says why', async () => {
    const { ui } = await open({ locked: true })
    await ui.pause(400)

    assert.equal(ui.button('Month locked')?.disabled, true)
    assert.equal(ui.button('Generate payslip for Abhi Raval')?.disabled, true)
  })
})
