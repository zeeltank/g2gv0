/**
 * THE 9-BOX, AS FUNCTIONS (25 Dec 2026, Talent UI rework, track T3a).
 *
 * Every sentence and every group the 9-Box prints is worked out by a pure function of what the server sent, so it is pinned here without a screen:
 *   - the sentence above the matrix (placed, Stars, needs attention, cannot be placed and why; singular and plural agree; a narrowed view says so);
 *   - placement: a person lands in the box the server named, or in one of the two groups that say why they have none, and is never put at low capability for want of a measurement;
 *   - the numbers behind a position: the band ranges in the server's own thresholds, and the why-sentence of a person;
 *   - the filters (Department by id, Center by id, Role by name) and the options they offer;
 *   - the CSV of a box (its columns, the guard against a cell that starts like a formula) and its file name.
 */
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { toCsv } from '../export-csv'
import type { NineBoxEmployee } from '../../services/competency/nine-box'
import {
  NO_FILTERS,
  axisLabel,
  bandOf,
  bandRange,
  boxDescription,
  boxName,
  csvFileName,
  departmentOptions,
  fillColor,
  fillPercent,
  filterPeople,
  formatScore,
  initialsOf,
  isFiltered,
  nineBoxCsvColumns,
  nineBoxSummary,
  personAriaLabel,
  placeEmployees,
  roleOptions,
  unplacedReason,
  whySentence,
  type Labels,
} from '../../components/domain/talent/performance/nine-box-model'

const BANDS = { performance: { low: 2.5, medium: 3.5 }, capability: { low: 2.5, medium: 3.5 } }

let next = 1
const person = (over: Partial<NineBoxEmployee> = {}): NineBoxEmployee => ({
  user_id: next++, performance: 3, capability: 3, box: 'medium:medium', competencies_required: 4, ...over,
})

/** `n` placed people in one box. */
const crowd = (box: string, n: number) => Array.from({ length: n }, () => person({ box }))

describe('the words of a band', () => {
  it('formats a score without trailing zeros', () => {
    assert.equal(formatScore(3.5), '3.5')
    assert.equal(formatScore(4), '4')
    assert.equal(formatScore(3.29), '3.29')
    assert.equal(formatScore(3.2899), '3.29')
    assert.equal(formatScore(null), '-')
  })

  it('says each band in the server\'s own thresholds, never in numbers of its own', () => {
    assert.equal(bandRange(BANDS.performance, 'low'), 'under 2.5')
    assert.equal(bandRange(BANDS.performance, 'medium'), '2.5 to under 3.5')
    assert.equal(bandRange(BANDS.performance, 'high'), '3.5 or more')
    assert.equal(axisLabel(BANDS.performance, 'high'), '3.5 and above')
    // a different organisation's thresholds
    assert.equal(bandRange({ low: 2, medium: 4 }, 'medium'), '2 to under 4')
  })

  it('bands a number by the server\'s rule: below low is low, below medium is medium, then high', () => {
    assert.equal(bandOf(2.49, BANDS.performance), 'low')
    assert.equal(bandOf(2.5, BANDS.performance), 'medium')
    assert.equal(bandOf(3.49, BANDS.performance), 'medium')
    assert.equal(bandOf(3.5, BANDS.performance), 'high')
  })

  it('names the nine boxes', () => {
    assert.equal(boxName('high:high'), 'Star')
    assert.equal(boxName('low:low'), 'Needs attention')
    assert.equal(boxName('medium:medium'), 'Core')
    assert.equal(boxName('weird:key'), 'weird:key')
  })
})

describe('the sentence above the matrix', () => {
  it('says how many rated people are placed, how many are Stars and need attention, and how many cannot be placed and why', () => {
    const people = [
      ...crowd('high:high', 6), ...crowd('low:low', 5), ...crowd('medium:medium', 31),
      ...Array.from({ length: 15 }, () => person({ box: null, capability: null })),
    ]
    const placement = placeEmployees(people)
    assert.equal(placement.rated, 57)
    assert.equal(placement.placed, 42)
    assert.equal(
      nineBoxSummary(placement),
      '42 of 57 rated people are placed; 6 are Stars; 5 need attention; 15 cannot be placed yet because no capability was assessed.',
    )
  })

  it('agrees in the singular: one person, one Star, one who needs attention, one who cannot be placed', () => {
    assert.equal(nineBoxSummary(placeEmployees([person({ box: 'high:high' })])), '1 of 1 rated person is placed; 1 is a Star.')
    assert.equal(nineBoxSummary(placeEmployees([person({ box: 'low:low' })])), '1 of 1 rated person is placed; 1 needs attention.')
    assert.equal(nineBoxSummary(placeEmployees([person({ box: null, capability: null })])), '0 of 1 rated person is placed; 1 cannot be placed yet because no capability was assessed.')
  })

  it('names the other reason when the role has no competencies, and both when there are both', () => {
    const noRole = person({ box: null, capability: null, competencies_required: 0 })
    const notAssessed = person({ box: null, capability: null, competencies_required: 3 })
    assert.match(nineBoxSummary(placeEmployees([noRole])), /because no competencies are set for their role\.$/)
    assert.match(nineBoxSummary(placeEmployees([noRole, notAssessed])), /2 cannot be placed yet because 1 has no competencies set for their role and 1 has none assessed\.$/)
  })

  it('leaves out a Star count of nothing, and says so when nobody has a rating, or when the view is narrowed', () => {
    assert.equal(nineBoxSummary(placeEmployees([])), 'Nobody has a rating to place yet.')
    assert.equal(nineBoxSummary(placeEmployees([]), true), 'Nobody in this view has a rating to place.')
    assert.equal(nineBoxSummary(placeEmployees(crowd('medium:medium', 3))), '3 of 3 rated people are placed.')
    assert.equal(nineBoxSummary(placeEmployees(crowd('medium:medium', 3)), true), 'In this view, 3 of 3 rated people are placed.')
  })
})

