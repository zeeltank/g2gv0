import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { describe, it } from 'node:test'
import {
  CRM_PATH_PREFIXES,
  HRMS_PATH_PREFIXES,
  auditLogHref,
  auditSectionForPath,
  isCrmPath,
  isHrmsPath,
  isStripServiceVisible,
  moduleIdForPlatformKey,
  platformKeyForMenuLink,
} from './module-scope'

/**
 * Which Platform Services module a screen belongs to, from the menu link and the address alone. The bug this guards:
 * Sales & Marketing had no AI Stack descriptor, so its key was null and the top bar showed the central "Platform
 * services" view instead of its own module, unlike Organization.
 */
describe('platformKeyForMenuLink', () => {
  it('names Sales & Marketing from its level-1 link, the row the bar used to miss', () => {
    assert.equal(platformKeyForMenuLink('/module/crm'), 'crm')
    assert.equal(platformKeyForMenuLink('/module/crm/marketing/leads'), 'crm')
  })

  it('still names the six modules that already worked', () => {
    assert.equal(platformKeyForMenuLink('/module/organizational-management'), 'organization')
    assert.equal(platformKeyForMenuLink('/module/hrit-solutions'), 'hrms')
    assert.equal(platformKeyForMenuLink('/module/talent-management'), 'talent')
    assert.equal(platformKeyForMenuLink('/module/lms'), 'lms')
    assert.equal(platformKeyForMenuLink('/module/capability-intelligence'), 'competency')
    assert.equal(platformKeyForMenuLink('/module/task-management'), 'task')
  })

  it('answers null for a module outside Platform Services and for nothing at all, never a guess', () => {
    assert.equal(platformKeyForMenuLink('/module/main-dashboard'), null)
    assert.equal(platformKeyForMenuLink('/module/agentic-ai/agentic-library'), null)
    assert.equal(platformKeyForMenuLink('/gtm/outreach'), null)
    assert.equal(platformKeyForMenuLink(''), null)
    assert.equal(platformKeyForMenuLink(null), null)
    assert.equal(platformKeyForMenuLink(undefined), null)
  })

  it('does not take a module whose slug merely starts like another (crm-archive is not crm)', () => {
    assert.equal(platformKeyForMenuLink('/module/crm-archive'), null)
    assert.equal(platformKeyForMenuLink('/module/lmsx'), null)
  })
})

describe('isCrmPath', () => {
  it('is true for the GTM screens, Market Signals and its family, and anything under /module/crm', () => {
    for (const path of ['/gtm/outreach', '/gtm/command-center', '/signals', '/signals/portfolio', '/ingestion', '/portfolio', '/module/crm', '/module/crm/sales/quotes']) {
      assert.equal(isCrmPath(path), true, path)
    }
  })

  it('is true for the prefix itself, and false for a path that only starts with the same letters', () => {
    assert.equal(isCrmPath('/gtm'), true)
    assert.equal(isCrmPath('/gtmx'), false)
    assert.equal(isCrmPath('/signals-archive'), false)
    assert.equal(isCrmPath('/module/crmx'), false)
  })

  it('is false for every other module and for no path', () => {
    for (const path of ['/module/organizational-management/user-management', '/platform-services/workflow', '/dashboard', '/ai/providers', '/']) {
      assert.equal(isCrmPath(path), false, path)
    }
    assert.equal(isCrmPath(''), false)
    assert.equal(isCrmPath(null), false)
    assert.equal(isCrmPath(undefined), false)
  })

  it('keeps its prefixes to whole path segments, so no entry can swallow a neighbour', () => {
    for (const prefix of CRM_PATH_PREFIXES) {
      assert.ok(prefix.startsWith('/'), prefix)
      assert.ok(!prefix.endsWith('/'), prefix)
    }
  })
})

describe('moduleIdForPlatformKey', () => {
  const tree = [
    { id: '1', accessLink: '/module/organizational-management' },
    { id: '199', accessLink: '/module/crm' },
    { id: '300', accessLink: null },
    { id: '301' },
  ]

  it('finds the menu id of the module, which is how AI Stack opens the module\'s own page from a Platform Services URL', () => {
    assert.equal(moduleIdForPlatformKey(tree, 'crm'), '199')
    assert.equal(moduleIdForPlatformKey(tree, 'organization'), '1')
  })

  it('answers null when the tree has no such module, never another module\'s id', () => {
    assert.equal(moduleIdForPlatformKey(tree, 'hrms'), null)
    assert.equal(moduleIdForPlatformKey([], 'crm'), null)
  })
})

const ROOT = path.resolve(__dirname, '..', '..')
const source = (file: string) => readFileSync(path.join(ROOT, file), 'utf8')

