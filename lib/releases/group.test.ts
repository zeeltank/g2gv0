import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import {
  GENERAL,
  KIND_ORDER,
  actionsText,
  countLines,
  dateLine,
  filterLines,
  formatDay,
  formatInstantDay,
  groupByKind,
  groupDocs,
  kindOptions,
  moduleOptions,
  pickDoc,
  railSections,
  releaseDay,
  shownText,
  tallyText,
  updatedLine,
} from './group'
import { MODULE, counts, docIndex, line, release } from './fixtures'

/** A day in this year, for the tests that write dates: "this year" is whatever the clock of the person reading says. */
const NOW = new Date(2026, 11, 24, 12, 0, 0)

describe('the words and the order of kinds', () => {
  it('lists new features first and removals last, whatever order the lines came in', () => {
    assert.deepEqual([...KIND_ORDER], ['new', 'improved', 'fixed', 'security', 'deprecated', 'removed'])

    const lines = [line('removed', 'r'), line('fixed', 'f1'), line('new', 'n1'), line('security', 's'), line('fixed', 'f2'), line('improved', 'i'), line('deprecated', 'd'), line('new', 'n2')]
    const groups = groupByKind(lines)

    assert.deepEqual(groups.map((group) => group.kind), ['new', 'improved', 'fixed', 'security', 'deprecated', 'removed'])
    assert.deepEqual(groups.map((group) => group.heading), ['New features', 'Improvements', 'Fixes', 'Security', 'Deprecated', 'Removed'])
    assert.deepEqual(groups[2].lines.map((entry) => entry.title), ['f1', 'f2'], 'inside a group the lines keep the order they came in')
  })

  it('gives a group only to a kind that has lines', () => {
    assert.deepEqual(groupByKind([line('fixed', 'a'), line('new', 'b')]).map((group) => group.kind), ['new', 'fixed'])
    assert.deepEqual(groupByKind([]), [])
  })

  it('counts lines by kind', () => {
    assert.deepEqual(countLines([line('new', 'a'), line('new', 'b'), line('fixed', 'c')]), counts({ new: 2, fixed: 1 }))
  })
})

describe('the one-line tally', () => {
  it('writes "6 new features, 9 improvements, 4 fixes" and leaves out what is zero', () => {
    assert.equal(tallyText(counts({ new: 6, improved: 9, fixed: 4 })), '6 new features, 9 improvements, 4 fixes')
    assert.equal(tallyText(counts({ improved: 1 })), '1 improvement')
    assert.equal(tallyText(counts({ new: 1, security: 2, deprecated: 1, removed: 3 })), '1 new feature, 2 security updates, 1 deprecation, 3 removals')
    assert.equal(tallyText(counts()), '')
  })

  it('counts the actions for administrators in the singular and the plural, and says nothing for none', () => {
    assert.equal(actionsText(0), null)
    assert.equal(actionsText(1), '1 action for administrators')
    assert.equal(actionsText(3), '3 actions for administrators')
  })

  it('says how many changes are on screen out of how many there are', () => {
    assert.equal(shownText(19, 19), '19 changes')
    assert.equal(shownText(1, 1), '1 change')
    assert.equal(shownText(3, 19), '3 of 19 changes')
    assert.equal(shownText(0, 4), '0 of 4 changes')
  })
})

describe('the filters', () => {
  const lines = [
    line('new', 'a', { module_link: MODULE.hrms.link, module_label: 'HRMS' }),
    line('fixed', 'b', { module_link: MODULE.hrms.link, module_label: 'HRMS' }),
    line('new', 'c', { module_link: MODULE.tasks.link, module_label: 'Task management' }),
    line('improved', 'd'),
  ]

  it('narrows by module, by kind, or by both, and a filter of none changes nothing', () => {
    assert.equal(filterLines(lines, { module: null, kind: null }).length, 4)
    assert.deepEqual(filterLines(lines, { module: MODULE.hrms.link, kind: null }).map((entry) => entry.title), ['a', 'b'])
    assert.deepEqual(filterLines(lines, { module: null, kind: 'new' }).map((entry) => entry.title), ['a', 'c'])
    assert.deepEqual(filterLines(lines, { module: MODULE.hrms.link, kind: 'new' }).map((entry) => entry.title), ['a'])
    assert.deepEqual(filterLines(lines, { module: MODULE.crm.link, kind: null }), [])
  })

  it('offers the modules the release has lines for, in the menu order the summary gives, and one the address asks for even when it has none', () => {
    assert.deepEqual(moduleOptions(lines, [MODULE.tasks, MODULE.crm, MODULE.hrms]), [MODULE.tasks, MODULE.hrms].map((module) => ({ ...module })), 'crm has no lines, so it is not offered')
    assert.deepEqual(moduleOptions(lines, []).map((module) => module.label), ['HRMS', 'Task management'], 'by name when the summary lists none')
    assert.deepEqual(moduleOptions(lines, [MODULE.hrms], MODULE.crm.link).map((module) => module.link), [MODULE.hrms.link, MODULE.tasks.link, MODULE.crm.link])
  })

  it('offers the kinds a release has, and the one asked for', () => {
    assert.deepEqual(kindOptions(counts({ fixed: 2, new: 1 })), ['new', 'fixed'])
    assert.deepEqual(kindOptions(counts({ new: 1 }), 'removed'), ['new', 'removed'])
  })
})

