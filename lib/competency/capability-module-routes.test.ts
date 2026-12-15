import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { loadContentRoute } from '../../hooks/use-content-map'

// Every screen that capability:group-sidebar (hp_erp) puts under the Capability Intelligence root, by its address. The content map is loaded PER MODULE ID
// (hooks/use-content-map.ts), so once a menu row's parent is Capability Intelligence (id 2) the shell looks for its screen in module 2's map: an address missing
// there renders "under construction". The URL stays what it was; only the module the sidebar files it under changes.
const MOVED = [
  ['/module/talent-management/employee-profiles', '3'],
  ['/module/talent-management/development-and-career-paths', '3'],
  ['/module/talent-management/certifications', '3'],
  ['/module/talent-management/my-certifications', '3'],
  ['/module/talent-management/my-capability', '3'],
  ['/module/talent-management/capability-progress', '3'],
  ['/module/lms/assessments', '4'],
  ['/module/lms/learning/my-assessment', '4'],
  ['/module/lms/training-and-records/capability-gap-inbox', '4'],
] as const

const STAYING = [
  '/module/capability-intelligence/dashboard',
  '/module/capability-intelligence/capability-library',
  '/module/capability-intelligence/competency-library',
  '/module/capability-intelligence/competency-framework',
  '/module/capability-intelligence/capability-explorer',
  '/module/capability-intelligence/audit',
]

const active = (moduleId: string) => ({ moduleId, menuId: moduleId, submenuId: moduleId })

describe('the capability screens in the Capability Intelligence module', () => {
  it('opens every moved screen when the sidebar files it under Capability Intelligence (module 2)', async () => {
    for (const [link] of MOVED) {
      const route = await loadContentRoute(active('2'), link)
      assert.ok(route?.component, `${link} has no screen in module 2: the sidebar row would open "under construction"`)
    }
  })

  // The copies in module 3 and module 4 were kept while the database move was being made so the front end could be deployed before or after it. The move is made on both
  // databases (local and DB3, 14 Dec 2026), so each screen has ONE door again: a second copy would be a screen the next change has to remember to edit twice.
  it('no longer lists the moved screens in the module they came from: each has one door, in module 2', async () => {
    for (const [link, from] of MOVED) {
      const route = await loadContentRoute(active(from), link)
      assert.ok(!route?.component, `${link} is still listed in module ${from}'s map; it belongs only in content-map-m2.ts`)
    }
  })

  it('keeps the screens that were always in Capability Intelligence', async () => {
    for (const link of STAYING) {
      const route = await loadContentRoute(active('2'), link)
      assert.ok(route?.component, link)
    }
  })

  it('maps no address to two different screens inside module 2', async () => {
    const { M2_CONTENT } = await import('../../hooks/content-map-m2')
    const seen = new Map<string, unknown>()
    for (const route of M2_CONTENT) {
      assert.ok(route.accessLink, 'every module 2 entry has an address')
      assert.ok(!seen.has(route.accessLink!), `${route.accessLink} is listed twice in module 2`)
      seen.set(route.accessLink!, route.component)
    }
  })
})
