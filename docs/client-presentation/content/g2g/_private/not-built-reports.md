# Never claim: family `reports` (Insight and Reports)

Checked 28 Nov 2026 against g2gv0 (front end) and hp_erp (backend), read-only, plus SELECT-only queries on the dev database (host 202.47.117.220, database `hp_erp`, tenant 6, `deleted_at IS NULL`) and one read-only run of the 23 Intelligence checks on that database. The production database was not reachable. Everything below must stay OUT of the sheets, the tour and the presenter script unless the owner confirms it on the live site. Abbreviations as in `claims-reports.md` (FE = `g2gv0/components/domain/agentic/`, BE = `hp_erp/app/Http/Controllers/Api/Agentic/`, API = `hp_erp/routes/api.php`).

## 0. Tenant 6 on dev: which screens show real data and which are empty

| Screen | What tenant 6 shows on dev | Verdict |
|---|---|---|
| Main Dashboard (Admin) | Real: 11 active employees, 7 departments, Pending Approvals 3, Overdue Tasks 666, Blocked Tasks 4, hiring figures (7 active postings, 23 applications), 6 courses and 6 enrolments, attendance rows in every one of the last six months. Dashes (not zero) on Attendance Today (no row today, latest 18 Nov 2026) and Compliance Rate (no certification requirement defined). Upcoming Events empty. | Real data, partly empty. Say why the two dashes are dashes. |
| Main Dashboard (Employee) | The personal dashboard of that person's own tasks, capability, courses, attendance and leave. Not exercised in detail by me. | Not verified |
| Intelligence (Admin) | Real findings: 11 findings from 8 checks (9 of 23 checks had enough data); 14 checks say not enough data; 0 errors. | Real, thin. Do not screenshot task or record ids. |
| Report Builder | 32 starter reports owned by one account, 8 run at least once, 14 folders, 0 shares, 0 schedules. | Used only for starter reports; sharing never exercised |
| Agentic Library | 18 shared agents, 0 of the tenant's own. | Catalogue only |
| Create Agent | 0 agents created on tenant 6. | Never used on tenant 6 |
| Run Log | 11 runs, all Sales and Marketing agents, none with a step trace. | Real but few, and not Agentic AI agents |
| Agent Dashboard | Agents 0 (own agents only), 11 runs, 5 success, 6 error, 11,627 tokens, all-time; bars empty in every window (last run 12 Oct 2026). | Real but sparse; bars empty |
| Analytics | 7, 14 and 30 day windows empty; 90 days holds the 11 October runs. | Sparse |
| Reflection | Windows 7, 14, 30 days: no runs, so nothing to group. | Empty on tenant 6 |
| Agent Workspace, Multi-Agent | Zero data: 0 workflows, 0 messages on tenant 6. | Not in the sheets (see A and B) |

## A. Agent Workspace (live sub-module, no sheet)

- **What it is:** a launch form drawn from an agent's input schema, a History tab and a result viewer (`FE/ag-agent-workspace.tsx:39-237`). Six catalogue cards open it (PAL, marketing strategy, content automation, newsletter, SEO, social media automation).
- **Why it is not sold:** pressing Launch calls `POST /api/agentic/agents/{id}/run`. For an agent with no service address the code only inserts a run with status running and one step "Run queued" and returns "Agent run started" (`BE/RunController.php:267-306`); the screen itself says "Records a run for an external process to pick up and report back into" (`FE/agent-launch-panel.tsx:136-139`). All 13 general catalogue agents have `execution_mode` none and no address (dev query), and a tenant cannot edit a shared agent (`BE/AgentController.php:112-123`), so on dev nothing ever produces a result for them. The History tab would show the run as running for ever. Tenant 3 on dev has 2 such runs still running from 1 Aug 2026.
- **The spreadsheet automation panel** (content automation and social media agents, `FE/excel-automation-panel.tsx`, `hp_erp/app/Http/Controllers/Api/ExcelAutomationAgentController.php`) needs the organisation's own sheet connection first (a saved set-up); `agentic_agent_configs` has 0 rows, so it was never exercised on dev. It is not claimed.
- **Do not say** that the catalogue agents "run", "generate", "analyse" or "automate" anything inside G2G. Their cards describe intent. Show the Library, never a Launch.