describe('the docs list', () => {
  const docs = [
    docIndex('how-releases-work', 'How releases work'),
    docIndex('leave', 'Apply for leave', { module_label: 'HRMS', module_link: MODULE.hrms.link }),
    docIndex('payroll', 'Run the payroll', { module_label: 'HRMS', module_link: MODULE.hrms.link }),
    docIndex('tasks', 'Create a task', { module_label: 'Task management', module_link: MODULE.tasks.link }),
    docIndex('about', 'About this version', { module_label: '   ' }),
  ]

  it('groups by the name of the module with General first, then in the order modules first appear', () => {
    const groups = groupDocs(docs)

    assert.deepEqual(groups.map((group) => group.label), [GENERAL, 'HRMS', 'Task management'])
    assert.deepEqual(groups[0].docs.map((doc) => doc.slug), ['how-releases-work', 'about'], 'a doc with no module, or a blank one, is General')
    assert.deepEqual(groups[1].docs.map((doc) => doc.slug), ['leave', 'payroll'])
  })

  it('has no General group when every doc has a module', () => {
    assert.deepEqual(groupDocs([docs[1], docs[3]]).map((group) => group.label), ['HRMS', 'Task management'])
    assert.deepEqual(groupDocs([]), [])
  })

  it('finds the doc the address names, or the first one when it names none or one that is not there', () => {
    assert.equal(pickDoc(docs, 'payroll')?.slug, 'payroll')
    assert.equal(pickDoc(docs, 'gone')?.slug, 'how-releases-work')
    assert.equal(pickDoc(docs, null)?.slug, 'how-releases-work')
    assert.equal(pickDoc([], 'x'), null)
  })
})

describe('the version rail', () => {
  const rows = [
    release('1.0.0', { id: 1 }),
    release('1.10.0', { id: 2, is_current: true }),
    release('1.9.0', { id: 3 }),
    release('2.0.0', { id: 4, status: 'upcoming', release_date: '2027-02-01' }),
    release('1.11.0', { id: 5, status: 'upcoming', release_date: '2027-01-12' }),
    release('1.12.0', { id: 6, status: 'draft', release_date: null }),
    release('0.9.0', { id: 7, status: 'withdrawn' }),
  ]

  it('shows Upcoming (soonest first), then Drafts, then Published newest version first, then Withdrawn', () => {
    const sections = railSections(rows)

    assert.deepEqual(sections.map((section) => section.heading), ['Upcoming', 'Drafts', 'Published', 'Withdrawn'])
    assert.deepEqual(sections[0].rows.map((row) => row.version), ['1.11.0', '2.0.0'], 'by the day they are planned for, not by number')
    assert.deepEqual(sections[2].rows.map((row) => row.version), ['1.10.0', '1.9.0', '1.0.0'], '1.10.0 is above 1.9.0')
  })

  it('gives a reader two sections at most, and leaves out any section with nothing in it', () => {
    assert.deepEqual(railSections(rows.filter((row) => row.status === 'published' || row.status === 'upcoming')).map((section) => section.key), ['upcoming', 'published'])
    assert.deepEqual(railSections(rows.filter((row) => row.status === 'published')).map((section) => section.key), ['published'])
    assert.deepEqual(railSections([]), [])
  })

  it('does not depend on the order the server sent, and does not change the list it was given', () => {
    const before = rows.map((row) => row.version)

    assert.deepEqual(railSections([...rows].reverse()).map((section) => section.rows.map((row) => row.version)), railSections(rows).map((section) => section.rows.map((row) => row.version)))
    assert.deepEqual(rows.map((row) => row.version), before)
  })
})

describe('dates', () => {
  it('writes a day without the year in the clock\'s year and with it in any other, in one format', () => {
    assert.equal(formatDay('2026-12-23', NOW), '23 Dec')
    assert.equal(formatDay('2025-09-05', NOW), '5 Sep 2025')
    assert.equal(formatDay('2027-01-02', NOW), '2 Jan 2027')
  })

  it('writes nothing for no date, or for text that is not one', () => {
    assert.equal(formatDay(null, NOW), '')
    assert.equal(formatDay('', NOW), '')
    assert.equal(formatDay('yesterday', NOW), '')
    assert.equal(formatDay('2026-13-01', NOW), '')
    assert.equal(formatInstantDay('not a time', NOW), '')
  })

  it('writes the day an instant falls on in the zone it is asked in', () => {
    assert.equal(formatInstantDay('2026-12-23T23:30:00Z', NOW, 'UTC'), '23 Dec')
    assert.equal(formatInstantDay('2026-12-23T23:30:00Z', NOW, 'Asia/Kolkata'), '24 Dec', 'half past five in the morning of the next day')
    assert.equal(formatInstantDay('2025-01-01T00:00:00Z', NOW, 'UTC'), '1 Jan 2025')
  })

  it('says "Released" for a published release and "Planned for" for one that has not been, and "Updated" only when it was revised', () => {
    const base = release('1.0.0', { release_date: '2026-12-23', published_at: '2026-12-23T06:00:00Z' })

    assert.equal(dateLine(base, NOW, 'UTC'), 'Released 23 Dec')
    assert.equal(dateLine({ ...base, status: 'upcoming', release_date: '2027-01-12' }, NOW, 'UTC'), 'Planned for 12 Jan 2027')
    assert.equal(dateLine({ ...base, status: 'draft', release_date: null, published_at: null }, NOW, 'UTC'), null)
    assert.equal(dateLine({ ...base, release_date: null }, NOW, 'UTC'), 'Released 23 Dec', 'the day it was published, when it was given no date')
    assert.equal(updatedLine(base, NOW, 'UTC'), null)
    assert.equal(updatedLine({ ...base, revised_at: '2026-12-24T09:00:00Z' }, NOW, 'UTC'), 'Updated 24 Dec')
    assert.equal(releaseDay({ release_date: null, published_at: null }, NOW), '')
  })
})
