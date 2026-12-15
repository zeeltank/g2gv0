import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import type { Fact } from './facts'
import {
  blankCondition, changeConditionField, changeConditionOp, conditionToDoc, docToCondition, splitList, toggleChoice, valueControl, type ConditionDraft,
} from './conditions'

/**
 * Hand-written expectations: the control drawn and the value sent follow the type of the fact and the way it is compared.
 * `DAYS` and `COURSE` are facts the server sends (`days_remaining`, `course_name` of "A course is due soon"). The server has no fact with a fixed set of values or a yes/no
 * fact yet, so `RESULT` and `PASSED` are the fixtures' SYNTHETIC ones (test-fixtures.ts): they test the mapping for a type the contract allows.
 */

const DAYS: Fact = { key: 'days_remaining', label: 'Days left', type: 'number', options: [] }
const RESULT: Fact = { key: 'result', label: 'Result', type: 'enum', options: ['clear', 'review', 'retest'] }
const COURSE: Fact = { key: 'course_name', label: 'The course', type: 'string', options: [] }
const PASSED: Fact = { key: 'passed', label: 'Passed', type: 'bool', options: [] }

const row = (over: Partial<ConditionDraft> = {}): ConditionDraft => ({ id: 'c1', field: 'days_remaining', op: '=', value: '', values: [], ...over })

describe('valueControl: the box drawn for a value', () => {
  it('draws nothing for "is empty" and "is not empty"', () => {
    assert.equal(valueControl('string', 'is_empty'), 'none')
    assert.equal(valueControl('number', 'is_not_empty'), 'none')
    assert.equal(valueControl('string', ''), 'none')
  })

  it('draws a yes or no choice for a yes/no fact, a choice for one of several fixed values, a number box for a number and a date box for a date', () => {
    assert.equal(valueControl('bool', '='), 'yesno')
    assert.equal(valueControl('enum', '='), 'choice')
    assert.equal(valueControl('number', '>'), 'number')
    assert.equal(valueControl('date', '<='), 'date')
    assert.equal(valueControl('string', 'contains'), 'text')
  })

  it('draws tick boxes for "is one of" on a fixed set of values and a comma list for the others', () => {
    assert.equal(valueControl('enum', 'in'), 'choices')
    assert.equal(valueControl('enum', 'not_in'), 'choices')
    assert.equal(valueControl('string', 'in'), 'list')
    assert.equal(valueControl('number', 'not_in'), 'list')
  })
})

describe('conditionToDoc: what the server is sent', () => {
  it('sends a number as a number and leaves the field and operator as chosen', () => {
    assert.deepEqual(conditionToDoc(row({ op: '>', value: ' 30 ' }), 'number'), { field: 'days_remaining', op: '>', value: 30 })
  })

  it('sends text as text, trimmed, and yes or no as true or false', () => {
    assert.deepEqual(conditionToDoc(row({ field: 'course_name', op: '=', value: ' Maths ' }), 'string'), { field: 'course_name', op: '=', value: 'Maths' })
    assert.deepEqual(conditionToDoc(row({ field: 'passed', op: '=', value: 'true' }), 'bool'), { field: 'passed', op: '=', value: true })
    assert.deepEqual(conditionToDoc(row({ field: 'passed', op: '!=', value: 'false' }), 'bool'), { field: 'passed', op: '!=', value: false })
  })

  it('sends no value for "is empty"', () => {
    assert.deepEqual(conditionToDoc(row({ op: 'is_empty', value: 'left over' }), 'string'), { field: 'days_remaining', op: 'is_empty' })
  })

  it('sends a list for "is one of"', () => {
    assert.deepEqual(conditionToDoc(row({ field: 'result', op: 'in', values: ['clear', 'review'] }), 'enum'), { field: 'result', op: 'in', value: ['clear', 'review'] })
  })

  it('sends a value that was left empty as empty, so the server says to enter it', () => {
    assert.deepEqual(conditionToDoc(row({ op: '>', value: '' }), 'number'), { field: 'days_remaining', op: '>', value: '' })
  })

  it('R3-13: sends a yes/no that was left unchosen as empty, never as false, so an answer the person did not give is not sent as one', () => {
    assert.deepEqual(conditionToDoc(row({ field: 'passed', op: '=', value: '' }), 'bool'), { field: 'passed', op: '=', value: '' })
    assert.deepEqual(conditionToDoc(row({ field: 'passed', op: '!=', value: '  ' }), 'bool'), { field: 'passed', op: '!=', value: '' })
    assert.deepEqual(conditionToDoc(row({ field: 'passed', op: '=', value: 'false' }), 'bool'), { field: 'passed', op: '=', value: false }, 'No is still an answer')
  })

  it('sends a number that is not one as the text typed, so the server explains', () => {
    assert.deepEqual(conditionToDoc(row({ op: '>', value: 'soon' }), 'number'), { field: 'days_remaining', op: '>', value: 'soon' })
  })
})

