/**
 * Master setup: what a versioned area has to say about itself so that one screen can serve all of them.
 *
 * `PolicyAreaScreen` knows the header, the preview, the save bar, the groups a rule applies to and the history. It does not know what a rule IS: that is the area's `PolicyKind`.
 * Leave policy is the first (`leave-policy-form.tsx`); another area adds its own and is a new entry in the console's list of kinds, not a new screen.
 */

import type { ComponentType } from 'react'
import type { AreaDetail, PolicyPayload, PreviewResult } from '@/types/master-setup'

/** What an area's own "What this does" body is given: the server's answer for the person on screen. */
export interface PolicyPreviewProps {
  result: PreviewResult
  today: string
}

export interface PolicyFormProps<P> {
  detail: AreaDetail
  draft: P
  onChange: (next: P) => void
  /** The server's sentence for each field path: `leave_types.12.amount`. */
  errors: Record<string, string>
  /** Nobody may change anything: no right, or a save is running. */
  disabled: boolean
  /** The part of the rule on screen (a leave type), or null. */
  view: string | null
  onView: (view: string) => void
}

export interface PolicyFocus {
  /** The part of the rule the preview draws a year for. */
  id: string | null
  /** What that part's name is, for the strip's label. */
  name: string | null
  /** How many days one person gets in a year under the rule on screen, or null. */
  daysPerYear: number | null
  /** True when the rule on screen has something to preview. */
  hasRule: boolean
}

export interface PolicyKind<P> {
  /** The form's own copy of a rule the server sent (or of nothing, for a new one). */
  read: (raw: PolicyPayload | null, detail: AreaDetail) => P
  /** What is sent to the server: whatever does not apply is put back to neutral. */
  clean: (draft: P) => PolicyPayload
  same: (a: P, b: P) => boolean
  /** The part of the rule to open first. */
  firstView: (draft: P, detail: AreaDetail) => string | null
  /** The part a server path is about, so a refused save can open it. */
  viewOfPath: (path: string) => string | null
  focus: (draft: P, view: string | null, detail: AreaDetail) => PolicyFocus
  /** The month a leave year starts in, when the rule has one. */
  cycleMonth: (draft: P) => number | null
  Form: ComponentType<PolicyFormProps<P>>
  /**
   * What "What this does" draws under the server's sentences. Left out, the panel draws the leave year (the strip, the balance now and after, the arithmetic); an area that is
   * not about leave brings its own, and then the history does not offer "See the year" either.
   */
  Preview?: ComponentType<PolicyPreviewProps>
  /** The line beside Save about what a change leaves alone. Left out, it is the one for leave: "Approved leave is not changed." */
  saveNote?: string
  /** Whether the preview can be shown for a named person. Left out it can; false for a rule that is the same for everybody, where "Show for" would change nothing. */
  byPerson?: boolean
}
