/**
 * A single node in the Modules -> Menus -> Submenus -> ... tree, at any
 * depth. The tree is built entirely from tblmenumaster_g2g id/parent_id
 * relationships (see useSidebarNavigation), so a node's `children` can be
 * empty (a leaf), or nest arbitrarily deep — nothing in this type or the
 * code that walks it assumes a fixed number of levels.
 */
export type NavNode = {
  id: string
  label: string
  icon?: string | null
  accessLink?: string | null
  children: NavNode[]
}

export type NavModule = NavNode & {
  short: string
  /** Standalone modules navigate directly to their page and have no child menus/submenus. */
  standalone?: boolean
}

/**
 * Direct navigation target for the standalone Main Dashboard (Home) module.
 * The application's landing screen after login - not a tblmenumaster_g2g row.
 */
export const HOME_NAV: ActiveNav = {
  moduleId: 'm0',
  menuId: 'main-dashboard',
  submenuId: 'main-dashboard',
}

/**
 * Well-known tblmenumaster_g2g access_link values referenced from onboarding/setup
 * flows that need to navigate to a specific screen before the sidebar tree has
 * rendered a clickable link for it. These are the actual access_link strings
 * returned by ajax_sidebar_menu_g2g — not database ids — so they track whatever
 * the backend currently serves. Resolve with useSidebarNavigation's
 * resolveAccessLink() so a target the caller's profile can't see falls back
 * gracefully instead of navigating to a page they have no rights to.
 */
export const ORG_PROFILE_ACCESS_LINK = '/module/organizational-management/organization-setup/organization-profile'
export const DEPT_MANAGEMENT_ACCESS_LINK = '/module/organizational-management/organization-setup/department-management'
/** Self-service - every employee's own department's shared documents. Must match the `access_link` seeded by database/migrations/2026_10_08_100100_add_my_department_documents_menu.php exactly. */
export const MY_DEPARTMENT_DOCUMENTS_ACCESS_LINK = '/module/organizational-management/organization-setup/my-department-documents'
/** Must match the `access_link` seeded by database/migrations/2026_11_18_100100_add_shift_master_menu.php in the backend repo exactly. */
export const SHIFT_MASTER_ACCESS_LINK = '/module/organizational-management/organization-setup/shift-master'
/** Centers (the places inside one institute). Must match the `access_link` seeded by database/migrations/2027_01_10_090400_add_centers_menu_row.php in the backend repo exactly. */
export const CENTERS_ACCESS_LINK = '/module/organizational-management/organization-setup/centers'
export const EMPLOYEE_DIRECTORY_ACCESS_LINK = '/module/organizational-management/user-management/employee-directory'
export const ROLE_PERMISSIONS_ACCESS_LINK = '/module/organizational-management/user-management/role-and-permissions'
export const COMPLIANCE_LIBRARY_ACCESS_LINK = '/module/organizational-management/compliance-and-discipline/compliance-library'
export const DISCIPLINARY_LIBRARY_ACCESS_LINK = '/module/organizational-management/compliance-and-discipline/disciplinary-library'
/**
 * Readiness Gates. The screen existed and worked; it had no menu row, so the
 * only way in was to type the URL. See the migration that adds the row.
 */
export const READINESS_GATES_ACCESS_LINK = '/module/organizational-management/readiness-gates'
/** Guided Setup: an app route, not a /module/ path. Must match the `access_link` seeded by database/migrations/2026_09_08_140000_add_guided_setup_menu.php in the backend repo exactly. */
export const GUIDED_SETUP_ACCESS_LINK = '/organization/setup'
/** The Enterprise Brain cross-reference of the Knowledge Graph. Must match the `access_link` seeded by database/migrations/2026_12_09_000100_add_enterprise_brain_knowledge_graph_menu_entry.php in the backend repo exactly. */
export const ENTERPRISE_BRAIN_KNOWLEDGE_GRAPH_ACCESS_LINK = '/ai/knowledge-graph/enterprise-brain'
export const LMS_LEARNING_CATALOG_ACCESS_LINK = '/module/lms/learning/learning-catalog'
export const LMS_MY_LEARNING_ACCESS_LINK = '/module/lms/learning/my-learning'
/**
 * Course Builder — the only writer of lms_course_settings.
 *
 * Matches the submenu id 84 row that content-map-m4.ts resolves to
 * CreateCoursePage. Named here so the catalogue can send an author into the
 * wizard for a course that already exists; append ?course_id=N to edit one.
 */
