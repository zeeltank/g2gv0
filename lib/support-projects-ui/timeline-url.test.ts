import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { DEFAULT_SCALE, isUnfiltered, NO_TIMELINE_FILTERS, readShow, readTimeline, SCALES, TASK_SHOWS, TASK_STATUS_WORDS, writeShow, writeTimeline } from '../../components/domain/support-projects/timeline-url'

/** The timeline's scale and filters, and the Tasks tab's filter, in the address of a project's page. */

const read = (search: string) => readTimeline(new URLSearchParams(search))
const write = (search: string, state: Parameters<typeof writeTimeline>[1]) => writeTimeline(new URLSearchParams(search), state).toString()
const state = (over: Partial<Parameters<typeof writeTimeline>[1]['filters']> = {}, scale: Parameters<typeof writeTimeline>[1]['scale'] = DEFAULT_SCALE) => ({ scale, filters: { ...NO_TIMELINE_FILTERS, ...over } })

describe('reading the timeline from the address', () => {
  it('opens the week view with no filters when the address says nothing', () => {
    assert.deepEqual(read(''), { scale: 'week', filters: { assigneeIds: [], statuses: [], departmentId: null } })
    assert.equal(DEFAULT_SCALE, 'week')
    assert.deepEqual([...SCALES], ['day', 'week', 'month'])
  })

  it('reads the scale, the people, the statuses and the department', () => {
    assert.deepEqual(read('scale=month&people=31,33&status=pending,in-progress&department=7'), {
      scale: 'month', filters: { assigneeIds: ['31', '33'], statuses: ['PENDING', 'IN-PROGRESS'], departmentId: '7' },
    })
    assert.equal(read('scale=day').scale, 'day')
  })

  it('turns a status word of the address into the server\'s own spelling, and every one of them', () => {
    assert.deepEqual(read('status=pending,in-progress,on-hold,completed').filters.statuses, ['PENDING', 'IN-PROGRESS', 'ON HOLD', 'COMPLETED'])
    assert.deepEqual(TASK_STATUS_WORDS.map((s) => s.slug), ['pending', 'in-progress', 'on-hold', 'completed'])
  })

  it('drops what is not allowed: another scale, a status that is not one, ids that are not digits, repeats', () => {
    const odd = read('scale=year&people=31,x,31,-2,%20,33;drop&status=archived,pending,PENDING&department=7%20or%201')
    assert.equal(odd.scale, 'week')
    assert.deepEqual(odd.filters.assigneeIds, ['31'], 'only digits, each once')
    assert.deepEqual(odd.filters.statuses, ['PENDING'], 'only the four words, each once')
    assert.equal(odd.filters.departmentId, null)
  })
})

describe('writing the timeline into the address', () => {
  it('leaves everything that is a default out of the address', () => {
    assert.equal(write('', state()), '')
    assert.equal(write('scale=month', state()), '', 'going back to week removes it')
  })

  it('writes the scale, the people, the statuses as words, and the department', () => {
    assert.equal(write('', state({ assigneeIds: ['31', '33'], statuses: ['PENDING', 'ON HOLD'], departmentId: '7' }, 'month')), 'scale=month&people=31%2C33&status=pending%2Con-hold&department=7')
  })

  it('keeps what it does not own (the open tab, the Tasks filter) and replaces what it does', () => {
    assert.equal(write('tab=timeline&show=late&scale=day&people=1', state({ assigneeIds: ['2'] }, 'month')), 'tab=timeline&show=late&scale=month&people=2')
  })

  it('never writes an id that is not digits, or a status the screen has no word for', () => {
    assert.equal(write('', state({ assigneeIds: ['31', 'x; drop'], statuses: ['BLOCKED'], departmentId: '7 or 1' })), 'people=31')
  })

  it('writes what it reads: a round trip leaves the state as it was', () => {
    const start = state({ assigneeIds: ['31'], statuses: ['IN-PROGRESS'], departmentId: '8' }, 'day')
    assert.deepEqual(read(write('', start)), start)
  })

  it('knows when no filter is on', () => {
    assert.equal(isUnfiltered(NO_TIMELINE_FILTERS), true)
    assert.equal(isUnfiltered(state({ assigneeIds: ['1'] }).filters), false)
    assert.equal(isUnfiltered(state({ statuses: ['PENDING'] }).filters), false)
    assert.equal(isUnfiltered(state({ departmentId: '7' }).filters), false)
  })
})

describe('the Tasks tab\'s filter', () => {
  it('reads all, late, open or done, and anything else is all', () => {
    assert.deepEqual([...TASK_SHOWS], ['all', 'late', 'open', 'done'])
    assert.equal(readShow(new URLSearchParams('')), 'all')
    assert.equal(readShow(new URLSearchParams('show=late')), 'late')
    assert.equal(readShow(new URLSearchParams('show=done')), 'done')
    assert.equal(readShow(new URLSearchParams('show=everything')), 'all')
  })

  it('writes it, leaves the default out, and keeps the rest of the address', () => {
    assert.equal(writeShow(new URLSearchParams('tab=tasks'), 'late').toString(), 'tab=tasks&show=late')
    assert.equal(writeShow(new URLSearchParams('tab=tasks&show=late'), 'all').toString(), 'tab=tasks')
    assert.equal(writeShow(new URLSearchParams('show=open&scale=month'), 'done').toString(), 'scale=month&show=done')
  })
})
