'use client'

import { useId, useState } from 'react'
import { ChevronDown, ChevronUp, Plus } from 'lucide-react'

import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { Field, NativeSelect } from '@/components/shared/scaffolds'
import { KIND_ORDER, KIND_WORD, isLineKind } from '@/lib/releases/group'
import { LIMITS, blankLine, buttonAfterMove, moduleChoices, rowCue, rowsWithHiddenErrors, type FieldErrors, type LineDraft } from '@/lib/releases/editor'
import { cn } from '@/lib/utils'
import type { ModuleOption } from '@/services/releases/types'
import { RowTools } from './editor-parts'
import { AREA, ERROR_TEXT, FOCUS, HEIGHT, ICON, QUIET_FIELD, TEXT_BUTTON } from './styles'

/**
 * The rows of "Changes". A change is one line: its type, its module and its title, with the buttons that move it or remove it at the end. The detail, the action for administrators and
 * the pull requests are behind "Details" on the same row, so thirty changes are thirty lines and not thirty screens.
 *
 * Folding never loses anything: the text is in the form, not in the part of the page that is shown, so a folded row is saved exactly as an open one. A folded row that holds text says so
 * in words under its title ("Detail, action"). A new row opens, because it has nothing yet and is about to be written. A row with an error in a part that is folded opens by itself.
 */
export function ChangesEditor({ items, modules, errors, attention, onChange, scope }: {
  items: readonly LineDraft[]
  modules: readonly ModuleOption[]
  errors: FieldErrors
  /** Goes up each time the editor has shown the person what is wrong (a save that was refused): a folded row with an error opens again, even if it was folded by hand since. */
  attention: number
  onChange: (items: LineDraft[]) => void
  /** Puts focus where a row was added or where a button went after its row moved. */
  scope: { focus: (selector: string) => void }
}) {
  const [opened, setOpened] = useState<ReadonlySet<string>>(() => new Set())
  const [shownFor, setShownFor] = useState('')
  const choices = moduleChoices(modules, items.map((line) => ({ link: line.module_link })))

  // Rows whose error is in a folded part open themselves, once for each time the person is shown what is wrong. Set while drawing, the way React asks for a state that follows its input.
  const folded = rowsWithHiddenErrors(errors, 'items').flatMap((index) => (items[index] ? [items[index].key] : []))
  const signature = `${attention}:${folded.join('|')}`

  if (signature !== shownFor) {
    setShownFor(signature)
    if (folded.length > 0) setOpened((now) => new Set([...now, ...folded]))
  }

  const patch = (key: string, change: Partial<LineDraft>) => onChange(items.map((line) => (line.key === key ? { ...line, ...change } : line)))

  const toggle = (key: string) => setOpened((now) => {
    const next = new Set(now)

    if (next.has(key)) next.delete(key)
    else next.add(key)

    return next
  })

  const move = (index: number, direction: -1 | 1) => {
    const next = [...items]
    const [row] = next.splice(index, 1)

    next.splice(index + direction, 0, row)
    onChange(next)
    // The button that was pressed, until the row has reached the end it was heading for: that button is then disabled and cannot keep the keyboard.
    scope.focus(`#change-${row.key}-${buttonAfterMove(direction, index + direction, items.length)}`)
  }

  const remove = (index: number) => {
    onChange(items.filter((_, at) => at !== index))
    scope.focus(index > 0 ? `#change-${items[index - 1].key}-remove` : '#add-change')
  }

  const add = () => {
    const row = blankLine(items.at(-1)?.kind ?? 'new')

    onChange([...items, row])
    setOpened((now) => new Set(now).add(row.key))
    scope.focus(`[data-change-key="${row.key}"] input[type="text"]`)
  }

  return (
    // The rows follow the width of this list, not of the window: the app's own sidebar takes 260px of it, so a window of the same width leaves very different room for a title.
    <div className="@container">
      {errors.items && <p role="alert" className={cn('mb-3 text-sm', ERROR_TEXT)}>{errors.items}</p>}

      {items.length === 0 && <p className="text-sm text-muted-foreground">No changes yet. Add the first one below.</p>}

      <ol className={cn('divide-y divide-border', items.length > 0 && 'border-y border-border')}>
        {items.map((line, index) => (
          <ChangeRow
            key={line.key}
            line={line}
            index={index}
            count={items.length}
            choices={choices}
            errors={errors}
            open={opened.has(line.key)}
            onToggle={() => toggle(line.key)}
            onPatch={(change) => patch(line.key, change)}
            onMove={(direction) => move(index, direction)}
            onRemove={() => remove(index)}
          />
        ))}
      </ol>

      <Button id="add-change" type="button" variant="outline" className={cn(HEIGHT, FOCUS, 'mt-4')} disabled={items.length >= LIMITS.lines} onClick={add}>
        <Plus {...ICON} />
        Add change
      </Button>
      {items.length >= LIMITS.lines && <p className="mt-2 text-sm text-muted-foreground">A release can list at most {LIMITS.lines} changes</p>}
    </div>
  )
}

