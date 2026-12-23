'use client'

import { useEffect, useMemo, useRef, useState } from 'react'

import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { Field, NativeSelect } from '@/components/shared/scaffolds'
import { useReleaseModules, useReleaseWrites } from '@/hooks/use-releases'
import { useReturnFocus } from '@/hooks/use-return-focus'
import { useUnsavedGuard } from '@/hooks/use-unsaved-guard'
import {
  DONE_TEXT,
  LIMITS,
  allowedActions,
  blankDraft,
  checkDetails,
  checkDraft,
  confirmCopy,
  createInput,
  draftOf,
  firstMessages,
  isDirty,
  updateInput,
  type FieldErrors,
  type ReleaseDraft,
  type StatusActionSpec,
} from '@/lib/releases/editor'
import { fieldErrorsOf, isConflict, sentenceOf } from '@/lib/releases/errors'
import { STATUS_WORD, formatDay } from '@/lib/releases/group'
import { newestFirst, suggestVersions } from '@/lib/releases/version'
import { cn } from '@/lib/utils'
import type { Release, ReleaseDetailWithDocs, ReleaseStatus } from '@/services/releases/types'
import { ChangesEditor } from './editor-changes'
import { DocsEditor } from './editor-docs'
import { ConfirmBox, useFocusAfterRender } from './editor-parts'
import { Notice } from './release-parts'
import { AREA, FIELD_ERROR_TEXT, FOCUS, HEIGHT, QUIET_FIELD, TEXT_BUTTON } from './styles'

/** What the editor is for: a release that does not exist yet (its details only), or one that does (its details, its changes and its docs). */
export type EditorTarget = { mode: 'create' } | { mode: 'edit'; release: ReleaseDetailWithDocs }

type Asking = StatusActionSpec | 'leave'

/**
 * The owners' editor. It replaces the reader's view, full width and not a dialog, because writing a release is a task of its own: Details, Changes, Docs, and one bar at the bottom
 * with Save and then the status changes the release can go through, as quiet text buttons.
 *
 * - A new release starts as a draft with its details only; Changes and Docs open once it exists.
 * - Save sends what changed. The page then reads the release again, and the form starts over from what the server holds, so what is on screen after "Saved" is what is stored.
 * - Someone else saving first answers 409. The person is told in plain words and offered "Reload"; nothing is overwritten silently. A status change carries the revision the editor holds
 *   (the one it read, or the one the server answered with after the last save or status change), so a Save followed by Publish never meets itself, and a stale form never changes a status.
 * - Every status change is asked about first, in one sentence that says who will see it. A status change is about the stored release: whatever the person has typed and not saved stays
 *   in the form, untouched by it, and the question says so. A refused one (409) is told in the same words as a refused save and changes nothing on screen.
 * - Text that is typed and not saved is protected against a refresh or a closed tab by the product's own guard (`useUnsavedGuard`, which asks the browser to confirm), for as long as it
 *   is not saved. It cannot see a click on a link inside the app: the editor asks first on the exit it owns (Close).
 * - The keyboard is never left on a button that has gone. The editor opens on its own heading; a button that is disabled while its request is out, or is replaced by the change it made
 *   (Publish after it was published), hands the keyboard to Save; and the answer to what was done is said in a live region that was on the page before it was said.
 */
