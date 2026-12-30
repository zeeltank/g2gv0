/**
 * The twelve platform services, in the order the menu lists them.
 *
 * Registry order is the running order — the menu and the console index both read it, so
 * re-ordering here re-orders every surface at once and nothing sorts at render time
 * behind anyone's back.
 *
 * ── HOW THIS RELATES TO LMS K-12's LIST ─────────────────────────────────────
 *
 * The same twelve services, deliberately, so "Platform services" is one thing across the
 * platform rather than two menus that happen to rhyme — `name` here uses K-12's own
 * display wording ("Roles and permissions", not "RBAC"), not its internal registry key.
 * What differs, and must:
 *
 *   `status`       what G2G offers today. LMS K-12's copy answers the same question
 *                  about LMS K-12, and the two products are at different points.
 *   `destination`  where G2G's screen is. K-12's routes are K-12's.
 *   `todayInG2g`   written from what THIS codebase does. Nothing here is aspirational.
 *
 * NOTIFICATION IS ABSENT ON PURPOSE. K-12 lists it; G2G already has the bell in the
 * navigation bar and a Notifications section in Settings, so a third door to the same
 * room would be the "two labels, one destination" problem `gtg-user-menu.tsx` records
 * having already fixed once.
 *
 * SIX OF THESE ARE ALREADY LIVE, and that was not obvious. Mobile App Rights has a
 * working screen reached through the module tree (Integration and Onboarding did too:
 * Integration until it was removed on 21 Dec 2026, Onboarding while it meant the Talent
 * hiring screen) — the first draft of this file had them as
 * unbuilt until `lib/gtg-navigation.ts` and `hooks/content-map-m4.ts` proved otherwise.
 * Marking a working feature "coming soon" is the same defect as the reverse, just in the
 * direction nobody checks.
 */

import type { PlatformService } from './types'

/**
 * Access links, restated as literals rather than imported from `@/lib/gtg-navigation`.
 *
 * This package must not depend on the app — that is why it is in `packages/`. The app
 * checks these against its own constants in `lib/platform/access-links.ts`, so a drift
 * is a type error there rather than a dead menu entry here.
 */
const ROLE_PERMISSIONS = '/module/organizational-management/user-management/role-and-permissions'

/**
 * The six modules with a real branch in `tblmenumaster_g2g` — `events` (the platform's
 * own event-store module) has none, so it stays reachable only from the central hub
 * above; that is a structural fact about the sidebar, not a choice made here.
 *
 * Round 3 decentralizes symmetrically: every one of these six gets a scoped tab into
 * every decentralizable service below, even where that module has nothing configured
 * for it yet — an honest empty state rather than a hidden tab, matching how this
 * console already handles an unenforced workflow point.
 */
export const DECENTRALIZED_MODULES = [
  'organization',
  'hrms',
  'talent',
  'lms',
  'competency',
  'task',
  'crm',
] as const

