import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import {
  calendarYearOf,
  classifyBreakdown,
  daysInPayrollMonth,
  formatMoney,
  isProRated,
  monthNumber,
  normalizeDays,
  sanitizeDays,
} from './monthly-payroll'

describe('the days in a payroll month', () => {
  it('counts the calendar month, and files January to March under the next calendar year, as the server does', () => {
    assert.equal(daysInPayrollMonth('Dec', 2026), 31)
    assert.equal(daysInPayrollMonth('Apr', 2026), 30)
    // Payroll year 2026 February is calendar 2027: 28 days. Payroll year 2027's February is 2028, a leap year.
    assert.equal(daysInPayrollMonth('Feb', 2026), 28)
    assert.equal(daysInPayrollMonth('Feb', 2027), 29)
    assert.equal(calendarYearOf('Mar', 2026), 2027)
    assert.equal(calendarYearOf('Apr', 2026), 2026)
  })

  it('reads a month however it is spelled, and falls back to the largest month for one it cannot read', () => {
    assert.equal(monthNumber('april'), 4)
    assert.equal(monthNumber('APR'), 4)
    assert.equal(monthNumber('Smarch'), null)
    assert.equal(daysInPayrollMonth('Smarch', 2026), 31)
    assert.equal(daysInPayrollMonth('Dec', 'not a year'), 31)
  })
})

describe('what the days box keeps', () => {
  it('keeps every digit of a two digit number, so 17 stays 17', () => {
    assert.equal(sanitizeDays('1', 31), '1')
    assert.equal(sanitizeDays('17', 31), '17')
  })

  it('lets the box be cleared and retyped', () => {
    assert.equal(sanitizeDays('', 31), '')
    assert.equal(sanitizeDays('abc', 31), '')
  })

  it('drops everything that is not a number and the leading zeros', () => {
    assert.equal(sanitizeDays('1a7', 31), '17')
    assert.equal(sanitizeDays('007', 31), '7')
    assert.equal(sanitizeDays('0', 31), '0')
    assert.equal(sanitizeDays('-3', 31), '3')
  })

  it('allows a half day, with at most two decimals and one point', () => {
    assert.equal(sanitizeDays('2.5', 31), '2.5')
    assert.equal(sanitizeDays('2,5', 31), '2.5')
    assert.equal(sanitizeDays('2.555', 31), '2.55')
    assert.equal(sanitizeDays('2..5', 31), '2.5')
    assert.equal(sanitizeDays('.5', 31), '0.5')
    assert.equal(sanitizeDays('5.', 31), '5.', 'a trailing point is kept while the person is still typing')
  })

  it('never lets the box hold more days than the month has', () => {
    assert.equal(sanitizeDays('45', 31), '31')
    assert.equal(sanitizeDays('30', 28), '28')
    assert.equal(sanitizeDays('31', 31), '31')
  })

  it('sends the server a clean number', () => {
    assert.equal(normalizeDays(''), '0')
    assert.equal(normalizeDays('.'), '0')
    assert.equal(normalizeDays('5.'), '5')
    assert.equal(normalizeDays('2.50'), '2.5')
    assert.equal(normalizeDays('17'), '17')
  })
})

describe('what the server answered for one row', () => {
  it('reads the pay lines and leaves the three summary keys out of the columns', () => {
    const result = classifyBreakdown({
      salaryData: { '13': 968, '14': '516', total_deduction: 0, total_payment: '1484', received_by: 'x' },
    })
    assert.deepEqual(result, { kind: 'ready', values: { '13': 968, '14': 516 }, totalDeduction: 0, totalPayment: 1484 })
  })

  it('says there is no salary structure when the server says so', () => {
    assert.deepEqual(classifyBreakdown({ status_code: 0, message: 'Salary Structure Not Found !!' }), { kind: 'no-structure', reason: 'missing' })
    assert.deepEqual(classifyBreakdown({ status_code: '0' }), { kind: 'no-structure', reason: 'missing' })
  })

  it('says so, differently, when the structure holds none of the active pay heads', () => {
    assert.deepEqual(classifyBreakdown({ salaryData: {} }), { kind: 'no-structure', reason: 'no-heads' })
    assert.deepEqual(classifyBreakdown({}), { kind: 'no-structure', reason: 'no-heads' })
  })
})

describe('whether a pay head is pro-rated by the days attended', () => {
  it('reads day_count the way the pay calculation does: NULL or 0 is pro-rated, 1 is a flat amount', () => {
    assert.equal(isProRated(null), true)
    assert.equal(isProRated(undefined), true)
    assert.equal(isProRated('0'), true)
    assert.equal(isProRated(0), true)
    assert.equal(isProRated('1'), false)
    assert.equal(isProRated(1), false)
    assert.equal(isProRated(''), false)
  })
})

describe('money', () => {
  it('uses Indian grouping and whole rupees', () => {
    assert.equal(formatMoney(1234567), '12,34,567')
    assert.equal(formatMoney(968.4), '968')
    assert.equal(formatMoney(0), '0')
  })
})
