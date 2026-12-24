import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import {
  DEFAULT_PRIORITY,
  FALLBACK_PRIORITY_NAMES,
  NO_PRIORITY_LABELS,
  SYSTEM_PRIORITY_ORDER,
  optionLabel,
  ownColour,
  priorityChoices,
  priorityChoicesFrom,
  priorityColourKey,
  priorityKeyForWord,
  priorityLabel,
  priorityLabelMap,
  priorityLabelMapFromPairs,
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
    assert.deepEqual(choices[0], { name: 'Urgent', label: 'Urgent', color: '#7E22CE', hours: 4, system: true })
    assert.equal(choices[3].hours, null)
  })

  it('follows the server’s own order, not the order it was sent in', () => {
    const shuffled = [SERVER[2], SERVER[0], SERVER[3], SERVER[1]]
    assert.deepEqual(priorityNames(shuffled), ['Urgent', 'High', 'Medium', 'Low'])
  })

  it('adds a custom priority where the server put it, and leaves out one that is switched off', () => {
    const list = [...SERVER, option('Escalated', 15, { id: '7', is_system: false, color: '#112233', sla_hours: 6 }), option('Retired', 40, { id: '8', is_system: false, active: false })]
    assert.deepEqual(priorityNames(list), ['Urgent', 'High', 'Escalated', 'Medium', 'Low'])
    assert.deepEqual(priorityChoices(list)[2], { name: 'Escalated', label: 'Escalated', color: '#112233', hours: 6, system: false })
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

/** The server's list once the organisation has called Urgent "P1" and Low "Whenever", and added "Escalated" of its own (its label is its name). */
const RENAMED: TaskPriorityOption[] = [
  option('Urgent', 5, { sla_hours: 4, label: 'P1' }),
  option('High', 10, { label: 'High' }),
  option('Medium', 20, { label: 'Medium' }),
  option('Low', 30, { label: 'Whenever' }),
  option('Escalated', 40, { id: '7', is_system: false, label: 'Escalated' }),
  option('Retired', 50, { id: '8', is_system: false, active: false, label: 'Retired' }),
]

describe('the word a person reads, and the key that is sent', () => {
  it('is the label for a renamed level, and the key stays the choice’s name', () => {
    const choices = priorityChoices(RENAMED)
    assert.deepEqual(choices.map((choice) => choice.name), ['Urgent', 'High', 'Medium', 'Low', 'Escalated'], 'the keys: what a button sends')
    assert.deepEqual(choices.map((choice) => choice.label), ['P1', 'High', 'Medium', 'Whenever', 'Escalated'], 'the words: what a button shows')
  })

  it('is the standard word when the server sent no label (an older server) or an empty one', () => {
    assert.equal(optionLabel(option('Urgent', 5)), 'Urgent')
    assert.equal(optionLabel(option('Urgent', 5, { label: '' })), 'Urgent')
    assert.equal(optionLabel(option('Urgent', 5, { label: '   ' })), 'Urgent')
    assert.equal(optionLabel(option('Urgent', 5, { label: ' P1 ' })), 'P1')
    assert.deepEqual(priorityChoices(SERVER).map((choice) => choice.label), ['Urgent', 'High', 'Medium', 'Low'])
    assert.deepEqual(priorityChoices(null).map((choice) => choice.label), ['High', 'Medium', 'Low'])
  })

  it('looks a stored key up in any capitals and spaces, and prints the key as it was stored when nobody renamed it', () => {
    const labels = priorityLabelMap(RENAMED)
    assert.equal(priorityLabel('Urgent', labels), 'P1')
    assert.equal(priorityLabel(' urgent ', labels), 'P1')
    assert.equal(priorityLabel('LOW', labels), 'Whenever')
    assert.equal(priorityLabel('High', labels), 'High')
    assert.equal(priorityLabel('Escalated', labels), 'Escalated')
    assert.equal(priorityLabel('Retired', labels), 'Retired', 'a switched-off priority is still known: an old task may hold it')
    assert.equal(priorityLabel('Mystery', labels), 'Mystery', 'a word nobody knows is printed as it was stored')
    assert.equal(priorityLabel(null, labels), '')
    assert.equal(priorityLabel(undefined, labels), '')
  })

  it('renames nothing without a list', () => {
    assert.equal(priorityLabel('Urgent'), 'Urgent')
    assert.equal(priorityLabel('Urgent', NO_PRIORITY_LABELS), 'Urgent')
    assert.ok(priorityLabelMap(null) === NO_PRIORITY_LABELS)
    assert.ok(priorityLabelMap([]) === NO_PRIORITY_LABELS)
    assert.equal(priorityLabel('Urgent', priorityLabelMap(SERVER)), 'Urgent', 'a current server that renamed nothing sends the standard word')
  })

  it('reads the pairs a filter list carries: the value is the key, the label is the word', () => {
    const labels = priorityLabelMapFromPairs([{ value: 'Urgent', label: 'P1' }, { value: 'High', label: 'High' }])
    assert.equal(priorityLabel('Urgent', labels), 'P1')
    assert.equal(priorityLabel('High', labels), 'High')
    assert.ok(priorityLabelMapFromPairs(undefined) === NO_PRIORITY_LABELS)
  })

  it('does not change the colour, the sort order or the Board columns: they key on the lower-cased key, never on the label', () => {
    assert.match(priorityTone('Urgent').edge, /purple/, 'Urgent keeps its colour whatever it is called')
    assert.equal(priorityTone('P1').edge, 'border-t-border', 'the word P1 is not a key')
    assert.equal(priorityWeight('Urgent'), 0)
    assert.ok(priorityWeight('P1') > priorityWeight('Low'), 'the label would sort last: nothing sorts by it')
    assert.equal(priorityColourKey({ key: 'Urgent', label: 'P1' }), 'urgent', 'a bar of the dashboard chart follows its key')
    assert.equal(priorityColourKey({ label: 'Unset' }), 'unset', 'a bar without a key (Unset) and an older server follow the label, the standard word')
    assert.equal(priorityColourKey({ label: 'High' }), 'high')
  })
})

describe('a list that comes as keys, and as rows', () => {
  it('prefers the rows (their words, colours and order) and offers a custom word', () => {
    const choices = priorityChoicesFrom({ priorities: ['Urgent', 'High', 'Medium', 'Low', 'Escalated'], priority_options: RENAMED })
    assert.deepEqual(choices.map((choice) => [choice.name, choice.label]), [['Urgent', 'P1'], ['High', 'High'], ['Medium', 'Medium'], ['Low', 'Whenever'], ['Escalated', 'Escalated']])
  })

  it('has Urgent and a custom word from the keys alone when there are no rows (an older server)', () => {
    const choices = priorityChoicesFrom({ priorities: ['Urgent', 'High', 'Medium', 'Low', 'Escalated', 'urgent', ''] })
    assert.deepEqual(choices.map((choice) => [choice.name, choice.label, choice.system]), [['Urgent', 'Urgent', true], ['High', 'High', true], ['Medium', 'Medium', true], ['Low', 'Low', true], ['Escalated', 'Escalated', false]])
  })

  it('falls back to the three the server has always had when it said nothing', () => {
    for (const nothing of [null, undefined, {}, { priorities: [] }, { priority_options: [] }]) assert.deepEqual(priorityChoicesFrom(nothing).map((choice) => choice.name), ['High', 'Medium', 'Low'])
  })
})

describe('a word typed or made by a person or a program', () => {
  it('means the key of the level it names, by its key or by its word, in any capitals', () => {
    assert.equal(priorityKeyForWord('p1', RENAMED), 'Urgent')
    assert.equal(priorityKeyForWord(' Urgent ', RENAMED), 'Urgent')
    assert.equal(priorityKeyForWord('WHENEVER', RENAMED), 'Low')
    assert.equal(priorityKeyForWord('escalated', RENAMED), 'Escalated')
    assert.equal(priorityKeyForWord('medium', null), 'Medium')
  })

  it('means nothing when it names no priority in use, so a word the organisation does not use is never held', () => {
    assert.equal(priorityKeyForWord('Retired', RENAMED), null, 'switched off')
    assert.equal(priorityKeyForWord('Mystery', RENAMED), null)
    assert.equal(priorityKeyForWord('', RENAMED), null)
    assert.equal(priorityKeyForWord(null, RENAMED), null)
    assert.equal(priorityKeyForWord('Critical', null), null, 'with no list the three the server has always had are the only ones')
  })
})
