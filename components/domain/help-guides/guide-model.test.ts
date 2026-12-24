import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

import type { HelpEntry, HelpModule } from '../../../services/help-guides/types'
import {
  buildHelpHref,
  countByModule,
  groupByContentType,
  groupByMatch,
  groupByModule,
  isPathPrefix,
  isSearchable,
  matchFor,
  moduleForPath,
  nearestModules,
  openTarget,
  orderGuides,
  parseHelpParams,
  placeText,
  resolveModuleParam,
  searchKey,
  shouldLogSearchZero,
  sizeText,
  updatedText,
} from './guide-model'

/**
 * The rules behind the Help Guide screens that need no browser: which guide is "this screen" and which is "this module", the order the contract gives, what the
 * address means, when a search that found nothing is reported, and where "Open this screen" goes. The server decides who may READ a guide (contract 4.3, tested in
 * hp_erp); these decide how the answer is shown.
 */

const entry = (over: Partial<HelpEntry> = {}): HelpEntry => ({
  id: 1,
  document_id: 10,
  title: 'Apply for leave',
  summary: 'Apply for leave and see who approves it',
  module_link: '/module/hrit-solutions',
  module_name: 'HRMS',
  place_link: null,
  place_name: null,
  content_type: 'task',
  content_type_label: 'How to',
  scope: 'platform',
  status: 'published',
  sort_order: 0,
  required_link: null,
  version: 1,
  size: 120_000,
  updated_at: '2026-12-12 10:00:00',
  verified_commit: null,
  can_edit: false,
  ...over,
})

const modules: HelpModule[] = [
  { link: '/module/task-management', name: 'Task management', count: 4 },
  { link: '/module/hrit-solutions', name: 'HRMS', count: 7 },
  { link: '/module/crm', name: 'Sales & Marketing', count: 0 },
  { link: '/platform-services', name: 'Platform Services', count: 2 },
]

describe('path prefixes (contract 4.2)', () => {
  it('matches whole segments only: /module/task is not a prefix of /module/task-management/my-tasks', () => {
    assert.equal(isPathPrefix('/module/task-management', '/module/task-management/my-tasks'), true)
    assert.equal(isPathPrefix('/module/task', '/module/task-management/my-tasks'), false)
    assert.equal(isPathPrefix('/module/task-management', '/module/task-management'), true)
  })

  it('ends a segment at a query string or a fragment, and ignores a trailing slash', () => {
    assert.equal(isPathPrefix('/platform-services/workflow', '/platform-services/workflow?module=hrms'), true)
    assert.equal(isPathPrefix('/platform-services/workflow/', '/platform-services/workflow'), true)
    assert.equal(isPathPrefix('', '/anything'), false)
  })

  it('says "screen" when the guide\'s own screen is the path or sits above it, "module" for a whole-module guide, otherwise "other"', () => {
    const path = '/module/task-management/my-tasks/42'

    assert.equal(matchFor({ place_link: '/module/task-management/my-tasks', module_link: '/module/task-management' }, path), 'screen')
    assert.equal(matchFor({ place_link: null, module_link: '/module/task-management' }, path), 'module')
    assert.equal(matchFor({ place_link: '/module/task-management/backlog', module_link: '/module/task-management' }, path), 'other')
    assert.equal(matchFor({ place_link: null, module_link: '/module/hrit-solutions' }, path), 'other')
  })
})

