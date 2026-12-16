'use client'

/**
 * The custom fields of a record, at the import path that sixteen screens already use (the employee's Edit tab, every CRM detail page, the leave drawer, the product page).
 *
 * It is now the SAME component every form uses (`components/domain/fields/custom-fields-section.tsx`), so a field an administrator defines in Field settings (one offered by the
 * platform, one made for a whole group, one limited to some roles, a phone number, a pick-several list) reaches these screens exactly as it reaches the Add employee wizard. This file
 * only keeps the OLD way of being called, so none of the sixteen had to change:
 *
 *   - a record table and an id (0 with `allowNew` for a record that is not saved yet),
 *   - the answers as one map, field id to answer, held by the parent so one Save writes the record and these together,
 *   - `onFieldsLoaded`, so a parent can decide whether to show its tab at all (the fields come back in the shape that callback has always received).
 *
 * The record table IS the record's name in the Field settings registry (`config/fields.php` keeps the table name as the key), so nothing is translated.
 */

import { CustomFieldsSection as FieldsSection } from '@/components/domain/fields/custom-fields-section'
import type { ResolvedField } from '@/lib/fields/types'
import type { CustomFieldEntry } from '@/lib/platform/custom-field-values'

/** A field in the shape `onFieldsLoaded` has always been given. Only what a parent could have looked at is filled in. */
function asEntry(field: ResolvedField): CustomFieldEntry {
  return {
    id: field.id,
    field_name: field.key,
    field_label: field.label,
    field_type: field.type,
    field_message: field.help_text,
    required: field.required,
    sort_order: 0,
    min_value: field.number_min,
    max_value: field.number_max,
    validation_pattern: null,
    options: field.options.map((option) => ({ display_text: option.label, display_value: option.value })),
    value: field.value ?? null,
  }
}

export function CustomFieldsSection({
  recordTable,
  recordId,
  values,
  onChange,
  onFieldsLoaded,
  allowNew = false,
  errors,
}: {
  recordTable: string
  recordId: number
  values: Record<number, string | null>
  onChange: (next: Record<number, string | null>) => void
  /** Tells the parent whether there is anything here, so it can show the tab. */
  onFieldsLoaded?: (fields: CustomFieldEntry[]) => void
  /** An Add form: record 0 means a record that is not saved yet, and the definitions are loaded (no values). Off by default so a missing id still loads nothing. */
  allowNew?: boolean
  /** Field id to what the server said about it, shown beside the field. */
  errors?: Record<number, string | undefined>
}) {
  if (!recordId && !allowNew) return null

  return (
    <FieldsSection
      entity={recordTable}
      surface={recordId ? 'edit' : 'create'}
      recordId={recordId || null}
      values={values}
      onChange={onChange}
      errors={errors}
      // The parents already put a heading over this ("Additional Details", a tab called "Custom Fields"); a second one would say it twice.
      title={null}
      onFieldsLoaded={onFieldsLoaded ? (fields) => onFieldsLoaded(fields.map(asEntry)) : undefined}
    />
  )
}