export const LMS_COURSE_BUILDER_ACCESS_LINK = '/module/lms/administration/course-builder'
export const LMS_ASSIGNMENTS_ACCESS_LINK = '/module/lms/training-and-records/assignments'
/**
 * Capability Gap Inbox — HR/Admin queue of competencies the auto-assignment
 * reactor could not resolve because no course exists for them yet.
 *
 * A sibling of LMS_ASSIGNMENTS_ACCESS_LINK by design: it sits beside
 * Assignments in Training & Records navigation. Requires a tblmenumaster_g2g
 * row with this exact access_link before anyone can reach it through the
 * menu — see content-map-m4.ts for the component this resolves to.
 */
export const LMS_CAPABILITY_GAP_INBOX_ACCESS_LINK =
  '/module/lms/training-and-records/capability-gap-inbox'
/**
 * Simulation Learning - the gallery of interactive simulations an organisation has, and the player that plays them.
 *
 * A level-2 row under LMS, created by hp_erp's 2026_12_03_090100_create_simulation_learning_menu_row migration. Rights are the matrix on that
 * row (view to browse and play, add to add a simulation, edit for a new version or a card, delete to remove one); content-map-m4.ts resolves
 * this link to SimulationLearning. The backend resolves the row by this exact link, never by id - the ids differ between hosts.
 */
export const LMS_SIMULATION_LEARNING_ACCESS_LINK = '/module/lms/simulation-learning'
export const LMS_SESSIONS_CALENDAR_ACCESS_LINK = '/module/lms/training-and-records/sessions-and-calendar'
/**
 * Capability Library - where job roles, skills and competencies are authored.
 *
 * Matches tblmenumaster_g2g row 223 exactly; content-map-m2.ts resolves it to
 * CmLibrariesTaxonomy, which opens on the Job Role tab.
 */
export const CAPABILITY_LIBRARY_ACCESS_LINK = '/module/capability-intelligence/capability-library'
export const COMPETENCY_LIBRARY_ACCESS_LINK = '/module/capability-intelligence/competency-library'
/** Competency Framework (menu row 154): Framework Structure, Role Requirements, Task Competencies... Open a tab with `?tab=requirements`. */
export const COMPETENCY_FRAMEWORK_ACCESS_LINK = '/module/capability-intelligence/competency-framework'
/** Audit & Activity Center (menu row 208). */
export const CAPABILITY_AUDIT_ACCESS_LINK = '/module/capability-intelligence/audit'
/** LMS Assessments (menu row 155; moved here from Capability Intelligence on 2026-08-19, see content-map-m4.ts). */
export const LMS_ASSESSMENTS_ACCESS_LINK = '/module/lms/assessments'
/**
 * Task Management - where an employee's job-role tasks are actually worked.
 *
 * tblmenumaster_g2g row 211, status = 1, verified before use. The Employee
 * Directory's Jobrole Tasks tab links here rather than to a hand-written path:
 * an invented one renders the shell with nothing inside it, which is exactly
 * how the department drawer's "Create in Library" button broke.
 */
export const TASK_MY_TASKS_ACCESS_LINK = '/module/task-management/my-tasks'

/**
 * CRM → Marketing. Nested under /marketing/ (not a flat /module/crm/{leaf}),
 * matching tblmenumaster_g2g's own existing convention for this tree - these
 * are reactivated rows (id 199/200/201 predate this work; 199 is safe to
 * hardcode in hooks/use-content-map.ts because it is the same id on both the
 * local and live databases, unlike a brand-new root would be).
 */