## B. Multi-Agent (live sub-module, no sheet)

- **What it is:** a workflow of agent steps, sequential or parallel, with a Start run button and a message feed (`FE/ag-multi-agent.tsx`, `BE/WorkflowController.php`).
- **Why it is not sold:** starting a run only creates a step record per step in state processing or idle (`BE/WorkflowController.php:368-422`, "Reporting each outcome is the executor's job"). No code calls the agents or reports a step: the only caller of the step update is the Complete and Failed buttons a person clicks (`FE/ag-multi-agent.tsx:327-335`, `hooks/use-agentic.ts:596-600`). Agents do not hand work to each other. It is a manual checklist.
- **Data:** 0 workflows, 0 workflow runs and 0 messages on tenant 6; tenant 3 has 1 workflow and 2 messages (test data).
- **Do not say** "multi-agent coordination", "orchestration" or "agents working together".

## C. Things the Agentic AI screens could be mistaken for, and are not

- **Agents that run, think or act:** none of the 13 general catalogue agents executes anything (A). An agent created in Create Agent executes only if the organisation gives it a service address; the AI work, if any, is in that outside service and its answer is saved unreviewed (`BE/RunController.php:405-447`). The platform does not call the model named on the agent.
- **Tools that send, query or search:** the Email tool does not send email, the SQL tool does not run the query and the web search tool does not search. The tool endpoint validates the form and writes a row in `agentic_tool_invocations` and, inside a run, a trace step; "performing the side effect belongs to the integration that owns that system" (`BE/ToolController.php:11-22, 224-312`). Do not say agents "send email" or "query your data".
- **Approvals:** there is no approval step anywhere in Agentic AI (`API:3199-3256` has no approve route). Anyone signed in can deploy, run, cancel or delete. Do not say "held for approval", "human in the loop" or "supervised" about these screens.
- **Reflection "Apply":** marking a suggestion applied only writes a status, a time and a person (`BE/ReflectionController.php:336-368`); it changes nothing on any agent. Do not say Reflection "improves", "tunes" or "learns" from runs. It groups errors by fixed keywords (`:30-38`) and gives fixed advice sentences. A group can be wrong (a message that mentions a token lands in the token-limit group).
- **Agents on a clock or on events:** there is no trigger in Agentic AI except a person pressing Launch (the trigger column is manual on all 11 tenant-6 runs). No scheduler is proven: see E.
- **Spend:** the Agent Dashboard tile named Spend prints a hard-coded dollar sign and a cost that executors report (`FE/shared.tsx:141-145`); cost is empty on every tenant-6 run. Never state a cost.
- **The 53.8 / 13 runs / 8,611 read from the live site:** cannot be reproduced on dev (dev tenant 6: 11 runs, 5 success, 11,627 tokens; no combination of the run token values makes 8,611). The live database was not reachable. The Agent Dashboard counts: Agents = own agents only (so shared agents are not in it), Total Runs / Success Rate / Token Use = all-time for the organisation, bars and sparklines = the chosen window (`BE/AnalyticsController.php:93-164`). Ask the owner which login and which tenant produced that read, and whether the 3 own agents on live have service addresses.
- **The AI Stack "Automations" tool agents** (`hp_erp/app/Http/Controllers/AI/AiToolAgentController.php`, `routes/ai.php:375-379`) are a different thing that DOES execute in the product: read-only data-source agents made from a module's AI Stack Automations tab, stored in the same tables, so they also show in the Agentic Library. Tenant 6 has none; tenant 3 has 9 of them ("... Reporter", 1 run each on 28 Sep 2026). They belong to the AI Stack console, not to this family's menu; not described.
- **The five Sales and Marketing agents and the gateway "Ask":** one line only in this family: they run in the product, are logged in the same run table and have their own Run Log section. The gateway has three actions (add a note, add a follow-up task, confirm two records are the same organisation) and Ask only reads (`hp_erp/config/agent_actions.php:25-29`, labels at `:38-48`); belongs to the sales sheet.
- **Where the module appears:** Agentic AI is not drawn in the sidebar. The live menu capture lists it because the menu API returns it; a salesperson will not find it in the left menu. It opens from the AI and Intelligence panel in the header (`hooks/use-sidebar-navigation.ts:99-109`, `gtg-platform-services-launcher.tsx:62-74`).

