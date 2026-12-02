'use client'

import * as React from 'react'
import { Label } from '@/components/ui/label'
import { Select } from '@/components/ui/select'

export type CenterOption = { id: number; name: string; code?: string | null }
export type DepartmentOption = { id: number; name: string; location_id?: number | null }

/** The Select works in strings; this is the "no center" choice of the edit form. */
const NO_CENTER = '__none__'

/**
 * CENTER, THEN DEPARTMENT: the two fields that place a person inside an institute (docs/organization-structure/PLAN.md).
 *
 * Renders two grid cells (a fragment), so it drops into the same two-column grid the Department select used to sit in. Used by the Add Employee sheet and
 * the Personal Details tab of the employee drawer, so the two forms cannot disagree.
 *
 *   - An institute with no centers: only the Department select, exactly as before.
 *   - Center chosen: the Department list shows that center's departments and the institute-wide ones; a department of ANOTHER center is cleared.
 *   - Center not chosen yet: every department is listed, the centered ones labelled with their center; picking a centered department fills the center in,
 *     because a department that belongs to a center decides it (the server enforces the same rule).
 *   - `centerRequired` (a NEW employee, once the institute has centers): the center is marked required. `allowNoCenter` (the edit form): somebody who was
 *     never given a center may stay without one.
 */
export function CenterDepartmentFields({
  locations,
  departments,
  center,
  department,
  onCenterChange,
  onDepartmentChange,
  centerRequired = false,
  allowNoCenter = false,
  centerError,
  departmentError,
}: {
  locations: CenterOption[]
  departments: DepartmentOption[]
  center: string
  department: string
  onCenterChange: (center: string) => void
  onDepartmentChange: (department: string) => void
  centerRequired?: boolean
  allowNoCenter?: boolean
  centerError?: string
  departmentError?: string
}) {
  const hasCenters = locations.length > 0
  const centerId = center ? Number(center) : null

  // A new employee in an institute with exactly one center has nothing to choose: pick it.
  React.useEffect(() => {
    if (centerRequired && locations.length === 1 && !center) onCenterChange(String(locations[0].id))
  }, [centerRequired, locations, center, onCenterChange])

  const centerName = React.useMemo(() => new Map(locations.map((l) => [l.id, l.name])), [locations])

  const departmentOptions = React.useMemo(
    () =>
      departments
        .filter((d) => centerId === null || !d.location_id || Number(d.location_id) === centerId)
        .map((d) => ({
          // With no center chosen, say which center a department belongs to: two "Sales" rows are otherwise indistinguishable.
          label: centerId === null && d.location_id ? `${d.name} (${centerName.get(Number(d.location_id)) ?? 'center'})` : d.name,
          value: String(d.id),
        })),
    [departments, centerId, centerName],
  )

  function pickCenter(value: string) {
    const next = value === NO_CENTER ? '' : value
    onCenterChange(next)

    const current = departments.find((d) => String(d.id) === department)
    if (current?.location_id && next && Number(current.location_id) !== Number(next)) onDepartmentChange('')
  }

  function pickDepartment(value: string) {
    onDepartmentChange(value)

    const picked = departments.find((d) => String(d.id) === value)
    if (picked?.location_id) onCenterChange(String(picked.location_id))
  }

  return (
    <>
      {hasCenters && (
        <div className="space-y-2">
          <Label>
            Center {centerRequired && <span className="text-destructive">*</span>}
          </Label>
          <Select
            aria-label="Center"
            value={center || (allowNoCenter ? NO_CENTER : '')}
            onChange={pickCenter}
            placeholder="Select center..."
            options={[
              ...(allowNoCenter ? [{ label: 'No center', value: NO_CENTER }] : []),
              ...locations.map((l) => ({ label: l.name, value: String(l.id) })),
            ]}
          />
          {centerError && <p className="text-xs text-destructive">{centerError}</p>}
        </div>
      )}

      <div className="space-y-2">
        <Label>Department</Label>
        <Select
          aria-label="Department"
          value={department}
          onChange={pickDepartment}
          placeholder={hasCenters && centerId === null ? 'Select department (or pick a center first)...' : 'Select department...'}
          options={departmentOptions}
        />
        {departmentError && <p className="text-xs text-destructive">{departmentError}</p>}
      </div>
    </>
  )
}
