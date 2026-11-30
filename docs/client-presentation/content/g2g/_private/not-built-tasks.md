# Task and Project Management: what must NEVER be claimed

Checked 28 Nov 2026 against g2gv0 (front end) and hp_erp (backend), read-only, plus SELECT-only queries on the dev database (host 202.47.117.220, database hp_erp, tenant 6, task year 2025, deleted_at null). The production database was not reachable. Every line has the evidence for why it stays out of the sheets and the deck. Abbreviations: FE = `g2gv0/components/domain/task/`, BE = `hp_erp/app/Http/Controllers/Api/TaskManagement/`, SV = `hp_erp/app/Services/TaskManagement/`, API = `hp_erp/routes/api.php`.

## A. Portfolio sub-product G2G-07 "Task Execution with ESO" (labelled In development, readiness not confirmed)

- **Portfolio text** (`hp_erp/config/portfolio_seed_data.json:211-238`): "Job-role tasks performed by humans, AI agents or hybrid via ESOs; evidence recorded automatically"; modules "Task Management + ESO Library"; readiness In development, `readiness_confirmed` false.
- **What actually exists inside Task Management:** one tab. The task detail panel has a "How to do it" tab that shows the written procedure of the job-role duty a task was assigned from, or says there is no duty or no procedure (`FE task-detail/task-detail-panel.tsx:386-394`, `FE task-instructions-panel.tsx`, `hp_erp/app/Http/Controllers/Api/Competency/TaskInstructionController.php`). Procedures are authored and AI-drafted in the Capability Library, which is the capability family's sheet, not this one. The tab is described only as a one-line feature of My Tasks plus one AI line, with the draft warning.
- **It does not reach demo data:** dev tenant 6 has 16 of 1,635 tasks linked to a duty, 2 procedures (1 Published, 1 Draft, both AI-generated) linked to 0 tasks (query on `eso`, `task.jobrole_task_id`). So on dev the tab says no procedure exists. Do not screenshot it as a working example; do not say tasks "come with" a procedure.
- **Human, AI agent or hybrid classification of tasks:** NOT claimed. The wording (step actors, "how this work is performed", "proposed, not yet confirmed") appears only inside that tab for a duty that has been classified (`task-instructions-panel.tsx:166-215`). Nothing in Task Management classifies tasks, assigns a task to an AI agent, or runs one. The classifier and its screen are in the Capability Library (capability sheet): on tenant 6, 3,551 of 3,572 classifications are AI-proposed and 21 approved (capability sheet's claims file), so the share that is actually decided is tiny.
- **Enterprise task catalogue:** the job-role task library is edited in the Capability Library; Task Management only reads it in the Assign Task picker (`FE create-task-modal.tsx:689-715`). Not described as a Task Management feature.
- **Task-level capability matching and the work-redesign finder:** no screen, route or table in the Task module. What does exist: Assign Task embeds a small competency panel (`TaskCompetencyInlinePanel`, `create-task-modal.tsx:17`) and a rejected task raises capability evidence through the event store (`hp_erp/app/Services/Events/CapabilityEvidenceProjector.php:66`, `EventCatalogue.php:75-79`), but the projection runs from the scheduled command `events:project`, which has no recorded run on dev since 24 Sept 2026. Only 1 rejected task exists on tenant 6. Not described.
- **"Evidence recorded automatically":** not claimed. See H (audit trail is thin) and the scheduler note in J.
- **The acronym:** never expanded anywhere in the sheets; the sheets say "written procedure" or "how-to".

## B. Backend endpoints with NO screen (the older draft lists "templates, time tracking" as LIVE)

- **Task templates:** `GET/POST/DELETE /task-management/templates` (API:2102-2104, `BE TaskTemplateController.php`). No front-end caller (grep of `g2gv0/services/task/index.ts`, `components`, `app`, `hooks` finds none). Dev: 0 rows in `task_management_templates`.
- **Time tracking (start and stop a timer on a task):** `GET /workspace/{id}/time-entries`, `POST .../start`, `POST .../stop` (API:2132-2134, `BE TaskTimeTrackingController.php`). No front-end caller. Dev: 0 rows in `task_management_time_entries`. The Est. hours chip in the task's property list is read-only (`FE task-detail/properties-list.tsx:101`); no screen of the new front end sets estimated, actual or remaining hours (the schedule endpoint accepts them, `BE TaskScheduleController.php`), so the hours columns in Reports are mostly empty.
- **Assignment capacity warning:** `POST /task-management/assignment-capacity` (API:2091, `BE CapacityController.php`: flags an assignee with 10 or more open tasks). No front-end caller. Not claimed.
- **Global search across tasks:** `GET /task-management/search` (API:2101). No front-end caller.
- **Task notifications inbox:** `GET /task-management/notifications` and mark-read routes (API:2097-2099). No front-end caller. The bell in the header reads `g2g_notification` through `/api/notifications` (`hp_erp/app/Http/Controllers/Api/Notifications/NotificationController.php:38`), a different table.

## C. Notifications and reminders: what is NOT true

- **"The assignee is notified when a task is assigned": not claimed.** Assign Task goes through the old web route `/task` (`g2gv0/services/task/index.ts:1131-1190`, `hp_erp/app/Http/Controllers/front_desk/taskController.php`). After it succeeds the browser writes a notification into ITS OWN local storage under the assignee's id and posts to `/api/send-notification` (`FE create-task-modal.tsx:1086-1108`); no such route exists in `hp_erp/routes` (searched all route files), so nothing reaches the assignee. The only server-side delivery is a phone push through Firebase, and only if the assignee has a stored phone token and a key file sits at `storage/app/firebase/...` on the server (`front_desk/taskController.php:156-215`); depends on the mobile app, not proven here. The newer endpoint `LegacyTaskController::store` writes an inbox row (`NotificationController::notify`, `BE NotificationController.php:86-101`) that no screen shows. Dev tenant 6: 0 `task_assigned` rows in `task_management_notifications` (3 rows total, extension types only).
- **E-mail or SMS from the task module:** none. `grep` for Mail, MailGate and notification senders over `BE` and `SV` finds nothing. Reminders, extension requests and calendar invitations do not send e-mail or text.
- **Calendar invitations "are sent":** an attendee row with an accept-link token is saved; nothing is sent (`SV CalendarIcsService.php:104-123`, `BE CalendarController.php:469-500`). Public accept link route exists (API:2233).
- **Reminders "fire automatically every 5 minutes":** the command `calendar:fire-reminders` is scheduled (`hp_erp/routes/console.php:68-74`) and writes an inbox row nobody sees; a running scheduler is not proven. The ledger `g2g_platform_task_runs` on dev has 2 rows in total (events:project and events:react, 24 Sept 2026) and none for the calendar commands. What does work without a scheduler is the in-browser reminder toast while a Task Management screen is open (`hooks/use-task-reminders.ts`). It does not fire when the user is on another module (the file's own limitation note).
- **Repeating series continue forever:** only 90 days are written at creation; extension past that needs `calendar:materialize-recurrences` (daily 02:15, `routes/console.php:55-60`), which has no recorded run on dev (`SV CalendarRecurrenceService.php:28`). Dev has 0 repeat rules, so it is also unexercised with data.
- **Assign Task "repeat"** is not a repeating series: "Repeat once in every N days" writes one separate task per date until the end date (`create-task-modal.tsx:1435-1447`). Do not say "recurring tasks" for it; the repeat rule on the task detail (daily, weekly, monthly) is the real series.

## D. Administration

- **Integration screen:** a status page for three server settings and nothing else; it connects nothing and edits nothing (`FE tm-integrations.tsx` header, `BE SessionController.php:112-148`). Do not claim "integrations with other tools". The older Slack, Jira and GitHub cards were removed (the file's own header says they were never real). The three cards name outside companies and products on screen.
  - Task webhook card: Configured on dev (the setting is present).
  - AI task drafting card: "Not configured" on dev because it tests `GEMINI_API_KEY`, which is empty there, while Autofill works through keys stored in the `gemini_api` table (4 active). The card is wrong about the feature working.
  - Mobile push card: "Not configured" on dev; it tests `FCM_SERVER_KEY`, which no task code uses (`grep` finds it only in this card and a platform status page); the push in the assign path uses a key file instead.
- **A hard-coded automation address:** every Assign Task posts the task's title, description, assignees, department, job role, repeat settings, KRA and KPI from the browser to a fixed address on a Triz domain, a "webhook-test" style URL (`FE create-task-modal.tsx:1110-1124`). Not described. Confirm with the owner before the deck mentions "automation on assignment". A second server-side post of a smaller payload happens when a webhook address is set in the server environment (`BE LegacyTaskController.php:249-260`; set on dev).
- **SLA on priorities:** SLA hours can be typed on a custom priority and are stored, but nothing reads them; the screen says "informational for now" (`FE tm-priority-management.tsx:127-128`). Not claimed.
- **Editable permissions:** the matrix is read-only and the file says per-organisation editing needs a storage decision first (`FE tm-permissions.tsx:1-14`). Not claimed. It also overstates: `SessionController.php:93` marks a privileged action allowed for every profile not named Employee, while the server's real rule is six role keys (`SubjectAuthority.php:137-140`, `TaskPermissionMiddleware.php`), so Auditor and Recruiter show as allowed when the server refuses them.
- **Complete audit trail:** not claimed. Dev tenant 6: 19 task audit rows (19 Aug to 9 Oct 2026) against 1,635 tasks and 1,066 created since 19 Aug. Cause not established: the Assign Task path does record a created event (`front_desk/taskController.php:150`), while `LegacyTaskController::store` and `MyTasksController::quickAdd` do not record one at all (`BE LegacyTaskController.php:44-76`, `MyTasksController.php:263-336`), and many dev tasks may have come in by import; changes to custom statuses and priorities are written under entity type `task_config` and the screen reads only `task` (`BE AuditLogController.php:129-135`, `SV TaskAuditService.php:138-170`). The audit screen is described only as filters plus CSV export of what is recorded.
- **Approval chains for task completion:** configured in Platform Services, whose row under Task Management (menu id 337) has status 0 on dev and is not in the live menu. Dev tenant 6 has 0 workflows. Not described.

## E. Privacy and scope: things that would embarrass a sales person

- **Every signed-in user sees every task of the organisation on the Dashboard and in Reports.** `WorkspaceController::baseQuery` has no per-user filter for scope All (`BE WorkspaceController.php:820-854`), `GET /workspace` and `/workspace/{id}` carry no role middleware (API:2117, 2125), the private flag is applied only on the calendar (`SV CalendarFeedService.php:68-72`), and the report engine filters Tasks by organisation only (`hp_erp/app/Domain/Reports/TaskManagement/TaskManagementReportModules.php:40-60`). On dev tenant 6 the Employee profile has the view right on both rows. Do not claim "employees only see their own work" or "private tasks stay private" for these two screens. My Tasks and the Calendar do scope by person.
- **Public AI route:** `POST /gemini_chat` has no sign-in check (`hp_erp/routes/web.php:297`, outside the auth group that closes at line 245), so anyone who can reach the server can use the AI keys. Read in source, not tested.

## F. The dashboard figures on dev tenant 6 (the deck will show a screenshot)

| Card | Value on 28 Nov | What produces it | Safe to show? |
|---|---|---|---|
| Active Tasks | 666 | every task not completed (blank status counts as Pending) | No: equals the overdue number |
| Pending Review | 937 | completed tasks whose approval status is not 'approved'; 908 of them blank (never sent for review) | No: reads as a backlog of reviews that does not exist |
| Blocked / Overdue | 666 | on hold OR due before today and not completed | Real by formula; see below |
| Completed | 136 | completed tasks whose last-updated time is in this month | Counts any edit, not a completion date |

- **Is it real or test data?** Real, from the organisation's own team (verified): the 666 are open tasks whose due date has passed; every open task is past due (latest open due date 21 Nov 2026), 403 by more than 90 days. Inflation: 112 imported rows from 21-27 Jan 2026 with no creator and (111) no status; 188 rows of one-day entry on 18-19 May 2026 by one shared account, in pairs; 161 more rows from the same shared account. The count grows daily because nothing closes the old work. It is not a defect in the formula and nothing is hard-coded.
- **Customer names:** 135 of the 666 carry a customer or school name before a colon in the title; the Analytics workload panel lists 16 real people. A screenshot of the list, the board or the workload panel breaks the no-customer-names rule. The four cards alone show no names, but two of the four are inflated as above.
- **Better screenshot data:** the Projects page (5 internal product projects), the Dependencies map (19 links between internal product tasks, no customer names in the rows read), and the Reports list (10 reports). Calendar: no tasks after 27 Nov, and the 2 events name organisations.

## G. Projects and workstreams

- **KPIs, checkpoints, external dependencies and milestones:** screens and tables exist, but dev holds 0 of each, so health reads as unmeasured everywhere and the Milestone view is empty. Do not claim "KPI tracking in use".
- **Seeded content:** deliverables (25), risks (7), statements (85) and members of the G2G project's four workstreams were written by a migration from the owner's operating-model document (`database/migrations/2026_09_01_120000_seed_tenant6_workstream_lifecycle.php`), not typed on screen. Sheet data flag is mixed for that reason.
- **Budget, client name, compliance flags and the CRM link on a project:** in the form and the table (`task_management_projects.budget_estimate`, `client_name`, `regulatory_flags`, `crm_*`), not described (money, customer names). No screen shows a project's CRM link.
- **Project progress shown as a percentage:** exists on screen; the sheet states no percentage.

## H. Calendar details not claimed

- Attendee RSVP by e-mail; calendar sync with outside calendars (only file import and export of iCalendar files exists, `FE ics-import-modal.tsx`, `g2gv0/services/task/index.ts:407-412`).
- Video-meeting links, room booking, availability search: none in code.
- The Task Calendar shows a task as a single day (its due date, or start date when none) in the feed (`SV CalendarFeedService.php:75-100`); do not claim multi-day task bars.

## I. Reports

- Send by e-mail, send by SMS or WhatsApp, and Schedule dialogs belong to the shared report engine (API:4522-4540). Not described for tasks: sending works only where outbound e-mail or messaging is enabled and scheduled sending needs a running scheduler (not proven). Leave to the reports family's sheet and word it draft, check, approve.
- Old Productivity, Delays and Learning screens: replaced; `GET /reports/productivity` and `/reports/delays` (API:2110-2111) have no screen.

## J. Scheduler and "runs by itself" claims

- Defined in `hp_erp/routes/console.php`: `events:project` and `events:react` (every 5 and 10 minutes: audit trail and capability evidence, notifications on task rejection), `calendar:fire-reminders` (5 minutes), `calendar:materialize-recurrences` (daily). The file itself records that an earlier schedule in `app/Console/Kernel.php` never ran. Dev's ledger shows 2 manual-looking runs in total. No sentence in the sheets says anything runs on a clock. A task sent back for rework notifies the assignee only through `events:react`; do not claim it.

## K. Older draft contradictions

- `g2g.json` module "Tasks and Projects": status LIVE, plain description "My tasks, projects, workstreams, dependencies, calendar, templates, time tracking, reports", evidence `app/Http/Controllers/Api/TaskManagement/*`. Contradicted: templates and time tracking have no screen (section B); the older read also lists the Task Execution product as a module of Task Management (section A).
- Portfolio: G2G-07 readiness "In development", `readiness_confirmed` false (`portfolio_seed_data.json:228-229`). The sheets do not describe the product G2G-07 and make no claim that it is ready.
