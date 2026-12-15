'use client'

/**
 * Choosing a course, for a step that enrols people in one (an `id` detail whose registry `pick` is `lms.course`).
 *
 * The list is the Learning catalogue's own (the published courses of the organisation, by name), searched on the server as a word is typed, because a catalogue can be long.
 * A course chosen earlier shows its name, fetched by its number when it is not on the page of matches; if that cannot be done it is shown by its number, so a chosen course is
 * never shown as "nothing chosen".
 */
import { useCourseName, useCourseSearch } from './use-builder-data'
import { ChoicePicker } from './choice-picker'
import type { ControlProps } from './fields'

export function CoursePicker({ control, value, onChange, disabled }: {
  control: ControlProps & { 'aria-labelledby'?: string }
  value: string
  onChange: (value: string) => void
  disabled?: boolean
}) {
  const courses = useCourseSearch()
  const id = /^\d+$/.test(value.trim()) ? Number(value.trim()) : null
  const onPage = id !== null && courses.items.some((c) => c.id === id)
  const fetched = useCourseName(id !== null && !onPage ? id : null)
  const shownAs = id === null || onPage ? undefined : (fetched ?? `Course ${id}`)

  return (
    <ChoicePicker
      control={control}
      value={id === null ? null : String(id)}
      valueLabel={shownAs}
      disabled={disabled}
      placeholder="Choose a course…"
      searchLabel="Search courses"
      items={courses.items.map((c) => ({ id: String(c.id), label: c.name }))}
      total={courses.total}
      loading={courses.loading}
      failure={courses.failed ? 'Pick the course from the Learning screen: this list is not available here yet.' : null}
      onRetry={courses.retry}
      onQuery={courses.search}
      emptyText="No published course matches that."
      onChoose={onChange}
    />
  )
}
