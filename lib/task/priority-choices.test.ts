import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import {
  DEFAULT_PRIORITY,
  FALLBACK_PRIORITY_NAMES,
  SYSTEM_PRIORITY_ORDER,
  ownColour,
  priorityChoices,
  priorityNames,
  priorityTone,
  priorityWeight,
} from './priority-choices'
import type { TaskPriorityOption } from '@/types/task-management'

/**
 * The priorities a task screen offers, read from what the server sent: the organisation's own list (Urgent, High, Medium, Low and any it added) in the server's order, and the
 * three the server has always had only when it has said nothing.
 */

const option = (name: string, sort_order: number, over: Partial<TaskPriorityOption> = {}): TaskPriorityOption => ({
  id: null, name, sort_order, sla_hours: null, color: null, is_system: true, active: true, ...over,
})

const SERVER: TaskPriorityOption[] = [
  option('Urgent', 5, { sla_hours: 4, color: '#7E22CE' }),
  option('High', 10, { color: '#EB1414' }),
  option('Medium', 20),
  option('Low', 30),
]

describe('the four system levels', () => {
  it('are Urgent, High, Medium, Low, in that order', () => {
    assert.deepEqual([...SYSTEM_PRIORITY_ORDER], ['Urgent', 'High', 'Medium', 'Low'])
    assert.equal(DEFAULT_PRIORITY, 'Medium')
  })
})

describe('what a screen offers', () => {
  it('is the server’s list, Urgent first, with the hours and colour the server gave', () => {
    const choices = priorityChoices(SERVER)
    assert.deepEqual(choices.map((choice) => choice.name), ['Urgent', 'High', 'Medium', 'Low'])
    assert.deepEqual(choices[0], { name: 'Urgent', color: '#7E22CE', hours: 4, system: true })
    assert.equal(choices[3].hours, null)
  })

  it('follows the server’s own order, not the order it was sent in', () => {
    const shuffled = [SERVER[2], SERVER[0], SERVER[3], SERVER[1]]
    assert.deepEqual(priorityNames(shuffled), ['Urgent', 'High', 'Medium', 'Low'])
  })

  it('adds a custom priority where the server put it, and leaves out one that is switched off', () => {
    const list = [...SERVER, option('Escalated', 15, { id: '7', is_system: false, color: '#112233', sla_hours: 6 }), option('Retired', 40, { id: '8', is_system: false, active: false })]
    assert.deepEqual(priorityNames(list), ['Urgent', 'High', 'Escalated', 'Medium', 'Low'])
    assert.deepEqual(priorityChoices(list)[2], { name: 'Escalated', color: '#112233', hours: 6, system: false })
  })

  it('offers a name once', () => {
    assert.deepEqual(priorityNames([...SERVER, option('high', 11, { id: '9', is_system: false })]), ['Urgent', 'High', 'Medium', 'Low'])
  })

  it('falls back to the three the server has always had, only when it has said nothing', () => {
    assert.deepEqual(priorityNames(null), [...FALLBACK_PRIORITY_NAMES])
    assert.deepEqual(priorityNames(undefined), ['High', 'Medium', 'Low'])
    assert.deepEqual(priorityNames([]), ['High', 'Medium', 'Low'])
    assert.deepEqual(priorityNames([option('Retired', 1, { active: false })]), ['High', 'Medium', 'Low'], 'a list with nothing in use is no list')
  })

  it('does not change the list it was given', () => {
    const list = [SERVER[2], SERVER[0]]
    priorityChoices(list)
    assert.deepEqual(list.map((entry) => entry.name), ['Medium', 'Urgent'])
  })
})

describe('how a priority sorts', () => {
  it('puts Urgent before High before Medium before Low', () => {
    const names = ['Low', 'Medium', 'Urgent', 'High']
    assert.deepEqual([...names].sort((a, b) => priorityWeight(a) - priorityWeight(b)), ['Urgent', 'High', 'Medium', 'Low'])
  })

  it('puts the organisation’s own after the four, in the server’s order, and a name nobody knows last', () => {
    const server = ['Urgent', 'High', 'Medium', 'Low', 'Escalated', 'Critical']
    assert.ok(priorityWeight('Escalated', server) > priorityWeight('Low', server))
    assert.ok(priorityWeight('Escalated', server) < priorityWeight('Critical', server))
    assert.ok(priorityWeight('Mystery', server) > priorityWeight('Critical', server))
    assert.equal(priorityWeight(null, server), 99)
    assert.equal(priorityWeight('', server), 99)
  })

  it('does not mind the case or the spaces', () => {
    assert.equal(priorityWeight(' urgent '), 0)
    assert.equal(priorityWeight('LOW'), 3)
  })
})

describe('the colour of a priority', () => {
  it('is the product’s own for the four levels and neutral for anything else', () => {
    assert.match(priorityTone('Urgent').edge, /purple/)
    assert.match(priorityTone('High').edge, /destructive/)
    assert.match(priorityTone('Medium').edge, /warning/)
    assert.match(priorityTone('Low').edge, /success/)
    assert.equal(priorityTone('Escalated').edge, 'border-t-border')
    assert.equal(priorityTone(null).edge, 'border-t-border')
    assert.equal(priorityTone(' urgent ').edge, priorityTone('Urgent').edge)
  })

  it('uses a colour the server gave only when it is a plain hex colour', () => {
    assert.equal(ownColour('#7E22CE'), '#7E22CE')
    assert.equal(ownColour(' #abc '), '#abc')
    assert.equal(ownColour('red'), null)
    assert.equal(ownColour('url(javascript:1)'), null)
    assert.equal(ownColour('#12'), null)
    assert.equal(ownColour(null), null)
    assert.equal(ownColour(undefined), null)
  })
})
