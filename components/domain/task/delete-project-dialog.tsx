'use client'

/**
 * DELETE A PROJECT FOR GOOD: the question, and only the question.
 *
 * It names the project, says it cannot be undone, says what the person can know from the project they are looking at (how many workstreams go with it, how many tasks stay) and asks for the
 * project's name to be typed before the red button works. The request itself is handed in (`remove`), so the dialog is the same in the app and in a test.
 *
 * What it will not do: send the request twice (a second click, Enter held down, the button pressed again while the first is on its way), close while the request is running, or close on a refusal. A refusal
 * (no right, the project is gone, the server is down) is written inside the dialog in the server's own sentence and the dialog stays, so nothing is lost and the person can read why. Only a success closes
 * it, and the screen behind is told one frame later (the same care `projects-list-view.tsx` takes with menus and dialogs that unmount together: see its note on the frozen screen).
 */

import { useRef, useState, type FormEvent } from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Spinner } from '@/components/ui/spinner'
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import type { ProjectDeleted } from '@/services/task'

const plural = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`

/** The words about the tasks: they are not deleted, and the person is told how many stay. Nothing is said about tasks when there are none. */
export function tasksStaySentence(taskCount: number): string | null {
  if (taskCount <= 0) return null
  return `${plural(taskCount, 'task stays', 'tasks stay')} in My Tasks without a project.`
}

/** Whether what was typed is the project's name: spaces around it do not count, capitals do. */
export function nameMatches(typed: string, name: string): boolean {
  const wanted = name.trim()
  return wanted !== '' && typed.trim() === wanted
}

export interface DeleteProjectDialogProps {
  open: boolean
  project: { id: string; name: string }
  /** What the screen already knows of the project: its tasks, and its workstreams when it has them (a card of the list does not; the dialog then says "its workstreams"). */
  workstreamCount?: number | null
  taskCount: number
  onClose: () => void
  /** Sends the delete. Resolves to the server's answer; rejects with the server's sentence. */
  remove: (id: string) => Promise<{ message: string; data?: ProjectDeleted }>
  /** Called once, after the dialog has closed, with the sentence for the screen behind. */
  onDeleted: (message: string, result: ProjectDeleted | null) => void
}

export function DeleteProjectDialog({ open, project, workstreamCount = null, taskCount, onClose, remove, onDeleted }: DeleteProjectDialogProps) {
  const [busy, setBusy] = useState(false)
  // Radix asks to close for Escape and for Cancel; while the request is on its way the answer is no.
  return (
    <AlertDialog open={open} onOpenChange={(next) => { if (!next && !busy) onClose() }}>
      <AlertDialogContent className="w-[calc(100%-2rem)] max-w-lg">
        <DeleteProjectBody
          project={project}
          workstreamCount={workstreamCount}
          taskCount={taskCount}
          busy={busy}
          onBusy={setBusy}
          onClose={onClose}
          remove={remove}
          onDeleted={onDeleted}
        />
      </AlertDialogContent>
    </AlertDialog>
  )
}

/** Inside the content, so that what was typed and what went wrong are gone the next time the dialog is opened. */
function DeleteProjectBody({ project, workstreamCount = null, taskCount, busy, onBusy, onClose, remove, onDeleted }: Omit<DeleteProjectDialogProps, 'open'> & { busy: boolean; onBusy: (busy: boolean) => void }) {
  const [typed, setTyped] = useState('')
  const [problem, setProblem] = useState('')
  const sent = useRef(false)
  const box = useRef<HTMLInputElement>(null)
  const ready = nameMatches(typed, project.name)
  const stay = tasksStaySentence(taskCount)

  const submit = async (event?: FormEvent) => {
    event?.preventDefault()
    if (!ready || sent.current) return
    sent.current = true
    onBusy(true)
    setProblem('')
    try {
      const answer = await remove(project.id)
      onClose()
      // The sentence is ours, not the server's, so the screen says the same words whichever back end answered; the number of tasks kept is the server's own count.
      const kept = tasksStaySentence(answer.data?.tasks_kept ?? 0)
      const message = kept === null ? 'Project deleted.' : `Project deleted. ${kept}`
      requestAnimationFrame(() => onDeleted(message, answer.data ?? null))
    } catch (reason) {
      setProblem(reason instanceof Error && reason.message.trim() !== '' ? reason.message : 'The project could not be deleted. Nothing was changed.')
      sent.current = false
      // The button that was pressed went disabled and took focus with it: the person lands back on the box, with the sentence announced.
      requestAnimationFrame(() => box.current?.focus())
    } finally {
      onBusy(false)
    }
  }

  return (
    <form onSubmit={(event) => void submit(event)} noValidate>
      <AlertDialogHeader>
        <AlertDialogTitle className="break-words leading-snug">Delete {project.name} permanently?</AlertDialogTitle>
        <AlertDialogDescription>
          This cannot be undone. The project and its {workstreamCount === null ? 'workstreams' : plural(workstreamCount, 'workstream', 'workstreams')} are deleted.
          {stay !== null && <> {stay}</>}
        </AlertDialogDescription>
      </AlertDialogHeader>

      <div className="grid gap-1.5">
        <label htmlFor="delete-project-name" className="text-sm font-medium text-foreground">
          Type the project name to confirm
        </label>
        <Input
          ref={box}
          id="delete-project-name"
          name="confirm-project-name"
          value={typed}
          onChange={(event) => setTyped(event.target.value)}
          disabled={busy}
          autoComplete="off"
          spellCheck={false}
          aria-describedby={problem === '' ? undefined : 'delete-project-problem'}
        />
      </div>

      {problem !== '' && (
        <p id="delete-project-problem" role="alert" className="mt-3 rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive">
          {problem}
        </p>
      )}

      <AlertDialogFooter className="flex-col-reverse gap-2 sm:flex-row sm:gap-0">
        <AlertDialogCancel asChild>
          <Button type="button" variant="outline" className="w-full sm:w-auto" disabled={busy}>
            Cancel
          </Button>
        </AlertDialogCancel>
        <Button type="submit" variant="destructive" className="w-full sm:w-auto" disabled={!ready || busy} aria-busy={busy || undefined}>
          {busy && <Spinner size="sm" aria-hidden="true" />}
          {busy ? 'Deleting…' : 'Delete permanently'}
        </Button>
      </AlertDialogFooter>
    </form>
  )
}
