import { createLazyComponent, type ContentRoute } from './use-content-map-utils'

const AttendanceDashboard = createLazyComponent(() => import('@/domain/hrms/hrit/attendance-management/attendance-tracking/page').then((m) => ({ default: m.AttendanceDashboard })))
const AttendanceReportsPage = createLazyComponent(() => import('@/domain/hrms/hrit/attendance-management/attendance-reports/page').then((m) => ({ default: m.AttendanceReportsPage })))
const LeaveManagementDashboard = createLazyComponent(() => import('@/domain/hrms/hrit/leave-management/leave-dashboard/page').then((m) => ({ default: m.default })))
const LeaveRequestsPage = createLazyComponent(() => import('@/domain/hrms/hrit/leave-management/leave-requests/page').then((m) => ({ default: m.default })))
const LeaveReportsPage = createLazyComponent(() => import('@/domain/hrms/hrit/leave-management/leave-reports/page').then((m) => ({ default: m.default })))
const LeaveConfigurationPage = createLazyComponent(() => import('@/domain/hrms/hrit/leave-management/leave-configuration/page').then((m) => ({ default: m.default })))
const LeaveEncashmentPage = createLazyComponent(() => import('@/domain/hrms/hrit/leave-management/leave-encashment/page').then((m) => ({ default: m.default })))
const PayrollTypePage = createLazyComponent(() => import('@/domain/hrms/hrit/payroll-management/payroll-type/page').then((m) => ({ default: m.default })))
const SalaryStructurePage = createLazyComponent(() => import('@/domain/hrms/hrit/payroll-management/salary-structure/page').then((m) => ({ default: m.default })))
const PayrollDeductionPage = createLazyComponent(() => import('@/domain/hrms/hrit/payroll-management/payroll-deduction/page').then((m) => ({ default: m.default })))
const MonthlyPayrollPage = createLazyComponent(() => import('@/domain/hrms/hrit/payroll-management/monthly-payroll/page').then((m) => ({ default: m.default })))
const SalaryCertificatePage = createLazyComponent(() => import('@/domain/hrms/hrit/payroll-management/salary-certificate/page').then((m) => ({ default: m.default })))
const Form16Page = createLazyComponent(() => import('@/domain/hrms/hrit/payroll-management/form-16/page').then((m) => ({ default: m.default })))
// F-130. The employee's own view of themselves - the audit's Part D gap.
//
// This comment used to say My HR was "not in tblmenumaster_g2g yet" and
// "reachable by URL and from the leave screens". BOTH halves were wrong, and
// stayed wrong after the fix: no component links to it, and the F-153 migration
// added row 305 (status=1, parent 5, can_view for every profile on both hosts -
// 108/108 and 42/42). It has been in the sidebar since. A re-audit read this
// comment, reported the screen as unreachable, and was checked against the
// database rather than believed.
const MyHrPage = createLazyComponent(() => import('@/domain/hrms/hrit/my-hr/page').then((m) => ({ default: m.default })))
// F-166. Bank-wise Payment Advice - a finished, gated endpoint with no caller.
const PayrollBankReportPage = createLazyComponent(() => import('@/domain/hrms/hrit/payroll-management/payroll-bank-report/page').then((m) => ({ default: m.default })))
// F-169. Employee Payroll History - likewise finished, likewise uncalled.
const PayrollHistoryPage = createLazyComponent(() => import('@/domain/hrms/hrit/payroll-management/payroll-history/page').then((m) => ({ default: m.default })))
// F-171. Monthly Attendance Report - the most complete attendance endpoint in
// the module, and the only one that resolves a weekend from an absence per day.
const MonthlyAttendanceReportPage = createLazyComponent(() => import('@/domain/hrms/hrit/attendance-management/monthly-attendance-report/page').then((m) => ({ default: m.default })))