export function ReleaseEditor({ target, knownReleases, onLeave, onCreated, onReload }: {
  target: EditorTarget
  /** Every release the person can see: the numbers to suggest, and the releases whose docs can be copied. */
  knownReleases: readonly Release[]
  /** Close the editor. `show` is the version to open in the reader afterwards, or null for the default. */
  onLeave: (show: string | null) => void
  onCreated: (version: string) => void
  /** Read the release again from the server, for "Reload" after a 409. */
  onReload: () => void
}) {
  const release = target.mode === 'edit' ? target.release : null
  const versions = useMemo(() => newestFirst(knownReleases).map((row) => row.version), [knownReleases])
  const suggestions = useMemo(() => suggestVersions(versions), [versions])

  const opened = useMemo(() => (release ? draftOf(release) : blankDraft()), [release])
  const [initial] = useState(() => blankDraft(suggestions[0]?.version ?? ''))
  const [baseline, setBaseline] = useState<ReleaseDraft>(() => (release ? opened : initial))
  const [draft, setDraft] = useState<ReleaseDraft>(() => (release ? opened : initial))
  // The revision the server last answered with (after a save or a status change). The page reads the release again after every write, but a write that is followed at once by another
  // must not wait for that read: the newer of the two is the one that is sent. After a save it also holds what was sent (`sent`), which is what the server now holds.
  const [answered, setAnswered] = useState<{ id: number; rev: number; sent: ReleaseDraft | null } | null>(null)
  const [copyFrom, setCopyFrom] = useState('')

  const [errors, setErrors] = useState<FieldErrors>({})
  const [checking, setChecking] = useState(false)
  const [attention, setAttention] = useState(0)
  const [feedback, setFeedback] = useState<{ tone: 'plain' | 'error'; message: string } | null>(null)
  const [conflict, setConflict] = useState(false)
  const [asking, setAsking] = useState<Asking | null>(null)
  const [askOpen, setAskOpen] = useState(false)
  const [askError, setAskError] = useState<string | null>(null)

  const writes = useReleaseWrites()
  const modules = useReleaseModules()
  const opener = useReturnFocus()
  const { root, focus } = useFocusAfterRender()
  const heading = useRef<HTMLHeadingElement>(null)
  const saveButton = useRef<HTMLButtonElement>(null)
  const wasBusy = useRef(false)

  // The editor takes the place of the page the person was on, and the button they pressed to get here is gone with it: the keyboard starts at the editor's own heading.
  useEffect(() => {
    heading.current?.focus()
  }, [])

  // A new revision of the release (after a save, a status change or a reload). If what the server holds has changed (a save, a reload, somebody else's save) the form starts again from
  // it, so what is on screen is what is stored. If only the status moved, the content is what the form was opened with and whatever has been typed since stays.
  const revision = release ? `${release.id}:${release.rev}:${release.status}` : 'new'
  const [seen, setSeen] = useState(revision)

  if (seen !== revision) {
    setSeen(revision)
    if (isDirty(opened, baseline)) setDraft(opened)
    setBaseline(opened)
    setErrors({})
    setChecking(false)
    setConflict(false)
  }

  const readRev = release && typeof release.rev === 'number' ? release.rev : null
  const answeredHere = release && answered?.id === release.id ? answered : null
  const answeredRev = answeredHere?.rev ?? null
  const heldRev = readRev === null ? answeredRev : answeredRev === null ? readRev : Math.max(readRev, answeredRev)
  // A save the server took, whose read has not come back (it failed), leaves the form compared with what it was opened with, and that is no longer what the server holds: what was sent is.
  const stored = answeredHere !== null && answeredHere.sent !== null && readRev !== null && answeredHere.rev > readRev ? answeredHere.sent : null
  const dirty = isDirty(draft, stored ?? baseline)
  const busy = writes.save.isPending || writes.create.isPending || writes.move.isPending || writes.remove.isPending
  const shown: FieldErrors = { ...(checking ? (release ? checkDraft(draft) : checkDetails(draft)) : {}), ...errors }

  // Closing the tab or refreshing with text that is not saved loses it: the browser is asked to say so first, for as long as there is such text.
  useUnsavedGuard(dirty)

  // A button that is disabled while its request is out takes the keyboard with it. When the request has ended and the keyboard has fallen out of the page, Save has it.
  useEffect(() => {
    if (busy) {
      wasBusy.current = true

      return
    }

    if (!wasBusy.current) return

    wasBusy.current = false

    const active = document.activeElement

    if (active === null || active === document.body || !active.isConnected) saveButton.current?.focus()
  }, [busy])

  const edit = (next: ReleaseDraft) => {
    setDraft(next)
    setErrors({})
    setFeedback(null)
  }

  const set = (change: Partial<ReleaseDraft>) => edit({ ...draft, ...change })

  const failed = (error: unknown, fallback: string) => {
    if (isConflict(error)) {
      setConflict(true)
      setFeedback({ tone: 'error', message: sentenceOf(error, 'Someone else changed this release. Reload it and try again') })

      return
    }

    const fields = firstMessages(fieldErrorsOf(error))

    setErrors(fields)
    setFeedback({ tone: 'error', message: sentenceOf(error, fallback) })
    if (Object.keys(fields).length > 0) showWhatIsWrong()
  }

  /** The rows with an error in a folded part open (they watch `attention`), and focus goes to the first field marked invalid once the page has been drawn that way. */
  const showWhatIsWrong = () => {
    setAttention((count) => count + 1)
    focus('[aria-invalid="true"]')
  }

  const needsAttention = () => {
    setChecking(true)
    setFeedback({ tone: 'error', message: 'Some fields need attention. They are marked below' })
    showWhatIsWrong()
  }

  async function save() {
    if (!release) return

    if (Object.keys(checkDraft(draft)).length > 0) return needsAttention()

    try {
      const saved = await writes.save.mutateAsync({ id: release.id, input: updateInput(heldRev ?? 0, draft, baseline) })

      if (typeof saved.rev === 'number') setAnswered({ id: saved.id, rev: saved.rev, sent: draft })

      setErrors({})
      setFeedback({ tone: 'plain', message: 'Saved' })
    } catch (error) {
      failed(error, 'The release could not be saved')
    }
  }

  async function create() {
    if (Object.keys(checkDetails(draft)).length > 0) return needsAttention()

    try {
      const made = await writes.create.mutateAsync(createInput(draft, copyFrom))

      onCreated(made.version)
    } catch (error) {
      failed(error, 'The release could not be created')
    }
  }

  function ask(spec: Asking, from?: Element | null) {
    opener.remember(from)
    setAskError(null)
    setAsking(spec)
    setAskOpen(true)
  }

  const stopAsking = () => {
    setAskOpen(false)
    setAskError(null)
  }

  async function answer(reason: string) {
    if (asking === 'leave') {
      stopAsking()
      onLeave(release?.version ?? null)

      return
    }

    if (!asking || !release) return

    setAskError(null)

    try {
      if (asking.action === 'delete') {
        await writes.remove.mutateAsync({ id: release.id, version: release.version })
        stopAsking()
        onLeave(null)

        return
      }

      const moved = await writes.move.mutateAsync({ id: release.id, to: asking.to as ReleaseStatus, reason: asking.needsReason ? reason : undefined, rev: heldRev ?? undefined })

      if (typeof moved.rev === 'number') setAnswered({ id: moved.id, rev: moved.rev, sent: null })

      stopAsking()
      setFeedback({ tone: 'plain', message: DONE_TEXT[asking.action] })
    } catch (error) {
      if (isConflict(error)) {
        // Somebody else changed the release since this form read it. The question closes, the same notice as a stale save is shown with its Reload button, and nothing else moves.
        stopAsking()
        failed(error, 'Someone else changed this release. Reload it and try again')

        return
      }

      setAskError(sentenceOf(error, 'That change could not be made'))
    }
  }

  const leave = (event: { currentTarget: Element }) => (dirty ? ask('leave', event.currentTarget) : onLeave(release?.version ?? null))

  // The button that asked the question takes the keyboard back when it is closed (`useReturnFocus`). When the change it asked for has replaced that button (Publish, once the release is
  // published) it is gone, and Save is where the person was working.
  const closed = (event: Event) => {
    opener.onCloseAutoFocus(event)

    if (event.defaultPrevented) return

    event.preventDefault()
    saveButton.current?.focus()
  }

  const actions = release ? allowedActions(release.status) : []
  const hasDate = Boolean(release?.release_date)
  const blocked = (spec: StatusActionSpec): string | null => {
    if (spec.needsDate && !hasDate) return 'Pick a release date and save before you schedule it'

    return null
  }
  const barHint = actions.map(blocked).find(Boolean) ?? null

  const renumberable = !release || release.status === 'draft' || release.status === 'upcoming'
  const title = release ? `Edit ${release.version}` : 'New release'
  const copy = asking && asking !== 'leave' && release ? confirmCopy(asking.action, release.version, formatDay(release.release_date)) : null
  // A status change is about the stored release, so the question says so when there is something typed that it will not carry.
  const unsavedNote = dirty && asking !== null && asking !== 'leave' && asking.action !== 'delete' ? ' Your unsaved changes are not part of it.' : ''

  return (
    <div ref={root} data-editor={release ? 'edit' : 'create'} className={cn('min-w-0 max-w-[68rem]', FIELD_ERROR_TEXT)}>
      <header>
        <p className="text-sm text-muted-foreground">{release ? `${STATUS_WORD[release.status]}${release.status === 'draft' || release.status === 'withdrawn' ? ', only platform owners can see it' : ''}` : 'A new release starts as a draft, which only platform owners can see'}</p>
        <h2 ref={heading} tabIndex={-1} className="mt-1 text-xl font-medium text-foreground outline-none">{title}</h2>
      </header>

      <section aria-labelledby="release-details" className="mt-8">
        <h3 id="release-details" className="text-base font-medium text-foreground">Details</h3>

        <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-12">
          <div className="lg:col-span-4">
            <Field label="Version" error={shown.version} hint={renumberable ? undefined : 'A published version keeps its number'}>
              {(control) => (
                <>
                  <Input {...control} type="text" inputMode="decimal" autoComplete="off" className={cn(QUIET_FIELD, 'tabular-nums')} disabled={!renumberable} value={draft.version} onChange={(event) => set({ version: event.target.value })} />
                  {renumberable && suggestions.length > 0 && (
                    <div className="flex flex-wrap items-center gap-x-1" role="group" aria-label="Suggested numbers">
                      {suggestions.map((suggestion) => (
                        <Button
                          key={suggestion.label}
                          type="button"
                          variant="ghost"
                          className={cn(TEXT_BUTTON, 'px-2 tabular-nums')}
                          onClick={() => set({ version: suggestion.version })}
                        >
                          {suggestion.label} {suggestion.version}
                        </Button>
                      ))}
                    </div>
                  )}
                </>
              )}
            </Field>
          </div>

          <div className="lg:col-span-3">
            <Field label="Release date" error={shown.release_date} hint="Needed to schedule it">
              {(control) => <Input {...control} type="date" className={QUIET_FIELD} value={draft.release_date} onChange={(event) => set({ release_date: event.target.value })} />}
            </Field>
          </div>

          <div className="sm:col-span-2 lg:col-span-5">
            <Field label="Title" error={shown.title}>
              {(control) => <Input {...control} type="text" className={QUIET_FIELD} value={draft.title} onChange={(event) => set({ title: event.target.value })} />}
            </Field>
          </div>

          <div className="sm:col-span-2 lg:col-span-12">
            <Field label="Summary" error={shown.summary}>
              {(control) => <Textarea {...control} rows={2} className={cn('min-h-14', AREA)} value={draft.summary} onChange={(event) => set({ summary: event.target.value })} />}
            </Field>
          </div>

          {!release && versions.length > 0 && (
            <div className="sm:col-span-2 lg:col-span-12">
              <Field label="Copy docs from" hint="Copies the docs, not the changes, so you can edit them instead of starting again">
                {(control) => (
                  <NativeSelect {...control} className={QUIET_FIELD} value={copyFrom} onChange={(event) => setCopyFrom(event.target.value)}>
                    <option value="">Do not copy any docs</option>
                    {versions.map((version) => (
                      <option key={version} value={version}>
                        Docs of {version}
                      </option>
                    ))}
                  </NativeSelect>
                )}
              </Field>
            </div>
          )}
        </div>
      </section>

      {release && (
        <>
          <section aria-labelledby="release-changes" className="mt-8">
            <h3 id="release-changes" className="flex items-baseline gap-2 text-base font-medium text-foreground">
              Changes
              <span className="text-sm font-normal text-muted-foreground tabular-nums">{draft.items.length} of {LIMITS.lines}</span>
            </h3>
            {modules.isError && <p className="mt-2 text-sm text-muted-foreground">The list of modules could not be loaded, so a change can only be filed under General for now</p>}
            <div className="mt-4">
              <ChangesEditor items={draft.items} modules={modules.data ?? []} errors={shown} attention={attention} onChange={(items) => edit({ ...draft, items })} scope={{ focus }} />
            </div>
          </section>

          <section aria-labelledby="release-docs" className="mt-8">
            <h3 id="release-docs" className="flex items-baseline gap-2 text-base font-medium text-foreground">
              Docs
              <span className="text-sm font-normal text-muted-foreground tabular-nums">{draft.docs.length} of {LIMITS.docs}</span>
            </h3>
            <div className="mt-4">
              <DocsEditor docs={draft.docs} modules={modules.data ?? []} errors={shown} attention={attention} onChange={(docs) => edit({ ...draft, docs })} scope={{ focus }} />
            </div>
          </section>
        </>
      )}

      <div className="sticky bottom-0 z-10 -mx-1 mt-8 border-t border-border bg-background px-1 pb-4 pt-3">
        {/* What was done, said in a live region that was on the page before it was said: a status that appears already filled is often not announced. A failure is an alert of its own. */}
        <div role="status" data-live="feedback">
          {feedback?.tone === 'plain' && <Notice tone="plain" live={false} message={feedback.message} className="mb-3" />}
        </div>

        {feedback?.tone === 'error' && (
          <Notice
            tone="error"
            message={feedback.message}
            action={conflict ? { label: 'Reload', onClick: onReload } : undefined}
            className="mb-3"
          />
        )}

        <div className="flex flex-wrap items-center gap-x-2 gap-y-2">
          <Button ref={saveButton} type="button" className={cn(HEIGHT, FOCUS)} disabled={busy} onClick={release ? save : create}>
            {release ? (writes.save.isPending ? 'Saving' : 'Save') : writes.create.isPending ? 'Creating' : 'Create draft'}
          </Button>

          {actions.map((spec) => (
            <Button
              key={spec.action}
              type="button"
              variant="ghost"
              data-action={spec.action}
              className={TEXT_BUTTON}
              disabled={busy || blocked(spec) !== null}
              aria-describedby={blocked(spec) ? 'releases-bar-hint' : undefined}
              onClick={(event) => ask(spec, event.currentTarget)}
            >
              {spec.label}
            </Button>
          ))}

          <Button type="button" variant="ghost" className={cn(TEXT_BUTTON, 'ml-auto')} disabled={busy} onClick={leave}>
            {release ? 'Close' : 'Cancel'}
          </Button>
        </div>

        <p id="releases-bar-hint" aria-live="polite" className="mt-2 min-h-4 text-xs text-muted-foreground">
          {[dirty && release ? 'You have unsaved changes' : null, barHint].filter(Boolean).join('. ')}
        </p>
      </div>

      <ConfirmBox
        open={askOpen}
        title={asking === 'leave' ? 'Leave without saving?' : (copy?.title ?? '')}
        sentence={asking === 'leave' ? `Your changes to ${release?.version ?? 'this release'} have not been saved and will be lost.` : `${copy?.sentence ?? ''}${unsavedNote}`}
        confirmLabel={asking === 'leave' ? 'Leave without saving' : (copy?.confirmLabel ?? '')}
        destructive={asking === 'leave' || copy?.destructive}
        busy={writes.move.isPending || writes.remove.isPending}
        error={askError}
        reason={asking && asking !== 'leave' && asking.needsReason ? { label: 'Why is it being withdrawn', max: LIMITS.reason } : undefined}
        onConfirm={(reason) => void answer(reason)}
        onCancel={stopAsking}
        onCloseAutoFocus={closed}
      />
    </div>
  )
}