describe('the order of guides (contract 4.2)', () => {
  const path = '/module/task-management/my-tasks'
  const here = entry({ id: 1, title: 'My Tasks tour', module_link: '/module/task-management', place_link: '/module/task-management/my-tasks', content_type: 'reference' })
  const inModule = entry({ id: 2, title: 'Task management start', module_link: '/module/task-management', content_type: 'start_here' })
  const moduleTask = entry({ id: 3, title: 'Create a task', module_link: '/module/task-management', content_type: 'task', sort_order: 1 })
  const moduleTaskFirst = entry({ id: 4, title: 'Assign a task', module_link: '/module/task-management', content_type: 'task', sort_order: 0 })
  const other = entry({ id: 5, title: 'Apply for leave', module_link: '/module/hrit-solutions', content_type: 'start_here' })

  it('puts this screen first, then this module, then the rest, whatever order the server sent', () => {
    const ids = orderGuides([other, moduleTask, here, inModule], { path }).map((e) => e.id)

    assert.deepEqual(ids, [1, 2, 3, 5])
  })

  it('inside a group: start_here, task, reference, then sort_order, then title', () => {
    const a = entry({ id: 10, title: 'B guide', content_type: 'task', sort_order: 0, module_link: '/module/task-management' })
    const b = entry({ id: 11, title: 'A guide', content_type: 'task', sort_order: 0, module_link: '/module/task-management' })
    const c = entry({ id: 12, title: 'Z guide', content_type: 'reference', sort_order: 0, module_link: '/module/task-management' })
    const d = entry({ id: 13, title: 'M guide', content_type: 'start_here', sort_order: 5, module_link: '/module/task-management' })

    assert.deepEqual(orderGuides([c, a, d, b], { path }).map((e) => e.id), [13, 11, 10, 12])
    assert.deepEqual(orderGuides([moduleTask, moduleTaskFirst], { path }).map((e) => e.id), [4, 3], 'sort_order breaks a tie before the title does')
  })

  it('trusts the server\'s own match when it sent one, and keeps a search in the order the server ranked it', () => {
    const marked = entry({ id: 20, title: 'Zebra', match: 'screen' })
    const plain = entry({ id: 21, title: 'Apple', match: 'other' })

    assert.deepEqual(orderGuides([plain, marked], { path: '/somewhere/else' }).map((e) => e.id), [20, 21])
    assert.deepEqual(orderGuides([plain, marked], { relevance: true }).map((e) => e.id), [21, 20])
  })

  it('does not change the list it was given', () => {
    const input = [other, here]
    orderGuides(input, { path })

    assert.deepEqual(input.map((e) => e.id), [5, 1])
  })

  it('keeps the guides of one module together, in the order the server listed the modules', () => {
    const t1 = entry({ id: 30, module_link: '/module/task-management', content_type: 'task' })
    const h1 = entry({ id: 31, module_link: '/module/hrit-solutions', content_type: 'start_here' })
    const t2 = entry({ id: 32, module_link: '/module/task-management', content_type: 'start_here' })
    const unknown = entry({ id: 33, module_link: '/module/unlisted' })
    const order = modules.map((m) => m.link)

    assert.deepEqual(orderGuides([h1, unknown, t1, t2], { moduleOrder: order }).map((e) => e.id), [32, 30, 31, 33])
  })

  it('splits a list into this screen / this module / the rest', () => {
    const grouped = groupByMatch([here, inModule, other], path)

    assert.deepEqual([grouped.screen.map((e) => e.id), grouped.module.map((e) => e.id), grouped.other.map((e) => e.id)], [[1], [2], [5]])
  })

  it('splits a list into runs of one content type, and into runs of one module, keeping the order it was given', () => {
    const start = entry({ id: 1, content_type: 'start_here', content_type_label: 'Start here' })
    const howA = entry({ id: 2, content_type: 'task', content_type_label: 'How to' })
    const howB = entry({ id: 3, content_type: 'task', content_type_label: 'How to' })
    const crm = entry({ id: 4, module_link: '/module/crm', module_name: 'Sales & Marketing' })

    assert.deepEqual(groupByContentType([start, howA, howB]).map((g) => [g.label, g.entries.map((e) => e.id)]), [['Start here', [1]], ['How to', [2, 3]]])
    assert.deepEqual(groupByModule([howA, howB, crm]).map((g) => [g.label, g.entries.map((e) => e.id)]), [['HRMS', [2, 3]], ['Sales & Marketing', [4]]])
  })
})

describe('a module is picked by what is in the address', () => {
  it('reads ?module=, ?guide= and ?q=, and ignores a guide that is not a whole positive number', () => {
    const read = (query: string) => parseHelpParams(new URLSearchParams(query))

    assert.deepEqual(read('module=%2Fmodule%2Fcrm&guide=12&q=leave'), { module: '/module/crm', guide: 12, q: 'leave' })
    assert.deepEqual(read('guide=abc'), { module: null, guide: null, q: '' })
    assert.deepEqual(read('guide=0'), { module: null, guide: null, q: '' })
    assert.deepEqual(read('guide=-3'), { module: null, guide: null, q: '' })
  })

  it('writes only what is set, and encodes the module link', () => {
    assert.equal(buildHelpHref({}), '/platform-services/help-guide')
    assert.equal(buildHelpHref({ module: '/module/crm', guide: 4, q: '  leave  ' }), '/platform-services/help-guide?module=%2Fmodule%2Fcrm&guide=4&q=leave')
    assert.equal(buildHelpHref({ module: null, guide: null, q: '   ' }), '/platform-services/help-guide')
  })

  it('takes a module link, and the short key the module strips write (?module=task), and nothing else', () => {
    assert.equal(resolveModuleParam('/module/task-management', modules), '/module/task-management')
    assert.equal(resolveModuleParam('task', modules), '/module/task-management')
    assert.equal(resolveModuleParam('hrms', modules), '/module/hrit-solutions')
    assert.equal(resolveModuleParam('/module/unknown', modules), null)
    assert.equal(resolveModuleParam('bogus', modules), null)
    assert.equal(resolveModuleParam(null, modules), null)
  })

  it('finds the module a screen belongs to: the longest link that is a path prefix, and Sales & Marketing\'s own screens outside /module/crm', () => {
    assert.equal(moduleForPath(modules, '/module/task-management/my-tasks')?.name, 'Task management')
    assert.equal(moduleForPath(modules, '/platform-services/communication')?.name, 'Platform Services')
    assert.equal(moduleForPath(modules, '/gtm/outreach')?.name, 'Sales & Marketing', 'CRM_PATH_PREFIXES')
    assert.equal(moduleForPath(modules, '/module/task'), null)
  })

  it('counts what was found per module while a search is on', () => {
    const counted = countByModule(modules, [entry({ module_link: '/module/crm' }), entry({ id: 2, module_link: '/module/crm' }), entry({ id: 3, module_link: '/module/hrit-solutions' })])

    assert.deepEqual(counted.map((m) => m.count), [0, 1, 2, 0])
  })
})

