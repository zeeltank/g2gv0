# Claims: family `reports` (Insight and Reports)

Checked 28 Nov 2026. Source repos: g2gv0 (front end) and hp_erp (backend), read-only. Database checks: SELECT only on the **dev database, host 202.47.117.220, database `hp_erp`**, tenant (`sub_institute_id`) 6, `deleted_at IS NULL` wherever the table has that column, today = 28 Nov 2026. The production database was not reachable. The helper was a read-only PHP PDO script (scratchpad `q\q.php`) that refuses anything but SELECT/SHOW; credentials were parsed from `hp_erp/.env` and never printed. Nothing was sent, written or started.

One extra read-only run: the 23 Intelligence checks were executed against the dev database for the tenant-6 Admin (user 28) and for an Employee (user 29), by booting the backend in a script with logging switched off and the session set to READ ONLY (scratchpad `q\run_intel.php`). Only counts and finding titles were printed. This is what "verified" means for the Intelligence numbers.

Tags: **verified** = I ran the query or the code and saw the result; **read in source** = path:line read in code, not run in a browser; **framing** = a problem or "could" line that describes the customer's situation and makes no product claim (the product half is in the feature rows of the same sheet). Nothing is tagged inferred: every inferred line was rewritten or dropped.

Abbreviations: FE = `g2gv0/components/domain/agentic/`, BE = `hp_erp/app/Http/Controllers/Api/Agentic/`, DASH = `hp_erp/app/Services/Dashboard/`, INTEL = `hp_erp/app/Domain/Intelligence/`, FEI = `g2gv0/components/domain/intelligence/`, LIB = `g2gv0/lib/intelligence-center/`, REP = `g2gv0/components/domain/reports/`, REPBE = `hp_erp/app/Http/Controllers/Api/Reports/`, API = `hp_erp/routes/api.php`.

## Database checks run (dev, host 202.47.117.220, db hp_erp, tenant 6)

