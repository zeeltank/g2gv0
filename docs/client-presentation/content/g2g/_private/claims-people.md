# Claims: family `people` (People Operations: Organizational Management + HRIT Management)

Written 28 Nov 2026. One row per sentence of `part-people.json`. Tags: **verified** = I opened the file or ran the query; **read in source** = path:line read in code, not run in a browser. Nothing is tagged inferred: anything I could not support was dropped or moved to `not-built-people.md`.

Database used for every number: the DEV database, host **202.47.117.220**, database `hp_erp`, SELECT-only, tenant `sub_institute_id` 6, soft-deleted rows excluded (`deleted_at IS NULL`) wherever the table has that column. The production database was not reachable. The helper was a read-only PHP PDO script that refuses anything but SELECT/SHOW/DESCRIBE (scratchpad `people-q.php`); credentials were parsed from `hp_erp/.env` inside the script and never printed. Nothing was run in a browser and no server was started, so every "screen does X" row is **read in source**.

Paths are relative to `C:\Users\MILAN\Downloads\`. Abbreviations: `ORG` = `g2gv0/components/domain/organization`, `HRIT` = `g2gv0/components/domain/hrms/hrit`, `API` = `hp_erp/routes/api.php`, `HRMS` = `hp_erp/routes/hrms.php`, `CTL` = `hp_erp/app/Http/Controllers`.

## Menu and visibility (applies to all items)

| Claim | Evidence | Tag |
|---|---|---|
| The two modules and their rows exist in the live menu: Organizational Management (Guided Setup; Organization Setup > Organization Profile, Department Management, Shift Master, My Department Documents; User Management > Employee Directory, Role & Permissions; Compliance & Discipline > Compliance Library, Disciplinary Library; Readiness Gates) and HRIT Management (Attendance Management 5 screens, Leave management 4, Payroll Management 11, My HR, Expense Management 7, Travel Visit). | `g2gv0/docs/client-presentation/content/g2g/g2g-menu-2026-11-28.json` lines 11-75 and 378-525 | verified |
| Every row maps to a component; none is hidden by the front end. Org rows: `g2gv0/hooks/content-map-m1.ts:20-30`; `g2gv0/lib/gtg-navigation.ts:41-55`. HRIT rows: `g2gv0/hooks/content-map-m5.ts:66-101`. Guided Setup is a standalone page `g2gv0/app/organization/setup/page.tsx`. | files named | read in source |
| `g2gv0/lib/gtg-nav-visibility.ts` is documentation only (no caller); who sees a sidebar row is `tblgroupwise_rights_g2g`, and who reaches data is each route's `profile:` / `hrit.role:` gate. | `g2gv0/lib/gtg-nav-visibility.ts:150-178` (comment) | read in source |
| Tenant 6 sidebar rights per row (who holds can_view) and the 9 profile ids and role keys. | query on `tblmenumaster_g2g` x `tblgroupwise_rights_g2g` (sub_institute_id '6') and `tbluserprofilemaster` (sub_institute_id 6) | verified |

## Family sheet

| Sheet | Field | Sentence | Evidence | Tag |
|---|---|---|---|---|
| family | summary | Set up the organisation, its people and roles, then run attendance, leave, payroll screens, expense claims and field trips from the same employee records. | One row per person in `tbluser` feeds every screen: directory `CTL/HRMS/EmployeeDirectoryController.php:140-190`; attendance `hrms_attendances.user_id`; leave `hrms_emp_leaves.user_id`; payroll `employee_salary_structures.employee_id`; expense `hrms_expense_claims.employee_id`; travel `hrms_travel_visits` (tables seen with SHOW COLUMNS / SHOW TABLES) | verified (tables) / read in source |
| family | problem | Employee records, working hours, leave and pay sit in separate files, so nobody can answer simply who works where, when, and what they are owed. | Customer problem statement, no product claim | read in source |
| family | benefit | Organisation structure, attendance, leave and pay records could become easier to keep in one place, with each person seeing only what their role allows. | "could become" wording. Role limits: `API:1141-1190` (attendance), `HRMS:68-123` (payroll), `API:3618-3640` (My HR), `CTL/HRMS/ExpenseClaimController.php:13-31` | read in source |
| family | technology 1 | Role-based access | `hp_erp/app/Support/RoleKey.php:25-67` (nine role keys, route aliases); rights matrix `g2gv0/services/organization/role-permissions.ts:65-140`; gates quoted per item | read in source |
| family | technology 2 | Approval steps for leave and expenses | Leave: `hrms_leave_approval_steps` table (SHOW TABLES), `CTL/Api/Leave/LeaveRequestApiController.php:296-444`, `ApprovalChain.tsx` in `HRIT/leave-management/leave-requests/components/`; expense: `CTL/HRMS/ExpenseClaimController.php:13-31` | read in source |
| family | technology 3 | Reports and CSV exports | Leave CSV `HRIT/leave-management/leave-reports/page.tsx:342-408`; bank advice CSV `HRIT/payroll-management/payroll-bank-report/page.tsx:65-70`; salary structure CSV `HRIT/payroll-management/salary-structure/page.tsx:162,185`; directory CSV `ORG/employee-directory.tsx:303`; department CSV `CTL/HRMS/DepartmentManagementController.php:791-846` | read in source |
| family | technology 4 | Rule-based readiness checks | `hp_erp/app/Services/Readiness/ReadinessGateRecomputer.php:62-73` (five gates with fixed thresholds) | read in source |
| family | workflow 1-5 | Set up organisation / Add people and roles / Record attendance and leave / Run payroll / Settle expenses | Guided Setup `g2gv0/app/organization/setup/page.tsx`; directory + roles `ORG/employee-directory.tsx`, `ORG/role-permissions.tsx`; attendance and leave pages; payroll `HRIT/payroll-management/monthly-payroll/page.tsx:52`; expenses `HRIT/expense-management/my-expenses/page.tsx:26` | read in source |
| family | ai 1 | AI writes a short competency summary for a manager; shown, not saved. | `CTL/Api/Competency/CompetencyGapController.php:270-312` returns the text in the response and writes nothing; shown on the Competency tab `ORG/employee-directory-sheets.tsx:455-480, 964-972`; 503 when no AI model is configured (line 289-291) | read in source |
| family | ai 2 | AI rewrites pasted procedure text the parser cannot read; a person reviews it. | `CTL/HRMS/DepartmentProcessController.php:64-136`: the deterministic parser runs first, AI is used only when it reports issues and `use_ai` is set, and its answer is re-parsed; the spec is returned for review before Apply to Canvas / Assign and Publish; button `ORG/department-management/process-source-panel.tsx:498-499` | read in source |
| family | ai 3 | AI suggests subject and summary for uploaded files; saved without approval. | `hp_erp/app/Jobs/ProcessDocumentPipelineJob.php:216-243` writes subject, keywords, summary, confidence on the document row; `document_type` only when blank, title only when not typed; `hp_erp/app/Services/Documents/Understanding/DocumentClassificationService.php:5-50` (AI, rule-based fallback). No approval step exists. Detail in `owner_to_confirm` of people-my-department-documents | read in source |

## people-guided-setup (Guided Setup)

| Field | Sentence | Evidence | Tag |
|---|---|---|---|
| summary | A step-by-step checklist for setting up a new organisation, with each step counted from the organisation's own records. | `g2gv0/app/organization/setup/page.tsx:180-221,291-357`; `CTL/Api/Organization/OrganizationSetupController.php:14-38,60-82` | read in source |
| problem | New organisations do not know what to set up first, and nobody can tell what is already done. | Customer problem statement; product answer `OrganizationSetupController.php:50-82` | read in source |
| features 1 | Six steps: profile, roles, modules, departments, people, capability | `OrganizationSetupController.php:60-67` and step builders `141-305` | read in source |
| features 2 | Each step ticks itself from your own records | counts at read time: `OrganizationSetupController.php:143,172,209-216,243,261-264,289-293`; nothing stored `page.tsx:51-61` | read in source |
| features 3 | Create the nine standard roles with one button | `page.tsx:124-143,310-321`; `OrganizationSetupController.php:84-129`; `API:1408` | read in source |
| features 4 | Choose which modules the organisation switches on | `page.tsx:145-160,308-309`; `API:1481-1482` (`profile:admin`) | read in source |
| features 5 | Back, Skip and Continue on every step | `page.tsx:193-219` | read in source |
| technology 1 | Setup status counted from your own records | as features 2 | read in source |
| technology 2 | Role-based access | creating roles and choosing modules `profile:admin` `API:1408,1481-1482`; sidebar row Admin only on tenant 6 (query) | read in source / verified |
| benefit | A new organisation could become easier to set up in the right order, with nothing to remember or tick by hand. | "could" wording; `page.tsx:92-94` opens at the first outstanding step | read in source |
| workflow 1-4 | Open checklist / Open a step / Do the work / Return and review | `page.tsx:119-122,291-357` and the Review pane `243-290` | read in source |
| data | live | Tenant 6: org_details row filled; 9 of 9 role keys present in `tbluserprofilemaster`; Admin sees 10 of 10 top-level modules; `hrms_departments` 7 live; `tbluser` 21; `competency` 22, `competency_kasba_item` 60 | verified |
| owner_to_confirm: legacy link | Step 6 link `/module/competency-management/competency-library` | `OrganizationSetupController.php:303`; fallback `page.tsx:333-345` | read in source |
| owner_to_confirm: access | status open to any member; roles and modules admin only | `API:1407-1408,1481-1482` | read in source |

## people-organization-profile (Organization Profile)

| Field | Sentence | Evidence | Tag |
|---|---|---|---|
| summary | The organisation's legal identity in one place: registration, tax numbers, address, contacts, logo, sister companies and a structure preview. | cards: Company Logo `ORG/organization-information.tsx:704`, Company Details `767-790`, Contact `805`, Address `828`, Sister Companies `842`, Structure Preview `905` | read in source |
| problem | Company details are scattered across files and old documents, so staff and documents quote different names and numbers. | Customer problem statement | read in source |
| features 1 | Legal name, registration number, industry, organisation type | `organization-information.tsx:772-790`; save `CTL/Api/Organization/OrganizationProfileController.php:198-262` | read in source |
| features 2 | GSTIN, PAN and Udyam numbers on record | `organization-information.tsx:786-788`; `org_details` columns gstin, pan, udyam_registration_no (SHOW COLUMNS) | verified |
| features 3 | Registered address, contact details and company logo | `organization-information.tsx:704,805-835`; `OrganizationProfileController.php:98-141,264-310` | read in source |
| features 4 | Add sister companies or branches | `organization-information.tsx:132-243,842-870`; validation `OrganizationProfileController.php:247-259`; table `org_sister_details` (query) | read in source |
| features 5 | Structure preview built from your real departments | `organization-information.tsx:283-285,345-392,905-925` (reads `/departments-management`) | read in source |
| technology 1 | Role-based access (administrator edits) | Edit shown only when access is `full` (administrator) `organization-information.tsx:610,661-664`; matrix `g2gv0/types/role.ts:98-104` | read in source |
| benefit | Company details could become easier to keep right in one place, and other screens and documents could quote the same record. | "could" wording; quoted on documents per `OrganizationSetupController.php:136-139`; employer PAN and TAN printed on the Form 16 screen `HRIT/payroll-management/form-16/page.tsx:263-264` | read in source |
| workflow 1-4 | Open profile / Edit details / Upload logo / Add sister companies | `organization-information.tsx:610-664,704,842` | read in source |
| data | live | Tenant 6 `org_details`: 1 row, name, CIN, industry, address, logo present, GSTIN empty; `org_sister_details` 1; `hrms_departments` 7 live | verified |
| owner_to_confirm: edit rights | UI edit for administrator only; endpoint accepts administrator, hr_manager, hr_executive | `types/role.ts:98-104`; `API:1498-1499` | read in source |

## people-department-management (Department Management)

| Field | Sentence | Evidence | Tag |
|---|---|---|---|
| summary | The organisation's departments as a tree and list, each with a head, headcount, employees, job roles, documents and working rules. | `ORG/department-management/department-detail-page.tsx:78-85,451-473` (tabs Overview, Employees, Job Roles, Process, Org Signals, Documents); list `department-list.tsx`; index returns head name and headcount `CTL/HRMS/DepartmentManagementController.php:34-56` | read in source |
| problem | Reporting structure lives in people's heads, so nobody can see who heads which department or who works in it. | Customer problem statement | read in source |
| features 1 | Department tree and list with head, parent and headcount | `DepartmentManagementController.php:34-56,97-150`; `department-list.tsx:353-424,779` | read in source |
| features 2 | Add, edit and reorder departments; export the list | add `department-list.tsx:666`; create wizard `department-create-wizard.tsx`; edit `edit-department-dialog.tsx`; reorder `department-list.tsx:582-588` and `API:1640`; export `department-list.tsx:567-569,669`, `DepartmentManagementController.php:791-846` (CSV) | read in source |
| features 3 | Delete or merge a department after seeing what is attached | `department-delete-merge-dialog.tsx:36-265`; impact `DepartmentManagementController.php:440-474`; merge `475-589`; routes `API:1654-1658` | read in source |
| features 4 | Move employees in and out; each move is logged | `department-employees-panel.tsx:181,246,274,384`; `DepartmentManagementController.php:902,912-926,1086` (`s_mobility_transfers` row per employee); routes `API:1648-1651` | read in source |
| features 5 | Per-department job roles, process maps, SOPs, policies and rules | tabs `department-detail-page.tsx:461-465`; `process-tab.tsx:9-14` (Processes, SOPs, Policies, Rules); `department-job-roles-panel.tsx`; routes `API:1876-1936`; tables exist (query) | read in source / verified |
| technology 1 | Role-based access | writes `anyaccess:admin+hr, page@view` `API:1637-1694`; screen rules `types/role.ts:105-120` | read in source |
| technology 2 | Process maps saved in versions | history and restore routes `API:1925-1927`; `process-canvas-builder.tsx:455,969` | read in source |
| benefit | Department structure and ownership could become easier to see and keep current, with every employee move on record. | "could" wording; move log as features 4 | read in source |
| workflow 1-4 | Add department / Assign head / Move employees / Attach roles and rules | `department-list.tsx:666`; head `DepartmentManagementController.php:590`; moves; tabs as above | read in source |
| data | live | Tenant 6: `hrms_departments` 7 live, 6 top level, all with head_user_id; `department_processes` 2 (both draft), `department_rules` 4, `department_sops` 0, `department_policies` 0, `department_process_runs` 0; `g2g_signals` 11 | verified |
| owner_to_confirm: security | structure writes accept Employee-profile token when it holds View; SOP/policy/rule/process routes have no role check | `API:1637-1694` (`anyaccess`), `hp_erp/app/Http/Middleware/RequireAnyAccess.php:7-30`; `API:1876-1936`; controllers call only `resolveApiIdentity` (grep); tenant 6 rights row 13: profiles 16, 17, 18 | read in source / verified |
| owner_to_confirm: Org Signals | signals tab, manual runs only | `ORG/department-management/department-signals-panel.tsx:33-35,131-163`; `g2g_signal_runs` tenant 6: 3 latest all trigger 'manual', last 1 Oct 2026 (query) | read in source / verified |

## people-shift-master (Shift Master)

| Field | Sentence | Evidence | Tag |
|---|---|---|---|
| summary | A list of named shifts with start and end times, break and grace minutes, that HR can assign to employees. | `ORG/shift-master.tsx:56-60,18-41`; `CTL/HRMS/ShiftController.php:9-31`; assign route `API:1718` | read in source |
| problem | Working hours are agreed verbally or kept in spreadsheets, so nobody has one named list of shifts. | Customer problem statement | read in source |
| features 1 | Add, edit and delete named shifts | `shift-master.tsx:56-60`; routes `API:1716-1721` | read in source |
| features 2 | Start and end time, break and grace minutes, colour | form state `shift-master.tsx:18-41`; columns `ShiftController.php:24-28` | read in source |
| features 3 | Overnight shifts and paid hours worked out for you | `shift-master.tsx:44-55` (span over midnight, minus break); `is_overnight` column `ShiftController.php:25` | read in source |
| features 4 | Set a shift inactive to hide it from new use | `ShiftController.php:19-22`; Switch `shift-master.tsx:12` | read in source |
| features 5 | Move selected employees to a shift from the directory | `ORG/employee-directory-parts/bulk-actions-bar.tsx:40,138`; assign `ShiftController.php:201-232` | read in source |
| technology 1 | Role-based access (HR edits) | `API:1713-1722` (`api.token`; writes `profile:admin,hr`) | read in source |
| benefit | Shift names and timings could be kept in one list, so employee profiles could show the same shift everywhere. | "could" wording; profile and directory show the shift `EmployeeDirectoryController.php:171-174,180` | read in source |
| workflow 1-4 | Add shift / Set times / Assign employees / Review headcount | headcount per shift `ShiftController.php:50-67` | read in source |
| data | mixed | Tenant 6 `hrms_shifts`: 8 rows identical to the seeder list `hp_erp/app/Console/Commands/SeedHritDemoData.php:70-79`; `tbluser.shift_id`: 9 on id 1, 2 on id 5, 10 null | verified |
| owner_to_confirm: shift not read by attendance or pay | grep of `hp_erp/app` for `shift_id|hrms_shifts` outside ShiftController, EmployeeDirectoryController, the seeder: only an unrelated LMS join `CTL/lms/lms_apiController.php:448-454`; attendance reads roster columns `CTL/Api/Attendance/AttendanceTrackingApiController.php:395-416`, `AttendanceAdminController.php:501-502` | verified (grep) |

## people-my-department-documents (My Department Documents)

| Field | Sentence | Evidence | Tag |
|---|---|---|---|
| summary | Each employee's own department's shared document space: folders, upload, search, preview and download of files. | `g2gv0/components/domain/documents/my-department-documents.tsx:68-90`; `CTL/Documents/MyDepartmentDocumentsController.php:12-35,62-96`; routes `API:2478-2480` | read in source |
| problem | Department files sit in personal drives and chats, so colleagues cannot find the current version of a document. | Customer problem statement | read in source |
| features 1 | Folders for your own department, created and moved by you | `my-department-documents.tsx:372-404,426-450` (create, delete, move folder) | read in source |
| features 2 | Upload one or many files, or whole folders | `my-department-documents.tsx:253,479`; `g2gv0/components/domain/documents/document-folder-upload.ts:1-6` | read in source |
| features 3 | Search finds words inside the uploaded files | `hp_erp/app/Services/Documents/Search/DocumentSearchService.php:15,75,228,278-310`; extractors `hp_erp/app/Services/Documents/Extraction/` (Pdf, Docx, Excel, Pptx, Odt, LegacyOffice, PlainText) | read in source |
| features 4 | Grid or list view, preview and download | `my-department-documents.tsx:35,94,353-370,524-532`; `DocumentViewer` import line 12 | read in source |
| features 5 | Shows only your own department's files | department taken from the caller, never the request: `MyDepartmentDocumentsController.php:12-35,69-75` | read in source |
| technology 1 | Text read from files for search | as features 3; `TextExtractionManager.php:36-40` | read in source |
| technology 2 | Department scope taken from your own record | `MyDepartmentDocumentsController.php:63-75` | read in source |
| benefit | Teams could find the current department files in one place, without asking colleagues for the latest copy. | "could" wording | read in source |
| workflow 1-4 | Open department space / Create folder / Upload files / Search and open | `my-department-documents.tsx:253,372,479,615` | read in source |
| data | live (empty on dev) | Tenant 6 `document_library`: 32 live, 31 done and 1 processing, 0 with a department; `document_folders` 3 live, 1 tagged to department 319 (not a tenant-6 department id) | verified |
| owner_to_confirm: AI on upload | classification saved without approval | `ProcessDocumentPipelineJob.php:216-243`; OCR provider the vision OCR provider class in `hp_erp/app/Services/Documents/Extraction/` (an AI vision step; vendor not named here or in the sheet) | read in source |

## people-employee-directory (Employee Directory)

| Field | Sentence | Evidence | Tag |
|---|---|---|---|
| summary | A searchable list of everyone in the organisation, with a full record behind each person and tools to add, move and suspend people. | `ORG/employee-directory.tsx:104-107,201-232,461-492,513-519`; `CTL/HRMS/EmployeeDirectoryController.php:140-290` | read in source |
| problem | Employee details live in several files, so HR cannot quickly find a person, their role, department or manager. | Customer problem statement | read in source |
| features 1 | List, grid and reporting-line network views with filters | views `employee-directory.tsx:112,461-488,538-553`; network from `reporting_manager_id` `ORG/employee-directory-parts/network-view.tsx:48-67`; filters search, department, job role, status `employee-directory.tsx:104-107,201-232` | read in source |
| features 2 | Add an employee and issue a sign-in invite | `ORG/employee-directory-parts/add-employee-sheet.tsx:186-203`; `hp_erp/app/Services/HRMS/EmployeeFactory.php:209-220`; route `API:1843` | read in source |
| features 3 | Record tabs: personal, attendance, documents, job role, competency, certificates | `ORG/employee-directory-sheets.tsx:115-152` (nine tabs) and panels `819-1018` | read in source |
| features 4 | Select many to move department or shift, or export | `employee-directory-parts/bulk-actions-bar.tsx:99-160`; export `employee-directory.tsx:303,519` | read in source |
| features 5 | Suspend or restore access for one or many | `employee-directory.tsx:290,344-348`; `bulk-actions-bar.tsx:99,152-161`; status route `API:1845` | read in source |
| technology 1 | Role-based access | writes `API:1804-1870` (`profile:admin,hr`) | read in source |
| technology 2 | Personal details hidden from colleagues by preference | `hp_erp/app/Services/Account/ProfileVisibility.php:8-44`; applied `EmployeeDirectoryController.php:284` | read in source |
| technology 3 | AI competency summary for managers, shown not saved | as family ai 1 | read in source |
| benefit | HR could find any person and their role, manager and department faster, and keep one record per employee. | "could" wording | read in source |
| workflow 1-4 | Search or filter / Open employee / Edit record / Move or suspend | as features | read in source |
| data | live | Tenant 6 `tbluser` not deleted: 21; status 1: 11; reporting_manager_id set: 9; jobtitle_id set: 21; last_login set: 10 | verified |
| owner_to_confirm: dead "under construction" message | condition lists all nine ids | `employee-directory-sheets.tsx:1020,1025` vs `115-152` | read in source |
| owner_to_confirm: import | CSV only, headings = column names, no role check, unknown headings insert rows holding only the tenant id | `hp_erp/app/Http/Controllers/Api/UserImportController.php:21-110`; `API:2649`; dialog `ORG/employee-directory-parts/import-employees-dialog.tsx:94-120,148-153` | read in source (not run: it writes) |
| owner_to_confirm: invite | email when email is set up, else a copyable link | `EmployeeFactory.php:209-220`; `EmployeeDirectoryController.php:815-880` | read in source |

## people-role-permissions (Role & Permissions)

| Field | Sentence | Evidence | Tag |
|---|---|---|---|
| summary | Choose a role and tick what it can see and do on every menu row, then save; new roles can be added. | `ORG/role-permissions.tsx:63-80`; hook `g2gv0/hooks/use-role-permissions.ts:47-152`; service `g2gv0/services/organization/role-permissions.ts:65-140` | read in source |
| problem | Without per-role rights, everyone sees every screen, or access is changed by hand each time someone joins. | Customer problem statement; "a profile with no rights rows is unfiltered" `role-permissions.ts:17-24` | read in source |
| features 1 | One list of roles for your organisation | `role-permissions.ts:68-75` (`ajax_user_profiles_g2g`) | read in source |
| features 2 | Tick View, Add, Edit and Delete for each menu row | `RightsRow` `role-permissions.ts:50-57`; `ORG/role-permissions-matrix.tsx` | read in source |
| features 3 | Tick a whole module column or row at once | `use-role-permissions.ts:139-147` (`toggleNodeAll`, `toggleModuleColumn`) | read in source |
| features 4 | Saving changes what that role sees in the sidebar | `use-role-permissions.ts:47-55`; `ORG/role-permissions.tsx:23-29` | read in source |
| features 5 | Add a new role with a name and description | `role-permissions.tsx:63-80`; `use-role-permissions.ts:125-152`; `CTL/user/tblmenumasterG2gController.php:464-500` | read in source |
| technology 1 | Rights matrix per role and menu row | `tblgroupwise_rights_g2g` columns can_view, can_add, can_edit, can_delete (SHOW COLUMNS) | verified |
| technology 2 | Role-based access (administrator only) | `hp_erp/routes/user-api.php:59-65` (`profile:admin` on save and create) | read in source |
| benefit | Access could become easier to set once per role instead of person by person, so each role sees only its own screens. | "could" wording | read in source |
| workflow 1-4 | Pick a role / Tick rights / Save / Check sidebar | `role-permissions.tsx`; `use-role-permissions.ts` | read in source |
| data | live | Tenant 6: 9 profiles in `tbluserprofilemaster`, 538 rows in `tblgroupwise_rights_g2g` with sub_institute_id '6' | verified |
| owner_to_confirm: new role has no role key | `storeUserProfileG2g` writes name, description, sort order, status, tenant only | `tblmenumasterG2gController.php:480-488` | read in source |

## people-compliance-discipline (Compliance & Discipline)

| Field | Sentence | Evidence | Tag |
|---|---|---|---|
| summary | Two registers: compliance obligations with owner, due date and frequency, and disciplinary incidents with the action taken. | `g2gv0/components/domain/hrms/compliance-discipline/compliance-library-management.tsx:43-55`; `disciplinary-management.tsx`; table columns `discliplinary_management` (SHOW COLUMNS) | read in source / verified |
| problem | Compliance duties and conduct incidents are tracked in separate files, so nothing shows what is due or what happened. | Customer problem statement | read in source |
| features 1 | Compliance records: owner, department, due date, frequency, attachment | `compliance-library-management.tsx:43-55` (name, description, department, assignedTo, dueDate, frequency, attachment); store `hp_erp/app/Http/Controllers/settings/instituteDetailController.php:213-245` | read in source |
| features 2 | Search, filter and export compliance records to CSV | `compliance-library-management.tsx:5,23-32` (Search, `createCsv`, `downloadFile`, page sizes) | read in source |
| features 3 | Log disciplinary incidents with witness, type and action taken | columns incident_datetime, misconduct_type, witness_id, action_taken, remarks (SHOW COLUMNS); `disciplinary-management-form.tsx`; store `CTL/settings/discliplinaryManagementController.php:136-205` | read in source / verified |
| features 4 | Incident totals, departments covered and escalated cases | `disciplinary-management.tsx:282-284` | read in source |
| features 5 | Print or export incident reports to Excel or PDF | `disciplinary-management.tsx:563-574` | read in source |
| technology 1 | Reports and exports | as features 2 and 5 | read in source |
| benefit | Compliance duties and conduct incidents could become easier to track in one register, each with an owner and a date. | "could" wording | read in source |
| workflow 1-4 | Open register / Add record / Assign owner / Search and export | as features | read in source |
| data | live (empty on dev) | Tenant 6: `master_compliance` 0 rows, `discliplinary_management` 0 live rows | verified |
| owner_to_confirm: no role check | settings group accepts any token; list returns every incident of the tenant; rights rows 206 and 207 held by profiles 16, 17, 18 | `hp_erp/routes/settings.php:7-9,59`; `discliplinaryManagementController.php:51-135`; query | read in source / verified |
| owner_to_confirm: no reminders | grep of `app`, `routes`, `config` for `master_compliance`: only controllers, an AI example source, the dashboard and an activity stream; no scheduler | grep | verified (grep) |

## people-readiness-gates (Readiness Gates)

| Field | Sentence | Evidence | Tag |
|---|---|---|---|
| summary | Five readiness readings, counted from the organisation's own records, showing what is ready, what is settling and what to fix first. | `ORG/organization-readiness.tsx:52-90`; gates `hp_erp/app/Services/Readiness/ReadinessGateRecomputer.php:62-73` | read in source |
| problem | Features depend on clean data such as reporting lines and job roles, and nobody can tell if the data is good enough. | Customer problem statement; `ReadinessGateEnforcer.php:7-14` | read in source |
| features 1 | Reporting coverage, task hygiene, capability coverage | `ReadinessGateRecomputer.php:63-69`; labels `organization-readiness.tsx:61-67` | read in source |
| features 2 | Job roles defined and course mapping | `ReadinessGateRecomputer.php:70-72` | read in source |
| features 3 | Each reading shows its value, rule and what to fix | `organization-readiness.tsx:38-60` (value, thresholds, why, losing); remedy strings `ReadinessGateRecomputer.php:62-73` | read in source |
| features 4 | A gate opens only after repeated passing readings | `sustained_periods` 3: `ReadinessGateRecomputer.php:51-53,183-185`; screen state 'passing, settling' `organization-readiness.tsx:80-90` | read in source |
| features 5 | A person acknowledges a warning before anything is switched off | `ReadinessGateRecomputer.php:29-44` ("this class never returns blocked from at_risk on its own"); dialog `organization-readiness.tsx:18-32,267`; route `API:3386` | read in source |
| technology 1 | Rule-based insights | fixed thresholds `ReadinessGateRecomputer.php:62-73` | read in source |
| technology 2 | Role-based access (administrator and HR) | `API:3366,3386` (`profile:admin,hr`, `menuright:304,view`) | read in source |
| benefit | Teams could see sooner which data gaps hold back reporting features, and what to fix first. | "could" wording | read in source |
| workflow 1-4 | Open gates / Read each reading / Fix the data / Acknowledge warnings | as above | read in source |
| data | live | Tenant 6 `tenant_readiness_gate`: 5 rows (reporting_coverage blocked 0.00; task_hygiene ready 51.12; capability_coverage ready 76.19; jobrole_definition ready 274.00; course_mapping ready 52.63), all computed 28 Sep 2026 | verified |
| owner_to_confirm: scheduler | scheduled in code, newest dev compute is 28 Sep | `hp_erp/routes/console.php:20-43`; query | read in source / verified |
| owner_to_confirm: one enforcer | only the gap reading asks a gate | grep `ReadinessGateEnforcer`: `CompetencyGapController.php:92-102` | verified (grep) |

## people-attendance (Attendance Management)

| Field | Sentence | Evidence | Tag |
|---|---|---|---|
| summary | Employees punch in and out and request corrections; HR sees attendance reports, fixes days with a recorded reason, and approves office hours. | `API:1094-1219`; screens `HRIT/attendance-management/*/page.tsx` | read in source |
| problem | Attendance is noted on paper or in chat, so corrections and disputes are settled from memory. | Customer problem statement | read in source |
| features 1 | Punch in and out as office, home or field | `HRIT/attendance-management/attendance-tracking/page.tsx:143-146,193,613`; `g2gv0/hooks/use-attendance.ts:280-292`; `API:1097-1098`; column `hrms_attendances.work_mode` (SHOW COLUMNS) | read in source |
| features 2 | Request a correction for a day; approvers decide | `attendance-tracking/page.tsx:78-87,243-245`; `API:1120-1124` (store, decision); controller `CTL/Api/Attendance/AttendanceRegularisationApiController.php`; table `hrms_attendance_regularisations` | read in source |
| features 3 | Weekly trend, department and early-going reports; day-by-day monthly report | `attendance-reports/page.tsx:218-220,594-612`; `g2gv0/services/hrms/index.ts:756-806,790`; monthly `monthly-attendance-report/page.tsx:1-37,117,294-300` | read in source |
| features 4 | HR grid of every employee's month; corrections need a reason | `manage-employee-attendance/page.tsx:1-104` (docblock: before-image and required reason), tabs `370-372`; `API:1166-1168`; table `hrms_attendance_edits` | read in source |
| features 5 | Employees propose office hours; HR previews and approves | `my-office-hours/page.tsx:40-69`; `API:1186,1198-1219`; approval panel `manage-employee-attendance/office-hours-proposals.tsx` | read in source |
| technology 1 | Day status worked out from roster and punches | `HRIT/attendance-management/shared/attendance-day-status.ts`; `AttendanceTrackingApiController.php:395-416` | read in source |
| technology 2 | Every correction logged with a reason | `manage-employee-attendance/page.tsx:1-104`; `hrms_attendance_edits` | read in source |
| technology 3 | Rule-based insights | KPI and weekly summary computed server side `CTL/Api/Attendance/AttendanceDashboardApiController.php`; per-day status resolved against roster and holidays `monthly-attendance-report/page.tsx:1-37` | read in source |
| technology 4 | Role-based access | `API:1141-1190` | read in source |
| benefit | Attendance could become easier to record and review, and every change to a day could show who made it and why. | "could" wording | read in source |
| workflow 1-4 | Punch in and out / Request correction / HR reviews / Read reports | as above | read in source |
| data | live | Tenant 6: `hrms_attendances` 1,324 rows, 17 people, 11 Nov 2025 to 18 Nov 2026, work_mode all 'office'; `hrms_attendance_edits` 42; regularisations 4 approved, 1 pending; `hrms_department_schedules` 0; `hrms_employee_schedule_requests` 0 | verified |
| owner_to_confirm: web-stack reports | department-wise and early-going | `services/hrms/index.ts:796-806`; `HRMS:158-210` | read in source |

## people-leave (Leave management)

| Field | Sentence | Evidence | Tag |
|---|---|---|---|
| summary | Employees apply for leave and follow it through an approval chain; HR sees balances, trends and reports and configures types, holidays and rights. | `API:1002-1085`; pages `HRIT/leave-management/*/page.tsx` | read in source |
| problem | Leave is requested by message and tracked in sheets, so balances, approvals and who is away are unclear. | Customer problem statement | read in source |
| features 1 | Apply for leave; see balance by leave type | `leave-requests/components/LeaveApplyDrawer.tsx`; `leave-dashboard/components/LeaveBalanceSnapshot.tsx`; `API:1018-1023` (`/options`, `/balances`, `/requests`) | read in source |
| features 2 | Approve or reject one or many; cancel approved leave | bulk `leave-requests/page.tsx:239-245,565`; cancel `177`; `API:1024-1034` (bulk-decision, decision, cancel with comment `1028-1033`) | read in source |
| features 3 | Dashboard: waiting approvals, trend, department and type charts | `leave-dashboard/page.tsx:31-60`; components `PendingApprovalCard`, `LeaveTrendChart`, `DepartmentChart`, `LeaveTypeChart`; `API:1011-1015` | read in source |
| features 4 | Summary, register and balance reports as CSV | catalogue `CTL/Api/Leave/LeaveReportApiController.php:44-66`; export `leave-reports/page.tsx:342-408` | read in source |
| features 5 | Configure types, entitlements, approval steps, holidays, rights | tabs `leave-configuration/page.tsx:51-61`; routes `API:1045-1077` | read in source |
| technology 1 | Approval chain by role | `hrms_leave_approval_steps`; `LeaveRequestApiController.php`; `leave-requests/components/ApprovalChain.tsx` | read in source |
| technology 2 | Reports and CSV export | as features 4 | read in source |
| technology 3 | Leave rights per role, set by HR | `CTL/Api/Leave/Concerns/ResolvesLeaveAuthority.php:8-45`; Roles & Access tab `leave-configuration/page.tsx:60`; `LeaveWorkflowApiController.php:144-200` | read in source |
| benefit | Leave could become easier to request, approve and track, with balances and waiting approvals visible in one place. | "could" wording | read in source |
| workflow 1-4 | Apply for leave / Approver decides / Balance updates / Review reports | as above | read in source |
| data | live | Tenant 6: `hrms_emp_leaves` 3 (2 with NULL status, 1 'pending'), `hrms_leave_types` 2, `hrms_holidays` 9, `hrms_leave_allocation` 12, `hrms_leave_approval_steps` 1, `hrms_leave_role_permissions` 9 rows with the values listed in the roles matrix | verified |
| owner_to_confirm: notifications | in-app only, email behind a flag | `hp_erp/app/Services/Leave/LeaveNotifier.php:36-40` | read in source |
| owner_to_confirm: saved reports in browser | `SAVED_REPORTS_KEY` | `leave-reports/page.tsx:31` | read in source |

## people-payroll (Payroll Management)

| Field | Sentence | Evidence | Tag |
|---|---|---|---|
| summary | HR defines pay heads and salary structures, generates and locks monthly payslips, and uses reports, a pay statement, certificates and an employee ledger. | `HRMS:68-123`; pages `HRIT/payroll-management/*/page.tsx`; `CTL/Payroll/PayrollController.php` (function map: types 102-270, structure 377-650, deduction 1446-1760, rollover 1766-1860, monthly 3200-3790, bank 2039, register 2356, history 2529, form16 780, certificate 933) | read in source |
| problem | Pay components and amounts sit in spreadsheets, so each month's payroll starts from scattered, unchecked figures. | Customer problem statement | read in source |
| features 1 | Define pay heads; set each employee's salary structure by year | `payroll-type/page.tsx:15-38`; `salary-structure/page.tsx:46-62`; `PayrollController.php:172-270,450-650`; tables `payroll_types`, `employee_salary_structures` | read in source |
| features 2 | Add monthly allowances or deductions; roll structures to next year | `payroll-deduction/page.tsx:27-48`; `hooks/use-payroll-deduction.ts:17-20`; rollover `salary-structure/page.tsx:440-448`, `PayrollController.php:1811-1860`; orphan fix `1608-1760` | read in source |
| features 3 | Generate payslips as PDF; lock months, reopen with reason | `monthly-payroll/page.tsx:36-52,134-141,196-204`; `PayrollController.php:3200-3256` (reason required on reopen), `2114-2295` (PDF); `hp_erp/app/Services/Payroll/PayrollMonthLock.php:1-50` | read in source |
| features 4 | Register, bank advice, history and structure reports | `payroll-register/page.tsx:1-30`; `payroll-bank-report/page.tsx:1-35`; `payroll-history/page.tsx:1-34`; `salary-structure-report/page.tsx:1-35` | read in source |
| features 5 | Yearly pay statement, salary certificate and employee ledger | `form-16/page.tsx:30-38,70-110`; `salary-certificate/page.tsx:16-30`; `employee-ledger/page.tsx:36-45`; `API:1776-1790` | read in source |
| technology 1 | Month lock with recorded reopen reason | as features 3 | read in source |
| technology 2 | Reports and CSV export | bank `payroll-bank-report/page.tsx:65-70`; structure `salary-structure/page.tsx:162-185`; Form 16 `form-16/page.tsx:96-110` | read in source |
| technology 3 | Role-based access (administrator and HR) | `HRMS:68-123` (`hrit.role:admin,hr`) | read in source |
| benefit | Monthly pay could become easier to prepare and check, with attendance, leave and pay figures readable side by side. | "could" wording; `payroll-register/page.tsx:1-30` (lwp, leave and absent days next to the payslip) | read in source |
| workflow 1-4 | Set pay heads / Set structures / Generate payroll / Lock month | as above | read in source |
| data | live (empty on dev) | Tenant 6: `payroll_types` 1 (Basic, type 1), `employee_salary_structures` 0, `employee_monthly_salary_data` 0, `hrms_emp_payroll_deduction` 0, `payroll_month_locks` 0, `hrms_salary_certificate` 0, `hrms_salary_payments` 0 | verified |
| owner_to_confirm: statutory depth | PF and PT re-derived on save; slab and pro-rating rules in controller; no TDS | `salary-structure/page.tsx:46-52`; `PayrollController.php:589-596,3036-3039`; `monthly-payroll/page.tsx:46-50`; grep `tds|income tax|tax slab|80c|challan` matches only a comment at `PayrollController.php:553` | read in source / verified (grep) |
| owner_to_confirm: Form 16 | statement from salary structure, no tax computation | `form-16/page.tsx:30-38,70-110,263-290`; `PayrollController.php:780-930` | read in source |
| owner_to_confirm: My HR Form 16 dead end | message says the Form 16 screen | `HRIT/my-hr/components/MyDocuments.tsx:80-95` | read in source |

## people-my-hr (My HR)

| Field | Sentence | Evidence | Tag |
|---|---|---|---|
| summary | Each employee's own page: leave balance, where requests stand, payslips with a pay breakdown, and documents such as a salary certificate. | `HRIT/my-hr/page.tsx:42-340`; `components/MyPayBreakdown.tsx`, `components/MyDocuments.tsx`; `CTL/Api/MyHrController.php:41-260` | read in source |
| problem | Employees ask HR for balances and payslips because they cannot see their own records. | Customer problem statement; `MyHrController.php:14-24` | read in source |
| features 1 | Leave remaining, requests waiting and latest payslip tiles | `my-hr/page.tsx:125,160-215`; `MyHrController.php:143-235` (balances, pending_leave, latest_payslip) | read in source |
| features 2 | Where each leave request has got to, and with whom | `my-hr/page.tsx:233`; `MyHrController.php:176-192` (waiting_on role) | read in source |
| features 3 | Leave balance by leave type | `my-hr/page.tsx:268-309` | read in source |
| features 4 | Every payslip with its pay breakdown, as a PDF | `components/MyPayBreakdown.tsx:50-120`; `MyHrController.php:41-141,239-260`; `API:3618-3624,3637` | read in source |
| features 5 | Download your own salary certificate by year | `components/MyDocuments.tsx:55-70`; `API:3640-3641` | read in source |
| technology 1 | Each person sees only their own records | no employee id on any endpoint `MyHrController.php:22-34`; `API:3601-3617` | read in source |
| benefit | Employees could answer their own questions about leave and pay, which could reduce routine requests to HR. | "could" wording | read in source |
| workflow 1-4 | Open My HR / Check balances / Open payslip / Download | as above | read in source |
| data | live | Tenant 6: `employee_monthly_salary_data` 0, `employee_salary_structures` 0; leave types 2 | verified |

## people-expense (Expense Management)

| Field | Sentence | Evidence | Tag |
|---|---|---|---|
| summary | Employees claim expenses and ask for advances; managers approve, HR records payment, and reports show what is owed and what is held. | `API:1725-1775`; screens `HRIT/expense-management/*/page.tsx` | read in source |
| problem | Expense bills and advances are chased by message and spreadsheet, so nobody knows what is approved, paid or still owed. | Customer problem statement | read in source |
| features 1 | Claims with items, category limits and bill reference checks | `CTL/HRMS/ExpenseClaimController.php:469-480,515,534-565`; categories `expense-categories/page.tsx:27-36`; claim form `HRIT/expense-management/claim-form-dialog.tsx` | read in source |
| features 2 | Claims go to the reporting manager; to HR if none | `ExpenseClaimController.php:484-496` | read in source |
| features 3 | HR records payment of an approved claim | `ExpenseClaimController.php:343-414`; route `API:1739` (`profile:admin,hr`) | read in source |
| features 4 | Advances: request, approve, pay, settle against a claim | `employee-advances/page.tsx:46-56`; `API:1749-1755,1740`; `ExpenseClaimController.php:370-385` (advance drawn down on payment) | read in source |
| features 5 | Dashboard, advance summary and unpaid claims by days waiting | `expense-dashboard/page.tsx:25-36`; `advance-summary/page.tsx:7-20`; `unpaid-expense-claims/page.tsx:12-27` (buckets 0-7, 8-30, 31-60, over 60 days); `API:1743-1745` | read in source |
| technology 1 | Approval routing to the reporting manager | as features 2 | read in source |
| technology 2 | Category limits and bill reference checks | as features 1 | read in source |
| technology 3 | Role-based access | `CTL/HRMS/Concerns/ExpenseRoles.php:1-40`; `API:1735-1741` | read in source |
| benefit | Claims and advances could become easier to follow from request to payment, and HR could see what is still owed. | "could" wording | read in source |
| workflow 1-4 | Submit claim / Manager approves / HR records payment / Review summary | `ExpenseClaimController.php:13-31` | read in source |
| data | mixed | Tenant 6: `hrms_expense_categories` 12 (names equal to `SeedHritDemoData.php:81-95`), `hrms_expense_claims` 18 live (paid 9, approved 3, submitted 3, draft 1, rejected 1, cancelled 1; 10 claimants; 17 created at exactly 09:00:00; none with description '[Demo data]'), `hrms_expense_advances` 7, `hrms_expense_items` 26 | verified |
| owner_to_confirm: no message sent | grep for mail, notification, event calls in expense, travel, ledger, shift controllers: none | grep | verified (grep) |

## people-travel-visit (Travel Visit)

| Field | Sentence | Evidence | Tag |
|---|---|---|---|
| summary | Work trips employees take, with the route on a map, distance, duration and start and end photos; managers see their team's trips. | `HRIT/travel-visit/page.tsx:25-140,238-290,390-422`; `route-map.tsx:11-18`; `CTL/HRMS/TravelVisitController.php:12-18,458-473` | read in source |
| problem | Field visits are reported from memory, so managers cannot see where someone went, for how long or how far. | Customer problem statement | read in source |
| features 1 | Trip list for my trips, my team or everyone | `travel-visit/page.tsx:25,179` (`SCOPE_LABEL`, scope picker); `TravelVisitController.php:458-473`; `API:1797` | read in source |
| features 2 | Route drawn on a map with start and end markers | `route-map.tsx:11-18` | read in source |
| features 3 | Play the route back as a moving marker | `route-map.tsx:11-18` (Play button walks a marker along the line) | read in source |
| features 4 | Distance, duration and start and end photos per trip | `travel-visit/page.tsx:238-290,390-404`; `API:1799` (selfie route) | read in source |
| features 5 | Summary of trips, ongoing trips and total distance | `travel-visit/page.tsx:73,140` | read in source |
| technology 1 | Route drawn from recorded positions | `TravelVisitController.php:25-33`; `hrms_travel_visit_points` | read in source |
| technology 2 | Role-based access | `TravelVisitController.php:12-18,458-473` | read in source |
| benefit | Managers could see where field work happened and how long it took, which could make visit reviews easier. | "could" wording | read in source |
| workflow 1-4 | Open trips / Pick a trip / Watch route / Check distance | as above | read in source |
| data | mixed | Tenant 6: `hrms_travel_visits` 7 (6 completed, 1 ongoing), all remarks '[Demo data] CCTV project work'; `hrms_travel_visit_points` 237 | verified |
| owner_to_confirm: mobile app | trips are started and ended by a mobile app | `TravelVisitController.php:12-18`; routes `API:1795-1801`; no app code found in the repositories searched | read in source |