describe('placement', () => {
  it('puts a person in the box the server named, best first, and counts every box', () => {
    const labels: Labels = {}
    const a = person({ box: 'high:high', performance: 4.2, capability: 3.8 })
    const b = person({ box: 'high:high', performance: 4.8, capability: 3.6 })
    const c = person({ box: 'low:low', performance: 2, capability: 1.5 })
    for (const p of [a, b, c]) labels[p.user_id] = `Person ${p.user_id}`
    const placement = placeEmployees([a, b, c], labels)
    assert.deepEqual(placement.cells['high:high'].map((p) => p.user_id), [b.user_id, a.user_id], 'the higher performance first')
    assert.equal(placement.cells['low:low'].length, 1)
    assert.equal(placement.max, 2)
    assert.equal(placement.placed, 3)
  })

  it('never puts a person with no capability measurement in a box: they are listed in the group that says why, in the order the server gave', () => {
    const noRole = person({ box: null, capability: null, competencies_required: 0 })
    const notAssessedA = person({ box: null, capability: null, competencies_required: 3 })
    const notAssessedB = person({ box: null, capability: null, competencies_required: 2 })
    const placement = placeEmployees([notAssessedB, noRole, notAssessedA])

    assert.deepEqual(Object.keys(placement.cells), [], 'nobody is at low capability for want of a measurement')
    assert.deepEqual(placement.noRole, [noRole])
    assert.deepEqual(placement.notAssessed, [notAssessedB, notAssessedA])
    assert.equal(placement.unplaced, 3)
    assert.equal(placement.placed, 0)
  })

  it('words why a person cannot be placed the way the list always has', () => {
    assert.equal(unplacedReason(person({ box: null, competencies_required: 0 })), 'no competencies set for their role')
    assert.equal(unplacedReason(person({ box: null, competencies_required: 3 })), 'no competency assessed')
  })

  it('fills a box with one hue whose strength is its count: nothing for an empty box, 4 percent for the smallest, 16 for the fullest', () => {
    assert.equal(fillPercent(0, 10), 0)
    assert.equal(fillPercent(10, 10), 16)
    assert.equal(fillPercent(5, 10), 10)
    assert.equal(fillPercent(1, 1), 16)
    assert.equal(fillColor(10), 'color-mix(in srgb, var(--primary) 10%, transparent)')
  })

  it('makes two letters for the circle, skipping a fallback\'s number', () => {
    assert.equal(initialsOf('Asha Rao'), 'AR')
    assert.equal(initialsOf('Asha Rao (employee 41)'), 'AR')
    assert.equal(initialsOf('Employee 12'), 'E')
    assert.equal(initialsOf('dev'), 'D')
    assert.equal(initialsOf('123'), '?')
  })
})