describe('isHrmsPath', () => {
  it('is true for the HRIT module and for the three HRMS dashboards that live outside it (the gap that left leave and attendance in "no module")', () => {
    for (const pathname of [
      '/module/hrit-solutions',
      '/module/hrit-solutions/leave-management/leave-requests',
      '/module/hrit-solutions/payroll-management/form-16',
      '/dashboard/leave-management',
      '/dashboard/attendance',
      '/dashboard/attendance-report',
    ]) {
      assert.equal(isHrmsPath(pathname), true, pathname)
    }
  })

  it('keeps to whole path segments, and is false for every other screen and for no path', () => {
    for (const pathname of ['/dashboard', '/dashboard/attendancex', '/dashboard/leave', '/module/hrit-solutionsx', '/module/crm', '/organization/employees', '/', '']) {
      assert.equal(isHrmsPath(pathname), false, pathname)
    }
    assert.equal(isHrmsPath(null), false)
    assert.equal(isHrmsPath(undefined), false)
    for (const prefix of HRMS_PATH_PREFIXES) assert.ok(prefix.startsWith('/') && !prefix.endsWith('/'), prefix)
  })

  it('names only routes that exist: each prefix outside /module has a page in the route tree', () => {
    for (const prefix of HRMS_PATH_PREFIXES.filter((candidate) => !candidate.startsWith('/module/'))) {
      assert.ok(existsSync(path.join(ROOT, 'app', ...prefix.split('/').filter(Boolean), 'page.tsx')), prefix)
    }
  })
})

describe('auditSectionForPath', () => {
  const cases: Array<[scope: string, pathname: string, section: string]> = [
    // Talent: the five sections with a screen of their own.
    ['talent', '/module/talent-management/recruitment', 'recruitment'],
    ['talent', '/module/talent-management/onboarding', 'onboarding'],
    ['talent', '/module/talent-management/offboarding', 'offboarding'],
    ['talent', '/module/talent-management/performance-reviews-and-appraisals', 'performance'],
    ['talent', '/module/talent-management/compensation', 'performance'],
    ['talent', '/module/talent-management/mobility-and-succession', 'mobility'],
    // HRMS: leave, attendance and payroll, in the module tree and in the dashboards outside it.
    ['hrms', '/module/hrit-solutions/leave-management/leave-requests', 'leave'],
    ['hrms', '/module/hrit-solutions/leave-management/leave-configuration', 'leave'],
    ['hrms', '/dashboard/leave-management', 'leave'],
    ['hrms', '/module/hrit-solutions/attendance-management/attendance-tracking', 'attendance'],
    ['hrms', '/module/hrit-solutions/attendance-management/my-office-hours', 'attendance'],
    ['hrms', '/dashboard/attendance', 'attendance'],
    ['hrms', '/dashboard/attendance-report', 'attendance'],
    ['hrms', '/module/hrit-solutions/payroll-management/form-16', 'payroll'],
    ['hrms', '/module/hrit-solutions/payroll-management/employee-ledger', 'payroll'],
    // Sales and marketing: Support and Market Signals.
    ['crm', '/module/crm/support', 'support'],
    ['crm', '/module/crm/support/tickets', 'support'],
    ['crm', '/module/crm/support/projects', 'support'],
    ['crm', '/signals', 'signals'],
    ['crm', '/ingestion', 'signals'],
    ['crm', '/module/crm/signals', 'signals'],
    ['crm', '/module/crm/marketing/signal-inbox', 'signals'],
  ]

  it('names the section of every page that has one', () => {
    for (const [scope, pathname, section] of cases) {
      assert.equal(auditSectionForPath(scope, pathname), section, `${scope} ${pathname}`)
    }
  })

  it('covers every section the contract lists besides each module\'s general one (recruitment ... mobility, leave, attendance, payroll, support, signals)', () => {
    const wanted = ['recruitment', 'onboarding', 'offboarding', 'performance', 'mobility', 'leave', 'attendance', 'payroll', 'support', 'signals']

    assert.deepEqual([...new Set(cases.map(([, , section]) => section))].sort(), [...wanted].sort())
  })

  it('reads a page below the section, a query string and a trailing slash as the same page', () => {
    assert.equal(auditSectionForPath('talent', '/module/talent-management/recruitment/candidates/12'), 'recruitment')
    assert.equal(auditSectionForPath('talent', '/module/talent-management/recruitment?tab=jobs#top'), 'recruitment')
    assert.equal(auditSectionForPath('talent', '/module/talent-management/recruitment/'), 'recruitment')
    assert.equal(auditSectionForPath('hrms', '/dashboard/attendance-report?month=12'), 'attendance')
  })

  it('answers null for a page that is in the module but in no section of its own, never a guess', () => {
    for (const [scope, pathname] of [
      ['talent', '/module/talent-management/talent-dashboard'],
      ['talent', '/module/talent-management/employee-profiles'],
      ['talent', '/module/talent-management/administration'],
      ['talent', '/module/talent-management'],
      ['hrms', '/module/hrit-solutions/expense-management/my-expenses'],
      ['hrms', '/module/hrit-solutions/my-hr'],
      ['hrms', '/module/hrit-solutions/travel-visit'],
      ['crm', '/module/crm/marketing/leads'],
      ['crm', '/module/crm/sales/quotes'],
      ['crm', '/gtm/campaigns'],
    ]) {
      assert.equal(auditSectionForPath(scope, pathname), null, `${scope} ${pathname}`)
    }
  })

  it('leaves out the Market Signals tabs whose actions land in two sections (Outreach, Product Portfolio) and the redirect-only addresses', () => {
    for (const pathname of ['/signals/outreach', '/signals/portfolio', '/portfolio', '/portfolio/12', '/gtm/outreach', '/signal-review', '/partners']) {
      assert.equal(auditSectionForPath('crm', pathname), null, pathname)
    }
  })

  it('does not take a path that only starts with the same letters, and does not take another module\'s page for this one', () => {
    assert.equal(auditSectionForPath('talent', '/module/talent-management/recruitmentx'), null)
    assert.equal(auditSectionForPath('crm', '/module/crm/supportx'), null)
    assert.equal(auditSectionForPath('crm', '/signalsx'), null)
    assert.equal(auditSectionForPath('hrms', '/dashboard/attendancex'), null)
    assert.equal(auditSectionForPath('hrms', '/module/talent-management/recruitment'), null)
    assert.equal(auditSectionForPath('talent', '/module/hrit-solutions/leave-management/leave-requests'), null)
    assert.equal(auditSectionForPath('talent', '/platform-services/onboarding'), null, 'the getting-started page is not the Talent hiring screen')
  })

  it('answers null for a module with one section only, an unknown module and no path', () => {
    for (const scope of ['organization', 'lms', 'competency', 'task']) {
      assert.equal(auditSectionForPath(scope, '/module/talent-management/recruitment'), null, scope)
    }
    assert.equal(auditSectionForPath('bogus', '/module/talent-management/recruitment'), null)
    assert.equal(auditSectionForPath(null, '/module/talent-management/recruitment'), null)
    assert.equal(auditSectionForPath('talent', null), null)
    assert.equal(auditSectionForPath('talent', ''), null)
    assert.equal(auditSectionForPath(undefined, undefined), null)
  })

  it('names only menu paths that exist: every Talent and HRIT path above is an access link of the content maps, every other one has its route', () => {
    const maps = `${source('hooks/content-map-m3.ts')}\n${source('hooks/content-map-m5.ts')}`

    for (const [scope, pathname] of cases.filter(([scope]) => scope === 'talent' || scope === 'hrms')) {
      if (pathname.startsWith('/dashboard/')) {
        assert.ok(existsSync(path.join(ROOT, 'app', ...pathname.split('/').filter(Boolean), 'page.tsx')), `${scope} ${pathname}`)
        continue
      }

      const group = pathname.split('/').slice(0, 4).join('/')
      assert.ok(maps.includes(`'${group}`), `${scope} ${group} is in a content map`)
    }

    for (const [, pathname] of cases.filter(([scope]) => scope === 'crm')) {
      const route = pathname.startsWith('/module/') ? ['app', ...pathname.split('/').filter(Boolean).slice(0, 3)] : ['app', ...pathname.split('/').filter(Boolean)]
      assert.ok(existsSync(path.join(ROOT, ...route)), `crm ${pathname}`)
    }
  })
})

