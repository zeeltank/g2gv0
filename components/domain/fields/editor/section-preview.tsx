'use client'

import { useId } from 'react'
import { Lock, Plus } from 'lucide-react'

import { Button } from '@/components/ui/button'
import type { FieldRow, FormSectionRow, MoveDirection } from '@/lib/fields/types'
import { COPY } from './copy'
import { FieldRowItem } from './field-row'

export interface SectionPreviewProps {
  section: FormSectionRow
  /** May this person add and reorder. */
  canManage: boolean
  /** The field whose change is on its way, if any. */
  busyId: number | null
  onAdd: (sectionKey: string) => void
  onOpen: (row: FieldRow) => void
  onMove: (row: FieldRow, direction: MoveDirection) => void
}

/**
 * One section of the form as the person will meet it: its name, two of the built-in fields next to where the custom ones go (greyed, because they are not
 * theirs to change), then their own fields in place and a slot to add another.
 *
 * Only two built-in fields are drawn. The Add employee wizard has 24 and Edit has 11 tabs, so a skeleton of the whole form would be long and would drift from
 * the real one the day a field is added to it. On a phone even those two give way to one line ("12 built-in fields").
 */
export function SectionPreview({ section, canManage, busyId, onAdd, onOpen, onMove }: SectionPreviewProps) {
  const headingId = useId()
  const near = section.built_in.slice(-2)
  const further = section.built_in.length - near.length

  return (
    <section aria-labelledby={headingId} className="flex flex-col gap-3">
      <h2 id={headingId} className="text-base font-semibold text-foreground">
        {section.label}
      </h2>

      {section.built_in.length > 0 && (
        <>
          <ul aria-label={COPY.builtInHeading(section.label)} className="hidden flex-col gap-1 sm:flex">
            {further > 0 && <li className="px-3 text-xs text-muted-foreground">{COPY.builtInMore(further)}</li>}
            {near.map((item) => (
              <li key={item.label} className="flex min-h-14 items-center gap-3 rounded-lg border border-border bg-muted/40 px-3 py-2 text-muted-foreground">
                <Lock className="size-4 shrink-0" aria-hidden="true" />
                <span className="min-w-0">
                  <span className="block truncate text-sm font-medium">{item.label}</span>
                  <span className="block truncate text-xs">{COPY.builtInRow}</span>
                </span>
              </li>
            ))}
          </ul>
          <p className="text-xs text-muted-foreground sm:hidden">{COPY.builtInCount(section.built_in.length)}</p>
        </>
      )}

      {section.fields.length > 0 && (
        <ol aria-label={COPY.fieldsIn(section.label)} className="flex flex-col gap-2">
          {section.fields.map((row, index) => (
            <FieldRowItem key={row.id} row={row} index={index} count={section.fields.length} movable={canManage && row.can_edit} busy={busyId !== null} onOpen={onOpen} onMove={onMove} />
          ))}
        </ol>
      )}

      {canManage && (
        <Button type="button" variant="outline" className="w-full justify-start border-dashed" aria-label={COPY.addFieldTo(section.label)} onClick={() => onAdd(section.key)}>
          <Plus aria-hidden="true" />
          {COPY.addField}
        </Button>
      )}
    </section>
  )
}
