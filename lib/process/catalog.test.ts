import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { catalog, summary } from './fixtures'
import {
  ALL_PLACES, choiceFromFilter, choiceIsComplete, choiceWords, emptyChoice, groupLabel, groupsFor, moduleSlugForKey, parseWhere, placeWords, resolvePin, scopeFields, starterTemplates,
  templatesFor, whereLabel, whereQuery, whereSections, whereValue, type WhereFilter,
} from './catalog'

describe('the short key the module tabs use and the path the catalogue uses', () => {
  it('maps each old key to the part of its landing address after /module/', () => {
    assert.equal(moduleSlugForKey('hrms'), 'hrit-solutions')
    assert.equal(moduleSlugForKey('organization'), 'organizational-management')
    assert.equal(moduleSlugForKey('talent'), 'talent-management')
    assert.equal(moduleSlugForKey('competency'), 'capability-intelligence')
    assert.equal(moduleSlugForKey('task'), 'task-management')
    assert.equal(moduleSlugForKey('crm'), 'crm')
    assert.equal(moduleSlugForKey('lms'), 'lms')
  })

  it('knows nothing about a key the tabs do not have', () => {
    assert.equal(moduleSlugForKey('events'), null)
    assert.equal(moduleSlugForKey('bogus'), null)
    assert.equal(moduleSlugForKey(null), null)
  })

  it('finds the catalogue\'s module for a pin and labels a pin the catalogue does not have', () => {
    const pin = resolvePin(catalog(), 'hrms')

    assert.equal(pin?.key, 'hrms', 'the API is given the key as the tab wrote it')
    assert.equal(pin?.module?.key, 'hrit-solutions')
    assert.equal(pin?.label, 'HRMS')

    const missing = resolvePin(catalog({ modules: [] }), 'talent')
    assert.equal(missing?.module, null)
    assert.equal(missing?.label, 'Talent')
    assert.equal(missing?.slug, 'talent-management', 'it still knows the path the catalogue would call it by')
    assert.equal(pin?.slug, 'hrit-solutions')
    assert.equal(resolvePin(catalog(), null), null)
  })
})

describe('a place, kept in the address', () => {
  const cases: Array<[WhereFilter, string]> = [
    [ALL_PLACES, 'all'],
    [{ kind: 'organization' }, 'org'],
    [{ kind: 'module', key: 'hrit-solutions' }, 'm:hrit-solutions'],
    [{ kind: 'submodule', key: 'crm/support' }, 's:crm/support'],
    [{ kind: 'department', id: 12 }, 'd:12'],
  ]

  for (const [filter, text] of cases) {
    it(`${text} goes out and comes back the same`, () => {
      assert.equal(whereValue(filter), text)
      assert.deepEqual(parseWhere(text), filter)
    })
  }

  it('reads anything it does not understand as "all", never as a place that is not there', () => {
    for (const bad of ['', null, undefined, 'd:abc', 'd:0', 'm:', 'x:1', 'org2']) assert.deepEqual(parseWhere(bad), ALL_PLACES, String(bad))
  })

  it('asks the list for the right rows: a sub-module also names the module it is under', () => {
    assert.deepEqual(whereQuery(ALL_PLACES, catalog()), {})
    assert.deepEqual(whereQuery({ kind: 'organization' }, catalog()), { scope: 'organization' })
    assert.deepEqual(whereQuery({ kind: 'module', key: 'crm' }, catalog()), { scope: 'module', module: 'crm' })
    assert.deepEqual(whereQuery({ kind: 'submodule', key: 'hrit-solutions/leave' }, catalog()), { scope: 'module', module: 'hrit-solutions', submodule: 'hrit-solutions/leave' })
    assert.deepEqual(whereQuery({ kind: 'department', id: 12 }, catalog()), { scope: 'department', department: 12 })
  })
})