describe('auditLogHref', () => {
  const BASE = '/platform-services/audit-log'

  it('opens the module\'s view, and the section too when the page is inside one', () => {
    assert.equal(auditLogHref(BASE, 'talent', '/module/talent-management/recruitment'), '/platform-services/audit-log?module=talent&section=recruitment')
    assert.equal(auditLogHref(BASE, 'hrms', '/dashboard/leave-management'), '/platform-services/audit-log?module=hrms&section=leave')
    assert.equal(auditLogHref(BASE, 'talent', '/module/talent-management/talent-dashboard'), '/platform-services/audit-log?module=talent')
    assert.equal(auditLogHref(BASE, 'lms', '/module/lms/learning/my-learning'), '/platform-services/audit-log?module=lms')
  })

  it('is the central log outside any module', () => {
    assert.equal(auditLogHref(BASE, null, '/dashboard'), BASE)
    assert.equal(auditLogHref(BASE, undefined, '/module/talent-management/recruitment'), BASE)
  })
})

describe('isStripServiceVisible', () => {
  it('shows the Audit Log only to a person who holds the Audit right, the right the central screen asks for', () => {
    assert.equal(isStripServiceVisible({ slug: 'audit' }, { audit: true }), true)
    assert.equal(isStripServiceVisible({ slug: 'audit' }, { audit: false }), false)
  })

  it('leaves every other pill as it was: no new rights check for them', () => {
    for (const slug of ['workflow', 'scheduler', 'communication', 'ai-stack', 'onboarding', 'add-process', 'fields-configuration']) {
      assert.equal(isStripServiceVisible({ slug }, { audit: false }), true, slug)
    }
  })
})
