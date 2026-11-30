# Claims: family `capability` (Capability Intelligence)

Written 28 Nov 2026. One row per sentence of `part-capability.json`. Tags: **verified** = I opened it or ran the query; **read in source** = path:line read in code, not run in a browser. Nothing is tagged inferred: anything I could not support was dropped or moved to `not-built-capability.md`.

Database used for every number: the DEV database, host **202.47.117.220**, database `hp_erp`, SELECT-only, tenant `sub_institute_id` 6, soft-deleted rows excluded (`deleted_at IS NULL`) wherever the table has that column. The production database was not reachable. The helper was a read-only PHP PDO script that refuses anything but SELECT/SHOW (scratchpad `cap-q.php`); credentials were parsed from `.env` and never printed.

Paths are relative to `C:\Users\MILAN\Downloads\`. `FE` = `g2gv0/components/domain/competency`. `BE` = `hp_erp/app/Http/Controllers/Api/Competency`.

## Menu and visibility (applies to all items)

| Claim | Evidence | Tag |
|---|---|---|
| The six sidebar rows (Dashboard, Capability Library, Competency Library, Competency Framework, Capability Explorer, Audit & Activity Center) exist in the live menu with routes `/module/capability-intelligence/...`; the menu file lists no screens under them. | `g2gv0/docs/client-presentation/content/g2g/g2g-menu-2026-11-28.json` (module "Capability Intelligence") | verified |
| None of the six rows is hidden by the front end; each maps to a component. Dashboard -> CmCommandCenter, Capability Library -> CmLibrariesTaxonomy, Competency Library -> CmCompetencyLibrary, Competency Framework -> CmFrameworkMapping, Capability Explorer -> CmTaxonomyOntology, Audit -> CmAudit. | `g2gv0/hooks/content-map-m2.ts:41-83`; `g2gv0/lib/gtg-nav-visibility.ts:57-85` | read in source |

## Family sheet

| Sheet | Field | Sentence | Evidence | Tag |
|---|---|---|---|---|
| family | summary | Define the skills and behaviours each job role needs, keep them in one library, rate people against them, and keep a record of changes. | Library and role needs: `FE/libraries/library-config.ts:222-446`, `FE/role-requirements-panel.tsx:1-30`. Rating people: `FE/kasba-rating-panel.tsx:1-25` mounted at `FE/cm-employee-profiles.tsx:451`; self rating `FE/cm-my-capability-screen.tsx:165`. Record of changes: `BE/AuditController.php:11-26` | read in source |
| family | problem | Roles are described vaguely, skills sit in spreadsheets, and nobody can say which skills people actually have or where the gaps are. | Customer problem statement, no product claim. The product answer is the gap read: `BE/CompetencyGapController.php:12-45` | read in source |
| family | benefit | Skill gaps by role and person could become easier to see, and training and hiring choices could start from one shared record of what each role needs. | "could become" wording. Gap by person against role: `BE/CompetencyGapController.php:60-120`; requirements record: `BE/RoleCompetencyMapController.php:100-190` | read in source |
| family | technology 1 | Rule-based gap and coverage checks | Required minus measured, unmeasured is neither zero nor pass, coverage reported: `BE/CompetencyGapController.php:12-33`; `hp_erp/app/Services/Competency/ProficiencyService.php:1-34` | read in source |
| family | technology 2 | AI-assisted drafting for staff | `BE/EsoController.php:384`; `hp_erp/app/Services/Competency/EsoGenerator.php:16,253`; `BE/AiAssessmentController.php:224` | read in source |
| family | technology 3 | Role-based access and activity log | Audit routes admin and HR only `hp_erp/routes/api.php:968-976`; role-requirement and import writes `profile:admin,hr` `api.php:690-691,3526-3555`; log table `BE/AuditController.php:11-14`. (Not every edit route is role-gated, see not-built file.) | read in source |
| family | technology 4 | CSV import and export | Import/export competencies `FE/cm-competency-library.tsx:898-914`, `hp_erp/routes/api.php:3539-3545`; library export `FE/libraries/library-tab.tsx:661-700`; audit export `FE/cm-audit.tsx:312-315` | read in source |
| family | workflow 1 | Adopt roles and skills | `BE/CatalogueAdoptController.php:100-103`; `hp_erp/routes/api.php:3332-3334`; `FE/libraries/library-tab.tsx:87-90,789-797` | read in source |
| family | workflow 2 | Define competencies | `FE/cm-competency-library.tsx:883`; `BE/CompetencyLibraryCrudController.php` via `api.php:3545-3547` | read in source |
| family | workflow 3 | Set role requirements | `FE/role-requirements-panel.tsx:1-30,333-346`; `BE/RoleCompetencyMapController.php:108`; `api.php:689-691` | read in source |
| family | workflow 4 | Rate people | HR rates in Employee Profiles: `FE/kasba-rating-panel.tsx`, `FE/cm-employee-profiles.tsx:451`, `api.php:761-768`; self rating `FE/cm-self-rating-panel.tsx:207`, `api.php:756-757` | read in source |
| family | workflow 5 | See gaps | `FE/cm-my-capability-screen.tsx:99,300`; `g2gv0/components/domain/organization/employee-directory-sheets.tsx:458`; `api.php:674` | read in source |
| family | workflow 6 | Review changes | `FE/cm-audit.tsx:58-65` | read in source |
| family | ai 1 | AI drafts task procedures in the Capability Library; a person must review before publishing. | Draft written as `ai-generated`/`Draft`: `hp_erp/app/Services/Competency/EsoGenerator.php:253`, `BE/EsoController.php:384`. Cannot be published until Reviewed: `BE/EsoController.php:247-263`. Button: `FE/libraries/library-detail-modal.tsx:303-320`, `FE/libraries/eso-panel.tsx:195-207,285-290` | read in source |
| family | ai 2 | AI proposes how each task is performed; a person approves before it counts. | Classifier writes `AI-proposed`; only a person writes `Approved`/`Human-reviewed`: `BE/TaskExecutionController.php:15-40,243-250,320`. Headline share uses decided rows only: `TaskExecutionController.php:429-430,483-517`; screen `FE/libraries/work-composition-dialog.tsx:1-25`. Tenant 6: 3,551 AI-proposed, 21 Approved (query on `jobrole_task_execution`, tenant 6) | read in source; counts verified |
| family | ai 3 | AI drafts and marks assessments; people publish tests and approve rating changes. | Draft: `BE/AiAssessmentController.php:224,266`; publish by admin/HR `AiAssessmentController.php:438-500`, `api.php:3398`; AI marks short-answer and coding `hp_erp/app/Services/Competency/AssessmentScoringService.php:72,245`; rating changes only after a person approves a proposal `AssessmentScoringService.php:14-19,568-660`, `BE/AssessmentReviewController.php:432-465`, `api.php:3431-3432` | read in source |
| family | ai 4 | AI writes a short gap summary for a manager; it is shown, not saved. | `BE/CompetencyGapController.php:275-310` returns the text in the response and writes nothing; shown on opening an employee's competency tab `g2gv0/components/domain/organization/employee-directory-sheets.tsx:462-476,964-972` | read in source |

## capability-dashboard (Dashboard)

| Field | Sentence | Evidence | Tag |
|---|---|---|---|
| summary | One page of counts, progress and work queues for competencies, frameworks, role mapping, assessments, certifications and development plans. | `FE/cm-command-center.tsx:27-50,466-550`; `hp_erp/app/Services/Competency/CommandCenterService.php:171-310` | read in source |
| problem | Capability work is spread over many screens, so nobody sees at a glance what is set up and what needs attention. | Customer problem statement; the module's screens are the six rows of one module plus LMS and Talent | read in source |
| features 1 | Six count tiles from the organisation's own records | Tiles: competencies, active frameworks, job roles mapped, active assessments, certifications, development plans: `CommandCenterService.php:171-199`; render `FE/cm-command-center.tsx:466-487` | read in source |
| features 2 | Four progress rings: role mapping, assessments, certifications, plans | `CommandCenterService.php:201-237`; render `FE/cm-command-center.tsx:489-515` | read in source |
| features 3 | Work queues for approvals, reviews, expiring certificates, overdue plans | Queues: my approvals, pending reviews, open assessments, expiring certifications in 30 days, overdue plans, capability gaps needing a course: `CommandCenterService.php:239-313`; render `FE/cm-command-center.tsx:519-550` | read in source |
| features 4 | Filter by business unit, department, location, job family, role | `FE/cm-command-center.tsx:393-399,428-452`; options `CommandCenterService.php:391-429` | read in source |
| features 5 | Recent activity feed and a 60-day assessment calendar | Feed: last 6 rows of the activity log `CommandCenterService.php:315-339`; calendar next 60 days `CommandCenterService.php:341-389`; render `FE/cm-command-center.tsx:552-637` | read in source |
| technology 1 | Rule-based work queues and completion rings | Queue and ring rules are fixed date and status tests in `CommandCenterService.php:201-313` | read in source |
| benefit | Leaders could spot what is unmapped, overdue or waiting for approval faster, without opening each competency screen in turn. | "could" wording; queues in `CommandCenterService.php:239-313` | read in source |
| workflow 1-4 | Open dashboard / Apply filters / Read counts / Check work queues | `FE/cm-command-center.tsx:352-550` | read in source |
| data | mixed | Tenant 6 (dev): `competency` 22, `s_competency_frameworks` 10, `s_user_jobrole` 270, `competency_kasba_rating` 98, `s_competency_assessments` 0, `s_competency_certifications` 0, `s_competency_development_plans` 1, `s_competency_assessment_cycles` 0, `capability_course_requests` 0. Content made by Tenant6DemoSeeder and test sessions. | verified |
| owner_to_confirm: 149 of 270 roles counted as mapped | Query: roles with at least one `s_user_skill_jobrole` row = 149 of 270; roles with a `jobrole_competency_map` row = 9. Rule at `CommandCenterService.php:44-70` | verified |
| owner_to_confirm: legacy navigation | `FE/cm-command-center.tsx:76-105,386-391`; the live menu file has no `competency-management` module | read in source |

## capability-capability-library (Capability Library)

| Field | Sentence | Evidence | Tag |
|---|---|---|---|
| summary | The organisation's own library of skills, job roles, job role tasks and the knowledge, ability, attitude and behaviour items behind them. | Tabs and the tables they read: `FE/libraries/library-config.ts:222-446`; tenant-scoped counts `BE/LibraryController.php:2383-2434`. Tenant 6 counts: roles 270, skills 129, tasks 3,573, knowledge 17, ability 16, attitude 13, behaviour 13 | verified (counts) / read in source |
| problem | Roles and skills are written differently in every department, so there is no shared base to build competencies from. | Customer problem statement; the product answer is the shared catalogue plus taxonomy: `CatalogueAdoptController.php:10-60` | read in source |
| features 1 | Tabs for skills, roles, tasks, knowledge, ability, attitude, behaviour | `FE/libraries/library-config.ts:147,222-446` (eight tabs incl. Invisible, not described) | read in source |
| features 2 | Preview, then adopt roles and skills from a shared catalogue | Preview writes nothing `CatalogueAdoptController.php:87-90,286-289`; commit `:100-103`; routes `hp_erp/routes/api.php:3332-3334` (admin and HR); dialog `FE/libraries/catalogue-adopt-dialog.tsx:241-243`; Job Role and Skill tabs only `FE/libraries/library-tab.tsx:87-90` | read in source |
| features 3 | Add, edit and export entries; merge duplicate job roles | Add/edit: `api.php:556-626`; export `FE/libraries/library-tab.tsx:661-700,772-777`; merge `library-tab.tsx:563-609,648-650,1110`, `api.php:598-601` (admin and HR) | read in source |
| features 4 | Role detail shows tasks, skills and KASA attributes | Role detail cards "Work Functions & Tasks", "Competency", "KASA Attributes": `FE/libraries/library-detail-modal.tsx:137-143,630-633` | read in source |
| features 5 | AI drafts a task procedure; a person reviews it first | Same evidence as family ai 1: `BE/EsoController.php:247-263` | read in source |
| technology 1 | Shared catalogue with adoption preview | `CatalogueAdoptController.php:87-90`; catalogue tables `:427-432`; dev counts s_jobrole 3,347 / master_skills 5,640 | verified |
| technology 2 | AI-drafted task procedures, reviewed by staff | `BE/EsoController.php:247-263`; `FE/libraries/eso-panel.tsx:285-290`. Tenant 6 `eso`: 2 ai-generated (1 Draft, 1 Published), 1 human Published | read in source; counts verified |
| benefit | Teams could start from a ready catalogue instead of writing every role and skill from scratch, and keep one shared set of terms. | "could" wording; the catalogue exists with 3,347 roles and 5,640 skills on dev | verified |
| workflow 1-5 | Browse the catalogue / Preview adoption / Adopt roles, skills / Edit entries / Review tasks | `CatalogueAdoptController.php:138-217` (browse), `:87-103`; `FE/libraries/catalogue-adopt-dialog.tsx`; tasks tab `library-config.ts:274-336` | read in source |
| data | live | Tenant 6 rows are the tenant's own library (237 of 270 roles carry a catalogue id; library content, not seed demo). KASA tabs hold 13-17 rows | verified |
| owner_to_confirm: catalogue vs tenant numbers | Queries on dev: `s_jobrole` 3,347 (all Active, no deleted_at column); `master_skills` 5,640; `s_jobrole_task` 55,961; `s_jobrole_skills` 62,208; tenant 6 `s_user_jobrole` 270 live (237 with `catalogue_jobrole_id`); `s_users_skills` 129 live (122 Active, 0 with catalogue id); `s_user_jobrole_task` 3,573 live (3,421 with `catalogue_task_id`); `s_user_skill_jobrole` 3,239; all tenants: `s_user_jobrole` 4,947 live over 13 tenants. Portfolio line `hp_erp/config/portfolio_seed_data.json:44-45` says 3,572 tasks, 268 roles, 128 skills. | verified |
| owner_to_confirm: empty start | `hp_erp/app/Http/Controllers/Api/signup_api/SchoolSetupController.php:193-240` says the catalogue copy at signup was removed | read in source |
| owner_to_confirm: security observation | `hp_erp/routes/api.php:564-565,574-575,606-607,618-619,625-626` have no role middleware; creates at `:561,571,611-612` use `anyaccess ...@add` | read in source |

## capability-competency-library (Competency Library)

| Field | Sentence | Evidence | Tag |
|---|---|---|---|
| summary | Create and manage named competencies, each bundled from knowledge, skill, ability, attitude and behaviour items with proficiency level descriptions. | Competency = named bundle of KASBA items `BE/CompetencyDefinitionController.php:13-14`; enum `skill, knowledge, ability, attitude, behaviour` on `competency_kasba_item.kasba_type`; form `FE/competency-form.tsx:100-125,159-179`; routes `hp_erp/routes/api.php:3526-3553` | verified (enum) / read in source |
| problem | Without agreed competency definitions, people are judged on different yardsticks and ratings cannot be compared across teams. | Customer problem statement | read in source |
| features 1 | Bundle weighted knowledge, skill, ability, attitude and behaviour items | Items carry `weight` (`competency_kasba_item.weight` decimal) and the roll-up uses it: `FE/competency-form.tsx:120-125,179`; `hp_erp/app/Services/Competency/ProficiencyService.php:34-70` | read in source |
| features 2 | Describe what each proficiency level means per competency | Level overrides: `api.php:3552-3553` (`/competency/{id}/levels`); `FE/competency-form.tsx:159-177`; drawer tab `FE/cm-competency-library.tsx:1214-1215,1379-1380` | read in source |
| features 3 | Import from CSV, export, clone and archive competencies | `FE/cm-competency-library.tsx:898-914,1150-1170,1180-1196`; `api.php:3539-3545` (import, clone, archive admin/HR) | read in source |
| features 4 | Search and filter by status, framework and type | `FE/cm-competency-library.tsx:969-1000` | read in source |
| features 5 | Submit for approval; an administrator or HR decides | Submit button `FE/cm-competency-library.tsx:1167-1175`; queue `BE/ApprovalController.php:11-78`; decide route `api.php:545` limited by `subject:record_owners`; tier = administrator, hr_manager, hr_executive `hp_erp/app/Support/SubjectAuthority.php:84-86` | read in source |
| technology 1 | Approval workflow with decision notes | Reject asks for a reason `FE/audit/approval-queue.tsx:257-281`; submission trail tab `FE/cm-competency-library.tsx:1689` | read in source |
| technology 2 | CSV import and export | as features 3 | read in source |
| benefit | Competencies could be defined once, approved by administrators or HR and reused across roles, so ratings could mean the same everywhere. | "could" wording; reuse via role map `BE/RoleCompetencyMapController.php:100-190` | read in source |
| workflow 1-5 | Create competency / Add KASBA items / Describe levels / Submit for approval / Reuse in roles | `FE/cm-competency-library.tsx:883`, `competency-form.tsx`, `ApprovalController.php`, `RoleCompetencyMapController.php` | read in source |
| data | mixed | Tenant 6: 22 competencies (created 18-25 Aug 2026, created_by 28), 60 KASBA items: skill 21, knowledge 16, ability 9, attitude 7, behaviour 7; all `approve_status` empty; `s_competency_approvals` has 2 rows waiting (competencies 446, 447) | verified |
| owner_to_confirm: AI assessment | See family ai 3. Endpoints `api.php:3393-3432`; screens in the live LMS menu "Assessments" and "My Assessment" (`g2gv0/hooks/content-map-m4.ts:21,25`). Tenant 6 `competency_assessment_attempt` = 0 | read in source; count verified |
| owner_to_confirm: 1 to 5 vs 6 levels | `BE/KasbaRatingController.php:50-51`, `BE/MyRatingController.php:58-60`, `BE/RoleCompetencyMapController.php:108`; tenant 6 `s_proficiency_levels` has 6 rows ("Level 1" to "Level 6") | verified |

## capability-competency-framework (Competency Framework)

| Field | Sentence | Evidence | Tag |
|---|---|---|---|
| summary | Group competencies into frameworks, set the level each job role needs, and keep the proficiency scale in one place. | Page title and subtitle `FE/cm-framework-mapping.tsx:545-550`; tabs `:42-69`; proficiency scale tab `:1207-1252` | read in source |
| problem | Required skill levels live in people's heads or scattered files, so nobody can compare what a role needs with what a person has. | Customer problem statement | read in source |
| features 1 | Frameworks with competencies, KASBA items and target levels | Structure tab: framework tree, competencies, "N KASBA", "Target L#": `FE/cm-framework-mapping.tsx:704-846` (target at 807-812) | read in source |
| features 2 | Set each job role's required level, mandatory or not | Required level select 1-5 and Mandatory checkbox `FE/role-requirements-panel.tsx:57,333-353`; write `BE/RoleCompetencyMapController.php:100-190`, `api.php:690` (admin/HR) | read in source |
| features 3 | Link tasks to the competencies they need | Task Competencies tab `FE/cm-framework-mapping.tsx:998-1003`; `BE/JobroleTaskCompetencyMapController.php`; `api.php:777-789` (write admin/HR). Tenant 6 `jobrole_task_competency_map` = 42 | read in source; count verified |
| features 4 | Reconciliation lists mismatches between frameworks and role requirements | Four lists at `FE/cm-framework-mapping.tsx:1039,1058,1080,1099`; `BE/StudioController.php` (`/competency/studio/reconciliation`, `api.php:868`) | read in source |
| features 5 | Create, clone and submit frameworks for publishing | Create/Clone buttons `FE/cm-framework-mapping.tsx:553-600`; submit for publish (draft only) `:635-648`; approval `BE/ApprovalController.php:65-72` | read in source |
| technology 1 | Rule-based reconciliation of mismatches | Fixed comparison rules in `StudioController.php` reconciliation (no model call) | read in source |
| technology 2 | Approval workflow before publishing | `BE/ApprovalController.php:65-72` (framework draft -> active) | read in source |
| benefit | Role requirements could be set once in one place, and gaps could be calculated against them instead of against each manager's opinion. | "could" wording; gaps read only `jobrole_competency_map` (`FE/cm-framework-mapping.tsx:80-90`, `BE/CompetencyGapController.php:12-45`) | read in source |
| workflow 1-6 | Create framework / Add competencies / Set role requirements / Link tasks / Check reconciliation / Submit for publishing | tabs and buttons as above | read in source |
| data | mixed | Tenant 6: `s_competency_frameworks` 10 (all active), `jobrole_competency_map` 22 rows over 9 roles (all created at 2026-08-25 13:18:14), `jobrole_task_competency_map` 42, `s_competency_mapping_reviews` 0 | verified |
| owner_to_confirm: weighting | `s_competency_framework_weights` is read and written only in `BE/FrameworkController.php:581-690` and `BE/StudioController.php:1180-1265`; no other app file reads it (grep of `app/`) | verified (grep) |
| owner_to_confirm: Workflow & Review | `FE/cm-framework-mapping.tsx:201-203` says `submitReview` is not destructured any more; only `BE/MappingReviewController.php:114` inserts; tenant 6 rows = 0 | verified |
| owner_to_confirm: FRAC | `hp_erp/config/g2g_taxonomy.php:16` only | verified |

## capability-audit (Audit & Activity Center)

| Field | Sentence | Evidence | Tag |
|---|---|---|---|
| summary | A single log of changes, approvals and imports across competencies, frameworks and role mappings, with an approval inbox for new competencies and frameworks. | Log table and record types `BE/AuditController.php:11-26,48-80`; tabs `FE/cm-audit.tsx:58-65`; approvals `FE/audit/approval-queue.tsx:34-47` | read in source |
| problem | When definitions and ratings change, nobody can show who changed what, or when, and approvals get lost in messages. | Customer problem statement | read in source |
| features 1 | Activity timeline: who did what to which record, and when | Sort columns Date & Time, User, Action, Record Type, Record Name `FE/cm-audit.tsx:69-75` | read in source |
| features 2 | Filter by date range, record type, module, user or keyword | `FE/cm-audit.tsx:505-590` (aria-labels Date range, Record type, Module, User, search box) | read in source |
| features 3 | Export the filtered log as a file | `FE/cm-audit.tsx:312-315,411-421`; limit 5,000 `BE/AuditController.php:41` | read in source |
| features 4 | Approvals tab: approve or reject with a reason | `FE/audit/approval-queue.tsx:229-281`; `api.php:541-545` | read in source |
| features 5 | User actions log with each person's activity and screen visits | Rollup + per-user drill-in from `tbl_user_journey_logs` `BE/AuditController.php:28-34`; `FE/cm-audit.tsx:1056-1170` | read in source |
| technology 1 | Activity log written by competency screens | `BE/AuditController.php:11-14` (`logCompetencyActivity`); tenant 6 `s_competency_activity_log` = 42 rows | read in source; count verified |
| technology 2 | Approval workflow with decision notes | as features 4 | read in source |
| technology 3 | Role-based access (administrator and HR) | `hp_erp/routes/api.php:968-976` (`profile:admin,hr`) | read in source |
| technology 4 | Reports and exports | as features 3 | read in source |
| benefit | Reviewers could answer who changed a definition, and when, in one place, and approvals could be decided from a single inbox. | "could" wording | read in source |
| workflow 1-5 | Open timeline / Filter by record / Open details / Decide approvals / Export log | `FE/cm-audit.tsx:189-860` | read in source |
| data | live | Tenant 6: 42 log rows by "Scholar Clone" (41) and one other user (1), 25 Aug to 6 Oct 2026; 2 competency approvals waiting. Version history rows (log rows with field changes) = 0; comments = 0 | verified |

## What the sheet deliberately leaves out

See `not-built-capability.md`: Capability Explorer, role-fit ranking, skill heatmap, mentor matching, category weighting as scoring, 6-level rating scale, catalogue adoption of tasks and competencies, Workflow & Review mapping queue, automatic course assignment for a gap, FRAC alignment, version history and comments on tenant 6.
