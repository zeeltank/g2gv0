'use client'

import { useId, useState } from 'react'
import { Plus } from 'lucide-react'

import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { Field, NativeSelect } from '@/components/shared/scaffolds'
import { useReturnFocus } from '@/hooks/use-return-focus'
import { LIMITS, blankDoc, buttonAfterMove, moduleChoices, rowsWithHiddenErrors, type DocDraft, type FieldErrors } from '@/lib/releases/editor'
import { cn } from '@/lib/utils'
import type { ModuleOption } from '@/services/releases/types'
import { ConfirmBox, RowTools } from './editor-parts'
import { SafeMarkdown } from './safe-markdown'
import { AREA, ERROR_TEXT, FOCUS, HEIGHT, ICON, QUIET_FIELD, TEXT_BUTTON } from './styles'

/**
 * The rows of "Docs". A folded doc is one line: its title, its module, "Edit" and the buttons that move it or remove it. "Edit" opens the text, written in markdown, with "Preview" to
 * see it drawn the way a reader will see it, by the same renderer, so a link that is not allowed or a line of HTML shows up as plain text here before anybody else reads it.
 *
 * Folding loses nothing (the text is in the form, not in the part of the page that is shown). A new doc opens. A doc whose text has an error opens by itself. A doc keeps its address
 * when it is renamed.
 *
 * Removing a doc takes its whole text with it, so a doc that has text is not removed on one click: the question names the doc and says how much text is lost, and its safe answer is
 * "Keep". A doc with no text goes at once, and so does a change (a few lines at most): nothing is deleted from the release until it is saved.
 */
export function DocsEditor({ docs, modules, errors, attention, onChange, scope }: {
  docs: readonly DocDraft[]
  modules: readonly ModuleOption[]
  errors: FieldErrors
  /** Goes up each time the editor has shown the person what is wrong: a doc with an error in its text opens again. */
  attention: number
  onChange: (docs: DocDraft[]) => void
  scope: { focus: (selector: string) => void }
}) {
  const [opened, setOpened] = useState<ReadonlySet<string>>(() => new Set())
  const [previewing, setPreviewing] = useState<ReadonlySet<string>>(() => new Set())
  const [shownFor, setShownFor] = useState('')
  const [removing, setRemoving] = useState<{ key: string; title: string; length: number } | null>(null)
  const [askOpen, setAskOpen] = useState(false)
  const opener = useReturnFocus()
  const choices = moduleChoices(modules, docs.map((doc) => ({ link: doc.module_link })))

  const folded = rowsWithHiddenErrors(errors, 'docs').flatMap((index) => (docs[index] ? [docs[index].key] : []))
  const signature = `${attention}:${folded.join('|')}`

  if (signature !== shownFor) {
    setShownFor(signature)
    if (folded.length > 0) setOpened((now) => new Set([...now, ...folded]))
  }

  const patch = (key: string, change: Partial<DocDraft>) => onChange(docs.map((doc) => (doc.key === key ? { ...doc, ...change } : doc)))

  const flip = (set: ReadonlySet<string>, key: string) => {
    const next = new Set(set)

    if (next.has(key)) next.delete(key)
    else next.add(key)

    return next
  }

  const move = (index: number, direction: -1 | 1) => {
    const next = [...docs]
    const [row] = next.splice(index, 1)

    next.splice(index + direction, 0, row)
    onChange(next)
    // The button that was pressed, until the doc has reached the end it was heading for: that button is then disabled and cannot keep the keyboard.
    scope.focus(`#doc-${row.key}-${buttonAfterMove(direction, index + direction, docs.length)}`)
  }

  const drop = (key: string) => {
    const index = docs.findIndex((doc) => doc.key === key)

    if (index < 0) return

    onChange(docs.filter((_, at) => at !== index))
    scope.focus(index > 0 ? `#doc-${docs[index - 1].key}-remove` : '#add-doc')
  }

  const remove = (index: number, from: Element) => {
    const doc = docs[index]
    const length = doc.body.trim().length

    if (length === 0) {
      drop(doc.key)

      return
    }

    opener.remember(from)
    setRemoving({ key: doc.key, title: doc.title.trim(), length })
    setAskOpen(true)
  }

  const add = () => {
    const row = blankDoc()

    onChange([...docs, row])
    setOpened((now) => new Set(now).add(row.key))
    scope.focus(`[data-doc-key="${row.key}"] input[type="text"]`)
  }

  return (
    // The rows follow the width of this list, not of the window: the app's own sidebar takes 260px of it, so a window of the same width leaves very different room for a title.
    <div className="@container">
      {errors.docs && <p role="alert" className={cn('mb-3 text-sm', ERROR_TEXT)}>{errors.docs}</p>}

      {docs.length === 0 && <p className="text-sm text-muted-foreground">No docs yet. A doc is a page of writing that belongs to this version, such as how to use a new screen.</p>}

      <ol className={cn('divide-y divide-border', docs.length > 0 && 'border-y border-border')}>
        {docs.map((doc, index) => (
          <DocRow
            key={doc.key}
            doc={doc}
            index={index}
            count={docs.length}
            choices={choices}
            errors={errors}
            open={opened.has(doc.key)}
            preview={previewing.has(doc.key)}
            onToggle={() => setOpened((now) => flip(now, doc.key))}
            onPreview={() => setPreviewing((now) => flip(now, doc.key))}
            onPatch={(change) => patch(doc.key, change)}
            onMove={(direction) => move(index, direction)}
            onRemove={(from) => remove(index, from)}
          />
        ))}
      </ol>

      <Button id="add-doc" type="button" variant="outline" className={cn(HEIGHT, FOCUS, 'mt-4')} disabled={docs.length >= LIMITS.docs} onClick={add}>
        <Plus {...ICON} />
        Add doc
      </Button>
      {docs.length >= LIMITS.docs && <p className="mt-2 text-sm text-muted-foreground">A release can have at most {LIMITS.docs} docs</p>}

      <ConfirmBox
        open={askOpen}
        title={removing?.title ? `Remove “${removing.title}”?` : 'Remove this doc?'}
        sentence={removing ? `${removing.title ? `“${removing.title}”` : 'This doc'} has ${removing.length.toLocaleString('en-GB')} ${removing.length === 1 ? 'character' : 'characters'} of text. Removing it deletes them from the release when you save.` : ''}
        confirmLabel="Remove"
        cancelLabel="Keep"
        destructive
        onConfirm={() => {
          if (removing) drop(removing.key)
          setAskOpen(false)
        }}
        onCancel={() => setAskOpen(false)}
        onCloseAutoFocus={opener.onCloseAutoFocus}
      />
    </div>
  )
}

