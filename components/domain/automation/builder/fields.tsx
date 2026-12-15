'use client'

/**
 * The small pieces every part of the builder is made of: a labelled field, the sentence under it, a section of the form.
 *
 * Three rules these hold for every control in the builder:
 *   - a control always has a visible label, and its hint and its problem are tied to it (`aria-describedby`), so a screen reader reads them when the control is focused;
 *   - a problem is a sentence under the control, never only a colour. Before the person has tried to save it is a quiet "still to do" in the ordinary text colour; after,
 *     it is an error: dark red, announced, and the control is marked invalid;
 *   - every control is at least 40 px tall on a phone and 16 px in size there (below 16 px a phone zooms the page when a box is focused).
 */
import { forwardRef, type ReactNode, type SelectHTMLAttributes } from 'react'
import { NativeSelect } from '@/components/shared/scaffolds/form-field'
import { FIELD_ERROR_TEXT } from '@/lib/org-accounts/tones'
import { cn } from '@/lib/utils'

/** The size every box, list and button of the builder has: 40 px tall and 16 px text on a phone, the product's usual size from a tablet up. */
export const CONTROL = 'min-h-10 text-base sm:min-h-8 sm:text-sm'

/** A native list or box with its own background and text colour, so it is readable in a dark theme on every system. */
export const NATIVE_COLOURS = 'bg-background text-foreground'

/** The scaffold's native list at the builder's size and with colours of its own, so it reads in a dark theme on every system. */
export const SelectBox = forwardRef<HTMLSelectElement, SelectHTMLAttributes<HTMLSelectElement>>(({ className, ...props }, ref) => (
  <NativeSelect ref={ref} className={cn(CONTROL, NATIVE_COLOURS, className)} {...props} />
))
SelectBox.displayName = 'SelectBox'

/** A sentence about a field, and how loudly to say it. `todo` is what is still missing; `error` is what stopped a save. */
export interface ProblemView {
  message: string
  tone: 'todo' | 'error'
}

/** What a control needs from its field: put these on the box. */
export interface ControlProps {
  id: string
  'aria-invalid'?: true
  'aria-describedby'?: string
  'aria-required'?: true
}

export function ProblemLine({ id, problem }: { id: string; problem: ProblemView | null | undefined }) {
  if (!problem) return null
  if (problem.tone === 'error') {
    return <p id={id} role="alert" className={cn('break-words text-sm', FIELD_ERROR_TEXT)}>{problem.message}</p>
  }

  return <p id={id} className="break-words text-sm text-muted-foreground">{problem.message}</p>
}

/** What a field hands its control, so the control is described by the hint and the problem under it. */
export function controlProps(id: string, hint: ReactNode, problem: ProblemView | null | undefined, required?: boolean): ControlProps {
  const describedBy = [hint ? `${id}-hint` : null, problem ? `${id}-problem` : null].filter(Boolean).join(' ')

  return {
    id,
    'aria-invalid': problem?.tone === 'error' ? true : undefined,
    'aria-describedby': describedBy === '' ? undefined : describedBy,
    'aria-required': required ? true : undefined,
  }
}

/**
 * A labelled field. The label is a real `<label>` for the control (so a tap on it focuses the box), or, when the section's own question already is the label, the control
 * points at it with `labelledBy` and no second label is drawn.
 */
export function Field({ id, label, labelledBy, hint, problem, required, className, children }: {
  id: string
  label?: ReactNode
  labelledBy?: string
  hint?: ReactNode
  problem?: ProblemView | null
  required?: boolean
  className?: string
  children: (control: ControlProps & { 'aria-labelledby'?: string }) => ReactNode
}) {
  const base = controlProps(id, hint, problem, required)

  return (
    <div className={cn('flex min-w-0 flex-col gap-1.5', className)}>
      {label !== undefined && (
        <label htmlFor={id} className="text-sm font-medium text-foreground">
          {label}
          {required && <span aria-hidden="true" className="ml-0.5 text-primary">*</span>}
        </label>
      )}
      {children(labelledBy ? { ...base, 'aria-labelledby': labelledBy } : base)}
      {hint && <p id={`${id}-hint`} className="break-words text-xs text-muted-foreground">{hint}</p>}
      <ProblemLine id={`${id}-problem`} problem={problem} />
    </div>
  )
}

/**
 * A set of controls that belong together (the days of the week, the choices of how it starts). A `fieldset` with a legend, so the group has one name for a screen reader, and
 * focusable by script so a problem with the group can send the keyboard to it.
 */
export function FieldGroup({ id, legend, hideLegend, hint, problem, className, children }: {
  id: string
  legend: ReactNode
  /** The section's own heading already asks the question: the legend is then only for a screen reader. */
  hideLegend?: boolean
  hint?: ReactNode
  problem?: ProblemView | null
  className?: string
  children: ReactNode
}) {
  const describedBy = [hint ? `${id}-hint` : null, problem ? `${id}-problem` : null].filter(Boolean).join(' ')

  return (
    <fieldset
      id={id}
      tabIndex={-1}
      aria-describedby={describedBy === '' ? undefined : describedBy}
      aria-invalid={problem?.tone === 'error' ? true : undefined}
      className={cn('m-0 flex min-w-0 flex-col gap-1.5 border-0 p-0 outline-none focus-visible:ring-2 focus-visible:ring-ring', className)}
    >
      <legend className={cn('p-0 text-sm font-medium text-foreground', hideLegend ? 'sr-only' : 'mb-1')}>{legend}</legend>
      {children}
      {hint && <p id={`${id}-hint`} className="break-words text-xs text-muted-foreground">{hint}</p>}
      <ProblemLine id={`${id}-problem`} problem={problem} />
    </fieldset>
  )
}

/**
 * A part of the form. No box: the form is a page she reads down, and a box inside a box inside a drawer is only clutter. The sections are told apart by space and one
 * hairline, and each opens with the question it answers.
 */
export function Section({ id, title, help, action, children }: {
  id: string
  title: ReactNode
  help?: ReactNode
  action?: ReactNode
  children: ReactNode
}) {
  return (
    <section id={id} aria-labelledby={`${id}-title`} className="space-y-4 border-t border-border pt-6">
      <header className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
        <div className="min-w-0">
          <h3 id={`${id}-title`} className="text-pretty text-base font-medium text-foreground">{title}</h3>
          {help && <p className="mt-1 break-words text-sm text-muted-foreground">{help}</p>}
        </div>
        {action}
      </header>
      {children}
    </section>
  )
}