// Phase 18. The HR attendance desk - menu 433, admin/hr only.
//
// Separate from Attendance Tracking (100) on purpose: that screen is an
// employee's own month and everyone who can open it sees their own data. This
// one shows everybody's and writes to it, so it needs its own menu row and its
// own grant - a tab cannot express ownership.
const ManageEmployeeAttendancePage = createLazyComponent(() => import('@/domain/hrms/hrit/attendance-management/manage-employee-attendance/page').then((m) => ({ default: m.default })))
// Phase 19. The employee's own side of the attendance desk: propose your own
// working days and times. The HR approval for it is NOT a screen - it is a
// panel on Manage Employee Attendance's Office hours tab, where the
// department template an approver needs to compare against already lives.
const MyOfficeHoursPage = createLazyComponent(() => import('@/domain/hrms/hrit/attendance-management/my-office-hours/page').then((m) => ({ default: m.default })))
// F-172. Payroll Register - the only screen that puts the day counts next to
// the pay, so "why is this person's pay low" is answered in one row.
const PayrollRegisterPage = createLazyComponent(() => import('@/domain/hrms/hrit/payroll-management/payroll-register/page').then((m) => ({ default: m.default })))
// Salary Structure Report - impossible before F-160 fixed its tenant resolution.
const SalaryStructureReportPage = createLazyComponent(() => import('@/domain/hrms/hrit/payroll-management/salary-structure-report/page').then((m) => ({ default: m.default })))

// Expense Management. Matched by accessLink ONLY - no submenuId. The menu rows
// come from 2026_11_19_100100_add_expense_management_menu.php with auto-increment
// ids that differ per database, so an id here would resolve to a different (or
// no) screen on some hosts. Do not add one.
const TravelVisitPage = createLazyComponent(() => import('@/domain/hrms/hrit/travel-visit/page').then((m) => ({ default: m.default })))
const MyExpensesPage = createLazyComponent(() => import('@/domain/hrms/hrit/expense-management/my-expenses/page').then((m) => ({ default: m.default })))
const ExpenseApprovalsPage = createLazyComponent(() => import('@/domain/hrms/hrit/expense-management/expense-approvals/page').then((m) => ({ default: m.default })))
const ExpenseCategoriesPage = createLazyComponent(() => import('@/domain/hrms/hrit/expense-management/expense-categories/page').then((m) => ({ default: m.default })))

const EmployeeLedgerPage = createLazyComponent(() => import('@/domain/hrms/hrit/payroll-management/employee-ledger/page').then((m) => ({ default: m.default })))
const ExpenseDashboardPage = createLazyComponent(() => import('@/domain/hrms/hrit/expense-management/expense-dashboard/page').then((m) => ({ default: m.default })))
const EmployeeAdvancesPage = createLazyComponent(() => import('@/domain/hrms/hrit/expense-management/employee-advances/page').then((m) => ({ default: m.default })))
const AdvanceSummaryPage = createLazyComponent(() => import('@/domain/hrms/hrit/expense-management/advance-summary/page').then((m) => ({ default: m.default })))
const UnpaidExpenseClaimsPage = createLazyComponent(() => import('@/domain/hrms/hrit/expense-management/unpaid-expense-claims/page').then((m) => ({ default: m.default })))