## D. Reports engine

- **Scheduled reports:** NOT claimed. The Schedule dialog saves a row in `report_schedules`; the command `reports:send-scheduled` (every 15 minutes, `hp_erp/routes/console.php:350-366`) sends it only while the server runs the Laravel scheduler every minute. Dev: `report_schedules` 0 rows, `g2g_platform_task_runs` 2 rows ever (events:project and events:react, 24 Sep 2026, from a developer laptop), none for `reports.send_scheduled`. The Intelligence check "No scheduled task has started recently" says the same thing on dev. `hp_erp/Docs/agentic-crm/OPS-SCHEDULER.md` (3 Nov) records that nothing runs on a clock on the live server. Do not say reports "are sent every Monday" or "arrive automatically".
- **Email:** the button works only where the organisation's outbound email switch is on (`school_setup.outbound_email_enabled`; 1 for tenant 6 and 0 for tenant 3 on dev) and the mail driver delivers; it sends at once to up to 10 typed addresses with no draft or approval step (`hp_erp/app/Domain/Reports/ReportAdHocMailer.php:24-60`). Nothing was sent during this check, so end-to-end delivery is unproven. The sheet says "where email is enabled".
- **Text message and chat send:** `POST /api/report-builder/{id}/send-mobile` sends a short message (title, note, optional link) to up to 20 colleagues through the organisation's own SMS gateway and chat account (`hp_erp/app/Domain/Reports/ReportMobileSender.php:15-175`). Not in the sheet: not tested (nothing may be sent); dev tenant 6 has an SMS gateway row and no stored chat credential; with no chat account it only prepares a click-to-chat link and sends nothing. Do not promise delivery.
- **Share link for outsiders:** none. The share dialog has per-person sharing, an email option and an operating-system share sheet or click-to-chat link; the export address needs the person's own sign-in (`REP/report-share-dialog.tsx:10-32`). Do not say a report can be shared with a customer by link.
- **Other export formats:** CSV only. No PDF, no Excel. A table caps at 2,000 rows and a grouped result at 500 groups (`ReportQueryExecutionService.php:28-29`).
- **Rights:** the engine checks no menu right per module (`ReportModuleController.php:24-38`). Do not say reports "respect each person's access" beyond owner and share rules.
- **Platform Services > Reports:** there is no such menu row in the live menu file or on dev (menu row 6 "Reports" is hidden, status 0, and holds the older per-module report screens). The engine opens under Task Management > Reports & Analysis and under Sales > Reports.
- **The task, sales, leave and attendance report screens:** other families' sheets.

## E. Intelligence