describe('the column of places', () => {
  it('lists everything, the whole organisation, every module with its sub-modules, and the departments, with the counts the server gave', () => {
    const sections = whereSections(catalog())

    assert.deepEqual(sections.map((section) => section.heading), [null, 'Modules', 'Departments'])
    assert.deepEqual(sections[0].nodes.map((node) => node.label), ['All processes', 'Whole organisation'])
    assert.deepEqual(sections[1].nodes.map((node) => [node.label, node.count, node.kind]), [
      ['HRMS', 5, 'module'], ['Recruitment', 3, 'submodule'], ['Leave', 2, 'submodule'], ['Task management', 1, 'module'], ['Sales and marketing', 0, 'module'], ['Support', 0, 'submodule'],
    ])
    assert.deepEqual(sections[2].nodes.map((node) => [node.value, node.label]), [['d:12', 'People operations'], ['d:14', 'Finance']])
  })

  it('under a pin shows only that module and its sub-modules', () => {
    const sections = whereSections(catalog(), resolvePin(catalog(), 'hrms'))

    assert.equal(sections.length, 1)
    assert.deepEqual(sections[0].nodes.map((node) => node.label), ['All of HRMS', 'Recruitment', 'Leave'])
  })

  it('draws no count it was not given', () => {
    const bare = catalog({ organization_process_count: null, modules: catalog().modules.map((module) => ({ ...module, process_count: null, submodules: module.submodules.map((sub) => ({ ...sub, process_count: null })) })), departments: catalog().departments.map((department) => ({ ...department, process_count: null })) })

    assert.ok(whereSections(bare).flatMap((section) => section.nodes).every((node) => node.count === null))
  })
})

describe('where a process belongs, as one phrase', () => {
  it('says the whole organisation, a module, a module and sub-module, or a department', () => {
    assert.equal(whereLabel(summary({ scope_type: 'organization', module_label: null, submodule_label: null })), 'Whole organisation')
    assert.equal(whereLabel(summary({ submodule_label: null })), 'HRMS')
    assert.equal(whereLabel(summary()), 'HRMS › Recruitment')
    assert.equal(whereLabel(summary({ scope_type: 'department', department_name: 'Finance' })), 'Department: Finance')
  })

  it('still says something when the label was never stored', () => {
    assert.equal(whereLabel(summary({ module_label: null, module_key: 'crm', submodule_label: null })), 'crm')
    assert.equal(whereLabel(summary({ scope_type: 'department', department_name: null })), 'A department')
  })
})

describe('where a process belongs, as a phrase that begins "In"', () => {
  it('says the whole organisation, a module with its sub-module, and a department by name', () => {
    assert.equal(placeWords(summary({ scope_type: 'organization', module_label: null, submodule_label: null })), 'In the whole organisation')
    assert.equal(placeWords(summary({ module_label: 'HRIT Management', submodule_label: 'Attendance Management' })), 'In HRIT Management › Attendance Management')
    assert.equal(placeWords(summary({ submodule_label: null })), 'In HRMS')
    assert.equal(placeWords(summary({ scope_type: 'department', department_name: 'Finance' })), 'In the department Finance')
  })

  it('still reads as a sentence when a name was never stored', () => {
    assert.equal(placeWords(summary({ scope_type: 'department', department_name: null })), 'In a department')
    assert.equal(placeWords(summary({ module_label: null, module_key: 'crm', submodule_label: null })), 'In crm')
    assert.equal(placeWords(summary({ module_label: null, module_key: null, submodule_label: null })), 'In a module')
  })
})

