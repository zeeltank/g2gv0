import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { EMPTY_FILTERS, filtersToParams } from './format'
import {
  UNAVAILABLE_LINE,
  actionsForView,
  effectiveFilters,
  emptyCopyFor,
  initialFiltersFromUrl,
  normaliseScopes,
  resolveModuleView,
  validSection,
  type FacetsState,
  type ModuleView,
} from './module-view'
import type { AuditFacets, AuditFilters, AuditScope } from '../../services/audit/types'

/** What the server answers in `facets.scopes` (CONTRACT-MODULE-VIEWS section 1). */
const TALENT: AuditScope = {
  key: 'talent',
  name: 'Talent Management',
  sections: [
    { key: 'talent', name: 'General' },
    { key: 'recruitment', name: 'Recruitment' },
    { key: 'onboarding', name: 'Onboarding' },
    { key: 'mobility', name: 'Mobility and succession' },
  ],
}
const LMS: AuditScope = { key: 'lms', name: 'Learning (LMS)', sections: [{ key: 'lms', name: 'Learning' }] }

const ACTIONS: AuditFacets['actions'] = [
  { type: 'job.posted', label: 'Job posted', module: 'recruitment' },
  { type: 'journey.started', label: 'Journey started', module: 'onboarding' },
  { type: 'profile.updated', label: 'Profile updated', module: 'talent' },
  { type: 'role.assigned', label: 'Role assigned', module: 'rbac' },
  { type: 'something.odd', label: 'Something odd', module: null },
]

const withFacets = (overrides: Partial<AuditFacets> = {}): FacetsState => ({
  facets: { modules: [{ key: 'rbac', name: 'Roles and Permissions' }], actions: ACTIONS, scopes: [TALENT, LMS], ...overrides },
  failed: false,
  loading: false,
})

const filters = (overrides: Partial<AuditFilters> = {}): AuditFilters => ({ ...EMPTY_FILTERS, ...overrides })
const READY: ModuleView = { state: 'ready', scope: TALENT }

describe('initialFiltersFromUrl', () => {
  const from = (query: string) => initialFiltersFromUrl(new URLSearchParams(query))

  it('turns ?module= and &section= into the starting filters', () => {
    assert.deepEqual(from('module=talent&section=recruitment'), filters({ scope: 'talent', section: 'recruitment' }))
    assert.deepEqual(from('module=hrms'), filters({ scope: 'hrms' }))
    assert.deepEqual(from('section=leave&module=hrms'), filters({ scope: 'hrms', section: 'leave' }))
  })

  it('starts with every filter empty when the address names no module, or one that is not a module of the platform', () => {
    assert.deepEqual(from(''), EMPTY_FILTERS)
    assert.deepEqual(from('module=bogus'), EMPTY_FILTERS)
    assert.deepEqual(from('module=rbac'), EMPTY_FILTERS, 'an audit module key is not a platform module')
    assert.deepEqual(from('module='), EMPTY_FILTERS)
    assert.deepEqual(initialFiltersFromUrl(null), EMPTY_FILTERS)
    assert.deepEqual(initialFiltersFromUrl(undefined), EMPTY_FILTERS)
  })

  it('drops a section that has no module, and a section that is not shaped like an audit module key', () => {
    assert.deepEqual(from('section=recruitment'), EMPTY_FILTERS)
    assert.deepEqual(from('module=talent&section=Recruitment'), filters({ scope: 'talent' }))
    assert.deepEqual(from('module=talent&section=a%20b'), filters({ scope: 'talent' }))
    assert.deepEqual(from('module=talent&section=x%27%3Bdrop'), filters({ scope: 'talent' }))
    assert.deepEqual(from('module=talent&section='), filters({ scope: 'talent' }))
  })
})

describe('resolveModuleView', () => {
  it('is the central log when no module was asked for', () => {
    assert.deepEqual(resolveModuleView('', withFacets()), { state: 'none' })
    assert.deepEqual(resolveModuleView('', { facets: null, failed: false, loading: true }), { state: 'none' })
  })

  it('waits for the server before trusting the module: nothing is requested while facets are on their way', () => {
    assert.deepEqual(resolveModuleView('talent', { facets: null, failed: false, loading: true }), { state: 'resolving' })
  })

  it('is ready only when facets.scopes lists the module, and carries the server\'s own names', () => {
    const view = resolveModuleView('talent', withFacets())

    assert.equal(view.state, 'ready')
    assert.deepEqual(view.state === 'ready' ? view.scope : null, TALENT)
    assert.equal(resolveModuleView('lms', withFacets()).state, 'ready')
  })

  it('does not trust a server whose facets have no scopes at all (an old backend ignores scope and answers the whole log)', () => {
    assert.deepEqual(resolveModuleView('talent', withFacets({ scopes: undefined })), { state: 'unavailable', why: 'not-offered' })
    assert.deepEqual(resolveModuleView('talent', withFacets({ scopes: [] })), { state: 'unavailable', why: 'not-offered' })
  })

  it('does not trust a server that lists other modules but not this one', () => {
    assert.deepEqual(resolveModuleView('crm', withFacets()), { state: 'unavailable', why: 'not-offered' })
  })

  it('does not trust facets that could not be read, or that are not coming', () => {
    assert.deepEqual(resolveModuleView('talent', { facets: null, failed: true, loading: false }), { state: 'unavailable', why: 'failed' })
    assert.deepEqual(resolveModuleView('talent', { facets: null, failed: false, loading: false }), { state: 'unavailable', why: 'failed' })
  })

  it('says one plain line for each way the module view cannot be had', () => {
    assert.match(UNAVAILABLE_LINE['not-offered'], /not available on this server yet/)
    assert.match(UNAVAILABLE_LINE.failed, /could not be loaded/)
    for (const line of Object.values(UNAVAILABLE_LINE)) assert.match(line, /whole log/)
  })
})

