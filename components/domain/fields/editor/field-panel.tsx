'use client'

import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react'
import { ChevronRight, CircleCheck } from 'lucide-react'

import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Input } from '@/components/ui/input'
import { Radio, RadioGroup } from '@/components/ui/radio-group'
import { Field, NativeSelect } from '@/components/shared/scaffolds/form-field'
import { splitFieldErrors } from '@/components/shared/scaffolds/form-errors'
import { FormErrorSummary, FormLayout } from '@/components/shared/scaffolds/form-layout'
import { RecordDrawer } from '@/components/shared/scaffolds/record-drawer'
import { useConfirm } from '@/components/shared/scaffolds/use-confirm'
import { describePlatformError, fieldMessages, type FieldsClient } from '@/lib/fields/client'
import { hasChoices, type CatalogueEntity, type FieldRow, type FieldScope, type FieldType, type SurfaceKey } from '@/lib/fields/types'
import { cn } from '@/lib/utils'
import { DynamicField } from '@/components/domain/fields/dynamic-field'
import { ChoicesEditor } from './choices-editor'
import { COPY, FORMAT_CHOICES } from './copy'
import {
  draftOf,
  draftProblems,
  emptyDraft,
  firstScreen,
  hasProblems,
  HELP_MAX,
  inputOf,
  isDraftDirty,
  NAME_MAX,
  previewOf,
  screensOf,
  updateOf,
  type Draft,
  type DraftProblems,
} from './editor-model'
import { RolePicker } from './role-picker'
import { TypeTiles } from './type-tiles'

const FORM_ID = 'field-settings-panel-form'

/**
 * The names the server uses for the boxes of this form that SHOW a sentence of their own, so its answer can be put next to the right one. Type, Required, Who gets it,
 * the sensitive tick and the two role lists are not here on purpose: they have no place to show one, and a sentence kept for a box that cannot show it is a refused Save
 * that says nothing. What the server says about them goes to the summary at the top, in its own words.
 */
const BOXES = ['label', 'help_text', 'section', 'options', 'number_min', 'number_max', 'preset']

/** The boxes above that sit behind "More": when the server's sentence is about one of them, More opens so the sentence and the box can be seen. */
const BEHIND_MORE = ['help_text', 'section', 'options', 'number_min', 'number_max', 'preset']

/** Which server field a part of the draft is answered for. */
const FIELD_OF: Record<keyof Draft, string> = {
  label: 'label',
  type: 'type',
  required: 'required',
  scope: 'scope',
  help: 'help_text',
  section: 'section',
  choices: 'options',
  min: 'number_min',
  max: 'number_max',
  preset: 'preset',
  sensitive: 'sensitive',
  viewRoles: 'view_roles',
  editRoles: 'edit_roles',
}

interface Problems {
  byField: Record<string, string[]>
  unplaced: string[]
}

const NO_PROBLEMS: Problems = { byField: {}, unplaced: [] }

function listsOf(found: DraftProblems): Record<string, string[]> {
  const out: Record<string, string[]> = {}
  for (const key of ['label', 'options', 'number_min', 'number_max'] as const) {
    if (found[key]) out[key] = [found[key] as string]
  }
  return out
}

/** What the page should say or do once the panel has changed something on the server. */
export interface PanelChange {
  /** A sentence for the page's status line. */
  say?: string
  /** Put focus on that line once the panel has closed. */
  focusAfterClose?: boolean
}

export interface FieldPanelProps {
  /** The field being looked at or changed, or null for a new one. */
  row: FieldRow | null
  entity: CatalogueEntity
  organisation: { id: number; name: string; branch_count: number }
  /** The section a new field starts in. */
  startSection: string | null
  canManage: boolean
  canOffer: boolean
  /** Every definition on this record, hidden ones too: a name that is already used is caught before it is sent. */
  existing: ReadonlyArray<{ id: number; label: string }>
  client: FieldsClient
  /** Where "Open Add employee" goes. Without it the saved line carries no link. */
  screenHref?: (entity: string, surface: SurfaceKey) => string | null
  onClose: () => void
  onChanged: (change?: PanelChange) => void
  onOpenField: (id: number) => void
}

interface Saved {
  text: string
  href: string | null
  openLabel: string | null
}

