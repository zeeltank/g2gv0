/**
 * Which Platform Services module a screen belongs to, worked out from the menu and the address
 * alone: no AI Stack descriptor, no database.
 *
 * WHY THIS EXISTS. The top bar scopes itself (label "ORGANISATION", every link `?module=organization`)
 * from `useActiveModule().platformKey`, and that key used to come ONLY from the AI Stack descriptor
 * table (`lib/ai-stack/central.ts`). Sales & Marketing has no descriptor (it has no `ai_modules` row),
 * so its key was always `null` and the bar fell back to the central "Platform services" view, with
 * links that carried no `?module=`. The scope of a module is a fact about the menu, not about whether
 * the module has an AI Stack, so it is answered here, from the level-1 menu link.
 *
 * Pure and dependency-free on purpose (type-only imports), so it can be tested without a browser.
 */

import type { DecentralizedModuleKey } from './access-links'

/** `/module/<slug>/...` is the shape of every level-1 menu link; the slug names the module. */
const PLATFORM_KEY_BY_MODULE_SLUG: Readonly<Record<string, DecentralizedModuleKey>> = {
  'organizational-management': 'organization',
  'hrit-solutions': 'hrms',
  'talent-management': 'talent',
  lms: 'lms',
  'capability-intelligence': 'competency',
  'task-management': 'task',
  crm: 'crm',
}