export const PLATFORM_SERVICES: readonly PlatformService[] = [
  {
    id: 'platform.rbac',
    slug: 'rbac',
    name: 'Roles and permissions',
    section: 'services',
    icon: 'ShieldCheck',
    purpose: 'Decide which screens each role can open, and what it may do on them.',
    whyCentral:
      'Every module asks the same question about access, and an answer that differed per module would be a permission system per module.',
    todayInG2g:
      'Role & Permissions writes tblgroupwise_rights_g2g through /user/save_groupwiserights_g2g, gated by profile:admin. The matrix covers view, add, edit, delete, dashboard and mobile.',
    toBuild: [],
    status: 'live',
    destination: { kind: 'existing-screen', accessLink: ROLE_PERMISSIONS },
    phase: 1,
  },
  {
    id: 'platform.workflow',
    slug: 'workflow',
    name: 'Workflows',
    section: 'services',
    icon: 'Workflow',
    purpose: 'Set up work that happens by itself, decide who signs a request off, and see what ran.',
    whyCentral:
      'Four modules have each grown their own approval model, so "who signs this off" is answered in four shapes and can be asked in none.',
    todayInG2g:
      'One page with three tabs. Approvals: eight approvals are declared in config/platform_services.php, and flows against them are stored in g2g_platform_workflows. All eight are read by a real approval engine: leave, attendance regularisation, job requisition (a posting is held at Requested until it is approved), offer (a flow holds the letter for a decision), offboarding case closure, mobility transfer completion, competency mapping review and task completion. Leave runs on its own LeaveApprovalWorkflow; the other seven run on the generic ApprovalEngine over g2g_platform_approval_steps, and one shared approvals:escalate sweep handles their escalation. Automations and Runs, for Sales & Marketing: the GTM workflow engine (gtm_workflows and its run tables), with a gallery of ready-made automations that are added as drafts, a builder, a "Try it" check that changes nothing, and a run log with retry and cancel. The engine checks for events about every 10 minutes, and the page says when the scheduler is not running. They are tenant-wide: the GTM engine has no split by module, so only Sales & Marketing and the central view show them. The old Automation Rules screen (rules that were saved and never run by anything) was retired into this page and its address redirects here. The four older per-module approval paths still exist and are unchanged: Talent has talent_workflows, Leave falls back to hrms_leave_workflow_settings only when no platform flow is configured, Agentic has agentic_workflows, and Competency has its own mapping review path alongside the new one.',
    toBuild: [
      'Migrating the four per-module approval paths onto these approvals, so there is one answer to "who signs this off" rather than five',
      'A picker for the role or person of an approval step (today a role is typed by its key and a person by their user id)',
    ],
    // IN PROGRESS, NOT LIVE. All eight declared approvals are enforced and the Automations and Runs tabs run on the real GTM engine, but the four legacy approval
    // paths are unmigrated. See the status note at the top of this file.
    status: 'in-progress',
    destination: { kind: 'own-route', href: '/platform-services/workflow' },
    decentralizedModules: DECENTRALIZED_MODULES,
    phase: 3,
  },
  {
    id: 'platform.scheduler',
    slug: 'scheduler',
    name: 'Schedules',
    section: 'services',
    icon: 'CalendarClock',
    purpose: 'The jobs the system runs by itself: when each last ran, what failed, and whether the clock that starts them is healthy.',
    whyCentral:
      'Six commands drain the event store, recompute gates and escalate approvals. Nothing in the product shows that they exist, so a stalled one is invisible until somebody notices the symptom.',
    todayInG2g:
      'The console reads Laravel’s live schedule, so a task added to routes/console.php appears without a code change here. Runs are recorded in g2g_platform_task_runs by a listener on the framework’s own scheduler events, which covers every task registered now and later. Next-run is computed on read; a task with no recorded run reports unknown rather than "never". Two of the six tasks (leave:escalate, readiness:recompute) genuinely run per organisation — the other four drain the whole installation in one pass and correctly refuse a per-tenant override with the reason why, rather than accepting one silently. For those two, an organisation can switch the task off, run it now, and set a full custom cron expression (minute/hour/day/month/day-of-week), not just enable or disable.',
    toBuild: [],
    status: 'live',
    destination: { kind: 'own-route', href: '/platform-services/scheduler' },
    decentralizedModules: DECENTRALIZED_MODULES,
    phase: 2,
  },
  {
    id: 'platform.communication',
    slug: 'communication',
    name: 'Communication',
    section: 'services',
    icon: 'MessageSquareText',
    purpose: 'One place for every message the platform sends (e-mail, SMS, WhatsApp and in-app notices): the accounts they go through, their wording, a record of what happened to each, and the rules that keep them safe.',
    whyCentral:
      'Delivery channels and outbound dispatch logs belong to the platform, so every module communicates through one shared, auditable gateway.',
    todayInG2g:
      'Four tabs. Accounts: the mailbox, SMS gateway and WhatsApp number each organisation sends through, tested and shown with an honest state. Messages: the wording of the 24 existing notices and the new message types, edited per organisation with a live preview. Activity: a record of every message and why it was or was not sent. Rules: watch-only, test or live mode, daily limits and quiet hours. A message is shown as handed over when only the provider’s acceptance is known, never as delivered. Organisations start in watch-only mode: new messages are recorded and not sent until an administrator switches them on.',
    toBuild: [],
    status: 'live',
    destination: { kind: 'own-route', href: '/platform-services/communication' },
    decentralizedModules: DECENTRALIZED_MODULES,
    phase: 2,
  },
  {
    id: 'platform.ai-stack',
    slug: 'ai-stack',
    name: 'AI Stack',
    section: 'services',
    icon: 'Sparkles',
    purpose: 'Configure, run and audit a module’s AI — policies, models, prompts, templates, knowledge, automations, usage, guardrails and activity — in one place.',
    whyCentral:
      'The nine tabs are the same for every module and only the data differs. Mounting them inside individual screens meant a module without a hand-wired stack had no AI Stack at all, and the ones that did had it in a different place from the rest.',
    todayInG2g:
      'One AI Stack per top-level module, keyed by its own ai_modules row, reached from the Platform Services bar at /platform-services/ai-stack?module=… and available for every module whether or not any of its screens ever had a stack. Every tab reads that module’s own rows: ai_policies, ai_templates, ai_module_model_bindings, ai_conversations, ai_audit_logs and the agentic_agents it owns. The read-only data sources behind Knowledge Base, Templates and Automations are the module’s and its screens’, taken from ModuleDataSourceCatalog through the menu tree.',
    toBuild: [
      'Models and Usage & Cost stay empty until an AI provider credential exists on the environment — there is no key configured to meter',
      'Rows saved earlier against a single screen’s stack (a screen-level policy or template) are not shown in the module-wide view',
    ],
    status: 'live',
    destination: { kind: 'own-route', href: '/platform-services/ai-stack' },
    decentralizedModules: DECENTRALIZED_MODULES,
    phase: 3,
  },
  {
    id: 'platform.audit',
    slug: 'audit',
    name: 'Audit log',
    section: 'services',
    icon: 'ClipboardCheck',
    purpose: 'Read the record of what changed, who changed it, and when.',
    whyCentral:
      'A trail that each module wrote its own way could not be searched across modules, which is the only way the question is ever actually asked.',
    todayInG2g:
      'g2g_event, with g2g_audit_change for the changed fields, is read directly by /api/audit (events, history, mine, facets, export, health), so the screen cannot lag behind the writers. /platform-services/audit-log groups entries by day, gives each one readable sentence and a before and after table, and has filters, My activity and a Pipeline tab that holds the event-store console. Nothing on it edits or deletes an entry, because a trail the product can edit is not one.',
    toBuild: [],
    status: 'live',
    destination: { kind: 'own-route', href: '/platform-services/audit-log' },
    // Opened from a module's bar it is the same screen asked a narrower question (?module=<key>, plus &section=<audit module> from a page inside one): so it is scoped to all seven.
    decentralizedModules: DECENTRALIZED_MODULES,
    phase: 1,
  },
  {
    id: 'platform.document-library',
    slug: 'document-library',
    name: 'Documents',
    section: 'services',
    icon: 'FileText',
    purpose: 'Upload, search and browse every document across the organisation by what it says, not just its name.',
    whyCentral:
      'Onboarding documents, competency evidence, task attachments, offboarding paperwork and personnel records each had their own upload screen and no shared way to search what was actually written inside any of them.',
    todayInG2g:
      'document_library holds a MariaDB FULLTEXT index over every uploaded document’s extracted text, AI-classified via AiModelClient with a rule-based fallback. Onboarding, competency, task, offboarding and LMS-certificate documents are federated into the same index by source-system indexers that point back to their own storage and permission checks rather than migrating their files. Resumes and offer letters file themselves automatically on hire; Form 16 generates on demand.',
    toBuild: [],
    status: 'live',
    destination: { kind: 'existing-route', href: '/documents' },
    phase: 1,
  },
  {
    id: 'platform.help-guide',
    slug: 'help-guide',
    name: 'Help guide',
    section: 'services',
    icon: 'LifeBuoy',
    purpose: 'Find a short guide for any screen, read it without leaving the page, and open the screen it is about.',
    whyCentral:
      'A guide kept inside each module would be written, filed and found a different way in every one. One place means one search box, one set of rights, and one document to update when a screen changes.',
    todayInG2g:
      'Guides are PDF documents in the Document Library, placed on a module or a screen. /platform-services/help-guide lists them by module with search and a reader; the strip above every module opens the same guides for the screen in use (/api/platform/help-guides). A guide is filed once and shows everywhere it is placed, and an update to the document shows at once. Platform guides are kept once and read by every organisation; an organisation can add its own.',
    toBuild: [],
    status: 'live',
    destination: { kind: 'own-route', href: '/platform-services/help-guide' },
    decentralizedModules: DECENTRALIZED_MODULES,
    phase: 3,
  },
  {
    id: 'platform.event-bus',
    slug: 'event-bus',
    name: 'Activity feed',
    section: 'services',
    icon: 'Waypoints',
    purpose: 'Watch the event store drain: what was recorded, who consumed it, what failed.',
    whyCentral:
      'Ten projectors and reactors run off one event stream. When one stalls, every screen downstream of it goes quietly stale, and nothing currently reports that.',
    todayInG2g:
      'g2g_event and g2g_event_delivery hold a real event store with a per-consumer delivery ledger, read back by seven endpoints (summary, stream, consumers, failures, catalogue, options, and a scoped replay for stuck projectors). The console has four real tabs — Stream, Consumers, Failures, Catalogue — plus honest KPI tiles: unavailable is shown as unavailable, never a fabricated zero. "Last drain pass" reads TaskRunLedger\'s own run history for events:project, the same ledger the Scheduler console shows.',
    toBuild: [],
    status: 'live',
    destination: { kind: 'own-route', href: '/platform-services/event-bus' },
    // Not a tile of its own any more: this console is the Pipeline tab of the Audit Log. The route, `access.eventBus` and every link to it are unchanged.
    listed: false,
    phase: 2,
  },

  // ── Setup & configuration ─────────────────────────────────────────────────

  {
    /*
     * The product's own getting-started guide: which setup steps and first tasks are left for the signed-in person, proved from the organisation's real records.
     * It replaces the Talent hiring tile that used to carry this name here. That screen (Talent Management > Onboarding), its sidebar row and its rights are untouched; it
     * is reached from the Talent sidebar, not from this menu.
     */
    id: 'platform.onboarding',
    slug: 'onboarding',
    name: 'Onboarding',
    section: 'setup',
    icon: 'ListChecks',
    purpose: 'See which setup steps and first tasks are left for you, and open each one.',
    whyCentral:
      'Setup and first use cut across every module. A checklist kept inside each module would be a second list that drifts from the first, so there is one list, and a module shows its own part of it.',
    todayInG2g:
      'One page at /platform-services/onboarding, and the same page with ?module= from each module’s strip. It reads /api/platform/onboarding (overview, journeys, steps, seen, people). A step is done only when the organisation’s own records prove it; a step appears only when the person’s role may open the screen it points to. The People tab is for those given the Onboarding row in Role & Permissions.',
    toBuild: [],
    status: 'live',
    destination: { kind: 'own-route', href: '/platform-services/onboarding' },
    decentralizedModules: DECENTRALIZED_MODULES,
    phase: 3,
  },
  {
    id: 'platform.add-process',
    slug: 'add-process',
    name: 'Process builder',
    section: 'setup',
    icon: 'CirclePlus',
    purpose: 'Write down how recurring work gets done, then run it so every step lands as a task for a named person.',
    whyCentral:
      'A process kept as a document cannot be given to anybody, tracked or reported on; kept as steps it can be run, and everybody can see what is done, what is waiting and what comes next.',
    todayInG2g:
      'One process model for the whole organisation, for a module and its sub-modules, or for one department; the Department tab and every module tab show the same rows. A run pins the published version it started from and gives each step to its person only when the step before it is done. The step is a task in Task Management (My Tasks and Task Calendar included): finishing the task finishes the step, and finishing the step finishes the task.',
    toBuild: [],
    status: 'live',
    destination: { kind: 'own-route', href: '/platform-services/add-process' },
    decentralizedModules: DECENTRALIZED_MODULES,
    phase: 3,
  },
  {
    id: 'platform.fields-configuration',
    slug: 'fields-configuration',
    name: 'Field settings',
    section: 'setup',
    icon: 'SlidersHorizontal',
    purpose: 'Add the fields this organisation needs to records the product ships. Sales & Marketing also keeps its picklist values, tax rates, lead rules and SLA policies here.',
    whyCentral:
      'Every tenant needs a slightly different record, and a code change per tenant is not a product.',
    todayInG2g:
      'tblcustom_fields and tblfields_data are managed through /api/platform/fields, scoped to the signed-in organisation. The record a field can be added to is checked against an allowlist in config/platform_services.php, and no DDL is run — values live in the existing key-value store rather than in a new column per field. The employee edit form\'s Personal Info tab, the leave request drawer\'s Additional Details tab, and the sales-order-from-quote and invoice-from-sales-order conversion dialogs render and save their fields for real.',
    toBuild: [],
    // Both allowlisted records — employee, leave request — have a real rendering
    // surface with real save. A third record widening the allowlist with no
    // rendering surface of its own would be the thing that reopens this.
    status: 'live',
    destination: { kind: 'own-route', href: '/platform-services/fields-configuration' },
    decentralizedModules: DECENTRALIZED_MODULES,
    phase: 3,
  },
  {
    id: 'platform.master-setup',
    slug: 'master-setup',
    name: 'Master setup',
    section: 'setup',
    icon: 'BookOpenCheck',
    purpose: 'Set how this organisation works, in plain words: leave, and then the other policies each module follows. See who a change reaches before you save it.',
    whyCentral:
      'Every organisation runs on its own rules. A rule typed into code, or into a table nobody can see, cannot be changed by the person who owns it, and cannot be checked by the people it affects.',
    todayInG2g:
      'One policy store (/api/platform/master-setup) with a version for every change, so history is never rewritten, and one resolver that says which policy applies to which person on which date. The same page opens centrally here and, with ?module=, from each module\'s own strip. Leave types, holidays and approval steps stay in their own editors and are linked from here, never copied.',
    toBuild: [],
    status: 'live',
    destination: { kind: 'own-route', href: '/platform-services/master-setup' },
    // Only the modules that have a finished area: a chip that opens an empty page is a placeholder. Add a module here when its first area is whole (reader, screen, test).
    decentralizedModules: ['hrms', 'talent', 'task', 'competency'],
    phase: 3,
  },
  {
    /*
     * THE ONE ENTRY NOT MIRRORED TO LMS K-12, ON PURPOSE.
     *
     * Every other row above answers "what does THIS product do about a concept both
     * products have" — this one is a concept only G2G has. `g2g_graph_outbox` and its 144
     * triggers live on `hp_erp`'s own 48 tables (Competency, CRM, HRMS, GTM, Agentic AI);
     * there is no LMS K-12 equivalent to keep in step with, so this stays a thirteenth
     * row rather than forcing a parity row LMS K-12 would have to leave empty.
     */
    id: 'platform.decentralized-knowledge-graph',
    slug: 'decentralized-knowledge-graph',
    name: 'Decentralized Knowledge Graph',
    section: 'setup',
    icon: 'Network',
    purpose:
      'Keep every module’s own records syncing into the shared Neo4j graph as they change, captured at the source rather than by a central writer.',
    whyCentral:
      'Each source table captures its own graph-relevant changes the moment they happen, through a trigger that belongs to that table — not through one writer that has to be taught every module’s schema before it can project it, and re-taught every time a schema changes.',
    todayInG2g:
      '`g2g_graph_outbox` is fed by 144 AFTER INSERT/UPDATE/DELETE triggers (`g2g_kg_<table>_ai/au/ad`) across 48 source tables spanning Competency, CRM, HRMS, GTM and Agentic AI. `g2g:graph-drain` claims pending rows and projects them into Neo4j through `G2gGraphProjector`, scheduled every minute via `withoutOverlapping()->onOneServer()`. `Neo4jTargetGuard` refuses to connect to the wrong Neo4j instance, since this graph and LMS K-12’s run as two separate instances on the same host.',
    toBuild: [
      'A console screen for this service, so outbox backlog, dead-lettered rows and per-module sync health are visible without a direct database connection',
    ],
    status: 'in-progress',
    destination: { kind: 'own-route', href: '/platform-services/decentralized-knowledge-graph' },
    decentralizedModules: DECENTRALIZED_MODULES,
    phase: 3,
  },
  {
    id: 'platform.mobile-app-rights',
    slug: 'mobile-app-rights',
    name: 'Mobile app rights',
    section: 'setup',
    icon: 'Smartphone',
    purpose: 'Decide which screens a role can reach from the mobile app.',
    whyCentral:
      'Mobile access is a property of a screen-and-role pair, which is what the permissions matrix already is. A separate store would be a second answer to one question.',
    todayInG2g:
      'The Mobile column in Role & Permissions writes tblgroupwise_rights_g2g.is_mobile through the same endpoint as every other right. The legacy mobile_app_menu_rights web routes are session-guarded and unreachable from this frontend.',
    toBuild: [],
    status: 'live',
    destination: { kind: 'existing-screen', accessLink: ROLE_PERMISSIONS },
    phase: 1,
  },
  {
    id: 'platform.administration',
    slug: 'platform-administration',
    name: 'Platform administration',
    section: 'setup',
    icon: 'LayoutDashboard',
    purpose: 'One view of every platform service and AI capability, and what state each is in.',
    whyCentral:
      'It describes the platform rather than any one module, so it has no module to live under.',
    todayInG2g: 'This console.',
    toBuild: [],
    status: 'live',
    destination: { kind: 'existing-route', href: '/platform-services' },
    phase: 1,
  },
  {
    /*
     * What changed in each version of the product, for everybody, and the place where platform owners write it. Reading needs no right of its own: the server leaves out every change and
     * doc that belongs to a module the person cannot open, so there is nothing to gate here. It is not a tile of any module's strip: it is about the whole product.
     */
    id: 'platform.releases',
    slug: 'releases',
    name: 'Releases',
    section: 'setup',
    icon: 'ScrollText',
    purpose: 'See what changed in each version of the product, which modules it touches, and read the docs of that version.',
    whyCentral:
      'A product that changes every week needs one place that says what changed and what to do about it. Notes kept inside each module would be written, found and kept up to date in a different way in every one.',
    todayInG2g:
      'One page. The current version comes first, then earlier and upcoming ones. Each version lists its changes by type (new features, improvements, fixes, security, deprecated, removed) with the module each belongs to, says when an administrator has to do something, and has docs of its own. A person sees only the changes and docs of modules they can open. Search finds a change or a doc in any version. Platform owners write releases and their docs in an editor, schedule or publish them, and can withdraw one with a reason.',
    toBuild: [],
    status: 'live',
    destination: { kind: 'own-route', href: '/platform-services/releases' },
    phase: 3,
  },
  {
    id: 'platform.whats-coming',
    slug: 'whats-coming',
    name: "What's coming",
    section: 'setup',
    icon: 'Map',
    purpose: 'What is not built yet, across the platform services and the AI capabilities.',
    whyCentral:
      'A roadmap maintained beside the placeholders drifts from them. This one is derived from the same records the placeholders render.',
    todayInG2g: 'Derived from the services and capabilities whose status is not live.',
    toBuild: [],
    status: 'live',
    /*
     * The href is the slug's own page, not a separate `/roadmap` route.
     *
     * An earlier draft pointed this at `/platform-services/roadmap` while the console
     * index linked every row to `/platform-services/<slug>` — so What's Coming had two
     * working URLs showing two different screens, and which one you got depended on
     * where you clicked. One address per screen.
     */
    destination: { kind: 'own-route', href: '/platform-services/whats-coming' },
    phase: 1,
  },
]