describe('a search that finds nothing', () => {
  const none = new Set<string>()

  it('is worth reporting at two characters or more, and only once the answer is in', () => {
    assert.equal(isSearchable('a'), false)
    assert.equal(isSearchable(' le '), true)
    assert.equal(shouldLogSearchZero({ query: 'payslip', loading: false, count: 0, already: none }), true)
    assert.equal(shouldLogSearchZero({ query: 'payslip', loading: true, count: 0, already: none }), false, 'still on its way')
    assert.equal(shouldLogSearchZero({ query: 'payslip', loading: false, count: 3, already: none }), false, 'it found something')
    assert.equal(shouldLogSearchZero({ query: 'p', loading: false, count: 0, already: none }), false)
  })

  it('is reported once per wording, however it is spaced or capitalised', () => {
    const seen = new Set([searchKey('  Pay   Slip ')])

    assert.equal(shouldLogSearchZero({ query: 'pay slip', loading: false, count: 0, already: seen }), false)
    assert.equal(shouldLogSearchZero({ query: 'pay slips', loading: false, count: 0, already: seen }), true)
  })

  it('suggests the modules whose name shares a word with it, best first, and otherwise the busiest; never an empty one', () => {
    assert.deepEqual(nearestModules(modules, 'task board').map((m) => m.name), ['Task management'])
    assert.deepEqual(nearestModules(modules, 'zzz').map((m) => m.name), ['HRMS', 'Task management', 'Platform Services'])
    assert.equal(nearestModules(modules, 'zzz').some((m) => m.count === 0), false)
    assert.equal(nearestModules(modules, 'zzz', 2).length, 2)
  })
})

describe('"Open this screen"', () => {
  const resolve = (known: Record<string, string>) => (link: string) => known[link] ?? '/dashboard'

  it('goes to the screen when it is in this person\'s own menu', () => {
    const target = openTarget(
      { place_link: '/module/task-management/my-tasks', module_link: '/module/task-management' },
      resolve({ '/module/task-management/my-tasks': '/module/task-management/my-tasks' }),
    )

    assert.deepEqual(target, { href: '/module/task-management/my-tasks', label: 'Open this screen' })
  })

  it('falls back to the module when the screen is not in the menu, and to nothing when neither is: never to the dashboard', () => {
    const moduleOnly = openTarget({ place_link: '/module/x/hidden', module_link: '/module/x' }, resolve({ '/module/x': '/module/x' }))
    const nothing = openTarget({ place_link: '/module/x/hidden', module_link: '/module/x' }, resolve({}))

    assert.deepEqual(moduleOnly, { href: '/module/x', label: 'Open this module' })
    assert.equal(nothing, null)
  })

  it('treats Platform Services and the Document Library as real routes of their own, whatever the menu says', () => {
    const none = resolve({})

    assert.deepEqual(openTarget({ place_link: '/platform-services/communication', module_link: '/platform-services' }, none), { href: '/platform-services/communication', label: 'Open this screen' })
    assert.deepEqual(openTarget({ place_link: null, module_link: '/documents' }, none), { href: '/documents', label: 'Open this module' })
  })

  it('says "Open this module" for a whole-module guide even when the module resolves', () => {
    assert.equal(openTarget({ place_link: null, module_link: '/module/hrit-solutions' }, resolve({ '/module/hrit-solutions': '/module/hrit-solutions' }))?.label, 'Open this module')
  })
})

describe('the words on a row', () => {
  it('names a module and its screen, or the module alone', () => {
    assert.equal(placeText({ module_name: 'Task management', place_name: 'My Tasks' }), 'Task management › My Tasks')
    assert.equal(placeText({ module_name: 'Task management', place_name: null }), 'Task management')
  })

  it('writes the date the way a person says it, from the date part alone', () => {
    assert.equal(updatedText('2026-12-12 10:00:00'), '12 Dec 2026')
    assert.equal(updatedText('2026-12-12T23:30:00Z'), '12 Dec 2026')
    assert.equal(updatedText(null), null)
    assert.equal(updatedText('not a date'), null)
  })

  it('writes a size in KB or MB, and nothing when it is not known', () => {
    assert.equal(sizeText(2048), '2 KB')
    assert.equal(sizeText(1_572_864), '1.5 MB')
    assert.equal(sizeText(null), null)
    assert.equal(sizeText(0), null)
  })
})
