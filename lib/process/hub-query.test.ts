import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { resolvePin } from './catalog'
import { catalog } from './fixtures'
import { EMPTY_HUB_QUERY, PER_PAGE, cleanStatus, hubParams, isNarrowed, navValue, rangeWords, type HubPin } from './hub-query'

const central: HubPin = { scope: 'all', pin: null, departmentId: null }
const hrmsTab: HubPin = { scope: 'module', pin: resolvePin(catalog(), 'hrms'), departmentId: null }
const department: HubPin = { scope: 'department', pin: null, departmentId: 12 }

describe('what the hub asks the server', () => {
  it('asks for everything on the first page when nothing is chosen', () => {
    assert.deepEqual(hubParams(central, EMPTY_HUB_QUERY, catalog()), { group: undefined, status: undefined, q: undefined, page: 1, limit: PER_PAGE })
  })

  it('carries what was typed, the group, the status and the page', () => {
    const asked = hubParams(central, { q: ' onboard ', page: 3, where: 'all', group: 'u_vendor_checks', status: 'draft' }, catalog())

    assert.deepEqual([asked.q, asked.group, asked.status, asked.page], ['onboard', 'u_vendor_checks', 'draft', 3])
  })

  it('turns the place into the filter the list takes', () => {
    assert.deepEqual(hubParams(central, { ...EMPTY_HUB_QUERY, where: 'org' }, catalog()).scope, 'organization')
    assert.deepEqual([hubParams(central, { ...EMPTY_HUB_QUERY, where: 'd:14' }, catalog()).scope, hubParams(central, { ...EMPTY_HUB_QUERY, where: 'd:14' }, catalog()).department], ['department', 14])
    const part = hubParams(central, { ...EMPTY_HUB_QUERY, where: 's:hrit-solutions/leave' }, catalog())
    assert.deepEqual([part.scope, part.module, part.submodule], ['module', 'hrit-solutions', 'hrit-solutions/leave'])
  })

  it('on a module tab always stays inside the module, whatever the address says', () => {
    assert.deepEqual([hubParams(hrmsTab, EMPTY_HUB_QUERY, catalog()).scope, hubParams(hrmsTab, EMPTY_HUB_QUERY, catalog()).module], ['module', 'hrms'])
    assert.equal(hubParams(hrmsTab, { ...EMPTY_HUB_QUERY, where: 'org' }, catalog()).module, 'hrms', 'a place outside the module is ignored')
    assert.equal(hubParams(hrmsTab, { ...EMPTY_HUB_QUERY, where: 'd:12' }, catalog()).scope, 'module')
    assert.equal(hubParams(hrmsTab, { ...EMPTY_HUB_QUERY, where: 's:hrit-solutions/leave' }, catalog()).submodule, 'hrit-solutions/leave')
  })

  it('in a department asks for that department and nothing else', () => {
    const asked = hubParams(department, { ...EMPTY_HUB_QUERY, where: 'm:crm' }, catalog())

    assert.deepEqual([asked.scope, asked.department, asked.module], ['department', 12, undefined])
  })

  it('reads a status it does not know as no status', () => {
    assert.equal(cleanStatus('published'), '')
    assert.equal(cleanStatus('active'), 'active')
    assert.equal(hubParams(central, { ...EMPTY_HUB_QUERY, status: 'nonsense' }, catalog()).status, undefined)
  })
})

describe('whether an empty list means "nothing matches"', () => {
  it('is narrowed by words, a group, a status or a place, and by nothing else', () => {
    assert.equal(isNarrowed(central, EMPTY_HUB_QUERY), false)
    assert.equal(isNarrowed(central, { ...EMPTY_HUB_QUERY, q: ' x ' }), true)
    assert.equal(isNarrowed(central, { ...EMPTY_HUB_QUERY, q: '   ' }), false)
    assert.equal(isNarrowed(central, { ...EMPTY_HUB_QUERY, group: 'g' }), true)
    assert.equal(isNarrowed(central, { ...EMPTY_HUB_QUERY, status: 'draft' }), true)
    assert.equal(isNarrowed(central, { ...EMPTY_HUB_QUERY, where: 'org' }), true)
    assert.equal(isNarrowed(department, { ...EMPTY_HUB_QUERY, where: 'org' }), false, 'a department\'s own list has no place to choose')
  })

  it('a module tab on its own module is not narrowed, which is why a first visit there shows the starter templates', () => {
    assert.equal(isNarrowed(hrmsTab, EMPTY_HUB_QUERY), false)
  })
})

describe('the column that says where you are', () => {
  it('marks the module itself on a module tab that has chosen nothing narrower', () => {
    assert.equal(navValue(hrmsTab, EMPTY_HUB_QUERY), 'm:hrit-solutions')
    assert.equal(navValue(hrmsTab, { ...EMPTY_HUB_QUERY, where: 's:hrit-solutions/leave' }), 's:hrit-solutions/leave')
    assert.equal(navValue(central, EMPTY_HUB_QUERY), 'all')
  })
})

describe('where a page sits in the whole', () => {
  it('says which rows it shows', () => {
    assert.equal(rangeWords(1, 25, 25, 61), '1 to 25 of 61')
    assert.equal(rangeWords(3, 25, 11, 61), '51 to 61 of 61')
    assert.equal(rangeWords(1, 25, 0, 0), '0 processes')
  })
})
