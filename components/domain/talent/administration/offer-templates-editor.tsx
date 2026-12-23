'use client'

/**
 * The side sheet where an offer letter template is written: Title, the letter text with its toolbar, "Insert a detail", and the live preview of the whole letter.
 *
 * The letter is plain text with a few marks (see offer-templates-format.ts); the server turns it into the letter and answers 422 for a title that is taken or a
 * detail it does not know, which is shown beside the field it is about. Archive and Restore ask first. A 403 on any write says who may change templates and
 * keeps the sheet, and everything typed, exactly as it was.
 */

import * as React from 'react'

import { Button } from '@/components/ui/button'
import { ConfirmDialog } from '@/components/ui/confirm-dialog'
import { Input } from '@/components/ui/input'
import { Select } from '@/components/ui/select'
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet'
import { Skeleton } from '@/components/ui/skeleton'
import { StatusBadge } from '@/components/ui/status-badge'
import { Textarea } from '@/components/ui/textarea'
import { useOfferPlaceholders, useOfferTemplate } from '@/hooks/use-offer-templates'
import { useReturnFocus } from '@/hooks/use-return-focus'
import { formatDay } from '@/lib/talent/my-format'
import {
  OFFER_TEMPLATE_BODY_MAX,
  OFFER_TEMPLATE_TITLE_MAX,
  OFFER_TEMPLATE_WRITE_REFUSED,
  describeOfferTemplateFailure,
  offerTemplatesService,
  type OfferTemplate,
  type OfferTemplateFailure,
} from '@/services/talent/offer-templates'
import {
  cycleHeading,
  insertAtCursor,
  insertDivider,
  toggleBold,
  toggleBulletList,
  toggleItalic,
  toggleNumberedList,
  type TextSelection,
} from './offer-templates-format'
import { LetterPreview } from './offer-templates-preview'

export type EditorTarget = { kind: 'new' } | { kind: 'edit'; id: number }

export const EDITOR_HELP =
  'Write the letter as you would write an email. A detail in curly brackets, like {candidate_name}, is filled in for each person.'

export const READ_ONLY_HELP = 'You can read this template. Only an administrator or HR can change it.'
export const TITLE_REQUIRED = 'Give the template a title.'
export const BODY_REQUIRED = 'Write the letter text.'

/** One line of help under the text box: the marks the toolbar writes, for anyone who would rather type them. */
const MARKS_HELP = 'Start a line with # for a heading, - for a bullet or 1. for a numbered line. Put ** around bold words and _ around italic words. A line with only --- draws a divider.'

const TOOLS: ReadonlyArray<{ label: string; run: (selection: TextSelection) => TextSelection }> = [
  { label: 'Bold', run: toggleBold },
  { label: 'Italic', run: toggleItalic },
  { label: 'Heading', run: cycleHeading },
  { label: 'Bullet list', run: toggleBulletList },
  { label: 'Numbered list', run: toggleNumberedList },
  { label: 'Divider', run: insertDivider },
]

export interface OfferTemplateEditorProps {
  target: EditorTarget
  /** The sheet was closed (after "Discard" when there was something unsaved). */
  onClose: () => void
  /** A template was saved, archived or restored: the list behind should be asked again, and can say what happened. */
  onChanged: (notice: string) => void
  /** Focus goes back to the button that opened the sheet (hooks/use-return-focus.ts). */
  onCloseAutoFocus?: (event: Event) => void
  /** False for a role that may only read (an auditor, an executive): the sheet shows the letter and offers nothing that would only be refused. */
  canWrite?: boolean
}

