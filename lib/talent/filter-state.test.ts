import assert from 'node:assert/strict'
import test from 'node:test'
import { choicesFrom, choicesOf, countActive, fromKit, isAll, moreDate, moreNumber, moreSelect, moreToggle, selectField, toKit } from './filter-state'

test('the three words for "no filter" are all understood, and a real value is not', () => {
  for (const word of ['', 'All', 'all', ' ALL ', null, undefined]) assert.equal(isAll(word), true, String(word))
  for (const word of ['Sales', '0', 'Pending']) assert.equal(isAll(word), false, word)
  assert.equal(toKit(''), 'all')
  assert.equal(toKit('All'), 'all')
  assert.equal(toKit('Sales'), 'Sales')
})

test('the row reports "all" and the screen gets back its own word for it', () => {
  assert.equal(fromKit('all'), '')
  assert.equal(fromKit('all', 'All'), 'All')
  assert.equal(fromKit('all', 'all'), 'all')
  assert.equal(fromKit('Sales', 'All'), 'Sales')
})

test('selectField shows "all" for any of the screen\'s words and hands the screen its own word back', () => {
  const seen: string[] = []
  const field = selectField({ key: 'dept', label: 'Department', value: 'All', empty: 'All', options: [{ label: 'Sales', value: 'Sales' }], onChange: (v) => seen.push(v) })
  assert.equal(field.value, 'all')
  assert.equal(field.label, 'Department')
  field.onChange('Sales')
  field.onChange('all')
  assert.deepEqual(seen, ['Sales', 'All'])
})

test('selectField keeps disabled, title and the first option\'s name', () => {
  const field = selectField({ key: 'center', label: 'Center', value: '', options: [], onChange: () => undefined, disabled: true, title: 'No centers are set up', allLabel: 'None set up' })
  assert.equal(field.disabled, true)
  assert.equal(field.title, 'No centers are set up')
  assert.equal(field.allLabel, 'None set up')
  assert.equal(field.value, 'all')
})

test('the "More filters" builders make the field the popover draws', () => {
  const picked: string[] = []
  const select = moreSelect({ key: 'grade', label: 'Grade', value: '', options: [{ label: 'G2', value: 'G2' }], onChange: (v) => picked.push(v), empty: 'All' })
  assert.equal(select.type, 'select')
  if (select.type === 'select') {
    assert.equal(select.value, 'all')
    select.onChange('all')
  }
  assert.deepEqual(picked, ['All'])

  const date = moreDate('from', 'Due from', null, () => undefined, { max: '2026-12-31' })
  assert.deepEqual([date.type, date.value], ['date', ''])
  const number = moreNumber('min', 'Rating from', 3.5, () => undefined, { min: 0, max: 5, step: 0.5 })
  assert.deepEqual([number.type, number.value], ['number', '3.5'])
  const toggle = moreToggle('overdue', 'Overdue only', true, () => undefined, 'Past the due date')
  assert.deepEqual([toggle.type, toggle.value], ['toggle', true])
})

test('choices from strings drop blanks and case-insensitive duplicates and keep the order', () => {
  assert.deepEqual(choicesOf(['Sales', ' sales ', '', null, 'Ops', undefined, 'OPS']), [{ label: 'Sales', value: 'Sales' }, { label: 'Ops', value: 'Ops' }])
  assert.deepEqual(choicesFrom([{ id: 4, name: 'Adajan' }], (c) => c.id, (c) => c.name), [{ value: '4', label: 'Adajan' }])
})

test('countActive counts a search, a dropdown that is not "all", a filled date and a switch that is on', () => {
  assert.equal(countActive(['', 'all', 'All', null, undefined, false]), 0)
  assert.equal(countActive(['sales', 'Pending', '2026-12-01', true, false, 'all']), 4)
})