describe('docToCondition: a stored condition as a row', () => {
  it('reads a value, a number, a yes/no and a list', () => {
    assert.deepEqual({ ...docToCondition({ field: 'course_name', op: '=', value: 'Maths' }), id: '' }, { id: '', field: 'course_name', op: '=', value: 'Maths', values: [] })
    assert.equal(docToCondition({ field: 'days_remaining', op: '>', value: 30 }).value, '30')
    assert.equal(docToCondition({ field: 'passed', op: '=', value: true }).value, 'true')
    assert.deepEqual(docToCondition({ field: 'result', op: 'in', value: ['clear', 'retest'] }).values, ['clear', 'retest'])
  })

  it('reads a lone value under "is one of" as a list of one, and a list under another operator as its first value', () => {
    assert.deepEqual(docToCondition({ field: 'result', op: 'in', value: 'clear' }).values, ['clear'])
    assert.equal(docToCondition({ field: 'result', op: '=', value: ['clear', 'retest'] as never }).value, 'clear')
  })

  it('reads a missing or unusable condition as an empty row instead of failing', () => {
    const empty = docToCondition(undefined)
    assert.deepEqual([empty.field, empty.op, empty.value, empty.values], ['', '', '', []])
  })

  it('gives every row its own name', () => {
    assert.notEqual(docToCondition({}).id, docToCondition({}).id)
  })
})

describe('changing a row', () => {
  it('starts a new row on the first fact with the first way to compare it', () => {
    const fresh = blankCondition(DAYS)
    assert.deepEqual([fresh.field, fresh.op, fresh.value, fresh.values], ['days_remaining', '=', '', []])
  })

  it('keeps the way to compare when the new fact allows it, and clears what was typed', () => {
    const next = changeConditionField(row({ op: '!=', value: '12' }), COURSE)
    assert.deepEqual([next.field, next.op, next.value, next.values], ['course_name', '!=', '', []])
  })

  it('falls back to the first way to compare when the new fact does not allow the old one', () => {
    const next = changeConditionField(row({ op: '>', value: '12' }), PASSED)
    assert.equal(next.op, '=')
    assert.equal(changeConditionField(row({ op: 'contains' }), RESULT).op, '=')
  })

  it('carries a single value into a list when the way to compare becomes "is one of", and back', () => {
    const toList = changeConditionOp(row({ field: 'course_name', op: '=', value: ' Maths ' }), 'in')
    assert.deepEqual([toList.value, toList.values], ['', ['Maths']])
    const back = changeConditionOp(toList, '=')
    assert.deepEqual([back.value, back.values], ['Maths', []])
  })

  it('clears the value when the way to compare needs none', () => {
    const next = changeConditionOp(row({ op: '>', value: '5' }), 'is_empty')
    assert.deepEqual([next.value, next.values], ['', []])
  })

  it('keeps the value between two ways that compare with one thing', () => {
    assert.equal(changeConditionOp(row({ op: '>', value: '5' }), '>=').value, '5')
  })
})

describe('lists', () => {
  it('splits a comma list and drops the empties', () => {
    assert.deepEqual(splitList(' a, b ,, c ,'), ['a', 'b', 'c'])
    assert.deepEqual(splitList(''), [])
  })

  it('ticks a choice on and off in the order the choices are offered', () => {
    assert.deepEqual(toggleChoice(['clear', 'review', 'retest'], ['retest'], 'clear'), ['clear', 'retest'])
    assert.deepEqual(toggleChoice(['clear', 'review', 'retest'], ['clear', 'retest'], 'clear'), ['retest'])
  })

  it('keeps a stored value that is no longer one of the choices', () => {
    assert.deepEqual(toggleChoice(['clear', 'review'], ['retired'], 'clear'), ['clear', 'retired'])
  })
})
