'use client'

/**
 * The small pieces every tab of the employee drawer is drawn from, so one idea looks one way on every tab: a title with one line of purpose, a plain sentence for a state
 * that has no list to show, the grid fields sit in, and the row with the Save button.
 *
 * Nothing in the drawer uses a box with a dashed border or a large icon for an empty or failed list: a state is one plain sentence, with the one thing a person can do about it.
 */

import type { ReactNode } from 'react'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { CustomFieldsSection } from '@/components/domain/fields/custom-fields-section'
import { cn } from '@/lib/utils'
import { isEmergencyQuestion, sectionOfPlace, type SectionId } from './profile-model'
import type { ProfileDraft } from './use-profile-draft'

/**
 * What the house date picker's button is given so it does not animate every property on hover and press (its own classes animate all of them and shrink the button on a
 * press); the picker is not this track's to edit, and the class list is merged, so these win.
 */
export const DATE_BUTTON = 'transition-colors active:scale-100'

/** One line, under the tab bar, saying what the tab is for. Twelve words at most. */
export function Purpose({ children, className }: { children: ReactNode; className?: string }) {
  return <p className={cn('text-sm text-muted-foreground', className)}>{children}</p>
}

/** The title of a part of the Profile, and one line of what it holds. */
export function SectionHead({ title, purpose }: { title: string; purpose: string }) {
  return (
    <header className="space-y-1">
      <h3 className="text-base font-medium text-foreground">{title}</h3>
      <Purpose>{purpose}</Purpose>
    </header>
  )
}

/** The fields of a part: one column on a phone, two from the small breakpoint up (the same breakpoint `Field`'s `wide` and the custom-field grid use, so they never disagree). */
export function FieldGrid({ children }: { children: ReactNode }) {
  return <div className="grid gap-4 sm:grid-cols-2">{children}</div>
}

/**
 * A state with no list to show (loading, empty, refused, not on this server): one sentence and, when there is one, the one thing a person can do about it. `role` says how
 * loudly a screen reader announces it: a failure interrupts, the rest wait their turn.
 */
export function PlainState({ children, action, tone = 'muted' }: { children: ReactNode; action?: ReactNode; tone?: 'muted' | 'error' }) {
  return (
    <div
      role={tone === 'error' ? 'alert' : 'status'}
      className={cn('flex flex-wrap items-center gap-x-3 gap-y-2 py-6 text-sm', tone === 'error' ? 'text-destructive' : 'text-muted-foreground')}
    >
      <p>{children}</p>
      {action}
    </div>
  )
}

/** A list that is being read: a few quiet rows, and the words for a screen reader ("Loading history…"). The same shape on every tab. */
export function Loading({ children, rows = 3 }: { children: string; rows?: number }) {
  return (
    <div role="status" aria-busy="true" className="space-y-3 py-2">
      <span className="sr-only">{children}</span>
      {Array.from({ length: rows }, (_, index) => <Skeleton key={index} className="h-10 w-full" />)}
    </div>
  )
}

/** The organisation's own questions placed in one part of the Profile (nothing at all when there are none there). */
export function Questions({ draft, section }: { draft: ProfileDraft; section: SectionId }) {
  const { custom } = draft
  const fields = custom.fields.filter((field) => sectionOfPlace(field.section) === section && !isEmergencyQuestion(field))
  if (fields.length === 0) return null
  return (
    <CustomFieldsSection
      entity="tbluser"
      surface="edit"
      recordId={null}
      fields={fields}
      values={custom.values}
      onChange={custom.setValues}
      errors={custom.errors}
      title={null}
      readOnly={!draft.canEdit}
    />
  )
}

/** The Save button with what happened beside it: how many changes are waiting, or the result of the last save. It clears on the next edit. */
export function SaveRow({ draft }: { draft: ProfileDraft }) {
  if (!draft.canEdit) return null

  const waiting = draft.count > 0 ? `${draft.count} unsaved ${draft.count === 1 ? 'change' : 'changes'}` : ''
  const shown = draft.message?.text ?? waiting

  return (
    <div className="flex flex-wrap items-center gap-3 border-t border-border pt-4">
      <Button type="submit" disabled={draft.saving}>{draft.saving ? 'Saving…' : 'Save'}</Button>
      <p
        role={draft.message?.tone === 'error' ? 'alert' : 'status'}
        className={cn('text-sm tabular-nums', draft.message?.tone === 'error' ? 'text-destructive' : 'text-muted-foreground')}
      >
        {shown}
      </p>
    </div>
  )
}
