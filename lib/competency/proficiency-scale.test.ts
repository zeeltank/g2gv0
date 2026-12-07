import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { DEFAULT_LEVEL_NAMES, engineScale, hiddenLevelsNote, levelNames, scaleLegend, type ScaleRow } from './proficiency-scale'

/**
 * QF18 - the five levels the system uses and their words. The shape is the one on tenant 6 (dev and live, 5 Dec): six stored levels, Awareness ... Strategic Leadership and
 * "Ecosystem Influence" as level 6. The system only ever rates and requires 1-5.
 */
const tenant6: ScaleRow[] = [
  { id: 50, level: 1, label: 'Level 1', name: 'Awareness', description: 'Basic theoretical understanding.' },
  { id: 51, level: 2, label: 'Level 2', name: 'Working Knowledge', description: 'Handles routine tasks.' },
  { id: 52, level: 3, label: 'Level 3', name: 'Applied Expertise', description: 'Fully proficient.' },
  { id: 53, level: 4, label: 'Level 4', name: 'Advanced Practice', description: 'Subject matter expert.' },
  { id: 54, level: 5, label: 'Level 5', name: 'Strategic Leadership', description: 'Shapes strategy.' },
  { id: 55, level: 6, label: 'Level 6', name: 'Ecosystem Influence', description: 'Industry-leading authority.' },
]

describe('engineScale', () => {
  it('tenant 6: five levels, the owner\'s five words, and "Ecosystem Influence" hidden (not deleted)', () => {
    const s = engineScale(tenant6)
    assert.deepEqual(s.levels.map((l) => [l.level, l.name]), [
      [1, 'Awareness'], [2, 'Working Knowledge'], [3, 'Applied Expertise'], [4, 'Advanced Practice'], [5, 'Strategic Leadership'],
    ])
    assert.deepEqual(s.hidden.map((r) => [r.level, r.name]), [[6, 'Ecosystem Influence']])
  })

  it('the stored row\'s id and description travel with each level (an edit needs the id)', () => {
    const l3 = engineScale(tenant6).levels[2]
    assert.equal(l3.id, 52)
    assert.equal(l3.description, 'Fully proficient.')
  })

  it('an organisation that reworded a level keeps its own word', () => {
    const s = engineScale(tenant6.map((r) => (r.level === 3 ? { ...r, name: 'Independent' } : r)))
    assert.equal(s.levels[2].name, 'Independent')
    assert.equal(s.levels[1].name, 'Working Knowledge')
  })

  it('no stored scale -> the five default words, no id, nothing hidden', () => {
    for (const none of [[], null, undefined]) {
      const s = engineScale(none)
      assert.deepEqual(s.levels.map((l) => l.name), Object.values(DEFAULT_LEVEL_NAMES))
      assert.deepEqual(s.levels.map((l) => l.id), [null, null, null, null, null])
      assert.deepEqual(s.hidden, [])
    }
  })

  it('a blank or missing name falls back to the default word for that level only', () => {
    const s = engineScale([{ id: 9, level: 2, name: '   ', description: '' }, { id: 10, level: 4, name: null }])
    assert.equal(s.levels[1].name, 'Working Knowledge')
    assert.equal(s.levels[3].name, 'Advanced Practice')
    assert.equal(s.levels[1].description, null)
    assert.equal(s.levels[1].id, 9)
  })

  it('there are always exactly five levels, even when the stored scale is short', () => {
    assert.equal(engineScale([{ id: 1, level: 1, name: 'Awareness' }]).levels.length, 5)
  })

  it('levels may arrive as numeric strings (the column is text)', () => {
    const s = engineScale([{ id: 7, level: '3' as unknown as number, name: 'Applied Expertise' }, { id: 8, level: '6' as unknown as number, name: 'X' }])
    assert.equal(s.levels[2].id, 7)
    assert.equal(s.hidden.length, 1)
  })
})

describe('legend and note', () => {
  it('the legend is one line of "number word" in order', () => {
    assert.equal(scaleLegend(levelNames(engineScale(tenant6))), '1 Awareness · 2 Working Knowledge · 3 Applied Expertise · 4 Advanced Practice · 5 Strategic Leadership')
  })

  it('a missing word in the map falls back to the default', () => {
    assert.equal(scaleLegend({ 1: 'One' }).startsWith('1 One · 2 Working Knowledge'), true)
  })

  it('the note names the hidden level and says nothing was deleted; no note when nothing is hidden', () => {
    assert.equal(hiddenLevelsNote(engineScale(tenant6)), 'Level 6 (Ecosystem Influence) is kept in your data but not shown: every rating and every requirement runs from 1 to 5.')
    assert.equal(hiddenLevelsNote(engineScale(tenant6.slice(0, 5))), null)
    assert.match(hiddenLevelsNote(engineScale([...tenant6, { id: 56, level: 7, name: null }])) ?? '', /^Level 6 \(Ecosystem Influence\), Level 7 are kept/)
  })
})
