'use client'

import * as React from 'react'
import { Check, Loader2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { ADD_COURSE_CONSEQUENCE } from '@/lib/competency/courseless-top'

/** One published course the person can pick. */
export interface CourseChoice {
  id: number
  name: string
  /** A second line that tells two similar courses apart (a code, a type). */
  hint?: string | null
}

export interface AddCourseTarget {
  id: number
  name: string
}

export interface AddCourseDialogProps {
  open: boolean
  /** The competency the course is for. Keep it set while the dialog closes, so the content does not empty out during the fade. */
  competency: AddCourseTarget | null
  onClose: () => void
  /** Published courses whose name matches `query` (an empty query lists the first few). */
  searchCourses: (query: string) => Promise<CourseChoice[]>
  /** Adds the picked course to the competency: ONE link, nothing else on the course is touched. Throws when the server refuses. */
  addCourse: (competency: AddCourseTarget, course: CourseChoice) => Promise<{ alreadyLinked: boolean }>
  /** The sentence for an error from `searchCourses` or `addCourse`. */
  describeError: (error: unknown) => string
  onAdded: (result: { competency: AddCourseTarget; course: CourseChoice; alreadyLinked: boolean }) => void
  /** Gives focus back to the button that opened the dialog (hooks/use-return-focus). */
  onCloseAutoFocus?: (event: Event) => void
}

const SEARCH_DELAY_MS = 300

/**
 * "Add a course": a published course is picked for ONE competency, and one link is made.
 *
 * It does not read the course's other competencies and does not send a list: the write is the server's append, which adds a row and deletes none (the course's own page saves a complete
 * list, and a list built here from a stale read could wipe what somebody else just added). The list of courses is the one the Gap Inbox's picker uses - published courses only, twenty at a
 * time, narrowed by what is typed.
 *
 * The body is its own component so each opening starts clean (nothing typed, nothing picked, no old error) without a reset effect.
 */
export function AddCourseDialog({ open, competency, onClose, searchCourses, addCourse, describeError, onAdded, onCloseAutoFocus }: AddCourseDialogProps) {
  const [saving, setSaving] = React.useState(false)

  return (
    <Dialog open={open && competency !== null} onOpenChange={(next) => { if (!next && !saving) onClose() }}>
      <DialogContent className="w-[calc(100%-2rem)] max-w-lg" onCloseAutoFocus={onCloseAutoFocus} data-testid="add-course-dialog">
        {competency && (
          <AddCourseBody
            key={competency.id}
            competency={competency}
            onClose={onClose}
            searchCourses={searchCourses}
            addCourse={addCourse}
            describeError={describeError}
            onAdded={onAdded}
            saving={saving}
            setSaving={setSaving}
          />
        )}
      </DialogContent>
    </Dialog>
  )
}

type ListState = 'loading' | 'ready' | 'error'

function AddCourseBody({
  competency, onClose, searchCourses, addCourse, describeError, onAdded, saving, setSaving,
}: Omit<AddCourseDialogProps, 'open' | 'competency' | 'onCloseAutoFocus'> & { competency: AddCourseTarget; saving: boolean; setSaving: (saving: boolean) => void }) {
  const [query, setQuery] = React.useState('')
  const [courses, setCourses] = React.useState<CourseChoice[]>([])
  const [listState, setListState] = React.useState<ListState>('loading')
  const [listAttempt, setListAttempt] = React.useState(0)
  const [picked, setPicked] = React.useState<CourseChoice | null>(null)
  const [error, setError] = React.useState<string | null>(null)
  const latest = React.useRef(0)
  const inputId = React.useId()

  // The first list is asked for at once; after that, wait for the typing to stop. A late answer to an older word is dropped.
  React.useEffect(() => {
    const mine = ++latest.current
    const timer = setTimeout(() => {
      searchCourses(query.trim())
        .then((found) => {
          if (mine !== latest.current) return
          setCourses(found)
          setListState('ready')
        })
        .catch(() => {
          if (mine !== latest.current) return
          setCourses([])
          setListState('error')
        })
    }, query === '' && listAttempt === 0 ? 0 : SEARCH_DELAY_MS)

    return () => clearTimeout(timer)
  }, [query, listAttempt, searchCourses])

  const submit = async () => {
    if (!picked || saving) return
    setSaving(true)
    setError(null)

    try {
      const result = await addCourse(competency, picked)
      onAdded({ competency, course: picked, alreadyLinked: result.alreadyLinked })
    } catch (failure) {
      setError(describeError(failure))
    } finally {
      setSaving(false)
    }
  }

  return (
    <>
      <DialogHeader>
        <DialogTitle>Add a course for {competency.name}</DialogTitle>
        <DialogDescription>
          Pick a published course that builds this competency.
        </DialogDescription>
      </DialogHeader>

      <div className="flex flex-col gap-2">
        <Label htmlFor={inputId}>Course</Label>
        <Input
          id={inputId}
          autoComplete="off"
          placeholder="Search published courses"
          value={query}
          disabled={saving}
          onChange={(event) => {
            setQuery(event.target.value)
            setListState('loading')
            setPicked(null)
            setError(null)
          }}
        />

        <div className="max-h-56 overflow-y-auto rounded-lg border border-border" aria-busy={listState === 'loading'}>
          {listState === 'loading' && <p role="status" className="px-3 py-3 text-sm text-muted-foreground">Looking for courses…</p>}
          {listState === 'error' && (
            <div role="alert" className="flex flex-col items-start gap-2 px-3 py-3">
              <p className="text-sm text-foreground">The courses could not be loaded. Check your connection and try again.</p>
              <Button type="button" variant="outline" size="sm" onClick={() => { setListState('loading'); setListAttempt((n) => n + 1) }}>Try again</Button>
            </div>
          )}
          {listState === 'ready' && courses.length === 0 && (
            <p className="px-3 py-3 text-sm text-muted-foreground">
              {query.trim() === '' ? 'There is no published course yet. Publish a course first, then come back.' : 'No published course has that name. Try another word.'}
            </p>
          )}
          {listState === 'ready' && courses.length > 0 && (
            <ul aria-label="Published courses" className="divide-y divide-border">
              {courses.map((course) => (
                <li key={course.id}>
                  <button
                    type="button"
                    aria-pressed={picked?.id === course.id}
                    disabled={saving}
                    onClick={() => { setPicked(course); setError(null) }}
                    className="flex min-h-11 w-full items-center justify-between gap-3 px-3 py-2 text-left text-sm transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring aria-pressed:bg-primary/10"
                  >
                    <span className="min-w-0">
                      <span className="block truncate font-medium text-foreground">{course.name}</span>
                      {course.hint && <span className="block truncate text-xs text-muted-foreground">{course.hint}</span>}
                    </span>
                    {picked?.id === course.id && <Check aria-hidden="true" className="size-4 shrink-0 text-primary" />}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>

      {error && <p role="alert" className="rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive">{error}</p>}

      <div className="flex flex-col gap-3">
        <p data-testid="add-course-consequence" className="text-sm text-muted-foreground">{ADD_COURSE_CONSEQUENCE}</p>
        <DialogFooter className="mt-0">
          <Button type="button" variant="outline" onClick={onClose} disabled={saving}>Cancel</Button>
          <Button type="button" onClick={() => void submit()} disabled={!picked || saving} className="gap-2">
            {saving && <Loader2 aria-hidden="true" className="size-4 animate-spin motion-reduce:animate-none" />}
            {saving ? 'Adding…' : 'Add a course'}
          </Button>
        </DialogFooter>
      </div>
    </>
  )
}
