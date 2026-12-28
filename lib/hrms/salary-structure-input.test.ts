import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { amountOf, sanitizeAmount } from './salary-structure-input'

describe('what an amount box keeps', () => {
  it('lets the box be emptied: a cleared box stays cleared', () => {
    assert.equal(sanitizeAmount(''), '')
    assert.equal(sanitizeAmount('abc'), '')
    assert.equal(sanitizeAmount('-'), '')
  })

  it('keeps whole amounts as typed, and drops leading zeros so typing over a 0 gives the new number', () => {
    assert.equal(sanitizeAmount('7'), '7')
    assert.equal(sanitizeAmount('25000'), '25000')
    assert.equal(sanitizeAmount('05'), '5')
    assert.equal(sanitizeAmount('007'), '7')
    assert.equal(sanitizeAmount('0'), '0')
    assert.equal(sanitizeAmount('00'), '0')
  })

  it('allows paise: one point and two decimals, and keeps a trailing point while the person is still typing', () => {
    assert.equal(sanitizeAmount('1500.5'), '1500.5')
    assert.equal(sanitizeAmount('1500.505'), '1500.50')
    assert.equal(sanitizeAmount('15..5'), '15.5')
    assert.equal(sanitizeAmount('15.'), '15.')
    assert.equal(sanitizeAmount('.5'), '0.5')
    assert.equal(sanitizeAmount('.'), '0.')
  })

  it('reads a paste from a spreadsheet: no commas, no currency sign, no minus', () => {
    assert.equal(sanitizeAmount('₹ 15,000.50'), '15000.50')
    assert.equal(sanitizeAmount('1,23,456'), '123456')
    assert.equal(sanitizeAmount('-500'), '500')
  })

  it('stops at ten whole digits, so the number stays exact', () => {
    assert.equal(sanitizeAmount('123456789012345'), '1234567890')
  })
})

describe('the number a box stands for', () => {
  it('is 0 for a cleared box and for a lone point', () => {
    assert.equal(amountOf(''), 0)
    assert.equal(amountOf('  '), 0)
    assert.equal(amountOf('.'), 0)
    assert.equal(amountOf('0.'), 0)
  })

  it('is the amount typed otherwise', () => {
    assert.equal(amountOf('7'), 7)
    assert.equal(amountOf('15000.50'), 15000.5)
    assert.equal(amountOf('15.'), 15)
  })
})
