'use client'

/**
 * The organisation's own questions on a form: the section a host drops in under "Additional details".
 *
 * ── IT RENDERS NOTHING WHEN THERE ARE NONE ──────────────────────────────────
 *
 * Most organisations add no custom fields, and a heading over an empty panel is clutter on every record in the product. The section appears only when the server
 * resolved at least one field for this person on this screen.
 *
 * ── CONTROLLED, NOT SELF-SAVING ─────────────────────────────────────────────
 *
 * The answers live in the host, so one Save on the form writes the record and these together. A second button for "the custom half" would ask somebody to
 * understand that the record persists in two pieces, and the failure mode of forgetting the second is silent loss. `values` and `onChange` are the whole map,
 * field id to answer, the same shape the older section used, so a screen that holds them in one `useState` keeps working.
 *
 * ── TWO WAYS TO GET THE FIELDS ──────────────────────────────────────────────
 *
 * A host that already called `useCustomFields` passes its `fields` and nothing is fetched twice. A host that did not leaves `fields` out and the section loads
 * them itself (and, for a record that exists, seeds `onChange` with what is stored, so an untouched field saves back what it had).
 *
 * `sectionKey` shows only the fields of one section of the form: a wizard puts each step's fields in that step.
 */

import { useEffect, useId, useRef, useState } from 'react'
import { AlertCircle, Loader2 } from 'lucide-react'

import { describePlatformError, fieldsClient, type FieldsClient } from '@/lib/fields/client'
import type { ResolvedField, SurfaceKey } from '@/lib/fields/types'
import { isAnswerable } from '@/lib/fields/validate'
import { DynamicField } from './dynamic-field'

export interface CustomFieldsSectionProps {
  /** The record kind, as the catalogue names it. */
  entity: string
  surface: SurfaceKey
  /** The record being edited. Absent on an Add screen. */
  recordId?: number | null
  /** Show only the fields of this section of the form. */
  sectionKey?: string | null
  /** Field id to answer. */
  values: Record<number, string | null>
  onChange: (next: Record<number, string | null>) => void
  /** Field id to what is wrong with it. */
  errors?: Record<number, string | undefined>
  /** Fields the host already loaded with `useCustomFields`. Leave out to have the section load them. */
  fields?: readonly ResolvedField[]
  onFieldsLoaded?: (fields: ResolvedField[]) => void
  /** The heading. `null` for none. */
  title?: string | null
  readOnly?: boolean
  client?: FieldsClient
}

interface Fetched {
  key: string
  fields: ResolvedField[]
  error: string | null
}

export function CustomFieldsSection({
  entity,
  surface,
  recordId = null,
  sectionKey = null,
  values,
  onChange,
  errors,
  fields: given,
  onFieldsLoaded,
  title = 'Additional details',
  readOnly = false,
  client,
}: CustomFieldsSectionProps) {
  const headingId = useId()
  const fetchKey = given === undefined ? `${entity}|${surface}|${recordId ?? ''}` : null
  const [fetched, setFetched] = useState<Fetched | null>(null)

  // The callbacks and the client are read through a ref: a host builds them again on every render, and a dependency here would fetch on every keystroke.
  const latest = useRef({ onChange, onFieldsLoaded, client })
  useEffect(() => {
    latest.current = { onChange, onFieldsLoaded, client }
  })

  useEffect(() => {
    if (fetchKey === null) return

    let cancelled = false

    Promise.resolve()
      .then(() => (latest.current.client ?? fieldsClient).resolveFields(entity, surface, recordId))
      .then((result) => {
        if (cancelled) return
        setFetched({ key: fetchKey, fields: result.fields, error: null })
        latest.current.onFieldsLoaded?.(result.fields)

        // What is stored goes to the host first, so saving without touching a field writes back what it had and not nothing.
        const seeded: Record<number, string | null> = {}
        for (const field of result.fields) {
          // Detail fields are intentionally non-editable, but their saved answer
          // still belongs in the read-only display. Masked answers arrive as null
          // from the server and therefore remain hidden.
          if (isAnswerable(field) || readOnly) seeded[field.id] = field.value ?? null
        }
        latest.current.onChange(seeded)
      })
      .catch((cause: unknown) => {
        if (!cancelled) setFetched({ key: fetchKey, fields: [], error: describePlatformError(cause, 'The custom fields could not be loaded.') })
      })

    return () => {
      cancelled = true
    }
  }, [fetchKey, entity, surface, recordId])

  const mine = given === undefined && fetched !== null && fetched.key === fetchKey ? fetched : null

  if (given === undefined && mine === null) {
    return (
      <p role="status" className="flex items-center gap-2 text-sm text-muted-foreground">
        <Loader2 className="size-4 animate-spin motion-reduce:animate-none" aria-hidden="true" />
        Loading custom fields
      </p>
    )
  }

  if (mine?.error) {
    // A strip and not a replacement for the form: these fields are additional, and failing to load them must not stop someone editing what did load.
    return (
      <div role="alert" className="flex items-start gap-2 rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive">
        <AlertCircle className="mt-1 size-4 shrink-0" aria-hidden="true" />
        <span>{mine.error} The rest of this record can still be saved.</span>
      </div>
    )
  }

  const all = given ?? mine?.fields ?? []
  const shown = sectionKey ? all.filter((field) => field.section === sectionKey) : all

  if (shown.length === 0) return null

  return (
    <section aria-labelledby={title ? headingId : undefined} className="flex flex-col gap-4">
      {title && (
        <h3 id={headingId} className="text-sm font-semibold text-foreground">
          {title}
        </h3>
      )}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        {shown.map((field) => (
          <DynamicField
            key={field.id}
            field={field}
            value={values[field.id] ?? null}
            error={errors?.[field.id]}
            readOnly={readOnly}
            onChange={(next) => onChange({ ...values, [field.id]: next })}
          />
        ))}
      </div>
    </section>
  )
}