export function OfferTemplateEditor({ target, onClose, onChanged, onCloseAutoFocus, canWrite = true }: OfferTemplateEditorProps) {
  const loaded = useOfferTemplate(target.kind === 'edit' ? target.id : null)
  // Whether the form holds anything unsaved: read when the sheet is asked to close, so it does not need to be state here.
  const unsaved = React.useRef(false)
  const [discarding, setDiscarding] = React.useState(false)
  const markUnsaved = React.useCallback((value: boolean) => {
    unsaved.current = value
  }, [])

  // "Discard your changes?" is a question inside the sheet: when it is answered No, focus goes back to where the person was typing.
  const discardFocus = useReturnFocus()

  const requestClose = () => {
    if (unsaved.current) {
      discardFocus.remember()
      setDiscarding(true)
    } else onClose()
  }

  let content: React.ReactNode
  if (target.kind === 'edit' && loaded.failure) {
    const refused = loaded.failure.kind === 'refused'
    content = (
      <div role="alert" className="flex flex-col items-start gap-3 px-6 py-6">
        <p className="text-sm font-semibold text-foreground">{refused ? 'You do not have access to this template.' : 'This template could not be loaded.'}</p>
        {!refused && <p className="text-sm text-muted-foreground">{loaded.failure.message}</p>}
        <Button variant="outline" size="sm" onClick={loaded.retry}>
          Retry
        </Button>
      </div>
    )
  } else if (target.kind === 'edit' && !loaded.data) {
    content = (
      <div aria-busy="true" className="flex flex-col gap-3 px-6 py-6">
        <span className="sr-only">Loading the template…</span>
        <Skeleton className="h-8 w-1/2" />
        <Skeleton className="h-72 w-full" />
      </div>
    )
  } else {
    content = <EditorForm initial={target.kind === 'edit' ? (loaded.data ?? null) : null} canWrite={canWrite} onUnsavedChange={markUnsaved} onCancel={requestClose} onChanged={onChanged} />
  }

  return (
    <>
      <Sheet
        open
        onOpenChange={(open) => {
          if (!open) requestClose()
        }}
      >
        <SheetContent side="right" className="flex w-[95vw] flex-col gap-0 p-0 sm:max-w-6xl" onCloseAutoFocus={onCloseAutoFocus}>
          <SheetHeader className="mb-0 border-b border-border px-4 py-4 pr-14 sm:px-6">
            <SheetTitle>{target.kind === 'new' ? 'New template' : canWrite ? 'Edit template' : 'Offer letter template'}</SheetTitle>
            <SheetDescription>{canWrite ? EDITOR_HELP : READ_ONLY_HELP}</SheetDescription>
          </SheetHeader>
          {content}
        </SheetContent>
      </Sheet>

      <ConfirmDialog
        open={discarding}
        onOpenChange={setDiscarding}
        title="Discard your changes?"
        description="What you changed in this letter has not been saved."
        confirmLabel="Discard changes"
        onConfirm={() => {
          setDiscarding(false)
          onClose()
        }}
        onCloseAutoFocus={discardFocus.onCloseAutoFocus}
      />
    </>
  )
}

/** The words a failure of a write is shown with: a refusal always says who may change templates. */
function writeFailureText(failure: OfferTemplateFailure): string {
  return failure.kind === 'refused' ? OFFER_TEMPLATE_WRITE_REFUSED : failure.message
}

