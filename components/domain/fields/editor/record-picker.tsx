'use client'

import { Field, NativeSelect } from '@/components/shared/scaffolds/form-field'
import type { CatalogueModule } from '@/lib/fields/types'
import { COPY } from './copy'

export interface RecordPickerProps {
  modules: readonly CatalogueModule[]
  /** The key of the chosen record. */
  value: string
  onChange: (entityKey: string) => void
  /** Group the records under the name of their module. Off when the page already pins one module, where the group would say the same word over and over. */
  grouped: boolean
}

/**
 * The one list of records that can have their own fields: Employee, Leave request, Lead and so on. Nothing is typed, and the names are the module's and the
 * record's own words as the catalogue gives them. A native list, because it takes the field's wiring, groups with its own `optgroup`, and behaves in a sheet.
 */
export function RecordPicker({ modules, value, onChange, grouped }: RecordPickerProps) {
  return (
    <div className="w-full sm:max-w-xs">
      <Field label={COPY.pickerLabel}>
        {(control) => (
          <NativeSelect {...control} value={value} onChange={(event) => onChange(event.target.value)}>
            {grouped
              ? modules.map((module) => (
                  <optgroup key={module.key} label={module.label}>
                    {module.entities.map((entity) => (
                      <option key={entity.key} value={entity.key}>
                        {entity.label}
                      </option>
                    ))}
                  </optgroup>
                ))
              : modules
                  .flatMap((module) => module.entities)
                  .map((entity) => (
                    <option key={entity.key} value={entity.key}>
                      {entity.label}
                    </option>
                  ))}
          </NativeSelect>
        )}
      </Field>
    </div>
  )
}
