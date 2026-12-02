import { createLazyComponent, type ContentRoute } from './use-content-map-utils'
import {
  ORG_PROFILE_ACCESS_LINK,
  DEPT_MANAGEMENT_ACCESS_LINK,
  SHIFT_MASTER_ACCESS_LINK,
  CENTERS_ACCESS_LINK,
  MY_DEPARTMENT_DOCUMENTS_ACCESS_LINK,
  EMPLOYEE_DIRECTORY_ACCESS_LINK,
  ROLE_PERMISSIONS_ACCESS_LINK,
  COMPLIANCE_LIBRARY_ACCESS_LINK,
  DISCIPLINARY_LIBRARY_ACCESS_LINK,
  READINESS_GATES_ACCESS_LINK,
} from '@/lib/gtg-navigation'

const OrganizationProfileTabs = createLazyComponent(() => import('@/domain/organization/organization-profile-tabs').then((m) => ({ default: m.OrganizationProfileTabs })))
const DepartmentList = createLazyComponent(() => import('@/domain/organization/department-management/department-list').then((m) => ({ default: m.DepartmentList })))
const ShiftMaster = createLazyComponent(() => import('@/domain/organization/shift-master').then((m) => ({ default: m.ShiftMaster })))
const CenterMaster = createLazyComponent(() => import('@/domain/organization/center-master').then((m) => ({ default: m.CenterMaster })))
const MyDepartmentDocuments = createLazyComponent(() => import('@/domain/documents/my-department-documents').then((m) => ({ default: m.MyDepartmentDocuments })))
const EmployeeDirectory = createLazyComponent(() => import('@/domain/organization/employee-directory').then((m) => ({ default: m.EmployeeDirectory })))
const RolePermissions = createLazyComponent(() => import('@/domain/organization/role-permissions').then((m) => ({ default: m.RolePermissions })))
const ComplianceLibraryManagement = createLazyComponent(() => import('@/domain/hrms/compliance-discipline/compliance-library-management').then((m) => ({ default: m.ComplianceLibraryManagement })))
const DisciplinaryManagement = createLazyComponent(() => import('@/domain/hrms/compliance-discipline/disciplinary-management').then((m) => ({ default: m.DisciplinaryManagement })))
const OrganizationReadiness = createLazyComponent(() => import('@/domain/organization/organization-readiness').then((m) => ({ default: m.OrganizationReadiness })))

// accessLink is the stable tblmenumaster_g2g column (Organizational
// Management, module id 1); submenuId is kept only as a fallback in case a
// row's access_link is ever missing/blank.
export const M1_CONTENT: ContentRoute[] = [
  { accessLink: ORG_PROFILE_ACCESS_LINK,  component: OrganizationProfileTabs }, // Organization Profile
  { accessLink: DEPT_MANAGEMENT_ACCESS_LINK,  component: DepartmentList }, // Department Management
  { accessLink: SHIFT_MASTER_ACCESS_LINK,  component: ShiftMaster }, // Shift Master
  { accessLink: CENTERS_ACCESS_LINK,  component: CenterMaster }, // Centers
  { accessLink: MY_DEPARTMENT_DOCUMENTS_ACCESS_LINK,  component: MyDepartmentDocuments }, // My Department Documents
  { accessLink: EMPLOYEE_DIRECTORY_ACCESS_LINK,  component: EmployeeDirectory }, // Employee Directory
  { accessLink: ROLE_PERMISSIONS_ACCESS_LINK,  component: RolePermissions }, // Role & Permissions
  { accessLink: COMPLIANCE_LIBRARY_ACCESS_LINK, component: ComplianceLibraryManagement }, // Compliance Library
  { accessLink: DISCIPLINARY_LIBRARY_ACCESS_LINK, component: DisciplinaryManagement }, // Disciplinary Library
  { accessLink: READINESS_GATES_ACCESS_LINK, component: OrganizationReadiness }, // Readiness Gates
]