/** The module a level-1 menu link belongs to (`/module/crm` -> `crm`), or `null` for a module outside Platform Services. */
export function platformKeyForMenuLink(accessLink: string | null | undefined): DecentralizedModuleKey | null {
  const slug = /^\/module\/([^/?#]+)/.exec(accessLink ?? '')?.[1]

  return slug ? (PLATFORM_KEY_BY_MODULE_SLUG[slug] ?? null) : null
}

/**
 * Screens of Sales & Marketing that do not live under `/module/crm`: the GTM screens, Market Signals and
 * its family (`lib/signals-nav.ts`). Used before the menu tree has loaded, so the bar is scoped from the
 * first paint instead of flashing "Platform services". (The retired Signal Review addresses and the address of the fourth tab,
 * removed 26 Nov 2026, redirect to `/signals`, which is listed, so they need no entry of their own.)
 */
export const CRM_PATH_PREFIXES = ['/module/crm', '/gtm', '/signals', '/ingestion', '/portfolio'] as const

/** True for the prefix itself and for anything below it (`/gtm` and `/gtm/outreach`, never `/gtmx`). */
export function isCrmPath(pathname: string | null | undefined): boolean {
  if (!pathname) return false

  return CRM_PATH_PREFIXES.some((prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`))
}

/**
 * Screens of HRMS that do not live under `/module/hrit-solutions`: the leave and attendance dashboards are their own routes (`app/dashboard/leave-management`,
 * `app/dashboard/attendance`, `app/dashboard/attendance-report`, each wrapped in the shell with module id 5, HRIT Solutions). Without them a person on one of these
 * pages was "in no module" and the bar offered the central view. (There is no payroll route outside `/module/hrit-solutions`: read in the route tree.)
 */
export const HRMS_PATH_PREFIXES = ['/module/hrit-solutions', '/dashboard/leave-management', '/dashboard/attendance', '/dashboard/attendance-report'] as const

/** True for the prefix itself and for anything below it, so `/dashboard/attendance` is not `/dashboard/attendance-report` and neither is `/dashboard/attendancex`. */
export function isHrmsPath(pathname: string | null | undefined): boolean {
  if (!pathname) return false

  return HRMS_PATH_PREFIXES.some((prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`))
}

/*
 * THE AUDIT LOG, OPENED FROM INSIDE A MODULE.
 *
 * `auditSectionForPath(scope, pathname)` is the audit module key (a "section" of the module's view of the Audit Log) the page belongs to, or `null` when the page is in the
 * module but in no section of its own, or when it cannot be told. `null` is never wrong: the link then opens the module's whole view. It is a map from a PAGE PATH to a
 * key, which is all the front end knows; the NAMES of the sections and which audit module belongs to which scope are the server's (`facets.scopes`) and are not kept here.
 *
 * Every path below was read in the route tree and the menu, not guessed: the Talent and HRIT access links in `lib/gtg-navigation.ts` and `hooks/content-map-m3.ts` /
 * `content-map-m5.ts`, the CRM routes under `app/module/crm`, and the Market Signals family in `lib/signals-nav.ts`. A page whose actions land in two sections is left out
 * on purpose (the Outreach tab and the Product Portfolio tab of Market Signals write `signals` and `crm` entries alike), and so is one that belongs to the module's
 * general part (Employee profiles, the Talent dashboard, Expense, My HR).
 */
interface SectionRule {
  path: string
  section: string
  /** Only this very path, not what is below it (`/signals` is the Market Signals tab; `/signals/outreach` is another page). */
  exact?: true
}

const AUDIT_SECTION_RULES: Readonly<Partial<Record<DecentralizedModuleKey, readonly SectionRule[]>>> = {
  talent: [
    { path: '/module/talent-management/recruitment', section: 'recruitment' },
    { path: '/module/talent-management/onboarding', section: 'onboarding' },
    { path: '/module/talent-management/offboarding', section: 'offboarding' },
    { path: '/module/talent-management/performance-reviews-and-appraisals', section: 'performance' },
    // The Compensation row opens the same screen as Performance (`PerformanceCenter`, content-map-m3), so it writes the same entries.
    { path: '/module/talent-management/compensation', section: 'performance' },
    { path: '/module/talent-management/mobility-and-succession', section: 'mobility' },
  ],
  hrms: [
    { path: '/module/hrit-solutions/leave-management', section: 'leave' },
    { path: '/dashboard/leave-management', section: 'leave' },
    { path: '/module/hrit-solutions/attendance-management', section: 'attendance' },
    { path: '/dashboard/attendance', section: 'attendance' },
    { path: '/dashboard/attendance-report', section: 'attendance' },
    { path: '/module/hrit-solutions/payroll-management', section: 'payroll' },
  ],
  crm: [
    { path: '/module/crm/support', section: 'support' },
    // Market Signals and its Ingestion Engine tab (both write `signals`); the two folded menu rows that also open them.
    { path: '/signals', section: 'signals', exact: true },
    { path: '/ingestion', section: 'signals' },
    { path: '/module/crm/signals', section: 'signals' },
    { path: '/module/crm/marketing/signal-inbox', section: 'signals' },
  ],
}

/** The address without its query, hash or trailing slash. */
function cleanPath(pathname: string | null | undefined): string {
  return (pathname ?? '').split(/[?#]/)[0].replace(/\/+$/, '')
}

/** The audit section the page at `pathname` belongs to inside the module `scope`, or `null` (the module's whole view). */
export function auditSectionForPath(scope: string | null | undefined, pathname: string | null | undefined): string | null {
  const rules = AUDIT_SECTION_RULES[scope as DecentralizedModuleKey]
  const path = cleanPath(pathname)

  if (!rules || !path) return null

  const rule = rules.find((candidate) => path === candidate.path || (!candidate.exact && path.startsWith(`${candidate.path}/`)))

  return rule?.section ?? null
}

/** The Audit Log a module's bar opens: the module's view, and the section too when the page the person is on is inside one. Outside any module, the central log. */
export function auditLogHref(base: string, scope: string | null | undefined, pathname: string | null | undefined): string {
  if (!scope) return base

  const section = auditSectionForPath(scope, pathname)

  return `${base}?module=${scope}${section ? `&section=${section}` : ''}`
}

/**
 * Whether a service is offered in the Platform Services bar to a person holding `access`. The bar lists every service a module scopes with no rights check of its own;
 * the Audit Log is the exception, because it answers 403 to anyone without the Audit right, and that right is the same one the central screen and the nine-grid launcher
 * use (`usePlatformServicesAccess().audit`).
 */
export function isStripServiceVisible(service: { slug: string }, access: { audit: boolean }): boolean {
  return service.slug === 'audit' ? access.audit === true : true
}

/** The id of the menu module that belongs to a Platform Services key, from the live tree, or `null` when the tree has none. */
export function moduleIdForPlatformKey(
  modules: ReadonlyArray<{ id: string; accessLink?: string | null }>,
  key: DecentralizedModuleKey,
): string | null {
  return modules.find((candidate) => platformKeyForMenuLink(candidate.accessLink) === key)?.id ?? null
}