| What | Result |
|---|---|
| `tblmenumaster_g2g` agentic rows | 186 Agentic AI (status 1), 188 Agent Dashboard, 189 Create Agent, 190 Run Log, 191 Analytics, 192 Multi-Agent, 193 Reflection, 194 Agentic Library, 473 Agent Workspace (all status 1), 486 Agent Run History (status 1, a Sales and Marketing row). Main Dashboard is row 300 (`/dashboard`, status 1). Matches the live menu file. |
| `tblgroupwise_rights_g2g` can_view=1, tenant 6 | Rows 186, 188-194, 473: profile 16 Admin (rows 188-194 and 473 with add, edit, delete = 1), profile 17 Employee and 18 HR (view only). Row 300: profiles 16, 17, 18. None of the other six profiles (46-51) holds any of these rows. |
| `tbluserprofilemaster` tenant 6 | 16 Admin = administrator, 17 Employee = employee, 18 HR = hr_manager, 46 reporting_manager, 47 department_head, 48 hr_executive, 49 executive, 50 auditor, 51 recruiter (role_key is set on dev for tenant 6). Active users: Admin 2, Employee 9, HR 0, all others 0. |
| `agentic_agents` (deleted_at null) | Shared catalogue (sub_institute_id NULL, origin platform): 18, all deployed: ids 14-26 (13 general agents: task management, skill generator, job role generator, sanity check, course generator, PAL, marketing strategy, smart recruitment, content automation, newsletter, SEO, social media automation, website analyzer) and ids 60-64 (5 Sales and Marketing agents, module `GTM & Revenue`, no description). All 18 have `execution_mode` none and no `endpoint_url`. Tenant 6 own agents: **0**. Tenant 3: 16 own agents (14 deployed, 1 draft, 1 paused); 6 more soft-deleted on 1 Aug 2026, named ZZ (probe agents). |
| `agentic_agent_runs`, tenant 6 | **11 rows**, 0 deleted: 6 error and 5 success, 0 running, 10 to 12 Oct 2026, all `created_by` 28. By agent: Prospecting Agent (60) 8, RevOps Agent (63) 1, Deal Coach (62) 2. Tokens: 4,413 + 4,483 + 507 + 778 + 1,446 = 11,627; cost NULL on every row; trigger manual on every row. Errors: no research signals to brief from (ids 444, 714), "Choose one of your accounts" (445, 447), AI provider quota or rate limit (446, 448). Successes: 715, 716 (Prospecting), 717 (RevOps), 718, 719 (Deal Coach). Tenant 3: 215 runs (187 success, 26 error, 2 running) from 3 Jul to 28 Sep 2026. |
| `agentic_run_tasks` (trace steps) | Tenant 6: 0 rows. Tenant 3: 806 rows. |
| `agentic_agent_configs`, `agentic_tool_invocations`, `agentic_workflows`, `agentic_workflow_runs`, `agentic_reflection_runs`, `agentic_optimizations`, `agentic_messages` | Tenant 6: 0 rows in every table. Tenant 3: configs 0, tool invocations 24, workflows 1, reflection analyses 1, suggestions 5 (open), messages 2. |
| `agentic_agent_runs` tenant 3 by agent | 187 successes sit on agents with `execution_mode` none, so they were reported in from outside (the catalogue was previously served by external services). Four probe agents in http mode (ids 29, 30, 31, 32, deleted 1 Aug 2026) each have 1 successful run. |
| HR dashboard sources, tenant 6 | Active employees (`status`=1, `terminated_date` null) 11; departments 7; attendance rows today 0, last 7 days 0, latest day 2026-11-18, last 6 months 256 (June to Nov 238: 73, 20, 4, 10, 117, 14); leave: 1 pending, 2 with no status; competency approvals 2 pending; performance reviews pending 0; certification requirements 0, certifications 0; tasks (year 2025): 1,635 rows, overdue 666, on hold 4; course enrolments 6 (3 completed, 3 in-progress); courses 6, all active; job postings active 7, applications 23, onboarding journeys 0; upcoming holidays 0, interviews 0, calendar events 0, announcements 0; weekday pattern rows 7. |
| Intelligence run for the Admin (user 28, role administrator, scope organization) | 23 checks run; states: ok 9, insufficient_data 14, not_applicable 0, data_unavailable 0, access_restricted 0, error 0; **11 findings**: high 5 (16 CRM opportunities stale or past closing date; attendance records with no punch-out; attendance recorded for only part of the group; 580 open tasks past due, assigned to 10 people, longest 311 days; no scheduled task has started recently: last start 2026-09-24, 2 runs ever recorded), attention 3 (65.4 percent of research runs found no qualified signal; applications waiting for review; 4 tasks on hold), info 3 (96.2 percent of signals not reviewed; people with no reporting manager; where applications are right now). Confidence label: rule_based on 7, measured on 4, ai_estimate on 0. `meta.provisional` true. |
| Intelligence run for an Employee (user 29, scope self) | 2 findings (a task one and a sales deal-health one, because the Employee profile holds that screen's view right); 13 checks access_restricted ("Your role does not have access to this check"); the other 10 answered (2 with findings, 8 with no finding: not applicable, not enough data or nothing to report). |
| `reports`, tenant 6 | 32 rows: 22 in scope crm, 10 in scope task_management; all `owner_id` 28; `sharingtype` Public except 1 Private task report; 8 have `last_run_at` (latest 2026-11-17 13:03). `report_folders` 14 (3 task, 11 sales). `report_shares` 0 rows in the whole table. `report_schedules` 0 rows in the whole table. |
| `g2g_platform_task_runs` | 2 rows ever: `events:project` and `events:react`, both 2026-09-24 11:30, host LAPTOP-M6T4LHH9. No row for `reports.send_scheduled` or any other task. |
| `school_setup.outbound_email_enabled` | tenant 6 = 1, tenant 3 = 0. `.env` has `MAIL_MAILER=smtp` and no `G2G_NOTIFY_EMAIL` master flag (only `G2G_NOTIFY_EMAIL_TENANTS`). |
| `sms_api_details` tenant 6 | 1 row (count only). `g2g_integration_credentials` for tenants 3 and 6: no rows (no stored SMS or chat account). |

## Family sheet

| Sheet | Field | Sentence | Evidence | Tag |
|---|---|---|---|---|
| family | summary | See what is happening across the organisation on one dashboard, read rule-based findings with their evidence, build and share reports, and keep a log of agent runs. | Dashboard `g2gv0/components/domain/main-dashboard/hr/hr-dashboard.tsx:301-661`; findings with evidence `FEI/insight-detail-view.tsx:86-121`; reports `REP/reports-shell.tsx:1-60`, `REP/report-share-dialog.tsx:10-32`; run log `FE/ag-run-log.tsx:134-140` | read in source |
| family | problem | Leaders ask for the same numbers in meetings and chats, reports are rebuilt by hand each time, and nobody can see which problems need attention first. | Customer problem statement, no product claim. The product answers are the rows below | framing |
| family | benefit | Seeing today's position, the findings behind it and a shareable report could become easier, with findings showing the records they rest on. | "could become" wording. Findings carry an evidence list and a coverage note: `FEI/insight-detail-view.tsx:101-119`; report sharing `REPBE/ReportShareController.php:55-67` | read in source |
| family | technology 1 | Rule-based insights with shown evidence | No model call in detection: `INTEL/InsightDetector.php:17`; evidence block on each finding `FEI/insight-detail-view.tsx:101-103`; confidence rule_based or measured on all 11 dev findings (Intelligence run above) | verified |
| family | technology 2 | Role-based home screens | HR and admin dashboard guard `API:3574`; personal dashboard `API:3595`; switch `main-dashboard.tsx:35-76` | read in source |
| family | technology 3 | Reports and exports | CSV export `REPBE/ReportController.php:395-423`; types tabular, summary, pivot, chart `REP/builder/report-builder-wizard.tsx:347` | read in source |
| family | technology 4 | Agent run records and traces | Run record and trace rows `BE/RunController.php:49-68, 151-191, 267-287` | read in source |
| family | workflow | Open dashboard / Read findings / Build report / Share or export / Review agent runs | The five screens of the family: Main Dashboard, Intelligence, Report Builder, Run Log (see the item rows) | read in source |
| family | ai 1 | Agents here are records; any AI work happens in a service you connect. | A run opens a record; only with a service address does the platform call out: `BE/RunController.php:289-305, 316-468`; the screen says so `FE/agent-launch-panel.tsx:136-139`; the 13 general catalogue agents have no address (agents table above) | verified |
| family | ai 2 | That service's answer is saved as the run result; no one approves it. | Response saved as output with status success and no approval step: `BE/RunController.php:405-447`; no approval route exists under `/api/agentic` (`API:3199-3256`) | read in source |
| family | ai 3 | Sales and Marketing agents run in the product and are logged here. | `hp_erp/app/Domain/Gtm/Agents/GtmAgentService.php:60-125` writes into `agentic_agent_runs`; 11 such rows on dev tenant 6 (runs table above). One line only: these agents belong to the sales sheet | verified |
| family | ai 4 | The dashboard, Intelligence, Reflection and reports use rules, not AI. | Dashboard counts `DASH/HrDashboardService.php:88-133`; Intelligence `INTEL/InsightDetector.php:17`, `config/intelligence.php:11-13`; Reflection keyword rules `BE/ReflectionController.php:30-38`; report engine `hp_erp/app/Domain/Reports/ReportQueryExecutionService.php` (SQL only, no model) | read in source |

## roles_matrix

| Sentence | Evidence | Tag |
|---|---|---|
| The nine role keys are employee, reporting_manager, department_head, hr_executive, hr_manager, administrator, executive, auditor, recruiter. | `hp_erp/app/Support/RoleKey.php:30-40` | read in source |
| On dev tenant 6 the Admin, Employee and HR profiles hold the Main Dashboard row and the Agentic AI rows (Admin add/edit/delete, Employee and HR view only); the other six profiles hold none. | Rights query above | verified |
| Main Dashboard: HR dashboard routes guarded by `profile:admin,hr` (administrator, hr_manager, hr_executive); personal dashboard routes carry only the token and take no subject. | `API:3574-3579, 3595-3599`; alias map `hp_erp/app/Support/RoleKey.php:50-58` | read in source |
| Intelligence scope by role, per-check gates, GET only. | `INTEL/Access/IntelligenceCaller.php:26-39`; `INTEL/Detectors/Hr/AttendanceHealthDetector.php:48-51`, `RecruitmentFunnelDetector.php:49-53`, `AbstractHrDetector.php:24`; routes `hp_erp/routes/intelligence.php:21-26` | read in source |
| Report engine: no role gate; visibility public, owned or shared; edit owner or shared-with-edit; delete, shares, schedules owner only; export and sends need view. | `REPBE/ReportController.php:35-86, 157, 200, 395-423`; `ReportScheduleController.php:195-203`; `ReportEmailController.php:127-141` | read in source |
| Agentic AI: no role or menu-right check on any `/api/agentic` route; shared agents read-only. | `API:3199-3256`; `BE/Concerns/ResolvesAgenticContext.php:27-39`; `BE/AgentController.php:94-123` | read in source |

## Item: reports-main-dashboard (Main Dashboard)

| Sheet | Field | Sentence | Evidence | Tag |
|---|---|---|---|---|
| reports-main-dashboard | menu | Main Dashboard | Live menu file, module "Main Dashboard", href `/dashboard`, no sub-modules; menu row 300 on dev | verified |
| reports-main-dashboard | summary | One home screen of headline counts, items needing action, six-month attendance, hiring and learning figures, and rule-based findings from the organisation's records. | Tiles `DASH/HrDashboardService.php:105-112`; Action Center `:477-557`; six months `DASH/WorkforceTrendService.php:52-120`; funnel `:263-287`, learning `:222-242`; Intelligence widget `hr-dashboard.tsx:443-447` | read in source |
| reports-main-dashboard | problem | Leaders open several modules to learn how many people are in, what is overdue and what waits for approval. | Customer problem statement, no product claim | framing |
| reports-main-dashboard | feature 1 | Headline tiles for people, attendance, approvals, tasks and compliance | Six tiles: Total Employees, Attendance Today, Pending Approvals, Overdue Tasks, Compliance Rate, Blocked Tasks: `DASH/HrDashboardService.php:105-112`; drawn `hr-dashboard.tsx:360-385`. Dev values: 11, dash, 3, 666, dash, 4 | verified |
| reports-main-dashboard | feature 2 | Action Center rows open the module that needs attention | Rows carry a menu key resolved to the live menu: `DASH/HrDashboardService.php:477-557`; click handler `hr-dashboard.tsx:392-411`; a row with no resolved screen stays unclickable (`:395-400`) | read in source |
| reports-main-dashboard | feature 3 | Six-month present, absent and leave chart with attendance rate | Series of present, leave, absent and attendance per month: `DASH/WorkforceTrendService.php:52-120`; chart `hr-dashboard.tsx:418-441`; absent is derived (WorkforceTrendService.php:7-45). Dev has rows in all six months (238) | verified |
| reports-main-dashboard | feature 4 | Hiring funnel, learning progress and upcoming events | Funnel `DASH/HrDashboardService.php:263-287`; three learning rings `:222-242`; events from holidays, interviews, calendar events and announcements `:328-398`; drawn `hr-dashboard.tsx:450-533`. Dev: funnel and rings have data, events are empty | verified |
| reports-main-dashboard | feature 5 | Intelligence panel lists rule-based findings with their evidence | `hr-dashboard.tsx:443-447` (surface hr_dashboard); findings and evidence come from `/api/intelligence/insights` (see Intelligence rows) | read in source |
| reports-main-dashboard | technology 1 | Rule-based insights with shown evidence | Same panel as feature 5 | read in source |
| reports-main-dashboard | technology 2 | Role-based home screens | `main-dashboard.tsx:35-76`; `API:3574, 3595` | read in source |
| reports-main-dashboard | benefit | Leaders could see today's position and what needs attention in one place, which could make daily check-ins easier. | "could" wording; features 1 and 2 | framing |
| reports-main-dashboard | workflow | Open dashboard / Read tiles / Open Action Center / Check findings | `hr-dashboard.tsx:360-447` | read in source |

## Item: reports-intelligence (Intelligence)

| Sheet | Field | Sentence | Evidence | Tag |
|---|---|---|---|---|
| reports-intelligence | menu | Intelligence | Not a sidebar row: link in the platform services bar `g2gv0/components/shell/platform-services-subheader.tsx:193-221`; nav `LIB/nav.ts:1-7`; route `g2gv0/app/intelligence/page.tsx` | read in source |
| reports-intelligence | summary | Rule-based findings across people, hiring, learning, tasks, sales and platform checks, each with its evidence, data coverage and a link to act. | 23 checks: `INTEL/DetectorRegistry.php:48-76`; finding fields evidence, coverage, deep_link (Intelligence run: JSON of the task and scheduler findings) ; detail view `FEI/insight-detail-view.tsx:86-138` | verified |
| reports-intelligence | problem | Problems such as overdue work, missing records or waiting approvals are noticed late because nobody reads every screen. | Customer problem statement, no product claim | framing |
| reports-intelligence | feature 1 | Seven management domains, each with areas and open findings | `LIB/domains.ts:1-3, 14-23` (people and workforce, talent acquisition and onboarding, capability learning and certification, work execution, sales CRM and revenue, market signals, platform AI and governance: `:325-405`); domain page `FEI/domain-view.tsx:48-167` | read in source |
| reports-intelligence | feature 2 | Each finding shows what happened, why it matters, what next | Blocks What is happening, What it means, Why it matters, What to do next: `FEI/insight-detail-view.tsx:86-99`; fields what_happened, why_it_matters, suggested_action in the API (Intelligence run) | verified |
| reports-intelligence | feature 3 | Evidence and a note on how much data supports it | Evidence block `FEI/insight-detail-view.tsx:101-103`; "How reliable is this" with coverage headline `:105-119`; evidence and coverage objects in every dev finding (Intelligence run) | verified |
| reports-intelligence | feature 4 | What each person sees depends on their role and rights | Scope by role `INTEL/Access/IntelligenceCaller.php:26-39`; per-check gates `INTEL/Detectors/Hr/*`; verified: Admin sees 11 findings, Employee 2, with 13 checks access_restricted | verified |
| reports-intelligence | feature 5 | Coverage list shows what is checked and what is not | `LIB/coverage-registry.ts:1-15, 262-267` (states partial, not assessed, excluded); rendered `FEI/coverage-by-functionality.tsx`, mounted in `FEI/module-view.tsx:122` | read in source |
| reports-intelligence | technology 1 | Rule-based insights | `INTEL/InsightDetector.php:17`; confidence label counts on dev (7 rule_based, 4 measured, 0 ai_estimate) | verified |
| reports-intelligence | technology 2 | Evidence and coverage shown with findings | Same as features 3 | verified |
| reports-intelligence | technology 3 | Role-based access | Same as feature 4 | verified |
| reports-intelligence | benefit | Teams could notice overdue work, missing records and waiting approvals sooner, which could make weekly reviews easier. | "could" wording; the overdue, missing punch-out and review findings in the Intelligence run | framing |
| reports-intelligence | workflow | Open Intelligence / Pick a domain / Open a finding / Read evidence / Go to module | Home, domain, area and finding pages: `FEI/home-view.tsx:55-151`, `FEI/domain-view.tsx`, `FEI/area-view.tsx`, `FEI/insight-detail-view.tsx:121-140` | read in source |

## Item: reports-builder (Report Builder)

| Sheet | Field | Sentence | Evidence | Tag |
|---|---|---|---|---|
| reports-builder | menu | Task Management > Reports & Analysis | Live menu file, Task Management sub-module "Reports & Analysis" (`/module/task-management/reports-and-analysis`); same engine under Sales > Reports `g2gv0/components/domain/crm/crm-reports-shell.tsx:21-62` | verified |
| reports-builder | summary | Build table, summary, pivot or chart reports from tasks, events, projects and sales records, keep them in folders, share them and export to CSV. | Scopes `g2gv0/services/reports/index.ts:12` (task_management, crm); module keys task_management.tasks, .events, .projects and crm.* in `hp_erp/app/Domain/Reports/*/*Modules.php`; folders `REP/reports-shell.tsx:1-60`; share `REP/report-share-dialog.tsx`; CSV `REPBE/ReportController.php:395-423` | read in source |
| reports-builder | problem | Each report request becomes a hand-made spreadsheet, and the same numbers are rebuilt every time someone asks. | Customer problem statement, no product claim | framing |
| reports-builder | feature 1 | Pick a module, fields, filters and a date range | Wizard module, columns, filters, date field with preset or range: `REP/builder/report-builder-wizard.tsx:1-10, 111-114, 225-227` | read in source |
| reports-builder | feature 2 | Table, summary, pivot and chart report types | `REP/builder/report-builder-wizard.tsx:347`; chart kinds pie, bar, line `:116, 534-543` | read in source |
| reports-builder | feature 3 | Starter reports in ready-made folders | `hp_erp/app/Domain/Reports/SystemReportSeeds.php:8-60`, `SystemReportFolders.php`; dev tenant 6 has 14 system folders and 32 starter reports | verified |
| reports-builder | feature 4 | Keep reports private, public or shared with colleagues | Private or Public selector `REP/builder/report-builder-wizard.tsx:574-576`; per-person shares with can_edit `REPBE/ReportShareController.php:55-67`; list rule `REPBE/ReportController.php:35-86` | read in source |
| reports-builder | feature 5 | Export to CSV; email a copy where email is enabled | CSV `REPBE/ReportController.php:395-423`; email only if `MailGate::allowedForTenant` and a delivering driver: `hp_erp/app/Domain/Reports/ReportAdHocMailer.php:24-60`; flag 1 for tenant 6 on dev. Nothing was sent | read in source |
| reports-builder | technology 1 | Reports and exports | CSV exporter `hp_erp/app/Domain/Reports/ReportCsvExporter.php` | read in source |
| reports-builder | technology 2 | Owner and sharing controls | Owner-only delete, shares and schedules; edit by owner or sharee: `REPBE/ReportController.php:157, 200`, `ReportShareController.php` | read in source |
| reports-builder | benefit | Managers could pull the numbers they need without a hand-made spreadsheet, and share the same report with colleagues. | "could" wording; features 1 to 4 | framing |
| reports-builder | workflow | Choose module / Pick fields / Run report / Share or export | Wizard then report page with Share, Schedule, Export CSV: `REP/report-view-page.tsx:346-358` | read in source |

## Item: reports-agentic-library (Agentic Library)

| Sheet | Field | Sentence | Evidence | Tag |
|---|---|---|---|---|
| reports-agentic-library | menu | Agentic AI > Agentic Library | Live menu file, module "Agentic AI", sub-module "Agentic Library" (`/module/agentic-ai/agentic-library`); module hidden from the sidebar but opened from the header AI and Intelligence panel: `hooks/use-sidebar-navigation.ts:99-109`, `g2gv0/components/shell/gtg-platform-services-launcher.tsx:62-74` | verified |
| reports-agentic-library | summary | A catalogue of the agents set up for the organisation: purpose, tools, steps and status, with editable copies and a deploy switch. | Registry list `BE/AgentController.php:262-314`, present fields `:126-181`; library `FE/ag-agent-library.tsx:96-103, 256-305`; detail `FE/agent-detail.tsx:54-58, 185-240` | read in source |
| reports-agentic-library | problem | People cannot tell which agents exist, what each is for, which tools it may use and whether it is switched on. | Customer problem statement, no product claim | framing |
| reports-agentic-library | feature 1 | Search and filter agents by status, module and tool | Filters search, status, origin, module, tool, sort: `BE/AgentController.php:272-299`; `FE/ag-agent-library.tsx:107-138, 307-330` | read in source |
| reports-agentic-library | feature 2 | See each agent's purpose, tools, steps and recent runs | Tabs Overview, Configuration, Tools, Runs `FE/agent-detail.tsx:54-58`; fields function_text, workflow, outputs, tools, `recent_runs` `BE/AgentController.php:126-181, 331-340` | read in source |
| reports-agentic-library | feature 3 | Duplicate a shared agent into your own editable copy | `BE/AgentController.php:498-553` (clone as draft); shared agents refuse edits with that advice `:112-123`; button `FE/agent-detail.tsx:215-220` | read in source |
| reports-agentic-library | feature 4 | Deploy, pause, archive or delete your own agents | Status route `BE/AgentController.php:462-496`; delete `:555`; menu `FE/agent-detail.tsx:185-240` | read in source |
| reports-agentic-library | feature 5 | Catalogue agents carry a link to a related screen | `cta_label` and `cta_link` on the 13 general agents (dev query: e.g. Go to Task Assignment, Open Competency Library, Create AI Course); `FE/ag-agent-library.tsx:185-218` | verified |
| reports-agentic-library | technology 1 | Shared catalogue plus your own agents | `BE/AgentController.php:87-105`; dev: 18 shared, 0 own for tenant 6 | verified |
| reports-agentic-library | technology 2 | Role-based access to screens | Menu rights rows for Agentic AI on tenant 6 (rights query above); the API itself has no right check (see owner_to_confirm) | verified |
| reports-agentic-library | benefit | Teams could keep one list of the agents in use and which are switched on, which could make oversight easier. | "could" wording; features 1, 2 and 4 | framing |
| reports-agentic-library | workflow | Browse catalogue / Open an agent / Duplicate or edit / Deploy | `FE/ag-agent-library.tsx`, `FE/agent-detail.tsx:185-240` | read in source |

## Item: reports-create-agent (Create Agent)

| Sheet | Field | Sentence | Evidence | Tag |
|---|---|---|---|---|
| reports-create-agent | menu | Agentic AI > Create Agent | Live menu file; `hooks/content-map-m7.ts:42-43` | verified |
| reports-create-agent | summary | A four-step form that saves an agent definition: name, model name, instructions, allowed tools and an optional address of your own service to call. | Steps `FE/ag-create-agent.tsx:59-64`; fields saved `BE/AgentController.php:354-401`; address fields `:74-77`; the model is stored as text and sent in the payload only `BE/RunController.php:344-355` | read in source |
| reports-create-agent | problem | Agent set-ups live in chat messages and documents, so nobody can see which instructions and tools each agent was given. | Customer problem statement, no product claim | framing |
| reports-create-agent | feature 1 | Four steps: details, model settings, instructions, tools | `FE/ag-create-agent.tsx:59-64` (Basic Info, Model and Execution, System Prompt, Tools) | read in source |
| reports-create-agent | feature 2 | Choose which of seven tools the agent may use | Seven ids in `BE/AgentController.php:36-44`; unknown tool refused `:372-377` | read in source |
| reports-create-agent | feature 3 | Save as a draft or save and deploy | Buttons `FE/ag-create-agent.tsx:254-266, 683-686`; deploy needs instructions `BE/AgentController.php:480-482` | read in source |
| reports-create-agent | feature 4 | Optionally connect your own service address to run it | Execution mode and endpoint fields `FE/ag-create-agent.tsx:488-545`; dispatch `BE/RunController.php:289-303, 316-468` | read in source |
| reports-create-agent | feature 5 | Edit your own agents with the same form | `?edit=` route `FE/ag-agent-library.tsx:220-223`; update `BE/AgentController.php:403-460` | read in source |
| reports-create-agent | technology 1 | Agent definitions saved per organisation | `BE/AgentController.php:87-105, 354-401` (`sub_institute_id` on every own row) | read in source |
| reports-create-agent | technology 2 | Service address checked before saving and before each call | `hp_erp/app/Support/OutboundUrlGuard.php:13-18`; `BE/AgentController.php:637`; `BE/RunController.php:379-391` | read in source |
| reports-create-agent | benefit | Teams could set up an agent once, with its instructions and tools in one place, which could make reuse and review easier. | "could" wording; features 1 and 2 | framing |
| reports-create-agent | workflow | Basic details / Model settings / Write instructions / Choose tools / Save draft | `FE/ag-create-agent.tsx:59-64, 683` | read in source |

## Item: reports-run-log (Run Log)

| Sheet | Field | Sentence | Evidence | Tag |
|---|---|---|---|---|
| reports-run-log | menu | Agentic AI > Run Log | Live menu file; `hooks/content-map-m7.ts:17, 44` | verified |
| reports-run-log | summary | A log of every recorded agent run with its input, result, error and duration, a step trace where recorded, plus filters and cancel. | `BE/RunController.php:49-68, 88-129, 151-191`; screen `FE/ag-run-log.tsx:134-140, 190-260` | read in source |
| reports-run-log | problem | When an agent does something unexpected, nobody can see what it was asked, what it returned or where it failed. | Customer problem statement, no product claim | framing |
| reports-run-log | feature 1 | Filter runs by agent, status, date range and text | `BE/RunController.php:98-116`; `FE/ag-run-log.tsx:60-100` | read in source |
| reports-run-log | feature 2 | Open a run to see its input, result and error | `BE/RunController.php:131-149` (input, output, error_message); `FE/ag-run-log.tsx` expanded row | read in source |
| reports-run-log | feature 3 | Step-by-step trace for runs that record steps | `BE/RunController.php:151-191`; steps written at `:279-287, 321-334` and by tool records `BE/ToolController.php:287-309`; 806 trace rows exist for tenant 3 and 0 for tenant 6 (so the trace is empty on tenant 6) | verified |
| reports-run-log | feature 4 | Cancel a run that is still running | `BE/RunController.php:697-726` (only pending or running); button `FE/ag-run-log.tsx:250-254` | read in source |
| reports-run-log | feature 5 | Delete a run from the log | `BE/RunController.php:728-744` (soft delete) | read in source |
| reports-run-log | technology 1 | Run records with step traces | As feature 3 | read in source |
| reports-run-log | technology 2 | Role-based access to screens | Rights rows (above) | verified |
| reports-run-log | benefit | Teams could review what each agent was asked and returned, which could make checking and fixing failed runs easier. | "could" wording; features 1 to 3 | framing |
| reports-run-log | workflow | Open log / Filter runs / Open a run / Read trace | `FE/ag-run-log.tsx` | read in source |

## Item: reports-agent-dashboard (Agent Dashboard)

| Sheet | Field | Sentence | Evidence | Tag |
|---|---|---|---|---|
| reports-agent-dashboard | menu | Agentic AI > Agent Dashboard | Live menu file; `hooks/content-map-m7.ts:14, 41` | verified |
| reports-agent-dashboard | summary | Totals of recorded agent runs, outcomes, tokens and duration, a daily activity chart and the latest runs, for the organisation. | `BE/AnalyticsController.php:84-164`; `FE/ag-agent-dashboard.tsx:87-220` | read in source |
| reports-agent-dashboard | problem | Nobody can say how often agents run, how many runs end in an error or how much work they consume. | Customer problem statement, no product claim | framing |
| reports-agent-dashboard | feature 1 | Tiles for agents, runs, success rate and token use | Tiles Agents, Total Runs, Success Rate, Spend and a Token Use card: `FE/ag-agent-dashboard.tsx:87-175`; numbers `BE/AnalyticsController.php:93-160`. The Spend tile is not claimed | read in source |
| reports-agent-dashboard | feature 2 | Daily bars of runs, with failures marked | `FE/ag-agent-dashboard.tsx:226-257` (failure share drawn inside each bar) | read in source |
| reports-agent-dashboard | feature 3 | Choose a seven, fourteen or thirty day window | `FE/ag-agent-dashboard.tsx:31-35, 71` | read in source |
| reports-agent-dashboard | feature 4 | Recent runs list with status, duration and tokens | `BE/AnalyticsController.php:118-131`; `FE/ag-agent-dashboard.tsx:177-219` | read in source |
| reports-agent-dashboard | feature 5 | Tiles open the library, run log or analytics | `FE/ag-agent-dashboard.tsx:94, 104, 118` | read in source |
| reports-agent-dashboard | technology 1 | Counts from recorded runs | `BE/AnalyticsController.php:16-18, 98-109` | read in source |
| reports-agent-dashboard | technology 2 | Role-based access to screens | Rights rows (above) | verified |
| reports-agent-dashboard | benefit | Teams could see agent activity and failures at a glance, which could make deciding what to fix easier. | "could" wording; features 1 and 2 | framing |
| reports-agent-dashboard | workflow | Open dashboard / Pick window / Read tiles / Open run log | `FE/ag-agent-dashboard.tsx:44-130` | read in source |

## Item: reports-analytics (Analytics)

| Sheet | Field | Sentence | Evidence | Tag |
|---|---|---|---|---|
| reports-analytics | menu | Agentic AI > Analytics | Live menu file; `hooks/content-map-m7.ts:18, 45` | verified |
| reports-analytics | summary | Trends of recorded agent runs over seven to ninety days: daily trend, run outcomes, recorded tool calls and a per-agent table. | `BE/AnalyticsController.php:166-240`; panels Daily Trend, Run Outcomes, Tool Usage, Agent Performance `FE/ag-analytics.tsx:193, 244, 282, 315`; windows `:27-30` | read in source |
| reports-analytics | problem | Without a view over time, nobody can see which agents are used most or which fail more often. | Customer problem statement, no product claim | framing |
| reports-analytics | feature 1 | Windows of seven, fourteen, thirty or ninety days | `FE/ag-analytics.tsx:27-30`; `BE/AnalyticsController.php:25-28` | read in source |
| reports-analytics | feature 2 | Filter every chart to one agent | Agent picker `FE/ag-analytics.tsx:68-72`; `agent_id` in every query `BE/AnalyticsController.php:174, 181, 215, 225` | read in source |
| reports-analytics | feature 3 | Daily trend of runs and outcomes | `BE/AnalyticsController.php:38-82` (one row per day including empty days) | read in source |
| reports-analytics | feature 4 | Per-agent table of runs, failures and tokens | `BE/AnalyticsController.php:177-210` | read in source |
| reports-analytics | technology 1 | Counts from recorded runs | `BE/AnalyticsController.php:16-18` | read in source |
| reports-analytics | technology 2 | Role-based access to screens | Rights rows (above) | verified |
| reports-analytics | benefit | Teams could compare agents over time and spot those that fail often, which could make tuning easier. | "could" wording; features 3 and 4 | framing |
| reports-analytics | workflow | Open analytics / Pick window / Pick agent / Read table | `FE/ag-analytics.tsx:60-135` | read in source |

## Item: reports-reflection (Reflection)

| Sheet | Field | Sentence | Evidence | Tag |
|---|---|---|---|---|
| reports-reflection | menu | Agentic AI > Reflection | Live menu file; `hooks/content-map-m7.ts:20, 47` | verified |
| reports-reflection | summary | Groups failed agent runs into error types by fixed keyword rules, compares each period with the one before and lists suggested fixes to review. | Keyword table `BE/ReflectionController.php:30-38`; grouping `:54-117`; comparison `:119-170`; suggestions `:208-228, 256-334` | read in source |
| reports-reflection | problem | Repeated agent failures are noticed one at a time, so the common cause behind them is easy to miss. | Customer problem statement, no product claim | framing |
| reports-reflection | feature 1 | Failed runs grouped into error types with examples | `BE/ReflectionController.php:54-117` (up to 3 example messages per group) | read in source |
| reports-reflection | feature 2 | Success rate, duration and failures against the prior period | Metrics Success rate, Avg duration, Total cost, Failures with direction against the previous window: `BE/ReflectionController.php:119-170` (cost not claimed) | read in source |
| reports-reflection | feature 3 | Run New Analysis turns each error type into a suggestion | `BE/ReflectionController.php:249-334`; button `g2gv0/components/domain/agentic/ag-reflection.tsx:86-91` | read in source |
| reports-reflection | feature 4 | Mark a suggestion applied or dismissed | `BE/ReflectionController.php:336-368` (sets status, time and person only); buttons `FE/ag-reflection.tsx:281-288` | read in source |
| reports-reflection | technology 1 | Rule-based insights | Fixed rules, no model: `BE/ReflectionController.php:30-38` | read in source |
| reports-reflection | technology 2 | Fixed keyword rules group errors | As technology 1 | read in source |
| reports-reflection | benefit | Teams could see which kinds of failure repeat across agents, which could make deciding what to fix first easier. | "could" wording; features 1 to 3 | framing |
| reports-reflection | workflow | Open Reflection / Read patterns / Run analysis / Review suggestions | `FE/ag-reflection.tsx:65-90, 281-288` | read in source |

## Answers to the brief's questions (for the owner)

1. **How many agents exist and what do they do?** Dev, tenant 6: 18 shared agents, 0 of its own. 13 are general catalogue agents with a description, a form and a link to a related screen; none has a service address, so none runs. 5 are Sales and Marketing agents (Prospecting, Outreach, Deal Coach, RevOps, Customer Success) that run inside the product from the Sales and Marketing screens; one line only here.
2. **Which tools can they call, what can an agent change?** An agent can name up to seven tools. Naming a tool records an intention; the Tools tab only records a call. The platform changes nothing in your data on an agent's behalf: the only outside effect is the call to a service address you supply, and that service decides what it does (`BE/ToolController.php:11-22`, `BE/RunController.php:289-468`).
3. **Who approves?** Nobody inside Agentic AI. Deploy, run, cancel, delete and "apply" are single clicks by any signed-in person of the organisation; an answer from a service address is saved as the run result without review.
4. **What does each Agent Dashboard number count?** See the item's owner_to_confirm: agents = own agents only; runs, success rate, tokens = all-time for the organisation; the bars use the window. The 53.8 / 13 runs / 8,611 read is not reproducible on dev (dev: 11 runs, 5 success, 11,627 tokens); the live database is not reachable from here.
5. **Are the runs real or test?** Tenant 6 on dev: real clicks by one account on 10 to 12 Oct 2026 on Sales and Marketing agents, no test fixtures, but few. Tenant 3 on dev is test data (probe agents named ZZ, 215 runs).

## 28 Nov 2026 (evening): Agentic AI moved INTO the deck (owner's word) and drawn dashboards

Owner: "add the agentic ai modules, show as module" and "make it other design, best design with graph and animation" for dashboards. Six agent screens are now items of the Reports tour (part-reports.json, text unchanged from the sheet that was held out); the lines below are the NEW sentences on slides and where each comes from. Tags as above.

| Slide line | Tag | Source |
|---|---|---|
| Summary: "Agentic AI sets up agents and keeps a log of every run." | read in source | FE `ag-create-agent.tsx` (saves a definition), FE `ag-run-log.tsx` + BE `RunController.php` (run records with input, result, error, duration) |
| AI lead: "Findings and reports use fixed rules, not AI. Agents are the AI part: you set them up, a person launches them." | read in source | no model call in Intelligence (INTEL detectors); a run opens only on Launch (`RunController.php:289-305`); the AI work of an agent happens in the service you connect or, for Sales and Marketing agents, in their own actions |
| AI use "Agents": "You define them. A person launches each run from the screen." | read in source | in the Agentic AI module a run opens only through `RunController::store` on Launch (`RunController.php:289-305`); the sentence says nothing about the Sales and Marketing research that has its own scheduling code (not proven on live, see the Sales sheet) |
| AI use "Run log": "Every run keeps its input, result, error and duration." | verified | Run Log screen read on the live site 28 Nov (input, output, status, duration, tokens per run) and `ag-run-log.tsx` |
| Intelligence module "Reflection": "Which kinds of failure repeat across my agents?" | read in source | `ReflectionController.php:30-38, 54-117` (fixed keyword groups); basis "Rule-based insights" is in the item's technology list |
| Features, group 2: Library "Browse the catalogue, copy an agent, deploy your own."; Create Agent "Define an agent: details, instructions and allowed tools."; Run Log "Every run with its input, result, error and duration." | read in source | `AgentController.php:94-123` (duplicate a shared agent), `:462-496` (deploy), `ag-create-agent.tsx` (four steps), `ag-run-log.tsx` |
| Features, group 3: Agent Dashboard, Analytics, Reflection taglines | read in source | `AnalyticsController.php:84-240`, `ReflectionController.php:199-368` |
| Roles: "Agent builders" (anyone given the Agentic AI rights) | read in source | menu rows are rights-gated per profile (Role and Permissions); the API itself checks only sign-in (see G in not-built-reports): the slide speaks of the rights, never of an approval step |
| Drawn pictures (task dashboard, Intelligence, Agent Dashboard, Analytics, Reflection) | framing | each carries "Illustrative sample", no numbers, no names; each draws only elements the module's own sheet lists (tiles, board by status, workload bars; domains and findings with evidence, data note, link; daily bars with failures marked; trend, outcomes, per-agent table; failure patterns and suggestions with Open / Applied / Dismissed) |

Not on any slide: that a catalogue agent runs (13 of the 18 shared agents have no service address; a launch only records a run), that a model is called (a model name is a plain label), what a tool call does (it records a row), that Multi-Agent runs agents (a manual checklist; not shown), Agent Workspace (reached from catalogue cards only; not shown), any approval step, any schedule, the live numbers (21 agents, 53.8 percent, 8,611 tokens, 13 runs) and the Spend tile.