function EditorForm({
  initial,
  canWrite,
  onUnsavedChange,
  onCancel,
  onChanged,
}: {
  initial: OfferTemplate | null
  canWrite: boolean
  onUnsavedChange: (unsaved: boolean) => void
  onCancel: () => void
  onChanged: (notice: string) => void
}) {
  const ids = React.useId()
  const titleId = `${ids}-title`
  const bodyId = `${ids}-body`
  const detailId = `${ids}-detail`
  const titleErrorId = `${ids}-title-error`
  const bodyErrorId = `${ids}-body-error`
  const marksId = `${ids}-marks`

  // `current` is the last version the server holds: null until a new template has been saved once.
  const [current, setCurrent] = React.useState<OfferTemplate | null>(initial)
  const [title, setTitle] = React.useState(initial?.title ?? '')
  const [body, setBody] = React.useState(initial?.body ?? '')
  const [saving, setSaving] = React.useState(false)
  const [justSaved, setJustSaved] = React.useState(false)
  const [fieldErrors, setFieldErrors] = React.useState<{ title?: string; body?: string }>({})
  const [formError, setFormError] = React.useState<string | null>(null)
  const [confirming, setConfirming] = React.useState<'archive' | 'restore' | null>(null)
  const [changingStatus, setChangingStatus] = React.useState(false)
  const statusFocus = useReturnFocus()

  const placeholders = useOfferPlaceholders()
  const textRef = React.useRef<HTMLTextAreaElement>(null)
  const pendingSelection = React.useRef<{ start: number; end: number } | null>(null)
  const [selectionTick, setSelectionTick] = React.useState(0)

  const unsaved = title !== (current?.title ?? '') || body !== (current?.body ?? '')
  React.useEffect(() => {
    onUnsavedChange(unsaved)
  }, [unsaved, onUnsavedChange])

  // After the toolbar rewrites the text, the selection is put back (a controlled text box would otherwise jump its cursor to the end).
  React.useLayoutEffect(() => {
    const wanted = pendingSelection.current
    const box = textRef.current
    if (!wanted || !box) return
    pendingSelection.current = null
    box.focus()
    box.setSelectionRange(wanted.start, wanted.end)
  }, [body, selectionTick])

  const apply = (run: (selection: TextSelection) => TextSelection) => {
    const box = textRef.current
    if (!box || saving) return
    const result = run({ text: box.value, start: box.selectionStart ?? box.value.length, end: box.selectionEnd ?? box.value.length })
    pendingSelection.current = { start: result.start, end: result.end }
    setBody(result.text)
    setSelectionTick((tick) => tick + 1)
    setJustSaved(false)
    setFieldErrors((errors) => ({ ...errors, body: undefined }))
  }

  const insertDetail = (key: string) => {
    const detail = placeholders.data?.find((candidate) => candidate.key === key)
    if (detail) apply((selection) => insertAtCursor(selection, detail.token))
  }

  const save = async () => {
    const cleanTitle = title.trim()
    const missing = {
      title: cleanTitle === '' ? TITLE_REQUIRED : undefined,
      body: body.trim() === '' ? BODY_REQUIRED : undefined,
    }
    if (missing.title || missing.body) {
      setFieldErrors(missing)
      setFormError(null)
      return
    }

    setSaving(true)
    setFieldErrors({})
    setFormError(null)
    try {
      const saved = current
        ? await offerTemplatesService.update(current.id, { title: cleanTitle, body })
        : await offerTemplatesService.create({ title: cleanTitle, body })
      setCurrent(saved)
      setTitle(saved.title)
      setBody(saved.body)
      setJustSaved(true)
      onChanged(`Saved “${saved.title}”.`)
    } catch (error) {
      const failure = describeOfferTemplateFailure(error, 'The template could not be saved.')
      if (failure.kind === 'rule' && (failure.fields.title || failure.fields.body)) {
        setFieldErrors({ title: failure.fields.title, body: failure.fields.body })
        const rest = Object.entries(failure.fields).filter(([field]) => field !== 'title' && field !== 'body')
        if (rest.length > 0) setFormError(rest[0][1])
      } else {
        setFormError(writeFailureText(failure))
      }
    } finally {
      setSaving(false)
    }
  }

  const changeStatus = async () => {
    if (!current || !confirming) return
    const action = confirming
    setChangingStatus(true)
    setFormError(null)
    try {
      const next = action === 'archive' ? await offerTemplatesService.archive(current.id) : await offerTemplatesService.restore(current.id)
      // Only the status and its date come from the answer: whatever is being typed stays as it is.
      setCurrent({ ...current, status: next.status, updated_at: next.updated_at })
      setConfirming(null)
      onChanged(action === 'archive' ? `“${current.title}” was archived. Offers already using it can still use it.` : `“${current.title}” was restored.`)
    } catch (error) {
      setConfirming(null)
      setFormError(writeFailureText(describeOfferTemplateFailure(error, action === 'archive' ? 'The template could not be archived.' : 'The template could not be restored.')))
    } finally {
      setChangingStatus(false)
    }
  }

  const changed = current ? formatDay(current.updated_at) : null
  const archived = current?.status === 'archived'
  const detailOptions = (placeholders.data ?? []).map((detail) => ({ label: detail.label, value: detail.key }))

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="grid min-h-0 flex-1 grid-cols-1 gap-6 overflow-y-auto px-4 py-4 sm:px-6 lg:grid-cols-2">
        <div className="flex min-w-0 flex-col gap-4">
          {current && (
            <div className="flex flex-wrap items-center gap-3 text-sm text-muted-foreground">
              <StatusBadge variant={archived ? 'inactive' : 'active'}>{archived ? 'Archived' : 'Active'}</StatusBadge>
              {changed && <span>Last changed {changed}</span>}
            </div>
          )}

          {formError && (
            <p role="alert" className="rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive">
              {formError}
            </p>
          )}

          <div className="flex flex-col gap-1.5">
            <label htmlFor={titleId} className="text-sm font-medium text-foreground">
              Title
            </label>
            <Input
              id={titleId}
              value={title}
              maxLength={OFFER_TEMPLATE_TITLE_MAX}
              readOnly={saving || !canWrite}
              aria-invalid={fieldErrors.title ? true : undefined}
              aria-describedby={fieldErrors.title ? titleErrorId : undefined}
              onChange={(event) => {
                setTitle(event.target.value)
                setJustSaved(false)
                setFieldErrors((errors) => ({ ...errors, title: undefined }))
              }}
            />
            {fieldErrors.title && (
              <p id={titleErrorId} role="alert" className="text-sm text-destructive">
                {fieldErrors.title}
              </p>
            )}
          </div>

          <div className="flex flex-col gap-2">
            <label htmlFor={bodyId} className="text-sm font-medium text-foreground">
              Letter text
            </label>
            {canWrite && (
              <div role="toolbar" aria-label="Format the letter text" className="flex flex-wrap gap-1.5">
                {TOOLS.map((tool) => (
                  <Button key={tool.label} type="button" variant="outline" size="sm" disabled={saving} onClick={() => apply(tool.run)}>
                    {tool.label}
                  </Button>
                ))}
              </div>
            )}
            <Textarea
              id={bodyId}
              ref={textRef}
              value={body}
              maxLength={OFFER_TEMPLATE_BODY_MAX}
              readOnly={saving || !canWrite}
              aria-invalid={fieldErrors.body ? true : undefined}
              aria-describedby={fieldErrors.body ? `${bodyErrorId} ${marksId}` : canWrite ? marksId : undefined}
              className="min-h-[22rem] text-base leading-6"
              onChange={(event) => {
                setBody(event.target.value)
                setJustSaved(false)
                setFieldErrors((errors) => ({ ...errors, body: undefined }))
              }}
            />
            {fieldErrors.body && (
              <p id={bodyErrorId} role="alert" className="text-sm text-destructive">
                {fieldErrors.body}
              </p>
            )}
            {canWrite && (
              <p id={marksId} className="text-xs text-muted-foreground">
                {MARKS_HELP}
              </p>
            )}
          </div>

          {canWrite && (
            <div className="flex flex-col gap-1.5 sm:max-w-xs">
              <label htmlFor={detailId} className="text-sm font-medium text-foreground">
                Insert a detail
              </label>
              <Select
                id={detailId}
                aria-label="Insert a detail"
                value=""
                placeholder={placeholders.loading ? 'Loading details…' : 'Choose a detail'}
                options={detailOptions}
                disabled={saving || detailOptions.length === 0}
                onChange={insertDetail}
              />
              {placeholders.failure && (
                <div role="alert" className="flex flex-wrap items-center gap-2 text-sm text-destructive">
                  <span>{placeholders.failure.message}</span>
                  <Button variant="outline" size="sm" onClick={placeholders.retry}>
                    Retry
                  </Button>
                </div>
              )}
            </div>
          )}
        </div>

        <div className="flex min-w-0 flex-col gap-2">
          <h3 className="text-sm font-medium text-foreground">Preview of the whole letter</h3>
          <p className="text-xs text-muted-foreground">Shown with sample details. Nothing is sent from here.</p>
          <LetterPreview body={body} />
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border px-4 py-3 sm:px-6">
        <div>
          {canWrite && current && (
            <Button type="button" variant="outline" disabled={saving || changingStatus} onClick={(event) => { statusFocus.remember(event.currentTarget); setConfirming(archived ? 'restore' : 'archive') }}>
              {archived ? 'Restore template' : 'Archive template'}
            </Button>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-3">
          {justSaved && !unsaved && (
            <p role="status" className="text-sm text-muted-foreground">
              Saved.
            </p>
          )}
          <Button type="button" variant="outline" disabled={saving} onClick={onCancel}>
            {canWrite ? 'Cancel' : 'Close'}
          </Button>
          {canWrite && (
            <Button type="button" disabled={saving || (current !== null && !unsaved)} onClick={() => void save()}>
              {saving ? 'Saving…' : 'Save template'}
            </Button>
          )}
        </div>
      </div>

      <ConfirmDialog
        open={confirming !== null}
        onOpenChange={(open) => {
          if (!open && !changingStatus) setConfirming(null)
        }}
        title={confirming === 'restore' ? `Restore “${current?.title ?? ''}”?` : `Archive “${current?.title ?? ''}”?`}
        description={
          confirming === 'restore'
            ? 'It will be offered again when a new offer is written.'
            : 'Offers that already use this template keep using it. It stops being offered for new offers, and you can restore it at any time.'
        }
        confirmLabel={confirming === 'restore' ? 'Restore template' : 'Archive template'}
        tone="default"
        busy={changingStatus}
        onConfirm={() => void changeStatus()}
        onCloseAutoFocus={statusFocus.onCloseAutoFocus}
      />
    </div>
  )
}
