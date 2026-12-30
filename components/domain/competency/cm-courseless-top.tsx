'use client'

import * as React from 'react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Panel } from '@/components/shared/dashboard'
import { useAuth } from '@/hooks/use-auth'
import { useCourselessTop, type CourselessTopStatus } from '@/hooks/use-courseless-top'
import { useReturnFocus } from '@/hooks/use-return-focus'
import { getLaravelContext } from '@/lib/laravel-context'
import { addCourseError, canAddCourse, courseAddedMessage, courselessEmpty, COURSELESS_SCOPE_NOTE, courselessSentence, courselessSummary } from '@/lib/competency/courseless-top'
import { courseCompetenciesService } from '@/services/competency/course-competencies'
import type { CourselessCompetency, CourselessTop } from '@/services/competency/command-center'
import { ApiError } from '@/services/core'
import { lmsCatalogService } from '@/services/lms'
import { AddCourseDialog, type AddCourseTarget, type CourseChoice } from './cm-add-course-dialog'

export interface CourselessTopSectionProps {
  status: CourselessTopStatus
  data: CourselessTop | null
  /** The sentence for a list that could not be loaded or may not be seen. With a list on screen (status 'ready') it is the sentence for a refresh that failed, shown under the list's summary. */
  errorText: string | null
  onRetry: () => void
  /** Only HR and administrators may add a course (the server says 403 to anybody else): for the rest the rows have no button. */
  canAdd: boolean
  onAdd: (row: CourselessCompetency, opener: HTMLElement) => void
  /** The sentence that says the last course was added, or null. */
  confirmation: string | null
  confirmationRef?: React.Ref<HTMLParagraphElement>
}

const PANEL = { title: 'Competencies without a course', testId: 'dash-courseless', className: 'lg:col-span-12' }

/**
 * The Dashboard's list of what people are below target on and no working course covers, ranked, each with "Add a course".
 *
 * It only draws what it is given, so it can be rendered and clicked in a test. Five states, each in plain words with its next step: loading, the list, empty (nothing with a gap lacks a course),
 * error (with a retry) and no permission; a server that does not have the list yet says so instead of failing. The list says that it covers the whole organisation (none of the choices at the
 * top of the page is sent for it), and a list that could not be refreshed stays on screen with one line that says so and a way to try again.
 */
export function CourselessTopSection({ status, data, errorText, onRetry, canAdd, onAdd, confirmation, confirmationRef }: CourselessTopSectionProps) {
  if (status === 'loading') return <Panel {...PANEL} description="Where people are below the level their role needs and no course covers it yet." state="loading" />
  if (status === 'error') return <Panel {...PANEL} state="error" errorText={errorText ?? 'The list could not be loaded.'} onRetry={onRetry} />
  if (status === 'forbidden' || status === 'unavailable' || !data) {
    return <Panel {...PANEL} state="empty" emptyText={errorText ?? 'This list is not available.'} />
  }

  const rows = data.rows

  return (
    <Panel {...PANEL} description={rows.length === 0 ? 'Where people are below the level their role needs.' : courselessSummary(data)}>
      <p data-testid="courseless-scope" className="-mt-2 text-xs text-muted-foreground">{COURSELESS_SCOPE_NOTE}</p>

      {confirmation && (
        <p
          ref={confirmationRef}
          tabIndex={-1}
          role="status"
          data-testid="courseless-confirmation"
          className="rounded-lg border border-success/30 bg-success/10 px-3 py-2 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          {confirmation}
        </p>
      )}

      {errorText && (
        <div role="status" data-testid="courseless-refresh-error" className="flex flex-wrap items-center gap-x-2 gap-y-1 rounded-lg border border-border bg-muted px-3 py-2 text-xs text-foreground">
          <span>{errorText}</span>
          <Button type="button" variant="link" size="sm" className="px-1 underline" onClick={onRetry}>Try again</Button>
        </div>
      )}

      {rows.length === 0 ? (
        <p className="text-sm text-muted-foreground" data-testid="courseless-empty">{courselessEmpty(data)}</p>
      ) : (
        <ul aria-label="Competencies without a course" className="flex flex-col divide-y divide-border">
          {rows.map((row) => (
            <li key={row.competency_id} data-testid={`courseless-row-${row.competency_id}`} className="flex flex-col gap-2 py-3 first:pt-0 last:pb-0 sm:flex-row sm:items-center sm:justify-between sm:gap-4">
              <div className="flex min-w-0 flex-col gap-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-sm font-medium text-foreground">{row.name}</span>
                  {row.mandatory && <Badge variant="muted">Required</Badge>}
                </div>
                <p className="text-xs text-muted-foreground">{courselessSentence(row)}</p>
              </div>
              {canAdd && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="self-start sm:shrink-0 sm:self-center"
                  aria-label={`Add a course for ${row.name}`}
                  onClick={(event) => onAdd(row, event.currentTarget)}
                >
                  Add a course
                </Button>
              )}
            </li>
          ))}
        </ul>
      )}

      {!canAdd && rows.length > 0 && <p className="text-xs text-muted-foreground">HR and administrators can add a course. Ask them about the ones above.</p>}
    </Panel>
  )
}

