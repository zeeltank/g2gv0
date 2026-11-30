# Never claim: family `people` (People Operations)

Written 28 Nov 2026. Everything below must stay OUT of the sheets, the tour and the presenter script unless the owner confirms it on the live site. Evidence paths are relative to `C:\Users\MILAN\Downloads\`. Counts come from the DEV database, host 202.47.117.220, tenant 6, SELECT-only. Nothing was run in a browser; "read in source" means path:line in code.

## 0. Tenant 6 on dev: which screens show real data and which are empty shells

| Screen (sub-module) | What tenant 6 shows on dev | Verdict |
|---|---|---|
| Guided Setup | all six steps count as done (profile filled, 9 of 9 roles, 10 of 10 modules, 7 departments, 21 people, 22 competencies and 60 items) | Real, every tick lit |
| Organization Profile | row filled (name, registration number, industry, address, logo; GSTIN empty), 1 sister company | Real |
| Department Management | 7 departments, 6 top level and 1 sub-department, all with a head; 2 draft process maps, 4 rules, 0 SOPs, 0 policies, 0 process runs | Real tree; SOPs, Policies and process runs are empty |
| Shift Master | 8 shifts identical to the demo seeder list; 11 people on a shift (9 General, 2 Early), 10 without | Starter data |
| My Department Documents | 0 of 32 live documents carry a department; the one department-tagged folder points at department 319, not a tenant-6 department | EMPTY SHELL for every employee |
| Employee Directory | 21 people (11 active), 9 with a reporting manager, all with a job role, 10 ever signed in | Real |
| Role & Permissions | 9 roles, 538 rights rows | Real |
| Compliance Library | `master_compliance` 0 rows | EMPTY SHELL |
| Disciplinary Library | `discliplinary_management` 0 rows | EMPTY SHELL |
| Readiness Gates | 5 gate rows, all last computed 28 Sep 2026 (reporting_coverage blocked 0; four ready) | Real but two months stale |
| Attendance Management | 1,324 punches for 17 people (11 Nov 2025 to 18 Nov 2026, all 'office'), 42 corrections, 5 correction requests (4 approved, 1 awaiting); 0 department schedules, 0 office-hour requests | Real punches and corrections; Office hours tab and My Office Hours are empty |
| Leave management | 3 requests (2 with a blank status, 1 awaiting), 2 leave types, 9 holidays, 12 entitlement rows, 1 approval step | Configured, thin on requests |
| Payroll Management | 1 payroll type ('Basic'), 0 salary structures, 0 payslips, 0 deductions, 0 month locks, 0 salary certificates, 0 salary payments | EMPTY SHELLS (all eleven screens) |
| My HR | 0 payslips, 0 structures; leave balances from the 2 configured types | Mostly empty |
| Expense Management | 12 categories (seed list), 18 claims from 10 people, 7 advances, 26 lines; 17 of 18 claims created at 09:00:00 exactly | Seeded-looking content (see section 8) |
| Travel Visit | 7 trips, 237 position points, every trip remark '[Demo data] CCTV project work' | DEMO DATA ONLY |

## 1. Employee Directory

| Do not claim | What the code shows | Evidence |
|---|---|---|
| "A tab is under construction" (the lead's flag) | It is dead code, not a tab. All nine tab ids in `TOP_TABS` have their own panel, and the fallback message is behind a condition that excludes all nine, so no tab reaches it. Safe to say the record has nine working tabs; not clicked in a browser. | `g2gv0/components/domain/organization/employee-directory-sheets.tsx:115-152` (tabs), `819-1018` (panels), `1020` (condition), `1025` (message) |
| Bulk import of employees from Excel or CSV | The Import button posts to `/import-users`. It accepts CSV only (`accept=".csv"`; the controller uses `fgetcsv`), not Excel. Headings must equal `tbluser` column names, with no template, no column mapping, no required-field or duplicate check. A file with unknown headings inserts rows that hold only the tenant id and timestamps. Credential columns are dropped, so imported people have no profile and cannot sign in until HR sets one. The endpoint has no role check, only a token. The dialog reads `data.created` and `skipped`, which the endpoint does not return. Do not demo it; do not say "import your people from a spreadsheet". | `hp_erp/app/Http/Controllers/Api/UserImportController.php:12-110`; `hp_erp/routes/api.php:2649`; `g2gv0/components/domain/organization/employee-directory-parts/import-employees-dialog.tsx:30-45,94-120,148-153` |
| Invitations are "held" or "approved" before sending | When the organisation has outgoing email set up, adding an employee emails the invite at once, with no draft or approval; otherwise a copyable link is shown to HR. | `hp_erp/app/Services/HRMS/EmployeeFactory.php:209-220`; `g2gv0/components/domain/organization/employee-directory-parts/add-employee-sheet.tsx:186-203` |
| AI summary is stored or approved | It is generated each time the Competency tab opens, shown labelled 'Summary for your manager', and not stored; absent when no AI model is configured. | `hp_erp/app/Http/Controllers/Api/Competency/CompetencyGapController.php:270-312` |
| Role-based privacy as a promise for the whole record | Only mobile, birth date and address are redacted for colleagues, by each person's own preference. Other fields of the list are open to any signed-in member. | `hp_erp/app/Services/Account/ProfileVisibility.php:8-44` |

## 2. Department Management

| Do not claim | What the code shows | Evidence |
|---|---|---|
| "Org Signals": AI-written organisation insights per department, generated daily | The tab calls the generic signals engine with a department filter. Tenant 6 has 11 signals, every run manual, the latest on 1 Oct 2026; one earlier run failed with an AI-provider rejection. The code says generated on a daily schedule, but no scheduled run exists on dev. It needs an AI provider. Output is saved as New and a person marks Reviewed or Dismissed. | `g2gv0/components/domain/organization/department-management/department-signals-panel.tsx:33-35,131-163`; `g2g_signal_runs` and `g2g_signals` on tenant 6 |
| Process runs, step claiming, "Assign and Publish" of tasks | Built (routes exist), but 0 runs on tenant 6 and nothing was tried; not described. | `hp_erp/routes/api.php:1932-1939`; `g2gv0/components/domain/organization/department-management/process-run-monitor.tsx` |
| SOPs, policies and rules are "role-protected" | Their endpoints check only the token and organisation. Any signed-in member of the tenant can create, edit and delete them by API. | `hp_erp/routes/api.php:1876-1936`; controllers `DepartmentSopController`, `DepartmentPolicyController`, `DepartmentRuleController`, `DepartmentProcessController` call only `resolveApiIdentity` |
| Department structure is changeable by HR only | The structure writes accept administrator or HR, or any profile holding View on the page. On tenant 6 the Employee profile holds View, although the screen shows Access Restricted to an employee. | `hp_erp/routes/api.php:1637-1694`; `hp_erp/app/Http/Middleware/RequireAnyAccess.php:7-30` |
| Business Opportunity matching and product profile dialogs | These components sit in the department folder but are used by the Signals screens, not by Department Management. | grep of `g2gv0/components` and `g2gv0/app` for the component names |

## 3. Payroll Management: depth is UNCONFIRMED. No statutory or tax claim of any kind.

| Do not claim | What the code shows | Evidence |
|---|---|---|
| Statutory compliance (provident fund, professional tax, income tax), correct deductions, accurate tax, "compliant payroll" | The salary-structure save re-derives provident fund and professional tax heads from head configuration and employee flags; the monthly run applies slab and day-wise pro-rating rules inside one 4,211-line controller. None of it was checked against any statutory rule, and no test of the arithmetic was run. | `g2gv0/components/domain/hrms/hrit/payroll-management/salary-structure/page.tsx:46-52`; `monthly-payroll/page.tsx:46-50`; `hp_erp/app/Http/Controllers/Payroll/PayrollController.php:589-596,3036-3039` |
| Income tax or TDS computation | None found. A search of the controller for TDS, income tax, tax slab, 80C and challan matches only a commented-out line. | `hp_erp/app/Http/Controllers/Payroll/PayrollController.php:553` |
| "Form 16" as a statutory certificate | The Form 16 screen builds an annual statement from the saved salary structure for chosen allowance and deduction heads, prints employer PAN and TAN and employee PAN, and exports CSV. 'Net taxable income' is the net of the chosen heads. There is no Part A or Part B, no tax, no TDS, no challan. The sheet calls it a yearly pay statement. The older draft and the marketing slots say "statutory documents such as Form 16" (that FAQ is marked APPROVE): not used. | `g2gv0/components/domain/hrms/hrit/payroll-management/form-16/page.tsx:30-38,70-110,263-290`; `PayrollController.php:780-930` |
| Employee can get a Form 16 from My HR | The button only says the figures are ready on the Form 16 screen, which an employee cannot open (administrator and HR only). | `g2gv0/components/domain/hrms/hrit/my-hr/components/MyDocuments.tsx:75-95`; `hp_erp/routes/hrms.php:68-123` |
| Bank transfer file or salary payment through a bank | Bank-wise Payment Advice lists the month's paid employees with account details, flags missing account number or IFSC, and exports a CSV. It does not create a bank-format file and moves no money. 'Paid' records are entries made by HR. | `g2gv0/components/domain/hrms/hrit/payroll-management/payroll-bank-report/page.tsx:1-70`; `hp_erp/app/Http/Controllers/HRMS/EmployeeLedgerController.php:205` |
| Anything seen working with data | Every payroll table on tenant 6 is empty (section 0). The screens were read, never seen with rows. | queries in the claims file |
| Payroll is ready to run for a customer | The portfolio says 'Built - no production client', `readiness_confirmed: false`; the older draft says to confirm statutory depth before quoting compliance. Neither was contradicted or confirmed by this review. | `hp_erp/config/portfolio_seed_data.json` (G2G-06 entry); older draft `modules[]` note on HRIT |
| The 'HRIT audit started RED' history | Read the final state only. Several screens carry comments about the earlier gaps (for example Bank-wise Advice, Payroll History and Register were once 'finished endpoints with no caller'); all now have callers in `g2gv0/hooks/content-map-m5.ts:96-99`. | `g2gv0/hooks/content-map-m5.ts:22-101` |

## 4. Shift Master

| Do not claim | What the code shows | Evidence |
|---|---|---|
| Shifts drive attendance, lateness, overtime or pay | A shift is a label (`tbluser.shift_id`). A search of `hp_erp/app` for `shift_id` and `hrms_shifts` finds only the shift and directory controllers, the demo seeder and an unrelated LMS join. Lateness and day status come from each person's own weekday in and out times, which payroll also reads. | `hp_erp/app/Http/Controllers/HRMS/ShiftController.php:201-232`; `hp_erp/app/Http/Controllers/Api/Attendance/AttendanceTrackingApiController.php:395-416` |
| The eight shifts are the customer's | They are the demo seeder's starter list, byte for byte. | `hp_erp/app/Console/Commands/SeedHritDemoData.php:70-79` |

## 5. Compliance & Discipline

| Do not claim | What the code shows | Evidence |
|---|---|---|
| Role-based or confidential access | No role check on either register. Any signed-in member of the organisation can list (the disciplinary list returns every incident of the organisation), add, edit and delete. On tenant 6 the Employee profile holds the sidebar right on both rows. Read in source, not tested with a request. | `hp_erp/routes/settings.php:7-9,59`; `hp_erp/app/Http/Controllers/settings/discliplinaryManagementController.php:51-135`; `hp_erp/app/Http/Controllers/settings/instituteDetailController.php` |
| Reminders, due-date alerts, escalation, audit of who read a record | None found. Due date and frequency are stored fields; no scheduler or notification reads them. | grep for `master_compliance` in `hp_erp/app`, `routes`, `config` |
| Any content | Both tables are empty on tenant 6. | queries |

## 6. Readiness Gates

| Do not claim | What the code shows | Evidence |
|---|---|---|
| "Readings refresh every day" | Scheduled daily at 02:00 in code, but the newest computation on dev is 28 Sep 2026, so a running scheduler is not proven. | `hp_erp/routes/console.php:39-43`; `tenant_readiness_gate.computed_at` |
| Gates switch features on and off across the product | Only the capability gap reading asks a gate; the other four are measurements. | `hp_erp/app/Http/Controllers/Api/Competency/CompetencyGapController.php:92-102` |
| The on-screen 'at risk' state wording | Avoided in the sheet (banned phrase). | `g2gv0/components/domain/organization/organization-readiness.tsx:19-32` |

## 7. Attendance, Leave

| Do not claim | What the code shows | Evidence |
|---|---|---|
| Biometric device, geo-fence or photo punch | Punch times come from a click with a work mode; `photo_in` and `photo_out` columns exist but nothing seen uses them. No device, biometric or location capture was found. | `hp_erp/app/Http/Controllers/Api/Attendance/AttendanceTrackingApiController.php`; `hrms_attendances` columns |
| Notifications or email for approvals | Leave events go to the in-app event store; email sits behind a switch that is off by default. Delivery was not tested. Expense, travel, ledger and shift controllers send nothing. | `hp_erp/app/Services/Leave/LeaveNotifier.php:36-40` |
| Escalation of unanswered leave | `leave:escalate` is scheduled hourly in code (`hp_erp/routes/console.php:207-222`); a running scheduler is not proven. | same |
| "Saved reports" in Leave Reports | Kept in the browser only. | `g2gv0/components/domain/hrms/hrit/leave-management/leave-reports/page.tsx:31` |
| Leave "follows your policy" | Leave types, entitlements, approval steps and per-role rights are configurable; whether they express any customer policy is not something the code can show. The marketing line is not used. | `marketing-slots-by-family.json` (org benefits) |

## 8. Expense Management and Travel Visit

| Do not claim | What the code shows | Evidence |
|---|---|---|
| Real customer expense history | The 12 categories equal the demo seeder list; 17 of 18 claims were created at exactly 09:00:00; the seeder marker was not left on them, so demo or hand-made is unrecorded. | `hp_erp/app/Console/Commands/SeedHritDemoData.php:81-95` |
| Payment is made through the system | 'Paid' records that HR marked a claim or advance paid with a reference. No payment is initiated. | `hp_erp/app/Http/Controllers/HRMS/ExpenseClaimController.php:343-414` |
| Receipts or bills are uploaded and checked | The category can require a bill reference (a text value) before submit; no file upload on a claim line. | `ExpenseClaimController.php:476-480,515` |
| Trips are started from this web screen | The web screen only reads trips. Trips are started, tracked and ended by a mobile app; no mobile app code was found in the repositories searched, so whether it ships is unconfirmed. | `hp_erp/app/Http/Controllers/HRMS/TravelVisitController.php:12-18` |
| Any real trip | All 7 trips on tenant 6 are labelled '[Demo data] CCTV project work'. | query |
| Location tracking is consented or private by default | Position fixes and selfies are personal data; no consent step was found in the web code. | `g2gv0/components/domain/hrms/hrit/travel-visit/page.tsx:238-290` |

## 9. Role & Permissions, My Department Documents, Guided Setup

| Do not claim | What the code shows | Evidence |
|---|---|---|
| A role you add is the same as a standard role | A role created on the screen gets no role key. Gates that key on role (payroll, HR desk, leave configuration) do not treat it as any of the nine standard roles. | `hp_erp/app/Http/Controllers/user/tblmenumasterG2gController.php:464-500` |
| Ticking a row grants API access | Many endpoints check the role key, not the matrix. A role with no rows at all is unfiltered (sees every row), not denied. | `hp_erp/routes/hrms.php:68`; `g2gv0/services/organization/role-permissions.ts:17-24` |
| Document summaries are human-approved | The AI step suggests subject, keywords and summary at upload and saves them with no approval; the document type is filled only when the uploader left it blank. Needs an AI key; otherwise a keyword rule guesses the type. | `hp_erp/app/Jobs/ProcessDocumentPipelineJob.php:216-243` |
| Department documents visible to colleagues of another department | The department is always the caller's own. | `hp_erp/app/Http/Controllers/Documents/MyDepartmentDocumentsController.php:12-35` |
| The sixth Guided Setup step opens the capability screen | It links to an older path (`/module/competency-management/competency-library`) that is not in the live menu; fallback behaviour not clicked. 'Finish' stores nothing, so do not say 'setup complete' or 'go live'. | `hp_erp/app/Http/Controllers/Api/Organization/OrganizationSetupController.php:303`; `g2gv0/app/organization/setup/page.tsx:51-61` |

## 10. Integration with an existing external HR, payroll or attendance system

NOT BUILT. A search of `hp_erp/app`, `routes` and `config` for known HR, payroll, attendance-device and accounting products and for biometric connectors found no connector. The only generic integration console is Platform Services (SMTP, SMS, webhook, stored credentials), which belongs to another family and does not read or write HR or payroll records (`hp_erp/app/Http/Controllers/Platform/IntegrationController.php:1-50`). Data comes in by typing, by the CSV import described in section 1 (not safe), or by the mobile app for travel visits (unconfirmed). Do not say the product syncs with a customer's existing HR or payroll system.

## 11. Lines from the older draft, the portfolio and the marketing slots that the code does not support or that are held back

| Older claim | Verdict | Evidence |
|---|---|---|
| Portfolio G2G-06: "Organizational Management + HRIT (org structure, employee directory, reporting managers)... Core HR records and org structure that the capability layer sits on" | Org structure, directory and reporting lines are built. The capability layer reads the same people; claim kept to what each screen does. Readiness 'Built, no production client' and `readiness_confirmed: false` stay unconfirmed. | `hp_erp/config/portfolio_seed_data.json` (G2G-06) |
| Marketing slots: "Payroll with salary structure, deductions and Form 16" | Salary structure and deductions are built; Form 16 is a salary-structure statement, not a tax form. Not used in the sheet. | section 3 |
| Marketing FAQ: "statutory documents such as Form 16" (marked APPROVE) | Not used. | section 3 |
| Marketing: "Leave rules, requests and approvals that follow your policy" | Not used verbatim (section 7). | |
| Marketing: "Tasks, projects and workstreams with dashboards" in the org pitch | Task Management is a separate family and is not part of this sheet. | |
| Older draft: "Payroll depth (statutory, Form 16): PARTIAL, confirm before claiming" | Confirmed unconfirmed: still not claimed. | `g2g.json` `not_built[1]` |
| Older draft: some HRIT work uncommitted per 4 Nov log | Outside this review; the code read here is the working tree on 28 Nov 2026. | `g2g.json` `not_built[2]` |

## 12. Rows the sidebar hides or the front end never reaches (not described)

Menu rows with status 0 on dev and therefore not in the live menu: Organization Dashboard, Communication Tools (Send SMS, Notification, Email, WhatsApp), Template Management, Complaint Mgmt, Suggestion rows, Admin and Configuration Module, Group wise right management, Individual right management, Search Employees by Skills, Task Assignment & Progress, Skill Gap Analysis, Certifications (under User Management), HRIT Dashboard, Deceplinry management, Compliance Management, Document Management System, Organization Handbook, Front Desk Operations, Attendance Report, Early going Report, Department Wise Report, Leave Allocation, Holiday Master. None is described in the sheet. Evidence: `tblmenumaster_g2g` rows with `status = 0` (query on dev, 28 Nov 2026).
