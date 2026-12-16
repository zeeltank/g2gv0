import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { patchListQuery, readListQuery, writeListQuery } from '../../components/shared/scaffolds/list-query'
import {
  activeFilterCount, filtersFromQuery, filtersToPatch, isFiltered, lastPageOf, LIST_CONFIG, listRow, nameInRows, NO_FILTERS, PAGE_SIZE, toListParams, withChosen,
} from '../../components/domain/support-projects/list-model'
import { item, mockList } from './fixtures'

/** The Support Projects list as data: the address, what it asks the server, and what each row says. */

const fromSearch = (search: string) => filtersFromQuery(readListQuery(new URLSearchParams(search), LIST_CONFIG))

/** The address a state is written as (the scaffold's own writer: what the browser shows). */
const addressOf = (change: Parameters<typeof filtersToPatch>[0], from = '') => {
  const current = readListQuery(new URLSearchParams(from), LIST_CONFIG)
  return writeListQuery(new URLSearchParams(from), patchListQuery(current, filtersToPatch(change), LIST_CONFIG), LIST_CONFIG).toString()
}

describe('the address of the list', () => {
  it('reads search, the four filters and the page from the address', () => {
    assert.deepEqual(fromSearch('q=acme&organisation=14&main=7&department=3&status=in-progress&page=2'), {
      q: 'acme', organisation: '14', main: '7', department: '3', status: 'in-progress', page: 2,
    })
  })

  it('opens the plain list when the address says nothing', () => {
    assert.deepEqual(fromSearch(''), { ...NO_FILTERS })
    assert.deepEqual({ ...NO_FILTERS }, { q: '', organisation: '', main: '', department: '', status: '', page: 1 })
  })

  it('drops what is not an id or not a status: nothing odd in the address reaches the server', () => {
    const odd = fromSearch('organisation=14%20OR%201%3D1&main=abc&department=-3&status=archived&page=zero')
    assert.deepEqual(odd, { ...NO_FILTERS }, 'a status that is not one of the four, ids that are not digits, a page that is not a number')
    assert.equal(fromSearch('organisation=0014').organisation, '0014', 'digits are digits')
    assert.equal(fromSearch(`organisation=${'9'.repeat(19)}`).organisation, '', 'longer than any id there can be')
  })

  it('writes the status as a word with no space in it, and leaves everything that is its default out of the address', () => {
    assert.equal(addressOf({ status: 'in-progress' }), 'status=in-progress')
    assert.equal(addressOf({ organisation: '14', main: '7', department: '3' }), 'organisation=14&main=7&department=3')
    assert.equal(addressOf({ q: '  acme  ' }), 'q=acme')
    assert.equal(addressOf({}), '')
    assert.equal(addressOf({ status: '' }, 'status=completed'), '', 'choosing "any status" clears it')
  })

  it('goes back to page 1 when the search or a filter changes, and keeps the page when only the page changes', () => {
    assert.equal(addressOf({ status: 'completed' }, 'page=3'), 'status=completed')
    assert.equal(addressOf({ q: 'acme' }, 'page=3'), 'q=acme')
    assert.equal(addressOf({ page: 4 }, 'q=acme&page=3'), 'q=acme&page=4')
    assert.equal(addressOf({ organisation: '14' }, 'q=acme&page=2'), 'q=acme&organisation=14')
  })

  it('clearing every filter writes the plain address, and keeps nothing it does not own (the open tab of another screen, say)', () => {
    assert.equal(addressOf({ ...NO_FILTERS }, 'q=acme&organisation=14&main=7&department=3&status=completed&page=2'), '')
    assert.equal(addressOf({ ...NO_FILTERS }, 'organisation=14&tab=tickets'), 'tab=tickets')
  })

  it('never writes an id that is not digits into the address', () => {
    assert.equal(addressOf({ organisation: '14; drop' }), '')
  })
})

