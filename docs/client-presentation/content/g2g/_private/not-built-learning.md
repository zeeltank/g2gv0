# Never claim: family `learning` (LMS, G2G's employee learning module)

Written 28 Nov 2026. Everything below must stay OUT of the sheets, the tour and the presenter script unless the owner confirms it on the live site. Evidence paths are relative to `C:\Users\MILAN\Downloads\`. Counts come from the DEV database, host 202.47.117.220, database `hp_erp`, tenant `sub_institute_id` 6, SELECT-only, `deleted_at IS NULL` where the table has it. The production database was not reachable. Nothing was run in a browser.

Scope reminder: this family is G2G's EMPLOYEE learning module (menu LMS). It is not Scholar Learn, the school LMS of ScholarClone. The K-12 files in `hp_erp/routes/lms.php` and `hp_erp/app/Http/Controllers/lms/` (except `lms/assignment/assignmentController.php`, which the G2G Assignments screen uses) were not used.

## 0. Tenant 6 on dev: which screens show real data and which are empty or sample

| Screen | What tenant 6 shows on dev | Verdict |
|---|---|---|
| Learning Dashboard | 6 enrolments (3 started, 3 completed), 4 assignments (all completed), 3 achievement definitions of its own plus 1 platform one, 0 earned-badge rows saved. Skill Progress reads `s_skill_matrix` = 0 rows; Calendar reads `calendar_events` = 0 rows | Real rows. Two widgets empty |
| Learning Catalog | 6 active courses (4 capability courses 201-204, 2 product-learning courses 205-206), 8 saved AI outlines (7 drafts from Feb 2026, 1 published on 5 Sep 2026 whose course no longer exists) | Real rows |
| My Learning | 18 modules, 45 lessons, 19 lesson-progress rows, 3 notes, 2 discussions, 9 quiz attempts (7 submitted, 2 open), 2 certificates. Also shows built-in sales-training and presentation cards that are front-end content, not rows | Real rows plus built-in cards (flagged mixed) |
| My Assessment | 1 published skills test, 0 attempts | Real but nobody has sat it |
| Assignments | 4 assignments, all approved and completed; 0 awaiting approval | Real, small |
| Sessions & Calendar | 1 session (27 Aug 2026, past, course since deleted), 2 registrations | Real, past; current week empty |
| Certifications & Records | 2 active certificates | Real, small |
| Capability Gap Inbox | 0 requests, 0 subjects | EMPTY |
| Course Builder | 6 courses with settings, 12 quiz papers, 105 questions | Real rows |
| Administration & Governance | 21 users (11 active), trainers 0, vendors 0, integrations 0, audit log 2,972 rows (newest 21 Oct 2026) | Real users and log; registers empty |
| Assessments | 1 published test, 0 attempts, 0 rating proposals, 0 review cycles, 0 cycle assessments | Mostly empty |
| Simulation Learning | 1 published simulation (Traffic Control Room, imported by a team member 26 Oct 2026), 0 progress rows, 0 platform simulations to switch on | Sample content (flagged mixed) |

## 1. "Suggested courses for a gap" as an AI feature (older draft g2g.json, ai_capabilities): NOT TRUE

| Older claim | What the code shows | Evidence |
|---|---|---|
| "Suggested courses for a gap", level assisted, status LIVE, evidence SuggestedCourseController + CapabilityCourseRequest | `SuggestedCourseController` has one method, `store`, that validates five fields and saves a row with `firstOrCreate`. No AI call, no gap logic. Nothing in g2gv0 calls `/employee/course-suggestions` (grep of `course-suggestions`, `SuggestedCourse` in g2gv0 finds nothing). The `suggested_course` table has 0 rows for tenant 6. `ReactEvents.php:44-51` records that 12 rows in it were typed by a person in February, not made by any reactor | `hp_erp/app/Http/Controllers/Api/SuggestedCourseController.php:15-47`; `hp_erp/routes/api.php:2066`; `hp_erp/app/Console/Commands/ReactEvents.php:44-51`; dev count |
| The gap queue is AI | The Capability Gap Inbox is rule-based: required level minus measured level, grouped per capability; no AI call anywhere in its files | `hp_erp/app/Services/Events/CapabilityGapResponder.php:146-205`; `hp_erp/app/Http/Controllers/Api/Competency/CapabilityCourseRequestController.php:42-119` |
| "Who is suggested for a course" | Real but rule-based and human-triggered: in the Course Builder an authoring role can include everyone below the required level on the capabilities the course is mapped to. Not AI | `hp_erp/app/Http/Controllers/Api/LmsCourseController.php:1181-1323` |

## 2. Automatic course assignment for a gap: do NOT promise it runs on its own

- The assignment is made by the reactor `CapabilityGapResponder`, which only runs inside the command `events:react` (`hp_erp/app/Console/Commands/ReactEvents.php:84-118`). The schedule line says every ten minutes (`hp_erp/routes/console.php:132-139`).
- Proof that a clock runs: none. Dev `g2g_platform_task_runs` holds 2 rows in total, both on 24 Sep 2026 from one laptop host (`events:project` and `events:react`). Dev `g2g_event_delivery` has no row for the consumer `capability_gap_responder` at all (the `learning_assigner` consumer ran once, on 10 Oct 2026). Tenant 6 has no event of type `competency.rating_changed` (the event that starts the chain), no `capability.course_gap_flagged`, no `learning.auto_assigned`. Tenant 6 has 0 rows in `capability_course_requests`.
- Production: not reachable; the scheduler on the live server is not proven. The header of `hp_erp/routes/console.php:76-96` records that scheduled entries once lived in the old Kernel file and never ran; that is why a running clock cannot be assumed.
- Consequences for the deck: do not say "gaps arrive in the inbox on their own", "the course is assigned automatically", "HR is notified" as fact. Say HR works a queue and maps a course; the assignment of people waiting is done by a background step.
- The dialog "Map an existing course" says "Everyone currently waiting on it gets assigned automatically" (`g2gv0/components/domain/lms/gap-inbox/map-existing-course-dialog.tsx:140-141`). In code, mapping saves the link and marks the request done at once (`hp_erp/app/Http/Controllers/Api/Competency/CourseCompetencyMapController.php:129-250`), but the assignments are made later by the reactor (`CapabilityGapResponder.php:214-263`).
- Possible defect, read in source only, never run: the reactor writes the assignment status text `assigned` (`CapabilityGapResponder.php:306`) while the Assignments screen uses Not Started, In Progress, Completed and Overdue (`hp_erp/app/Http/Controllers/lms/assignment/assignmentController.php:169-178, 280`), and its "already assigned" check looks for `assigned`, `in-progress`, `pending` (`CapabilityGapResponder.php:286-292`). A person already assigned the course on the Assignments screen could get a second row; a gap-assigned row would miss the Not Started count.
- Reminder emails for due assignments (`ScanLearningAssignmentsDue`, daily 07:30, `routes/console.php:168-175`) depend on the same scheduler. Not described. The command's own header says the overdue notice is held back on purpose (`hp_erp/app/Console/Commands/ScanLearningAssignmentsDue.php:35-45`).

## 3. "Completion raises proficiency" (portfolio G2G-04, older draft): only a narrow part is real

What IS built (read in source): passing a COURSE QUIZ, on a course mapped to a capability, with the author's switch "Update capability records when a learner passes" on, raises the learner's rating on the mapped capabilities. A self-rating can be superseded, an assessor's rating never; a result that would lower a rating stays a proposal; every change is written to the rating history (`hp_erp/app/Services/Lms/QuizScoringService.php:479-665`; `hp_erp/app/Services/Competency/RatingWriter.php:60-92`). Named only in the Course Builder and My Learning items with these limits.

What must NOT be claimed:

- Completing, finishing or marking a course complete does not touch any rating. `completeCourse` updates enrolment and assignment status only (`hp_erp/app/Http/Controllers/Api/LmsLearningController.php:1746-1795`).
- The switch is OFF by default (`hp_erp/database/migrations/2026_09_05_100100_add_lms_quiz_rating_provenance.php:77-80` default 0; `g2gv0/hooks/use-course-builder.ts:93`). On dev all 6 tenant-6 courses have it off (`lms_course_settings`). Course 205-206 and 201-204 are not mapped to any capability: `course_competency_map` has no row for course ids 198-210.
- The 13 `course_competency_map` rows for tenant 6 point at course ids 45, 47, 123, 126, 127, 132-135, 180, 181 that no longer exist in `sub_std_map`, and 9 of the 13 point at competency ids 397-405 that do not exist either. They are orphans, not working mappings. (`hp_erp/app/Services/Dashboard/MeDashboardService.php:35-36` records the same fact in its header; a query of `competency` for ids 397-405 returns no row on dev.)
- No rating with source `lms_quiz` exists on any tenant on dev (`competency_kasba_rating`, `competency_rating_history`). `lms_course_competency_effectiveness` holds 5 tenant-6 rows from earlier quiz attempts (courses 198, 174, 202, 204, 201), which shows the measuring half ran once in Sep/Oct; no proposal row exists for tenant 6 today (`competency_assessment_rating_proposal`: 0 rows).
- Deciding a quiz-sourced proposal under Assessments > Rating proposals: the list query does not filter by source and joins the test table on `test_id`, which for a quiz row holds a paper id from a different table (`AssessmentReviewController.php:405-418`); approving writes a rating with no item key (`AssessmentScoringService.php:568-660`). Not exercised; do not claim a person can approve a lowered quiz result.
- No test covers `QuizScoringService`, `CapabilityGapResponder` or `CourseCompetencyMapController` (grep of `hp_erp/tests`).
- The portfolio screen labels G2G-04 "In development" (`hp_erp/config/portfolio_seed_data.json:113-136`, `readiness_confirmed: false`). The sheet describes only the parts above; it carries no status word.
- A course published by Build with AI is mapped at target level 3; no screen lets an author set a target level (`course-competency-inline-panel.tsx:105-118`).

## 4. Course Builder and Catalog: controls that exist but must not be sold

| Control | What the code shows | Evidence |
|---|---|---|
| "Enable Re-certification Alerts" ("Notify learners before their certificate expires") | Saved to `lms_course_settings.recert_alerts`; nothing reads it. The expiry scan reads Talent certifications (`s_competency_certifications`), not course certificates | `g2gv0/components/domain/lms/course-builder/create-course-page.tsx:1387-1411`; grep of `recert_alerts` in `hp_erp/app` finds only `LmsCourseController.php`, `AiCourseController.php` and a seeder; `hp_erp/app/Console/Commands/ScanCertificationExpiry.php:110` |
| Course prerequisites | Checked at enrolment, but no screen sets them: the builder holds the list in state and never shows an editor. 0 rows in `lms_course_prerequisites` for tenant 6 | `hp_erp/app/Http/Controllers/lms_course_enroll/LmsCourseEnrollController.php:235-262`; `g2gv0/components/domain/lms/course-builder/create-course-page.tsx:135`; `g2gv0/hooks/use-course-builder.ts:399` |
| Target level of a mapped capability | No screen sets it (see section 3) | `course-competency-inline-panel.tsx:105-118`; `CourseCompetencyMapController.php:187-213` |
| "Written answer: marked by AI, held for a person when it cannot be" | The AI marks; an unmarked answer stays unscored and blocks the certificate. No LMS screen or route lets a person mark a course-quiz response. The Assessments console marks skills-test answers, a different table | `hp_erp/app/Services/Lms/QuizScoringService.php:352-420`; `hp_erp/app/Http/Controllers/Api/LmsLearningController.php:143-185`; grep of `lms_quiz_response` in `hp_erp/app`, `hp_erp/routes` |
| "Global Assessment Rules: Minimum Passing Score (%)" | Real field; the number is not quoted (no percent in the deck) | `create-course-page.tsx:1221` |
| AI quiz questions "reviewed and approved" | Not true. They are saved straight into the quiz; the author can edit or delete them but there is no approval step | `hp_erp/app/Http/Controllers/Api/LmsAssessmentController.php:873-923` |
| Sequential unlock, mandatory flag, discussion switch | Stored in `lms_course_settings`; their effect was not traced; not described | `hp_erp/app/Http/Controllers/Api/AiCourseController.php:682-703` |

## 5. Assessments page: tabs that must not be described

The page title is "Assessment & Calibration Workspace". Only the AI test generator, the assessment console (tests, results, rating proposals) are described.

- Review Cycles list, Participant Ratings, Calibration, Approvals, Closed Cycles: a cycle can be created with a name and dates, but no screen adds people to a cycle (the only writer of `s_competency_assessments` rows from the front end is the Employee Profiles "request reassessment" action, which sends no `cycle_id`: `g2gv0/services/competency/employee-profiles.ts:200-209`). Approve, Calibrate and Reject only set `review_status` on the row and write an activity-log line; no rating changes (`hp_erp/app/Http/Controllers/Api/Competency/AssessmentCycleController.php:397-440`). "View Configuration" and "More Filters" are disabled (`cm-assessment-workspace.tsx:231-241`). Tenant 6: 0 cycles, 0 cycle assessments (all tenants: 2 cycles, 142 assessments).
- Security observation: the cycle routes carry no role check apart from the review route (`hp_erp/routes/api.php:628-645`), so any signed-in user can list or create review cycles.
- Candidate Assessments tab (hiring-test rules and the list of tests sent): built, allowed for administrator, hr_manager, hr_executive and recruiter (`routes/api.php:432-440`); it belongs to Recruitment and is covered in the Talent sheets, so it is only mentioned, not described, here.
- The sidebar row "Assessments" is held by the Employee profile on dev; the generator and console calls need an authoring role, so an Employee opens a page whose main panels return errors (not tried in a browser).

## 6. Administration & Governance: parts left out

- Roles & Permissions tab: reads `tblmenumaster` and writes `tblgroupwise_rights`, the older tables. The G2G sidebar and the `anyaccess` / `platformright` gates read `tblmenumaster_g2g` and `tblgroupwise_rights_g2g`. Dev counts differ (`tblgroupwise_rights` 174 rows for tenant 6, `tblgroupwise_rights_g2g` 538), so they are different tables. Saving the matrix here does not change the G2G sidebar. Evidence: `hp_erp/app/Http/Controllers/Api/LmsGovernanceController.php:992, 1090-1102`; `hp_erp/app/Support/MenuRight.php:9-45`. The working screen is Organizational Management > User Management > Role & Permissions.
- Integrations tab: a register (provider, status, settings). Rows are not used to connect to anything; the only reader is a status label on the health tile and the Platform integrations summary (`LmsGovernanceController.php:1286-1300`; `hp_erp/app/Http/Controllers/Platform/IntegrationController.php:500-514`). Not described. 0 rows on tenant 6. The only connect flow that would fill it, the calendar sign-in controller, is a deliberate stub that answers "not configured" (`hp_erp/app/Http/Controllers/NangoController.php:7-24`; routes `hp_erp/routes/api.php:2684-2685`), so a row can only be typed by hand.
- Vendors: a register with no consumer found (`lms_vendors` is read only by the Governance and Partner controllers). Described only as "a register".
- System health tiles (email, storage, SSO, active tokens): read-only status lines; not described.
- Default days for gap-assigned courses: the setting is real, saved by `PUT /competency/studio/remediation-config` (`routes/api.php:880`), read by `RemediationDueDate`, but its only consumer is the reactor in section 2.
- The audit log is the organisation-wide audit projection; the projector `events:project` is not proven to run (newest tenant-6 row 21 Oct 2026).

## 7. Simulation Learning: what is and is not available

- Simulations on dev: tenant 6 has 1 (Traffic Control Room, 2D board, back-end design, 4 missions). Tenant 7 has 4 (How the Eye Sees, Projectile Lab, Pendulum Lab, Ramp Lab) with 3D models; they belong to tenant 7 and tenant 6 cannot see them. The platform library (rows with no organisation) holds 0 simulations, so Add > G2G library is empty on dev. The platform asset table holds 53 models, 28 images and 2 HDR files with no organisation; the 3D files are served from private object storage (`SimulationStore::ASSET_DISK = 'digitalocean'`, `hp_erp/app/Services/Lms/SimulationStore.php:56`).
- Do not promise 3D to a customer until their own simulation is imported with its models; a 3D simulation needs the storage disk configured on the server and the model files uploaded.
- Progress is what the player reports and the server records unverified; it never changes a competency record (`hp_erp/app/Http/Controllers/Api/LmsSimulationController.php:28-31`). Do not call it a score or an assessment.
- No AI generates simulations; they are imported specification packages (`g2gv0/components/domain/lms/simulations/create-simulation-tab.tsx`).
- The older-draft line "Practise with simulation learning" is fine as a feature; "interactive 3D" is true for the tenant-7 simulations only.
- Read for orientation only, not used as evidence: the simulation project documents named in the brief.

## 8. Certificates and records

- Auto-issue on a course-completed event: the reactor `CertificateIssuer` mints a certificate when `course.completed` is read, but that depends on `events:react` (section 2) and the event is only raised when lessons, registered sessions and the quiz are all done (`LmsLearningController.php:1797-1830`). The learner's Claim certificate button works at once and is what the sheet describes (`LmsLearningController.php:2353-2420`).
- Renewal alerts: none are sent (section 4). The Renewals Due tab only lists.
- Talent Management > Certifications and My Certifications are a different register (`s_competency_certifications`); do not mix the two in the deck.
- The public verify endpoint returns the learner's name for anyone holding a code; it is public by design (`LmsLearningController.php:1899-1951`).

## 9. Learning Dashboard and My Learning: parts left out

- Peer Comparison (rank and percentile against colleagues), Learning Streak, Skill Progress (reads `s_skill_matrix`, 0 rows), Calendar widget (reads `calendar_events`, 0 rows): not described. Peer rank needs the owner's decision before it is shown to customers.
- "Completed" set from the dashboard is the learner's own declaration (`PUT /enroll`), not proof; the certificate gate is stricter.
- Sales row, built-in sales-training cards, client-presentation card and the interactive course player hosted on an external course-storage address: not described, as the lead asked (`g2gv0/components/domain/lms/delivery/learning-delivery-workspace.tsx:46-63, 282-290`).
- LMS reports (Employee Analysis, Quiz Progress, Question-wise): built, but they sit under a separate Reports module (dev menu rows 125, 151-153), not in the captured LMS menu; they belong to the Insight and Reports family, not here.

## 10. Security observations found while reading (not for the deck; for the owner)

1. `GET /enrolled_courses?user_id=X` and `POST /enroll` take the user id from the request; any signed-in user can list or change a colleague's enrolment in the same organisation, including recording a `completed` status without the enrolment rules (`hp_erp/app/Http/Controllers/lms_course_enroll/LmsCourseEnrollController.php:55, 391-450`).
2. `GET /lmsAssignment` (and stats, enrollments, learners), `POST /lmsAssignment/updateStatus`, `bulkUpdateStatus` and `import` need only a sign-in; an Employee holding the Assignments sidebar row can read every assignment in the organisation and change statuses (`hp_erp/app/Http/Controllers/lms/assignment/assignmentController.php:65-70, 160-165, 327-345, 373-380, 818-823`; front end gates only the review buttons, `learning-assignments.tsx:535`).
3. Review-cycle list and create routes have no role check (`hp_erp/routes/api.php:628-645`).
4. The Governance permission matrix writes the wrong rights table (section 6), so an administrator may believe a right was changed when it was not.
5. The sidebar rows Capability Gap Inbox, Assessments and Assignments are held by the Employee profile on dev while some or all of their calls need an authoring role or leak organisation data (menu ids 475, 155, 81; `tblgroupwise_rights_g2g`).