- **AI:** none. Do not say Intelligence "uses AI", "learns", "predicts" or "forecasts". The vocabulary has a label ai_estimate for later; no check emits it (`INTEL/Taxonomy.php:11`, grep of `app/Domain/Intelligence`). The tour's Intelligence tab must not say AI at all (checker rule).
- **Coverage:** the coverage list holds 132 functions: 36 partial, 84 not assessed, 12 excluded (count by grep over `g2gv0/lib/intelligence-center/coverage-registry.ts`). Never write that the product "monitors" or "covers" a module; at best a check looks at one slice. 7 of the 36 partial rows rest only on the platform and agent checks and show as not yet assessed until the server reports them (`coverage-registry.ts:199-213, 230, 262-267`). Excluded by owner decision and never to be claimed: payroll, salary, compensation, performance reviews and appraisals, disciplinary and offboarding (12 rows).
- **Thresholds:** every threshold is provisional and has not been calibrated on real data (`INTEL/InsightService.php:34`, `config/intelligence.php:14-17`, `meta.provisional` true on every finding). No accuracy, hit rate or "early warning" claims.
- **Dismiss, snooze, assign, history, alerts, e-mail digests:** none. Findings are recomputed on every request, not stored, and are always open (`INTEL/Taxonomy.php:35-37`; `routes/intelligence.php:8`). Nothing notifies anyone. No trend over time is stored.
- **People-level detail:** the HR checks are aggregates; executive and auditor see aggregates only. Do not say it identifies individuals who are late, absent or at risk (`INTEL/Detectors/Hr/AttendanceHealthDetector.php:23`: "It deliberately does NOT say who was late or absent").
- **Two-step verification and token expiry** are not applied to the Intelligence API (`hp_erp/routes/intelligence.php:12-16`): do not describe Intelligence as covered by the organisation's two-step policy.
- **The sales findings on dev** sit on real working data (16 CRM opportunities flagged stale); no customer or school names in a screenshot.

## F. Main Dashboard

- **Performance:** the Action Center row Performance Reviews, the Performance activity in Recent Activity, and the Performance widget on the personal dashboard exist but performance is excluded from the Intelligence scope by the owner; not described.
- **Run Payroll and Request Approval quick actions:** Run Payroll links to a payroll screen; Request Approval is disabled with the reason "No approval-request screen exists yet" (`hr-dashboard.tsx:599-607`). Not described.
- **Compliance Violations row:** shows a dash and "Not tracked yet": no violations table exists (`DASH/HrDashboardService.php:530-548`). Not claimed.
- **Business Unit and Location filters, View All Actions, View All Activity, View Organization Chart:** disabled with a reason (`hr-dashboard.tsx:316-346, 414, 587, 659`). Only the Department filter works.
- **Trend arrows:** never shown; trend is null in the code read (`DASH/HrDashboardService.php:401-418`).
- **Two overdue numbers:** the dashboard shows 666 (year 2025, all assignees), the Intelligence finding shows 580 (all years, active people in scope; `INTEL/Detectors/Hr/TaskWorkflowDetector.php:30-36`). The 666 is inflated by the tenant's own data (see the tasks sheet). Never put either in a slide without saying which.
- **The personal dashboard for non-HR roles** includes a widget on how a role's work is done (human, AI agent or hybrid): belongs to the capability and tasks sheets, not described.

## G. Security observations to resolve before a customer demo

- Any signed-in person of an organisation can call the whole `/api/agentic` API (create, deploy, run, delete) whatever their sidebar rights (`API:3199-3256`, `BE/Concerns/ResolvesAgenticContext.php:27-39`); on dev tenant 6 the Employee and HR profiles are view-only in the menu.
- An agent with a service address sends the organisation's saved set-up values, which can include secrets, to that address on every run (`BE/RunController.php:370-374`). The address is checked for inward-resolving hosts (`OutboundUrlGuard.php`) but not restricted to an approved list.
- The report engine lets any signed-in person run a report on any module of the scope they ask for, with no menu right check (`ReportModuleController.php:24-38`); a report on Tasks covers every task of the organisation.
- The Intelligence API is outside the two-step and token-activity middleware by design (`routes/intelligence.php:12-16`).

## H. Agentic AI is in the deck since 28 Nov (owner's word): what is still never claimed

- **Multi-Agent** (a manual checklist) and **Agent Workspace** (opens only from six catalogue cards) are not shown as modules and are never described as running agents.
- A catalogue agent card describes an intent: 13 of the 18 shared agents have no service address, so Launch only records a run that stays running. Never launch one in front of a customer, never say it runs.
- Agent Dashboard, Analytics and Reflection are shown as DRAWN samples (the live screens show real counts, an error-heavy history and empty windows). Never present the drawn pictures as the live screens.