export const CRM_LEADS_ACCESS_LINK = '/module/crm/marketing/leads'
// The Contacts rows have no constant here any more (S18, 25 Nov 2026: Contacts were merged into Organizations). A person is opened with `personHref`
// (lib/org-accounts/links.ts); the two rows' identity is `PEOPLE_MENU_ROWS` there, and the sidebar fold is in lib/signals-nav.ts.
export const CRM_ORGANIZATIONS_ACCESS_LINK = '/module/crm/marketing/organizations'
export const CRM_CAMPAIGNS_ACCESS_LINK = '/module/crm/marketing/campaigns'

// Sales phase - "Sales" itself is a fresh menu insert (unlike "Marketing",
// which was reactivated, pre-existing scaffolding), so its own id is NOT
// guaranteed to match between the mysql/live connections. Nothing may ever
// hardcode it - every lookup goes through MenuRight::idForAccessLink() on
// the backend, and these access_link strings on the frontend, exactly like
// Contacts/Organizations/Campaigns already do.
export const CRM_OPPORTUNITIES_ACCESS_LINK = '/module/crm/sales/opportunities'
export const CRM_QUOTES_ACCESS_LINK = '/module/crm/sales/quotes'
export const CRM_PRODUCTS_ACCESS_LINK = '/module/crm/sales/products'
export const CRM_SERVICES_ACCESS_LINK = '/module/crm/sales/services'

// Order-to-cash phase (Sales Orders/Invoices) - same
// fresh-menu-insert reasoning as the rest of "Sales" above; every lookup
// still goes through MenuRight::idForAccessLink() + resolveAccessLink(),
// never a hardcoded id.
export const CRM_INVOICES_ACCESS_LINK = '/module/crm/sales/invoices'

/**
 * NOT an access_link - there is no tblmenumaster_g2g row for the Recycle
 * Bin (it is reached from a button on the 4 list views above, gated per-row
 * by CrmRecycleBinController itself rather than one dedicated menu
 * permission). Navigate to it with a literal `router.push`, never
 * `resolveAccessLink()` - that function falls back to `/dashboard` for any
 * path with no matching menu node.
 */
export const CRM_RECYCLE_BIN_PATH = '/module/crm/marketing/recycle-bin'

/**
 * Talent Management — every sub-module, so nothing has to hand-roll a path.
 *
 * WHY THESE EXIST
 *
 * Talent was the one module with no constants here, so the Talent Dashboard
 * built its own links:
 *
 *     `/module/talent-management/${menuId}/${menuId}`
 *
 * That doubles the last segment, and two of the slugs were wrong besides
 * (`performance`, `mobility-succession`). No such access_link exists, so
 * parseRoutePath returned null, the shell kept the screen it already had, and
 * every quick action, KPI card and action item on the dashboard silently did
 * nothing. The same path shape broke the Recruitment -> Onboarding handoff.
 *
 * Verified against tblmenumaster_g2g (parent_id = 3) on BOTH hosts, so these are
 * what the backend actually serves, not what the slug is assumed to be.
 *
 * Always resolve with useSidebarNavigation's resolveAccessLink(): a profile that
 * cannot see the target then falls back instead of landing on a blank shell.
 */
export const TALENT_DASHBOARD_ACCESS_LINK = '/module/talent-management/talent-dashboard'
export const TALENT_RECRUITMENT_ACCESS_LINK = '/module/talent-management/recruitment'
export const TALENT_ONBOARDING_ACCESS_LINK = '/module/talent-management/onboarding'
export const TALENT_EMPLOYEE_PROFILES_ACCESS_LINK = '/module/talent-management/employee-profiles'
export const TALENT_PERFORMANCE_ACCESS_LINK = '/module/talent-management/performance-reviews-and-appraisals'
export const TALENT_DEVELOPMENT_ACCESS_LINK = '/module/talent-management/development-and-career-paths'
export const TALENT_CERTIFICATIONS_ACCESS_LINK = '/module/talent-management/certifications'
export const TALENT_CAPABILITY_PROGRESS_ACCESS_LINK = '/module/talent-management/capability-progress'
export const TALENT_MOBILITY_ACCESS_LINK = '/module/talent-management/mobility-and-succession'
export const TALENT_OFFBOARDING_ACCESS_LINK = '/module/talent-management/offboarding'
export const TALENT_ADMINISTRATION_ACCESS_LINK = '/module/talent-management/administration'

