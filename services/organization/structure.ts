import { apiClient } from '@/services/core'
import type { LaravelContext } from '@/lib/laravel-context'
import { withLaravelParams } from '@/lib/laravel-context'

export type OrgStructureDepartment = {
  id: number
  name: string
  parent_id: number
  employees_count: number
}

export type OrgStructureCenter = {
  id: number
  name: string
  code: string | null
  status: number
  departments_count: number
  employees_count: number
  departments: OrgStructureDepartment[]
}

export type OrgStructureInstitute = {
  id: number
  name: string
  short_code: string | null
  is_current: boolean
  is_parent: boolean
  employees_count: number
  unassigned_employees: number
  employees_without_department: number
  centers: OrgStructureCenter[]
  institute_wide: {
    departments_count: number
    employees_count: number
    departments: OrgStructureDepartment[]
  }
}

export type OrgStructureData = {
  organization: { id: number; name: string } | null
  is_group_admin: boolean
  centers_installed: boolean
  institutes: OrgStructureInstitute[]
}

export type OrgStructureEmployee = {
  id: number
  full_name: string
  employee_no: string | null
  status: number
  department_id: number | null
  location_id: number | null
  location_name: string | null
  jobrole: string | null
  institute_id: number
}

export const orgStructureService = {
  get: (context: LaravelContext) =>
    apiClient.get<{ status: number; data: OrgStructureData }>(
      '/organization/structure',
      withLaravelParams(context),
    ),
  employees: (context: LaravelContext, departmentId: number) =>
    apiClient.get<{ status: number; data: OrgStructureEmployee[] }>(
      `/organization/structure/departments/${departmentId}/employees`,
      withLaravelParams(context),
    ),
}