/**
 * The side panel: one field, added or changed.
 *
 * Four things first (Name, Type, Required, Who gets it), then what the field will look like on the form, then "More" for what most people never need. The
 * look is the real input: `DynamicField`, the component the form itself uses, fed from the draft.
 *
 * ── SAVING ──────────────────────────────────────────────────────────────────
 *
 * "Save and show" writes the field and says so in one line inside the panel, and moves focus to that line so a screen reader hears it and a keyboard person is
 * not left on a button that has just done its job. The panel stays open and now stands for the saved field: the type tiles lock (a type never changes), and a
 * second Save changes it instead of making another. Hiding is a plain question, not a red one, because nothing is destroyed: the answers are kept.
 */
export function FieldPanel({ row, entity, organisation, startSection, canManage, canOffer, existing, client, screenHref, onClose, onChanged, onOpenField }: FieldPanelProps) {
  const { confirm, confirmDialog } = useConfirm()
  const ids = useId()
  const nameCountId = `${ids}-count`
  const requiredHintId = `${ids}-required-hint`
  const requiredId = `${ids}-required`
  const sensitiveId = `${ids}-sensitive`
  const sensitiveHintId = `${ids}-sensitive-hint`
  const whoLabelId = `${ids}-who`
  const previewId = `${ids}-preview`
  const moreId = `${ids}-more`

  const [draft, setDraft] = useState<Draft>(() => (row ? draftOf(row) : emptyDraft(startSection ?? entity.sections[0]?.key ?? null)))
  const [baseline, setBaseline] = useState<Draft>(draft)
  const [createdId, setCreatedId] = useState<number | null>(null)
  const [problems, setProblems] = useState<Problems>(NO_PROBLEMS)
  const [busy, setBusy] = useState(false)
  const [saved, setSaved] = useState<Saved | null>(null)
  const [moreOpen, setMoreOpen] = useState(false)
  const [sample, setSample] = useState<string | null>(null)

  const bodyRef = useRef<HTMLDivElement | null>(null)
  const summaryRef = useRef<HTMLDivElement | null>(null)
  const statusRef = useRef<HTMLParagraphElement | null>(null)
  const focusProblem = useRef(false)

  const fieldId = row?.id ?? createdId
  const hiddenRow = row?.state === 'hidden'
  const readOnly = !canManage || hiddenRow || (row !== null && !row.can_edit)
  const dirty = !readOnly && isDraftDirty(draft, baseline)
  const screens = screensOf(entity)
  const baselineScope = baseline.scope
  const branches = organisation.branch_count
  const label = draft.label.trim()
  const clash = problems.byField.label ? existing.find((other) => other.id !== fieldId && other.label.trim().toLowerCase() === label.toLowerCase()) : undefined

  // After a refused Save, focus goes to the first box that is marked invalid; when the only sentence is in the summary at the top, to the summary.
  useEffect(() => {
    if (!focusProblem.current) return
    focusProblem.current = false
    const box = bodyRef.current?.querySelector<HTMLElement>('[aria-invalid="true"]')
    ;(box ?? summaryRef.current)?.focus()
  })

  // After a good Save, focus goes to the line that says so.
  useEffect(() => {
    if (saved) statusRef.current?.focus()
  }, [saved])

  // Leaving the page with changes that are not saved asks first, as closing the panel does.
  useEffect(() => {
    if (!dirty) return
    const ask = (event: BeforeUnloadEvent) => {
      event.preventDefault()
      event.returnValue = ''
    }
    window.addEventListener('beforeunload', ask)
    return () => window.removeEventListener('beforeunload', ask)
  }, [dirty])

  const update = (patch: Partial<Draft>) => {
    setDraft((current) => ({ ...current, ...patch }))
    setSaved(null)
    setProblems((current) => {
      const touched = (Object.keys(patch) as Array<keyof Draft>).map((key) => FIELD_OF[key])
      if (!touched.some((key) => key in current.byField)) return current
      const byField = { ...current.byField }
      for (const key of touched) delete byField[key]
      return { byField, unplaced: current.unplaced }
    })
    if (patch.type !== undefined) {
      setSample(null)
      if (hasChoices(patch.type)) setMoreOpen(true)
    }
  }

  async function submit() {
    if (busy || readOnly) return

    const found = draftProblems(draft, { record: entity.label, taken: existing, selfId: fieldId })
    if (hasProblems(found)) {
      setProblems({ byField: listsOf(found), unplaced: [] })
      if (found.options || found.number_min || found.number_max) setMoreOpen(true)
      focusProblem.current = true
      return
    }

    setBusy(true)
    setProblems(NO_PROBLEMS)
    setSaved(null)

    try {
      let id = fieldId
      if (id === null) {
        id = (await client.createField(inputOf(draft, entity.key))).id
        setCreatedId(id)
      } else {
        await client.updateField(id, updateOf(draft))
      }

      // Offering to every organisation is its own call, with a question first that says who it reaches.
      let said: 'saved' | 'offered' | 'declined' = 'saved'
      if (draft.scope === 'platform' && canOffer && baselineScope !== 'platform') {
        const preview = await client.previewOffer(id)
        const go = await confirm({
          title: COPY.offerTitle(label),
          description: COPY.offerBody(preview.organisations, preview.key_clashes.length),
          confirmLabel: COPY.offerConfirm,
          tone: 'default',
        })
        if (go) {
          await client.offerField(id)
          said = 'offered'
        } else {
          said = 'declined'
        }
      }

      const kept = said === 'declined' ? { ...draft, label, scope: baselineScope } : { ...draft, label }
      setDraft(kept)
      setBaseline(kept)

      const first = firstScreen(entity)
      setSaved({
        text: said === 'offered' ? COPY.offeredDone(label) : said === 'declined' ? COPY.offerDeclined(label) : screens ? COPY.saved(label, screens) : COPY.savedNoScreens(label),
        href: first && screenHref ? screenHref(entity.key, first.key) : null,
        openLabel: first ? COPY.openScreen(first.label) : null,
      })
      onChanged()
    } catch (cause) {
      const split = splitFieldErrors(fieldMessages(cause), BOXES)
      if (Object.keys(split.byField).length === 0 && split.unplaced.length === 0) split.unplaced.push(describePlatformError(cause, COPY.actionFailed))
      setProblems(split)
      if (BEHIND_MORE.some((name) => name in split.byField)) setMoreOpen(true)
      focusProblem.current = true
    } finally {
      setBusy(false)
    }
  }

  async function hide() {
    if (fieldId === null || busy) return
    setBusy(true)

    try {
      const { answers } = await client.getImpact(fieldId)
      setBusy(false)
      const go = await confirm({ title: COPY.hideTitle(label || draft.label), description: COPY.hideBody(screens, answers), confirmLabel: COPY.hideConfirm, tone: 'default' })
      if (!go) return

      setBusy(true)
      await client.hideField(fieldId)
      onChanged({ say: COPY.hiddenDone(label, screens), focusAfterClose: true })
      onClose()
    } catch (cause) {
      setProblems({ byField: {}, unplaced: [describePlatformError(cause, COPY.actionFailed)] })
      setBusy(false)
    }
  }

  async function showAgain() {
    if (!row || busy) return
    setBusy(true)

    try {
      await client.showField(row.id)
      onChanged({ say: COPY.shownDone(row.label, screens), focusAfterClose: true })
      onClose()
    } catch (cause) {
      setProblems({ byField: {}, unplaced: [describePlatformError(cause, COPY.actionFailed)] })
      setBusy(false)
    }
  }

  // Enter in the preview is somebody trying the input, not asking to save the panel.
  const keepEnterInPreview = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'Enter' && event.target instanceof HTMLInputElement) event.preventDefault()
  }

  const note = hiddenRow
    ? COPY.panelHiddenNote
    : row?.owner === 'group' && !row.can_edit
      ? COPY.panelGroupNote
      : row?.owner === 'platform' && !row.can_edit
        ? COPY.panelPlatformNote(organisation.name)
        : !canManage
          ? COPY.panelViewNote
          : null

  const locked = fieldId !== null
  const mayOffer = canOffer && locked && baselineScope === 'org' && !readOnly
  const title = fieldId === null ? COPY.panelAddTitle : readOnly ? COPY.panelViewTitle : COPY.panelChangeTitle
  const description = fieldId === null ? COPY.panelAddIntro(screens) : COPY.panelChangeIntro(screens)
  const canHide = fieldId !== null && !hiddenRow && !readOnly

  return (
    <>
      <RecordDrawer
        open
        onClose={onClose}
        title={title}
        description={description}
        dirty={dirty}
        busy={busy}
        width="md"
        footer={(requestClose) => (
          <div className="flex w-full flex-col gap-3">
            <p
              ref={statusRef}
              role="status"
              tabIndex={-1}
              className={cn(saved ? 'flex flex-wrap items-center gap-x-2 gap-y-1 rounded-lg border border-border bg-muted/40 px-3 py-2 text-sm text-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring' : 'sr-only')}
            >
              {saved && (
                <>
                  <CircleCheck className="size-4 shrink-0 text-success" aria-hidden="true" />
                  <span>{saved.text}</span>{' '}
                  {saved.href && saved.openLabel && (
                    <a href={saved.href} className="font-medium text-primary underline underline-offset-4 outline-none focus-visible:ring-2 focus-visible:ring-ring">
                      {saved.openLabel}
                    </a>
                  )}
                </>
              )}
            </p>

            <div className="flex flex-wrap items-center gap-2">
              {canHide && (
                <Button type="button" variant="outline" disabled={busy} onClick={() => void hide()}>
                  {COPY.hideFromForms}
                </Button>
              )}
              {hiddenRow && canManage && (
                <Button type="button" variant="outline" disabled={busy} onClick={() => void showAgain()}>
                  {COPY.showFromHidden}
                </Button>
              )}
              <div className="ml-auto flex items-center gap-2">
                <Button type="button" variant="outline" disabled={busy} onClick={requestClose}>
                  {/* The word says what pressing it does. Cancel: there is a field being made, or changes, that are not saved. Done: there is a saved field and nothing waiting. (Not "Close": the drawer's own X already has that name.) */}
                  {dirty || fieldId === null ? COPY.cancel : COPY.done}
                </Button>
                {!readOnly && (
                  <Button type="submit" form={FORM_ID} disabled={busy || (locked && !dirty)}>
                    {busy ? COPY.saving : COPY.save}
                  </Button>
                )}
              </div>
            </div>
          </div>
        )}
      >
        <div ref={bodyRef} className="flex flex-col gap-5">
          {note && <p className="rounded-lg border border-border bg-muted/40 px-3 py-2 text-sm text-muted-foreground">{note}</p>}

          <FormLayout id={FORM_ID} onSubmit={() => void submit()}>
            {problems.unplaced.length > 0 && (
              <div ref={summaryRef} tabIndex={-1} className="outline-none">
                <FormErrorSummary messages={problems.unplaced} />
              </div>
            )}

            <Field
              label={COPY.nameLabel}
              required
              error={problems.byField.label}
              hint={
                <>
                  {COPY.nameHint}. <span id={nameCountId}>{COPY.nameCount(draft.label.length, NAME_MAX)}</span>
                </>
              }
            >
              {(control) => (
                <Input {...control} value={draft.label} maxLength={NAME_MAX} autoComplete="off" disabled={readOnly || busy} onChange={(event) => update({ label: event.target.value })} />
              )}
            </Field>
            {clash && (
              <div className="-mt-3">
                <Button type="button" variant="link" size="sm" className="h-6 px-0" onClick={() => onOpenField(clash.id)}>
                  {COPY.openIt(clash.label)}
                </Button>
              </div>
            )}

            <TypeTiles value={draft.type} locked={locked} disabled={readOnly || busy} onChange={(type: FieldType) => update({ type })} />

            <div className="flex items-start gap-3">
              <Checkbox id={requiredId} size="lg" checked={draft.required} disabled={readOnly || busy} aria-describedby={requiredHintId} onCheckedChange={(on) => update({ required: on })} />
              <div className="flex flex-col">
                <label htmlFor={requiredId} className="cursor-pointer text-sm font-medium text-foreground">
                  {COPY.requiredLabel}
                </label>
                <p id={requiredHintId} className="text-xs text-muted-foreground">
                  {COPY.requiredHint}
                </p>
              </div>
            </div>

            <div className="flex flex-col gap-2">
              <p id={whoLabelId} className="text-sm font-medium text-foreground">
                {COPY.whoLegend}
              </p>
              <RadioGroup value={draft.scope} onValueChange={(scope) => update({ scope: scope as FieldScope })} aria-labelledby={whoLabelId} className="gap-1">
                <Radio size="lg" name={`${ids}-scope`} value="org" label={COPY.whoOnly(organisation.name)} disabled={readOnly || busy || locked} />
                {(branches > 0 || draft.scope === 'group') && (
                  <Radio size="lg" name={`${ids}-scope`} value="group" label={COPY.whoBranches(organisation.name, branches)} disabled={readOnly || busy || locked} />
                )}
                {(canOffer || draft.scope === 'platform') && (
                  <Radio
                    size="lg"
                    name={`${ids}-scope`}
                    value="platform"
                    label={
                      <span className="flex flex-col">
                        <span>{COPY.whoAll}</span>
                        <span className="text-xs text-muted-foreground">{COPY.whoAllNote}</span>
                      </span>
                    }
                    disabled={readOnly || busy || (locked && !mayOffer)}
                  />
                )}
              </RadioGroup>
              {locked && !readOnly && <p className="text-xs text-muted-foreground">{mayOffer ? COPY.whoOfferOnly : COPY.whoLocked}</p>}
            </div>

            <div onKeyDown={keepEnterInPreview} role="group" aria-labelledby={previewId} className="flex flex-col gap-3 rounded-lg border border-border bg-muted/30 p-4">
              <p id={previewId} className="text-xs text-muted-foreground">
                {COPY.previewLegend}
              </p>
              <DynamicField key={draft.type} field={previewOf(draft)} value={sample} onChange={setSample} autoComplete="off" />
            </div>

            <div className="flex flex-col gap-3">
              <button
                type="button"
                aria-expanded={moreOpen}
                aria-controls={moreId}
                onClick={() => setMoreOpen((open) => !open)}
                className="flex min-h-8 items-center gap-2 rounded-md text-sm font-medium text-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <ChevronRight className={cn('size-4 transition-transform motion-reduce:transition-none', moreOpen && 'rotate-90')} aria-hidden="true" />
                {COPY.moreToggle}
              </button>

              <div id={moreId} hidden={!moreOpen} className="flex flex-col gap-5">
                <Field label={COPY.helpLabel} hint={COPY.helpHint} error={problems.byField.help_text}>
                  {(control) => <Input {...control} value={draft.help} maxLength={HELP_MAX} autoComplete="off" disabled={readOnly || busy} onChange={(event) => update({ help: event.target.value })} />}
                </Field>

                {entity.sections.length > 1 && (
                  <Field label={COPY.whereLabel} error={problems.byField.section}>
                    {(control) => (
                      <NativeSelect {...control} value={draft.section} disabled={readOnly || busy} onChange={(event) => update({ section: event.target.value })}>
                        {entity.sections.map((section) => (
                          <option key={section.key} value={section.key}>
                            {section.label}
                          </option>
                        ))}
                      </NativeSelect>
                    )}
                  </Field>
                )}

                {hasChoices(draft.type) && <ChoicesEditor choices={draft.choices} disabled={readOnly || busy} error={problems.byField.options?.[0]} onChange={(choices) => update({ choices })} />}

                {draft.type === 'number' && (
                  <div className="grid grid-cols-2 gap-3">
                    <Field label={COPY.minLabel} error={problems.byField.number_min}>
                      {(control) => <Input {...control} inputMode="decimal" value={draft.min} autoComplete="off" disabled={readOnly || busy} onChange={(event) => update({ min: event.target.value })} />}
                    </Field>
                    <Field label={COPY.maxLabel} error={problems.byField.number_max}>
                      {(control) => <Input {...control} inputMode="decimal" value={draft.max} autoComplete="off" disabled={readOnly || busy} onChange={(event) => update({ max: event.target.value })} />}
                    </Field>
                  </div>
                )}

                {draft.type === 'text' && (
                  <Field label={COPY.formatLabel} error={problems.byField.preset}>
                    {(control) => (
                      <NativeSelect {...control} value={draft.preset} disabled={readOnly || busy} onChange={(event) => update({ preset: event.target.value })}>
                        {FORMAT_CHOICES.map((choice) => (
                          <option key={choice.value} value={choice.value}>
                            {choice.title}
                          </option>
                        ))}
                      </NativeSelect>
                    )}
                  </Field>
                )}

                <div className="flex items-start gap-3">
                  <Checkbox id={sensitiveId} size="lg" checked={draft.sensitive} disabled={readOnly || busy} aria-describedby={sensitiveHintId} onCheckedChange={(on) => update({ sensitive: on })} />
                  <div className="flex flex-col">
                    <label htmlFor={sensitiveId} className="cursor-pointer text-sm font-medium text-foreground">
                      {COPY.sensitiveLabel}
                    </label>
                    <p id={sensitiveHintId} className="text-xs text-muted-foreground">
                      {COPY.sensitiveHint}
                    </p>
                  </div>
                </div>

                <RolePicker legend={COPY.seeLegend} anyone={COPY.seeAnyone} value={draft.viewRoles} disabled={readOnly || busy} onChange={(viewRoles) => update({ viewRoles })} />
                <RolePicker legend={COPY.changeLegend} anyone={COPY.changeAnyone} value={draft.editRoles} disabled={readOnly || busy} onChange={(editRoles) => update({ editRoles })} />
              </div>
            </div>
          </FormLayout>
        </div>
      </RecordDrawer>
      {confirmDialog}
    </>
  )
}