function ChangeRow({ line, index, count, choices, errors, open, onToggle, onPatch, onMove, onRemove }: {
  line: LineDraft
  index: number
  count: number
  choices: readonly ModuleOption[]
  errors: FieldErrors
  open: boolean
  onToggle: () => void
  onPatch: (change: Partial<LineDraft>) => void
  onMove: (direction: -1 | 1) => void
  onRemove: () => void
}) {
  const at = `items.${index}`
  const label = `change ${index + 1}`
  const panelId = useId()
  const cueId = useId()
  const errorId = useId()
  const cue = open ? null : rowCue(line)
  // What is wrong in the parts a folded row shows is written under the row; what is wrong in the rest is written at the field, in the open part.
  const shown = ['kind', 'module_link', 'title'].flatMap((field) => errors[`${at}.${field}`] ?? [])
  const bad = (field: string) => (errors[`${at}.${field}`] ? true : undefined)
  const describedBy = shown.length > 0 ? errorId : undefined

  // Three layouts, chosen by the width of the list (not of the window): in a narrow one the type and module share a line, the title has a line, the buttons have a line; from 36rem the type,
  // the module and the buttons share the first line and the title has the second, the whole width; from 49rem everything is on one line and the title takes what the rest leaves.
  // The selects are 10rem and 12rem wide wherever they are on a line, which is what it takes to read "Improvement" and "Platform services" in them.
  return (
    <li data-change={index + 1} data-change-key={line.key} className={cn('py-2 sm:py-1', open && 'pb-3 sm:pb-3')}>
      <div className="grid gap-2 @min-[36rem]:flex @min-[36rem]:flex-wrap @min-[36rem]:items-start @min-[49rem]:flex-nowrap">
        <div className="grid grid-cols-2 gap-2 @min-[36rem]:contents">
          <NativeSelect
            aria-label={`Type of change, ${label}`}
            aria-invalid={bad('kind')}
            aria-describedby={describedBy}
            className={cn(QUIET_FIELD, '@min-[36rem]:w-40 @min-[36rem]:shrink-0')}
            value={line.kind}
            onChange={(event) => isLineKind(event.target.value) && onPatch({ kind: event.target.value })}
          >
            {KIND_ORDER.map((kind) => (
              <option key={kind} value={kind}>
                {KIND_WORD[kind]}
              </option>
            ))}
          </NativeSelect>

          <NativeSelect
            aria-label={`Module, ${label}`}
            aria-invalid={bad('module_link')}
            aria-describedby={describedBy}
            className={cn(QUIET_FIELD, '@min-[36rem]:w-48 @min-[36rem]:shrink-0')}
            value={line.module_link}
            onChange={(event) => onPatch({ module_link: event.target.value })}
          >
            <option value="">General, no module</option>
            {choices.map((module) => (
              <option key={module.link} value={module.link}>
                {module.label}
              </option>
            ))}
          </NativeSelect>
        </div>

        <div className="min-w-0 @min-[36rem]:order-last @min-[36rem]:basis-full @min-[49rem]:order-none @min-[49rem]:flex-1">
          <Input
            type="text"
            aria-label={`Title, ${label}`}
            aria-invalid={bad('title')}
            aria-describedby={describedBy}
            placeholder="What changed"
            className={QUIET_FIELD}
            value={line.title}
            onChange={(event) => onPatch({ title: event.target.value })}
          />
          {cue && <p id={cueId} data-cue className="mt-0.5 text-xs leading-4 text-muted-foreground">{cue}</p>}
        </div>

        <div className="flex items-center justify-between gap-2 @min-[36rem]:contents">
          <Button
            type="button"
            variant="ghost"
            className={cn(TEXT_BUTTON, 'px-2 @min-[36rem]:ml-auto @min-[49rem]:ml-0')}
            aria-expanded={open}
            aria-controls={panelId}
            aria-describedby={cue ? cueId : undefined}
            onClick={onToggle}
          >
            Details
            {open ? <ChevronUp {...ICON} /> : <ChevronDown {...ICON} />}
          </Button>
          <RowTools label={label} index={index} count={count} idBase={`change-${line.key}`} onMove={onMove} onRemove={onRemove} />
        </div>
      </div>

      {shown.length > 0 && (
        <p id={errorId} role="alert" className={cn('mt-2 text-xs', ERROR_TEXT)}>
          {shown.join('. ')}
        </p>
      )}

      <div id={panelId} hidden={!open}>
        {open && (
          <div className="mt-3 grid gap-4 @min-[44rem]:grid-cols-12">
            <div className="@min-[44rem]:col-span-12">
              <Field label="Detail" hint={`Optional, up to ${LIMITS.detail} characters`} error={errors[`${at}.detail`]}>
                {(control) => <Textarea {...control} rows={2} className={cn('min-h-16', AREA)} value={line.detail} onChange={(event) => onPatch({ detail: event.target.value })} />}
              </Field>
            </div>

            <div className="@min-[44rem]:col-span-7">
              <Field label="Action for administrators" hint="Only when an administrator has to do something after this change" error={errors[`${at}.admin_action`]}>
                {(control) => <Input {...control} type="text" className={QUIET_FIELD} value={line.admin_action} onChange={(event) => onPatch({ admin_action: event.target.value })} />}
              </Field>
            </div>

            <div className="@min-[44rem]:col-span-5">
              <Field label="Pull requests" hint="For example hp_erp#677 g2gv0#472. Only platform owners see these" error={errors[`${at}.refs`]}>
                {(control) => <Input {...control} type="text" className={QUIET_FIELD} value={line.refs} onChange={(event) => onPatch({ refs: event.target.value })} />}
              </Field>
            </div>
          </div>
        )}
      </div>
    </li>
  )
}