describe('the rule behind a position', () => {
  it('says why a placed person is where they are, in the numbers and ranges the server used', () => {
    const asha = person({ box: 'high:high', performance: 4.2, capability: 3.8 })
    assert.equal(
      whySentence(asha, BANDS),
      'Placed in Star: performance 4.2 is high (3.5 or more), capability 3.8 is high (3.5 or more).',
    )
    const dev = person({ box: 'low:medium', performance: 2, capability: 3.29 })
    assert.equal(whySentence(dev, BANDS), 'Placed in Developing: performance 2 is low (under 2.5), capability 3.29 is medium (2.5 to under 3.5).')
  })

  it('says why a person is not placed, for each of the two reasons, and never invents a capability', () => {
    const noRole = whySentence(person({ box: null, capability: null, competencies_required: 0, performance: 4 }), BANDS)
    assert.match(noRole, /^Not placed: no competencies are set for this person's role, so capability cannot be measured\. Performance is 4 \(high\)\.$/)
    const notAssessed = whySentence(person({ box: null, capability: null, competencies_required: 3, performance: 2 }), BANDS)
    assert.match(notAssessed, /^Not placed: none of the 3 competencies of this person's role has been assessed, so capability is not measured\. Performance is 2 \(low\)\.$/)
    assert.match(whySentence(person({ box: null, capability: null, competencies_required: 1 }), BANDS), /none of the 1 competency of this person's role has/)
  })

  it('describes a box by its people and its two ranges', () => {
    assert.equal(boxDescription('high:low', 3, BANDS), '3 people: performance 3.5 or more, capability under 2.5.')
    assert.equal(boxDescription('medium:medium', 1, BANDS), '1 person: performance 2.5 to under 3.5, capability 2.5 to under 3.5.')
  })

  it('names a person\'s button by who, both numbers and the box, and says when there is no box', () => {
    assert.equal(personAriaLabel('Asha Rao', person({ box: 'high:high', performance: 4.2, capability: 3.8 })), 'Asha Rao, performance 4.2, capability 3.8, Star')
    assert.equal(personAriaLabel('Dev Patel', person({ box: null, capability: null, performance: 4 })), 'Dev Patel, performance 4, capability not assessed, not placed')
  })
})

describe('the filters', () => {
  const people = [
    person({ department_id: 3, department: 'Accounts', center_id: 7, center: 'Adajan', jobrole: 'Accountant' }),
    person({ department_id: 3, department: 'Accounts', center_id: 8, center: 'Bopal', jobrole: 'Senior accountant' }),
    person({ department_id: 4, department: 'Sales', center_id: 7, center: 'Adajan', jobrole: 'Executive' }),
    person({}),
  ]

  it('filters by department id, center id and role name, together, and a person with none of the thing never matches a choice of it', () => {
    assert.equal(filterPeople(people, NO_FILTERS).length, 4)
    assert.equal(filterPeople(people, { ...NO_FILTERS, department: '3' }).length, 2)
    assert.equal(filterPeople(people, { ...NO_FILTERS, center: '7' }).length, 2)
    assert.equal(filterPeople(people, { ...NO_FILTERS, role: 'Executive' }).length, 1)
    assert.equal(filterPeople(people, { department: '3', center: '7', role: 'all' }).length, 1)
    assert.equal(filterPeople(people, { ...NO_FILTERS, department: '99' }).length, 0)
  })

  it('says whether a filter is on', () => {
    assert.equal(isFiltered(NO_FILTERS), false)
    assert.equal(isFiltered({ ...NO_FILTERS, center: '7' }), true)
  })

  it('offers each department and role once, by name, and a department the server could not name by its number', () => {
    assert.deepEqual(departmentOptions(people), [{ value: '3', label: 'Accounts' }, { value: '4', label: 'Sales' }])
    assert.deepEqual(roleOptions(people).map((option) => option.label), ['Accountant', 'Executive', 'Senior accountant'])
    assert.deepEqual(departmentOptions([person({ department_id: 9, department: null })]), [{ value: '9', label: 'Department 9' }])
    assert.deepEqual(departmentOptions([person({})]), [])
  })
})

describe('the CSV of a box', () => {
  const labels: Labels = {}
  const star = person({ box: 'high:high', performance: 4.2, capability: 3.8, jobrole: 'Accountant', department: 'Accounts', center: 'Adajan' })
  labels[star.user_id] = 'Asha Rao'

  it('has the name, role, department, center, both numbers and the box, one row each', () => {
    const csv = toCsv([star], nineBoxCsvColumns(labels))
    assert.equal(csv, 'Name,Role,Department,Center,Performance,Capability,Box\nAsha Rao,Accountant,Accounts,Adajan,4.2,3.8,Star')
  })

  it('says "Not assessed" and "Not placed" instead of leaving a cell that looks like a zero', () => {
    const unplaced = person({ box: null, capability: null, performance: 4 })
    const csv = toCsv([unplaced], nineBoxCsvColumns({ [unplaced.user_id]: 'Dev Patel' }))
    assert.equal(csv.split('\n')[1], 'Dev Patel,,,,4,Not assessed,Not placed')
  })

  it('neutralises a name that starts like a formula, so a spreadsheet shows it and does not run it', () => {
    const sneaky = person({ box: 'medium:medium' })
    const csv = toCsv([sneaky], nineBoxCsvColumns({ [sneaky.user_id]: '=HYPERLINK("http://x.test","Asha")' }))
    const row = csv.split('\n')[1]
    assert.ok(row.startsWith('"\'=HYPERLINK('), `the cell starts with an apostrophe: ${row}`)
  })

  it('names the file after the box', () => {
    assert.equal(csvFileName('high:high'), '9-box-star')
    assert.equal(csvFileName('high:low'), '9-box-high-impact-low-capability')
    assert.equal(csvFileName(null), '9-box-not-placed')
  })
})