// accessLink is the stable tblmenumaster_g2g column (HRIT Solutions, module
// id 5); submenuId is kept as a fallback.
export const M5_CONTENT: ContentRoute[] = [
  { accessLink: '/module/hrit-solutions/payroll-management/employee-ledger', component: EmployeeLedgerPage }, // Employee Ledger (no submenuId: see the Expense Management note above)
  { accessLink: '/module/hrit-solutions/expense-management/expense-dashboard', component: ExpenseDashboardPage }, // Expense Dashboard
  { accessLink: '/module/hrit-solutions/expense-management/my-expenses', component: MyExpensesPage }, // My Expenses
  { accessLink: '/module/hrit-solutions/expense-management/employee-advances', component: EmployeeAdvancesPage }, // Employee Advances
  { accessLink: '/module/hrit-solutions/expense-management/advance-summary', component: AdvanceSummaryPage }, // Advance Summary
  { accessLink: '/module/hrit-solutions/expense-management/unpaid-expense-claims', component: UnpaidExpenseClaimsPage }, // Unpaid Expense Claims
  { accessLink: '/module/hrit-solutions/expense-management/expense-approvals', component: ExpenseApprovalsPage }, // Expense Approvals
  { accessLink: '/module/hrit-solutions/expense-management/expense-categories', component: ExpenseCategoriesPage }, // Expense Categories
  { accessLink: '/module/hrit-solutions/attendance-management/attendance-tracking', submenuId: '100', component: AttendanceDashboard }, // Attendance Tracking
  { accessLink: '/module/hrit-solutions/attendance-management/attendance-reports', submenuId: '101', component: AttendanceReportsPage }, // Attendance Reports
  { accessLink: '/module/hrit-solutions/attendance-management/monthly-attendance-report', submenuId: '309', component: MonthlyAttendanceReportPage }, // Monthly Attendance Report (F-171)
  { accessLink: '/module/hrit-solutions/attendance-management/manage-employee-attendance', submenuId: '433', component: ManageEmployeeAttendancePage }, // Manage Employee Attendance (Phase 18)
  // submenuId MUST stay 434: it is the fallback used when a row's access_link
  // is blank, and 2026_10_09_120000_add_my_office_hours_menu.php pins the menu
  // id to 434 on BOTH hosts for exactly that reason. An auto-increment id would
  // have differed per host and resolved this entry to a different screen on each.
  { accessLink: '/module/hrit-solutions/attendance-management/my-office-hours', submenuId: '434', component: MyOfficeHoursPage }, // My Office Hours (Phase 19)
  { accessLink: '/module/hrit-solutions/leave-management/leave-dashboard', submenuId: '102', component: LeaveManagementDashboard }, // Leave Dashboard
  { accessLink: '/module/hrit-solutions/leave-management/leave-requests', submenuId: '103', component: LeaveRequestsPage }, // Leave Requests
  { accessLink: '/module/hrit-solutions/leave-management/leave-reports', submenuId: '104', component: LeaveReportsPage }, // Leave Reports
  { accessLink: '/module/hrit-solutions/leave-management/leave-configuration', submenuId: '165', component: LeaveConfigurationPage }, // Leave Configuration
  { accessLink: '/module/hrit-solutions/leave-management/leave-encashment', component: LeaveEncashmentPage }, // Leave Encashment (no submenuId: the menu row's id differs per host, it is found by access_link)
  { accessLink: '/module/hrit-solutions/payroll-management/payroll-type', submenuId: '105', component: PayrollTypePage }, // Payroll Type
  { accessLink: '/module/hrit-solutions/payroll-management/salary-structure', submenuId: '106', component: SalaryStructurePage }, // Salary Structure
  { accessLink: '/module/hrit-solutions/payroll-management/payroll-deduction', submenuId: '108', component: PayrollDeductionPage }, // Payroll Deduction
  { accessLink: '/module/hrit-solutions/payroll-management/monthly-payroll-report', submenuId: '140', component: MonthlyPayrollPage }, // Monthly Payroll Report
  { accessLink: '/module/hrit-solutions/payroll-management/salary-certificate', submenuId: '110', component: SalaryCertificatePage }, // Salary Certificate
  { accessLink: '/module/hrit-solutions/payroll-management/form-16', submenuId: '109', component: Form16Page }, // Form 16
  { accessLink: '/module/hrit-solutions/payroll-management/payroll-bank-report', submenuId: '307', component: PayrollBankReportPage }, // Bank-wise Payment Advice (F-166)
  { accessLink: '/module/hrit-solutions/payroll-management/payroll-history', submenuId: '308', component: PayrollHistoryPage }, // Employee Payroll History (F-169)
  { accessLink: '/module/hrit-solutions/payroll-management/payroll-register', submenuId: '310', component: PayrollRegisterPage }, // Payroll Register (F-172)
  { accessLink: '/module/hrit-solutions/payroll-management/salary-structure-report', submenuId: '311', component: SalaryStructureReportPage }, // Salary Structure Report
  { accessLink: '/module/hrit-solutions/my-hr', component: MyHrPage }, // My HR (F-130) - every role, own data only
  { accessLink: '/module/hrit-solutions/travel-visit', component: TravelVisitPage }, // Travel Visit (no submenuId: see the Expense Management note above)
]
