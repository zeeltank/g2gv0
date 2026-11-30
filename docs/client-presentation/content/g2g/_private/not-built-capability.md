# Never claim: family `capability` (Capability Intelligence)

Written 28 Nov 2026. Everything below must stay OUT of the sheets, the tour and the presenter script unless the owner confirms it on the live site. Evidence paths are relative to `C:\Users\MILAN\Downloads\`. Counts come from the DEV database, host 202.47.117.220, tenant 6, SELECT-only.

## 0. Tenant 6 on dev: which screens show real data and which are empty

| Screen | What tenant 6 shows | Verdict |
|---|---|---|
| Dashboard | 22 competencies, 10 active frameworks, 149 of 270 roles counted as mapped, 0 active assessments, 0 certifications, 1 development plan, 42 log rows in the feed | Real tables, test content. Assessment and certification tiles read 0 |
| Capability Library | 270 roles, 129 skills, 3,573 tasks, 17 knowledge, 16 ability, 13 attitude, 13 behaviour; shared catalogue behind "From catalogue" holds 3,347 roles and 5,640 skills | Real data. Strongest screen |
| Competency Library | 22 competencies, 60 KASBA items, approval status empty on all, 2 requests in the approval queue | Real tables, demo content (seed pattern) |
| Competency Framework | Structure: 10 frameworks. Role Requirements: 22 rows over 9 roles. Task Competencies: 42 links. Proficiency Scale: 6 levels. Reconciliation: computed from those. Workflow & Review: 0 rows | Real, demo content. Workflow & Review tab is an empty shell |
| Capability Explorer | Could not be confirmed (see section 1) | Unverified, probably empty |
| Audit & Activity Center | 42 log rows, 2 competency approvals queued; Version History 0, Comments 0 | Real. Two of its tabs are empty on this tenant |

## 1. Capability Explorer (sidebar: Capability Intelligence > Capability Explorer): NOT in the sheet

Why it is held back (the lead can add it only after the owner confirms a role shows links on the live site):

- The page reads a Neo4j graph, not the SQL tables: `g2gv0/components/domain/competency/cm-taxonomy-ontology.tsx:1-18,38-45` -> `g2gv0/services/competency/graph.ts` -> `GET /api/jobroles/{id}/graph` (`hp_erp/routes/api.php:301`) -> `hp_erp/app/Http/Controllers/JobRoleGraphController.php:34-105`.
- The edges it draws (REQUIRES_SKILL, REQUIRES_KNOWLEDGE, REQUIRES_ABILITY, REQUIRES_ATTITUTE, REQUIRES_BEHAVIOUR) have "no reproducible writer anywhere in this codebase - it was loaded once, outside this app, by a process nobody can find" (`hp_erp/app/Services/Events/Neo4jProjector.php:41-44`). The projector that does run writes a different edge (REQUIRES_COMPETENCY, `Neo4jProjector.php:26-29,223-245`) that this screen does not read. So roles created or adopted after that one-off load probably show "This role has no taxonomy edges in the graph yet" (`cm-taxonomy-ontology.tsx` message).
- The dev `.env` of hp_erp has no NEO4J settings (`grep -i neo4j .env` returns nothing), and `Neo4jService.php:11-20` reads `NEO4J_URI`, `NEO4J_USERNAME`, `NEO4J_PASSWORD`. I could not read the graph from dev and did not start servers.
- Older draft line "Knowledge graph (Neo4j) for roles and skills" is therefore NOT repeated anywhere, including the family technology list.
- Security observation (read in source): `JobRoleGraphController::show` checks only the token, not the tenant, so any signed-in user can ask for any role id.

HOLD text, ready to paste into `part-capability.json` as an item ONLY after the owner confirms (word limits already satisfied): name "Capability Explorer", menu "Capability Intelligence > Capability Explorer", summary "Pick a job role and see the skills, knowledge, abilities, attitudes and behaviours linked to it, grouped by type.", features ["Search the organisation's job roles by name", "Links grouped as skills, knowledge, abilities, attitudes, behaviours", "Says plainly when a role has no links yet"], technology ["Graph database of role requirements"], workflow ["Search a role", "Open the role", "Read grouped links"], data "mixed".

## 2. Features the older draft or the portfolio names that the code does not support

| Older claim | What the code shows | Evidence |
|---|---|---|
| An organisation adopts roles and "gets their tasks and competencies copied in" | Adoption copies ONLY the job role or skill row. It never copies tasks, role-skill links, competencies or departments. The adopt dialog says so. | `hp_erp/app/Http/Controllers/Api/Competency/CatalogueAdoptController.php:29-33,283-285`; `g2gv0/components/domain/competency/libraries/catalogue-adopt-dialog.tsx:241-243` |
| "Master catalogue of 3,000+ job roles" as what a customer gets | The catalogue exists (dev: `s_jobrole` 3,347 roles, `master_skills` 5,640, `s_jobrole_task` 55,961 tasks, `s_jobrole_skills` 62,208) but a new organisation starts with an EMPTY library; signup no longer copies it and the customer adopts chosen rows. Production size not checked. | `hp_erp/app/Http/Controllers/Api/signup_api/SchoolSetupController.php:193-240` |
| KASBA = knowledge, attitude, skill, behaviour and **attribute** (older draft and marketing slots) | The fifth dimension is **ability**: database enum `skill, knowledge, ability, attitude, behaviour`. | `competency_kasba_item.kasba_type` (dev schema); `hp_erp/app/Http/Controllers/Api/Competency/CompetencyDefinitionController.php:145`; `g2gv0/components/domain/competency/competency-form.tsx:245` |
| Portfolio: "Competency Rating (6-level scale)" | Ratings, required levels and self-ratings accept 1 to 5 only. The Proficiency Scale tab lists 6 labelled levels on tenant 6 but level 6 cannot be rated or required. | `BE/KasbaRatingController.php:50-51`; `BE/MyRatingController.php:58-60`; `BE/RoleCompetencyMapController.php:108`; dev `s_proficiency_levels` has 6 rows for tenant 6 |
| Portfolio: "FRAC-aligned for government capacity building" | No FRAC feature in the competency code. FRAC is only a label in the CRM need list. | `hp_erp/config/g2g_taxonomy.php:16` |
| Portfolio: "3,572 job-role tasks across 268 job roles and 128 skills" as a ready library | This is tenant 6's own library at an earlier count (today 3,573 tasks, 270 roles, 129 skills), not the shared catalogue and not something a new customer receives. | dev counts above |
| "Mentor matching" | No such feature. The word "mentoring" appears only as one action-type label in development plans. | `hp_erp/app/Http/Controllers/Api/Competency/DevelopmentPlanController.php:1021,1104`; `g2gv0/components/domain/competency/cm-development-career.tsx:139`; grep of `hp_erp/app`, `hp_erp/routes` and `g2gv0/components/domain/competency` finds nothing else |
| "Check how well a person fits a role" (role fit) | API only. `GET /api/competency/role-fit` ranks employees for a role (`RoleFitController::rank`) but no screen in `g2gv0` calls it. | `hp_erp/routes/api.php:679`; `BE/RoleFitController.php:1-50`; grep of `g2gv0` for `role-fit` finds nothing |
| "Skill heatmap" (departments by skills) | API only. `/api/skill-heatmap` and `/api/skill-heatmap/drill` exist; no screen. The only front-end mention is an entry in the AI chat module catalogue. The same holds for `/competency/workload-heatmap`, `kpi`, `role-similarity`, `coverage-scorecards`, `health-radar`, `skills-management-funnel`, `alignment`. | `hp_erp/routes/api.php:512-518,2639-2646`; `hp_erp/app/Services/SkillHeatmapService.php`; `g2gv0/lib/ai/backend/module-catalog.ts:630-634,701,711` |
| "Link every gap to a development plan or course" | Not proven as a customer-visible chain inside this family. Development plans belong to Talent Management. A gap view exists (My Capability, employee sheet), nothing here promises a plan for each gap. | `FE/cm-my-capability-screen.tsx`; `g2gv0/components/domain/organization/employee-directory-sheets.tsx:458` |
| "Suggested courses for a gap" as AI | Not AI. A mapped course is assigned by rule, or HR gets a request when no course is mapped. It runs through the scheduled command `events:react` (every 10 minutes). The scheduler ledger on dev (`g2g_platform_task_runs`) holds 2 rows in total, last 24 Sep 2026, so a running clock is NOT proven. Do not promise automatic assignment. Tenant 6: `course_competency_map` 13 rows, `capability_course_requests` 0. | `hp_erp/app/Services/Events/CapabilityGapResponder.php:1-60`; `hp_erp/routes/console.php:95-140`; dev query on `g2g_platform_task_runs` |

## 3. Built but must not be sold as more than it is

- **Category Weighting** (Competency Framework > Weighting & Configuration): saves numbers, but nothing reads them when scoring. Only `FrameworkController.php:581-690` and `StudioController.php:1180-1265` touch `s_competency_framework_weights`; gaps use item weights through `ProficiencyService`. The screen says "in scoring": do not repeat it.
- **Workflow & Review tab** (mapping-change approvals): empty queue, 0 rows on tenant 6, and the front end no longer has a way to submit one (`FE/cm-framework-mapping.tsx:201-203`; only `BE/MappingReviewController.php:114` inserts). Framework publishing is approved in the Audit & Activity Center Approvals tab instead.
- **Role Mapping Matrix tab** and the **Mapping Summary** ring: view only, built on the older name-keyed role-skill matrix compared with a master baseline (`BE/StudioController.php:300-352`). Role requirements that gaps use live only in the Role Requirements tab.
- **Dashboard "Job Roles Mapped" and "Role Mapping Completion"**: count roles with role-skill rows (149 of 270 on tenant 6), not roles with competency requirements (9 of 270). Not described as competency coverage in the sheet (`CommandCenterService.php:44-70`).
- **Dashboard click-through buttons** ("View all", "View details", "View all activity", the calendar button): they navigate to `/module/competency-management/<id>/<id>` (`FE/cm-command-center.tsx:76-105,386-391`), a module that is not in the live menu. Only the "Capability Gaps Needing a Course" queue links to a live page. Do not click through in a demo; not tried in a browser.
- **Dashboard quick-create** (Create New, Quick Actions): generic dialog that writes skills, frameworks, assessments, certifications and plans; "Create Skill" writes a flat skill row, not a competency (`FE/cm-command-center.tsx:52-72`; `g2gv0/services/competency/command-center.ts:147-158`). Not described.
- **Audit & Activity Center Version History and Comments tabs**: built, but 0 rows on tenant 6 (no log row carries a field change; comments come from other modules). Not promised.
- **Audit audience**: API allows administrator and HR only (`hp_erp/routes/api.php:968-976`) while the menu rule also shows the row to executive and auditor (`g2gv0/lib/gtg-nav-visibility.ts:35,85`).
- **Task classification totals**: on tenant 6, 3,551 of 3,572 classifications are AI-proposed and only 21 are approved, so the work-composition headline rests on 21 tasks. Say "proposed" for the rest, never "found".
- **AI assessment**: AI marks on written and coding answers are saved at once (scored_by `ai`) and HR can override them; only the rating change waits for a person (`AssessmentScoringService.php:245,568`). Needs the AI service key; 0 attempts on tenant 6.
- **AI gap summary**: generated on opening an employee's competency tab, shown, not saved, nobody approves it (`BE/CompetencyGapController.php:275-310`). Optional: absent if no AI service is configured.
- **AI course outline and slide render** from the Capability Library detail panel (`FE/libraries/course-builder-panel.tsx`): the outline is shown for a person to read before slides are made, but I did not trace what is stored or who approves, and it belongs with the Learning family. Not claimed.
- **ESO downloads "for an agent"** (Markdown) and the executability scores: not described (internal framing).
- **Skill Matching explanation page** (`g2gv0/app/skill-matching/page.tsx`): a stand-alone route, not a sidebar row. Not claimed.
- **Invisible tab** of the Capability Library: 46 shared entries, not per tenant; not described.
- **Edit and delete rights**: creating library rows checks the `add` right, but the update and delete routes for skills, roles, tasks, KASA rows and Invisible rows, and framework create and delete, carry no role check (`hp_erp/routes/api.php:564-565,574-575,606-607,618-619,625-626,799-800`). The sheet makes no "role-based access for edits" promise for these screens. Owner decision needed before a security claim is made.

## 4. Numbers that must not appear unless the lead re-reads them

None of the counts above are in the sheet text. They live only in `owner_to_confirm` (presenter notes). If the tour needs a number, use the dev count with its host named, or leave it out; the production database was not reachable, so catalogue and tenant sizes on production are unconfirmed.