describe('a new process: where it starts out and what it is made with', () => {
  it('starts where the person already is', () => {
    assert.deepEqual(choiceFromFilter({ kind: 'submodule', key: 'hrit-solutions/leave' }, catalog()), { kind: 'module', moduleKey: 'hrit-solutions', submoduleKey: 'hrit-solutions/leave', departmentId: null })
    assert.deepEqual(choiceFromFilter({ kind: 'department', id: 12 }, catalog()), { kind: 'department', moduleKey: '', submoduleKey: '', departmentId: 12 })
    assert.deepEqual(choiceFromFilter(ALL_PLACES, catalog()), emptyChoice())
  })

  it('is fixed when the screen is pinned to a module or a department', () => {
    const pin = resolvePin(catalog(), 'hrms')

    assert.deepEqual(choiceFromFilter(ALL_PLACES, catalog(), pin), { kind: 'module', moduleKey: 'hrit-solutions', submoduleKey: '', departmentId: null })
    assert.deepEqual(choiceFromFilter(ALL_PLACES, catalog(), null, 14), { kind: 'department', moduleKey: '', submoduleKey: '', departmentId: 14 })
  })

  it('is complete only when the place it names is chosen', () => {
    assert.equal(choiceIsComplete(emptyChoice()), true)
    assert.equal(choiceIsComplete({ ...emptyChoice(), kind: 'module' }), false)
    assert.equal(choiceIsComplete({ ...emptyChoice(), kind: 'module', moduleKey: 'crm' }), true)
    assert.equal(choiceIsComplete({ ...emptyChoice(), kind: 'department' }), false)
  })

  it('says where it will belong, in words', () => {
    assert.equal(choiceWords(emptyChoice(), catalog()), 'the whole organisation')
    assert.equal(choiceWords({ kind: 'module', moduleKey: 'hrit-solutions', submoduleKey: '', departmentId: null }, catalog()), 'HRMS')
    assert.equal(choiceWords({ kind: 'module', moduleKey: 'hrit-solutions', submoduleKey: 'hrit-solutions/leave', departmentId: null }, catalog()), 'HRMS › Leave')
    assert.equal(choiceWords({ kind: 'department', moduleKey: '', submoduleKey: '', departmentId: 14 }, catalog()), 'Finance')
    assert.equal(choiceWords({ kind: 'module', moduleKey: '', submoduleKey: '', departmentId: null }, catalog()), '')
  })

  it('becomes exactly the fields the server takes, with no stray module on a department', () => {
    assert.deepEqual(scopeFields(emptyChoice()), { scope_type: 'organization' })
    assert.deepEqual(scopeFields({ kind: 'module', moduleKey: 'crm', submoduleKey: '', departmentId: null }), { scope_type: 'module', module_key: 'crm' })
    assert.deepEqual(scopeFields({ kind: 'module', moduleKey: 'crm', submoduleKey: 'crm/support', departmentId: 3 }), { scope_type: 'module', module_key: 'crm', submodule_key: 'crm/support' })
    assert.deepEqual(scopeFields({ kind: 'department', moduleKey: 'crm', submoduleKey: '', departmentId: 12 }), { scope_type: 'department', department_id: 12 })
  })
})

describe('groups and templates that fit a place', () => {
  it('offers the standard groups and the custom ones made for everywhere or for this module, not another module\'s', () => {
    assert.deepEqual(groupsFor(catalog(), 'hrit-solutions').map((group) => group.key), ['onboarding', 'offboarding', 'u_vendor_checks', 'u_hr_only'])
    assert.deepEqual(groupsFor(catalog(), 'crm').map((group) => group.key), ['onboarding', 'offboarding', 'u_vendor_checks'])
    assert.deepEqual(groupsFor(catalog(), '').map((group) => group.key), ['onboarding', 'offboarding', 'u_vendor_checks'])
  })

  it('says a group by its name, and by its key when it is not in the catalogue', () => {
    assert.equal(groupLabel(catalog(), 'u_vendor_checks'), 'Vendor checks')
    assert.equal(groupLabel(catalog(), 'u_gone'), 'u_gone')
    assert.equal(groupLabel(catalog(), null), '')
  })

  it('offers the templates for this module and for everywhere, the ones in the chosen group first', () => {
    assert.deepEqual(templatesFor(catalog(), 'hrit-solutions').map((t) => t.key), ['hr-onboarding', 'hr-exit', 'general-review'])
    assert.deepEqual(templatesFor(catalog(), 'hrit-solutions', 'offboarding').map((t) => t.key), ['hr-exit', 'hr-onboarding', 'general-review'])
    assert.deepEqual(templatesFor(catalog(), '').map((t) => t.key).sort(), ['general-review', 'hr-exit', 'hr-onboarding', 'task-kickoff'])
  })

  it('picks up to three starters that fit the module in view, falling back to templates for everywhere', () => {
    assert.deepEqual(starterTemplates(catalog(), 'hrit-solutions').map((t) => t.key), ['hr-onboarding', 'hr-exit', 'general-review'])
    assert.deepEqual(starterTemplates(catalog(), 'task-management').map((t) => t.key), ['task-kickoff', 'general-review'])
    assert.equal(starterTemplates(catalog(), '').length, 3, 'with no module in view any three')
  })

  it('finds the templates of a pinned module by its short key too', () => {
    assert.deepEqual(starterTemplates(catalog(), 'hrit-solutions', 1).map((t) => t.key), ['hr-onboarding'])
    assert.deepEqual(starterTemplates(catalog(), resolvePin(catalog({ modules: [] }), 'hrms')!.slug).map((t) => t.key), ['hr-onboarding', 'hr-exit', 'general-review'], 'even when the catalogue does not list the module')
  })
})
