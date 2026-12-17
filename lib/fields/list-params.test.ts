import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { customFilterParams, customSortParams, LIST_FILTER_PARAM, LIST_SORT_PARAM } from './list-params'

describe('customFilterParams: the keys a list sends the server', () => {
  it('names each condition by its field id, in the form the server reads', () => {
    assert.equal(LIST_FILTER_PARAM, 'cf')
    assert.deepEqual(customFilterParams({ 12: 'O positive', 7: 'EMP-0044' }), { 'cf[12]': 'O positive', 'cf[7]': 'EMP-0044' })
  })

  it('does not send a condition that is empty, only spaces, or not keyed by a field id', () => {
    assert.deepEqual(customFilterParams({ 12: '', 13: '   ', abc: 'x', '1.5': 'x', '-1': 'x', '': 'x', 14: 'yes' }), { 'cf[14]': 'yes' })
  })

  it('trims what was typed', () => {
    assert.deepEqual(customFilterParams({ 12: '  0044 ' }), { 'cf[12]': '0044' })
  })

  it('sends nothing for nothing', () => {
    assert.deepEqual(customFilterParams(undefined), {})
    assert.deepEqual(customFilterParams(null), {})
    assert.deepEqual(customFilterParams({}), {})
  })

  it('keeps a value that looks like a key, a bracket or a query string as one value', () => {
    assert.deepEqual(customFilterParams({ 12: 'a&cf[13]=b' }), { 'cf[12]': 'a&cf[13]=b' })
  })
})

describe('customSortParams: the sort a list sends the server', () => {
  it('names one custom field and a direction beside the filter parameter', () => {
    assert.equal(LIST_SORT_PARAM, 'cf_sort')
    assert.deepEqual(customSortParams({ fieldId: 31, direction: 'asc' }), { 'cf_sort': '31:asc' })
    assert.deepEqual(customSortParams({ fieldId: '31', direction: 'desc' }), { 'cf_sort': '31:desc' })
  })

  it('does not send a malformed field id or direction', () => {
    assert.deepEqual(customSortParams(null), {})
    assert.deepEqual(customSortParams({ fieldId: '31.5', direction: 'asc' }), {})
    assert.deepEqual(customSortParams({ fieldId: 31, direction: 'sideways' as 'asc' }), {})
  })
})