function DocRow({ doc, index, count, choices, errors, open, preview, onToggle, onPreview, onPatch, onMove, onRemove }: {
  doc: DocDraft
  index: number
  count: number
  choices: readonly ModuleOption[]
  errors: FieldErrors
  open: boolean
  preview: boolean
  onToggle: () => void
  onPreview: () => void
  onPatch: (change: Partial<DocDraft>) => void
  onMove: (direction: -1 | 1) => void
  onRemove: (from: Element) => void
}) {
  const at = `docs.${index}`
  const label = `doc ${index + 1}`
  const panelId = useId()
  const errorId = useId()
  const shown = ['title', 'module_link'].flatMap((field) => errors[`${at}.${field}`] ?? [])
  const bad = (field: string) => (errors[`${at}.${field}`] ? true : undefined)
  const describedBy = shown.length > 0 ? errorId : undefined

  return (
    <li data-doc-editor={index + 1} data-doc-key={doc.key} className={cn('py-2 sm:py-1', open && 'pb-3 sm:pb-3')}>
      <div className="grid gap-2 @min-[36rem]:grid-cols-[minmax(0,1fr)_12rem_auto_auto] @min-[36rem]:items-start">
        <Input
          type="text"
          aria-label={`Title, ${label}`}
          aria-invalid={bad('title')}
          aria-describedby={describedBy}
          placeholder="Title of the doc"
          className={QUIET_FIELD}
          value={doc.title}
          onChange={(event) => onPatch({ title: event.target.value })}
        />

        <NativeSelect
          aria-label={`Module, ${label}`}
          aria-invalid={bad('module_link')}
          aria-describedby={describedBy}
          className={QUIET_FIELD}
          value={doc.module_link}
          onChange={(event) => onPatch({ module_link: event.target.value })}
        >
          <option value="">General, no module</option>
          {choices.map((module) => (
            <option key={module.link} value={module.link}>
              {module.label}
            </option>
          ))}
        </NativeSelect>

        <div className="flex items-center justify-between gap-2 @min-[36rem]:contents">
          <Button type="button" variant="ghost" className={cn(TEXT_BUTTON, 'px-2')} aria-expanded={open} aria-controls={panelId} onClick={onToggle}>
            {open ? 'Close' : 'Edit'}
          </Button>
          <RowTools label={label} index={index} count={count} idBase={`doc-${doc.key}`} onMove={onMove} onRemove={onRemove} />
        </div>
      </div>

      {shown.length > 0 && (
        <p id={errorId} role="alert" className={cn('mt-2 text-xs', ERROR_TEXT)}>
          {shown.join('. ')}
        </p>
      )}

      <div id={panelId} hidden={!open}>
        {open && (
          <div className="mt-3">
            <div className="mb-2 flex justify-end">
              <Button type="button" variant="outline" aria-pressed={preview} className={cn(HEIGHT, FOCUS)} onClick={onPreview}>
                {preview ? 'Write' : 'Preview'}
              </Button>
            </div>

            {preview ? (
              <div className="flex flex-col gap-2">
                <div data-preview role="region" aria-label="Preview of the text" className="min-h-40 rounded-lg border border-border bg-background p-4">
                  {doc.body.trim() === '' ? <p className="text-sm text-muted-foreground">Nothing to show yet</p> : <SafeMarkdown source={doc.body} idPrefix={`preview-${doc.key}-`} headingOffset={2} />}
                </div>
                {errors[`${at}.body`] && <p role="alert" className={cn('text-xs', ERROR_TEXT)}>{errors[`${at}.body`]}</p>}
              </div>
            ) : (
              <Field label="Text" error={errors[`${at}.body`]} hint="Written in markdown: # for a heading, ** around bold words, - for a list">
                {(control) => <Textarea {...control} rows={12} className={cn('min-h-64 font-mono text-sm leading-6', AREA)} value={doc.body} onChange={(event) => onPatch({ body: event.target.value })} />}
              </Field>
            )}
          </div>
        )}
      </div>
    </li>
  )
}