export const AG_AGENT_DASHBOARD_ACCESS_LINK = '/module/agentic-ai/agent-dashboard'
export const AG_CREATE_AGENT_ACCESS_LINK = '/module/agentic-ai/create-agent'
export const AG_AGENT_LIBRARY_ACCESS_LINK = '/module/agentic-ai/agentic-library'
export const AG_RUN_LOG_ACCESS_LINK = '/module/agentic-ai/run-log'
export const AG_ANALYTICS_ACCESS_LINK = '/module/agentic-ai/analytics'
export const AG_MULTI_AGENT_ACCESS_LINK = '/module/agentic-ai/multi-agent'
export const AG_REFLECTION_ACCESS_LINK = '/module/agentic-ai/reflection'
/**
 * AgAgentWorkspace - a full working screen for ONE agent (Launch/History
 * tabs + run results), reached by appending `?agent=<id>` to this same
 * access_link. It used to have no real tblmenumaster_g2g row at all (every
 * catalogue agent's "Open X" button pointed at a legacy module-code path,
 * '/module/m7/ag-agent-workspace/...', that this app's content-map never
 * resolved) - see 2026_11_28_090000_create_agentic_workspace_menu_row.php
 * on hp_erp, which created this real row.
 */
export const AG_AGENT_WORKSPACE_ACCESS_LINK = '/module/agentic-ai/agent-workspace'

export type BreadcrumbItem = {
  label: string
  href?: string
}

export type ActiveNav = {
  moduleId: string
  menuId: string
  submenuId: string
}

/**
 * Depth-first search for the node with the given id, starting from `nodes`.
 * Returns the full ancestor chain (root-first, target last) or null if not
 * found. Used by resolveBreadcrumb and the sidebar so both work at any tree
 * depth without assuming a fixed number of levels.
 */
export function findNodePath(nodes: NavNode[], id: string): NavNode[] | null {
  for (const node of nodes) {
    if (node.id === id) return [node]
    const childPath = findNodePath(node.children, id)
    if (childPath) return [node, ...childPath]
  }
  return null
}

export function resolveBreadcrumb(active: ActiveNav, modules: NavModule[]): BreadcrumbItem[] {
  const items: BreadcrumbItem[] = [{ label: 'Home', href: '/' }]

  // The 'm0' branch that used to sit here belonged to the hardcoded HOME_MODULE,
  // which no longer exists. The dashboard is an ordinary menu row and resolves
  // through the lookup below like every other screen; an id that matches nothing
  // now correctly yields just "Home" rather than claiming to be the dashboard.
  const navModule = modules.find((m) => m.id === active.moduleId)
  if (!navModule) return items

  items.push({ label: navModule.label })

  const targetId = active.submenuId || active.menuId
  const path = targetId ? findNodePath(navModule.children, targetId) : null
  for (const node of path ?? []) {
    items.push({ label: node.label, href: node.accessLink ?? undefined })
  }

  return items
}

/**
 * Walks the live Modules -> Menus -> Submenus -> ... tree (already filtered
 * to the caller's profile rights, arbitrary depth) and returns accessLink
 * back only if some node in the tree actually has it — i.e. the target
 * exists and the caller can see it. Returns undefined otherwise, so callers
 * can fall back to a safe route instead of navigating somewhere the profile
 * has no rights to.
 */
export function getRouteByAccessLink(modules: NavModule[], accessLink: string): string | undefined {
  const search = (nodes: NavNode[]): string | undefined => {
    for (const node of nodes) {
      if (node.accessLink === accessLink) return node.accessLink
      const found = search(node.children)
      if (found) return found
    }
    return undefined
  }
  return search(modules)
}