describe('effectiveFilters: what goes to the server', () => {
  const asked = filters({ scope: 'talent', section: 'recruitment', outcome: 'failure', q: 'asha' })

  it('keeps the module and the section the server lists, and every other filter with them', () => {
    assert.deepEqual(effectiveFilters(asked, READY), asked)
    assert.deepEqual(filtersToParams(effectiveFilters(asked, READY)), { scope: 'talent', module: 'recruitment', outcome: 'failure', q: 'asha' })
  })

  it('drops a section the server does not list inside this module: the whole module, not an empty list nobody can explain', () => {
    assert.equal(effectiveFilters(filters({ scope: 'talent', section: 'payroll' }), READY).section, '')
    assert.deepEqual(filtersToParams(effectiveFilters(filters({ scope: 'talent', section: 'payroll' }), READY)), { scope: 'talent' })
  })

  it('sends neither scope nor module when the server cannot answer the module view: the plain central request, which the other filters still describe', () => {
    for (const why of ['not-offered', 'failed'] as const) {
      const sent = filtersToParams(effectiveFilters(asked, { state: 'unavailable', why }))

      assert.deepEqual(sent, { outcome: 'failure', q: 'asha' })
      assert.ok(!('scope' in sent) && !('module' in sent))
    }
  })

  it('leaves the filters as they are while the answer is on its way (nothing is requested then, and a click does not lose the module)', () => {
    assert.deepEqual(effectiveFilters(asked, { state: 'resolving' }), asked)
    assert.deepEqual(effectiveFilters(EMPTY_FILTERS, { state: 'none' }), EMPTY_FILTERS)
  })

  it('validSection keeps only a section of this module', () => {
    assert.equal(validSection(TALENT, 'mobility'), 'mobility')
    assert.equal(validSection(TALENT, 'leave'), '')
    assert.equal(validSection(TALENT, ''), '')
  })
})

describe('actionsForView', () => {
  const types = (list: AuditFacets['actions']) => list.map((action) => action.type)

  it('inside a module view lists the actions of the module\'s own sections, and of nothing else', () => {
    assert.deepEqual(types(actionsForView(ACTIONS, filters(), READY)), ['job.posted', 'journey.started', 'profile.updated'])
  })

  it('narrows to one section when one is picked, and ignores a section the module does not have', () => {
    assert.deepEqual(types(actionsForView(ACTIONS, filters({ section: 'recruitment' }), READY)), ['job.posted'])
    assert.deepEqual(types(actionsForView(ACTIONS, filters({ section: 'payroll' }), READY)), ['job.posted', 'journey.started', 'profile.updated'])
  })

  it('outside a module view keeps the central rule: all of them, or those of the module picked', () => {
    const central: ModuleView = { state: 'none' }

    assert.equal(actionsForView(ACTIONS, filters(), central).length, ACTIONS.length)
    assert.deepEqual(types(actionsForView(ACTIONS, filters({ module: 'rbac' }), central)), ['role.assigned'])
    assert.equal(actionsForView(ACTIONS, filters({ module: 'rbac' }), { state: 'unavailable', why: 'not-offered' }).length, 1)
  })
})

describe('normaliseScopes', () => {
  it('keeps a well-formed answer as it is', () => {
    assert.deepEqual(normaliseScopes([TALENT, LMS]), [TALENT, LMS])
  })

  it('is undefined when the server sent no scopes (an old backend), and empty when it sent an empty list', () => {
    assert.equal(normaliseScopes(undefined), undefined)
    assert.equal(normaliseScopes(null), undefined)
    assert.equal(normaliseScopes({ talent: TALENT }), undefined)
    assert.deepEqual(normaliseScopes([]), [])
  })

  it('leaves out a module it cannot name, and a section it cannot name, so a half-written answer is never trusted', () => {
    assert.deepEqual(
      normaliseScopes([
        { key: 'talent', name: 'Talent Management', sections: [{ key: 'recruitment', name: 'Recruitment' }, { key: 'x' }, null, { name: 'No key' }] },
        { key: '', name: 'No key', sections: [] },
        { key: 'crm', sections: [] },
        { key: 'task', name: 'Task', sections: 'none' },
        null,
        'talent',
      ]),
      [{ key: 'talent', name: 'Talent Management', sections: [{ key: 'recruitment', name: 'Recruitment' }] }],
    )
  })

  it('has the words for an empty module view', () => {
    assert.equal(emptyCopyFor(TALENT).title, 'Nothing recorded for Talent Management yet')
  })
})