describe('what the list asks the server', () => {
  it('asks for nothing but the page when nothing is set', () => {
    assert.deepEqual(toListParams({ ...NO_FILTERS }), { page: 1, perPage: PAGE_SIZE })
  })

  it('sends the server\'s own spelling of a status and the three ids by their service names, and the search trimmed', () => {
    assert.deepEqual(toListParams({ q: '  acme ', organisation: '14', main: '7', department: '3', status: 'in-progress', page: 2 }), {
      search: 'acme', status: 'IN PROGRESS', customerId: '14', parentId: '7', departmentId: '3', page: 2, perPage: PAGE_SIZE,
    })
    assert.equal(toListParams({ ...NO_FILTERS, status: 'at-risk' }).status, 'AT RISK')
    assert.equal(toListParams({ ...NO_FILTERS, status: 'completed' }).status, 'COMPLETED')
    assert.equal(toListParams({ ...NO_FILTERS, status: 'planning' }).status, 'PLANNING')
  })

  it('leaves out a filter that is not set, and a status word it does not know', () => {
    const params = toListParams({ ...NO_FILTERS, q: '   ', status: 'archived' })
    assert.deepEqual(Object.keys(params).sort(), ['page', 'perPage'])
  })

  it('counts the four filters but not the search box, and knows when the list is filtered at all', () => {
    assert.equal(activeFilterCount({ ...NO_FILTERS, q: 'acme' }), 0)
    assert.equal(activeFilterCount({ ...NO_FILTERS, organisation: '14', status: 'completed' }), 2)
    assert.equal(activeFilterCount({ q: '', organisation: '1', main: '2', department: '3', status: 'planning', page: 1 }), 4)
    assert.equal(isFiltered({ ...NO_FILTERS }), false)
    assert.equal(isFiltered({ ...NO_FILTERS, q: 'acme' }), true)
    assert.equal(isFiltered({ ...NO_FILTERS, q: '   ' }), false, 'spaces are not a search')
    assert.equal(isFiltered({ ...NO_FILTERS, main: '7' }), true)
  })

  it('counts pages from the total, at least one', () => {
    assert.equal(lastPageOf(0), 1)
    assert.equal(lastPageOf(20), 1)
    assert.equal(lastPageOf(21), 2)
    assert.equal(lastPageOf(45), 3)
    assert.equal(lastPageOf(-5), 1)
  })
})

describe('a row says what the table shows', () => {
  it('writes the first project of the mock-up the way the table shows it', () => {
    const row = listRow(mockList()[0])
    assert.deepEqual(row, {
      id: '21', name: 'G2G – HRMS and Task Management Implementation', organisation: 'Organisation A', mainProject: 'G2G', manager: 'Priya Shah',
      progress: '2 of 11', percent: 18, due: '31 Mar 2027', late: 1, openTickets: 2, href: '/module/crm/support/projects/21',
    })
  })

  it('says no main project, no manager and no tasks plainly, and never a raw null or "0 of 0"', () => {
    const row = listRow(item({ id: '25', parent: null, manager: null, customer: null, due: null, due_date: null, progress: { percent: 0, done: 0, total: 0 }, counts: { tasks: 0, overdue: 0, tickets_open: 0 } }))
    assert.equal(row.mainProject, null)
    assert.equal(row.manager, null)
    assert.equal(row.organisation, null)
    assert.equal(row.due, '—')
    assert.equal(row.progress, 'No tasks yet')
    assert.equal(row.percent, 0)
  })

  it('links to the project\'s own page by its number, and refuses an id that is not one', () => {
    assert.equal(listRow(item({ id: 7 })).href, '/module/crm/support/projects/7')
    assert.throws(() => listRow(item({ id: '../x' })), /Not an id/)
  })

  it('never shows a negative count', () => {
    const row = listRow(item({ counts: { tasks: 3, overdue: -2, tickets_open: -1 } }))
    assert.equal(row.late, 0)
    assert.equal(row.openTickets, 0)
  })
})

describe('a filter always shows what it is filtering by', () => {
  const options = [{ value: '14', label: 'Organisation A' }, { value: '15', label: 'Organisation B' }]

  it('keeps the options as they are when the chosen one is among them, or none is chosen', () => {
    assert.deepEqual(withChosen(options, '', null, 'This organisation'), options)
    assert.deepEqual(withChosen(options, '15', null, 'This organisation'), options)
  })

  it('adds the chosen one, named from the rows when it can be, when the server\'s list does not hold it', () => {
    assert.deepEqual(withChosen(options, '99', 'Organisation Z', 'This organisation')[0], { value: '99', label: 'Organisation Z' })
    assert.deepEqual(withChosen(options, '99', null, 'This organisation')[0], { value: '99', label: 'This organisation' }, 'in words, never as the number')
    assert.equal(withChosen(options, '99', 'Organisation Z', 'x').length, 3)
  })

  it('finds a name in the rows already on screen', () => {
    const rows = mockList()
    assert.equal(nameInRows(rows, 'organisation', '17'), 'Organisation D')
    assert.equal(nameInRows(rows, 'main', '9'), 'K-12')
    assert.equal(nameInRows(rows, 'department', '7'), 'Customer Support')
    assert.equal(nameInRows(rows, 'organisation', '999'), null)
    assert.equal(nameInRows([], 'main', '9'), null)
  })
})
