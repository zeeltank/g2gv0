'use client'

import { useState } from 'react'

import { CustomFieldsSection } from './custom-fields-section'
import type { FieldsClient } from '@/lib/fields/client'

const EMPLOYEE_ENTITY = 'tbluser'

/**
 * The employee record's organisation-defined questions on a detail screen.
 *
 * Detail is deliberately a separate surface from Edit: the server decides which
 * fields this viewer may see for this record, and the shared section draws the
 * answer as text so this block cannot become an accidental second edit form.
 */
export function EmployeeAdditionalDetails({
  recordId,
  client,
}: {
  recordId: number | string | null | undefined
  client?: FieldsClient
}) {
  const [values, setValues] = useState<Record<number, string | null>>({})
  const numericRecordId = typeof recordId === 'string' ? Number(recordId) : recordId

  if (!numericRecordId || numericRecordId < 1) return null

  return (
    <CustomFieldsSection
      entity={EMPLOYEE_ENTITY}
      surface="detail"
      recordId={numericRecordId}
      values={values}
      onChange={setValues}
      readOnly
      client={client}
    />
  )
}