/**
 * The section as the Dashboard mounts it: it fetches the list by itself (once, and again after a course is added), opens the picker, writes ONE link through the server's append and says so.
 * Whether the rows have a button is the person's own right to add (`canAddCourse`: HR and administrators), worked out here from who is signed in, so the mount cannot get it wrong; the server
 * enforces it as well. `onAdded` is told after a course was added, so the page can ask for its own figures again (the gaps change when a course is linked).
 */
export function ConnectedCourselessTop({ onAdded }: { onAdded?: () => void }) {
  const { user } = useAuth()
  const canAdd = canAddCourse(user?.role)
  const list = useCourselessTop()
  const focus = useReturnFocus()
  const [target, setTarget] = React.useState<AddCourseTarget | null>(null)
  const [open, setOpen] = React.useState(false)
  const [confirmation, setConfirmation] = React.useState<string | null>(null)
  const confirmationRef = React.useRef<HTMLParagraphElement>(null)
  const justAdded = React.useRef(false)

  const searchCourses = React.useCallback(async (query: string): Promise<CourseChoice[]> => {
    const response = await lmsCatalogService.getCourses(getLaravelContext(user), { search: query || undefined, perPage: 20, status: 1 })

    return (response.data ?? []).map((course) => ({ id: course.id, name: course.display_name ?? `Course ${course.id}`, hint: course.subject_code || course.subject_type }))
  }, [user])

  const addCourse = React.useCallback(async (competency: AddCourseTarget, course: CourseChoice) => {
    // The append, never the sync: one row in, nothing out. A second press or a second person gives "already linked", not an error.
    const result = await courseCompetenciesService.append(getLaravelContext(user), { course_id: course.id, competency_id: competency.id })

    return { alreadyLinked: result.already_linked === true }
  }, [user])

  return (
    <>
      <CourselessTopSection
        status={list.status}
        data={list.data}
        errorText={list.errorText}
        onRetry={list.reload}
        canAdd={canAdd}
        onAdd={(row, opener) => {
          focus.remember(opener)
          setConfirmation(null)
          setTarget({ id: row.competency_id, name: row.name })
          setOpen(true)
        }}
        confirmation={confirmation}
        confirmationRef={confirmationRef}
      />
      <AddCourseDialog
        open={open}
        competency={target}
        onClose={() => setOpen(false)}
        searchCourses={searchCourses}
        addCourse={addCourse}
        describeError={(error) => (error instanceof ApiError ? addCourseError(error.status, error.message) : addCourseError(null, null))}
        onAdded={({ competency, course, alreadyLinked }) => {
          justAdded.current = true
          setOpen(false)
          setConfirmation(courseAddedMessage({ competency: competency.name, course: course.name, alreadyLinked }))
          list.reload()
          onAdded?.()
        }}
        onCloseAutoFocus={(event) => {
          // After a course was added the row is going and so is the button that was pressed: the keyboard goes to the confirmation, not back to the top of the page.
          if (justAdded.current) {
            justAdded.current = false
            event.preventDefault()
            confirmationRef.current?.focus()
            return
          }
          focus.onCloseAutoFocus(event)
        }}
      />
    </>
  )
}
