'use client'

import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react'
import { ChevronRight, CircleCheck } from 'lucide-react'

import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { FormErrorSummary } from '@/components/shared/scaffolds/form-layout'
import { PageTabs, TabPanel } from '@/components/shared/scaffolds/page-tabs'
import { describePlatformError, fieldsClient, type FieldsClient } from '@/lib/fields/client'
import type { Catalogue, FieldRow, FormView, MoveDirection, SurfaceKey } from '@/lib/fields/types'
import { cn } from '@/lib/utils'
import { COPY } from './copy'
import { defaultEntity, fieldCount, modulesFor, rowsById, screensOf } from './editor-model'
import { FieldPanel, type PanelChange } from './field-panel'
import { FieldRowItem } from './field-row'
import { OfferedStrip } from './offered-strip'
import { RecordPicker } from './record-picker'
import { SectionPreview } from './section-preview'

export interface FieldsEditorProps {
  /** The module a page pins (`?module=hrms`). The list of records then holds only that module's, and is left out when there is nothing to choose. */
  moduleKey?: string | null
  /** The record to open first, as the catalogue keys it (`?entity=`). The employee when absent. */
  initialEntity?: string
  /** The screen to open first (`?surface=`). */
  initialSurface?: string
  /** What the pinned module is called, for "Forms in Talent cannot have custom fields yet." */
  moduleLabel?: string
  /** Another client, for a test. */
  client?: FieldsClient
  /** Where "Open Add employee" goes after a save. Without it the saved line carries no link. */
  screenHref?: (entity: string, surface: SurfaceKey) => string | null
}

interface Loaded<T> {
  key: string
  data: T | null
  error: string | null
}

interface PanelState {
  /** Changes on every opening, so a panel for another field starts from that field and not from the last draft. */
  session: number
  fieldId: number | null
  section: string | null
}

interface Status {
  n: number
  text: string
  focus: boolean
}

/**
 * The body of Field settings: add your own questions to a form, see where they land, order them, hide them, and switch on the ones the platform offers.
 *
 * ONE editor serves the central screen and every module's own page: the same component reads the same catalogue and writes through the same API, so a module's
 * page is this editor with `moduleKey` set and nothing else. It shows only the section a field lands in with two of the form's own fields beside it (not a
 * skeleton of the whole form, which would be long and would drift), and puts a panel beside it for one field at a time.
 *
 * What it never shows: a table name, a key, a slug. People meet "Employee", "Add employee" and "Personal details", which the catalogue spells out.
 */
export function FieldsEditor({ moduleKey = null, initialEntity, initialSurface, moduleLabel, client = fieldsClient, screenHref }: FieldsEditorProps) {
  const ids = useId()
  const hiddenId = `${ids}-hidden`

  // The client is read through a ref: a screen that builds one inline must not start a fetch loop.
  const clientRef = useRef<FieldsClient>(client)
  useEffect(() => {
    clientRef.current = client
  })

  // ── the catalogue: which records and screens exist ─────────────────────────────────────────────────────────────────
  const [attempt, setAttempt] = useState(0)
  const [loadedCatalogue, setLoadedCatalogue] = useState<Loaded<Catalogue> | null>(null)

  useEffect(() => {
    let cancelled = false

    Promise.resolve()
      .then(() => clientRef.current.getCatalogue())
      .then((data) => {
        if (!cancelled) setLoadedCatalogue({ key: String(attempt), data, error: null })
      })
      .catch((cause: unknown) => {
        if (!cancelled) setLoadedCatalogue({ key: String(attempt), data: null, error: describePlatformError(cause, COPY.loadFailedTitle) })
      })

    return () => {
      cancelled = true
    }
  }, [attempt])

  const catalogueState = loadedCatalogue !== null && loadedCatalogue.key === String(attempt) ? loadedCatalogue : null
  const catalogue = catalogueState?.data ?? null

  // ── which record and screen ────────────────────────────────────────────────────────────────────────────────────────
  const [chosen, setChosen] = useState<{ entity: string; surface: string | null } | null>(null)
  const modules = useMemo(() => modulesFor(catalogue, moduleKey), [catalogue, moduleKey])
  const entities = useMemo(() => modules.flatMap((module) => module.entities), [modules])
  const entity = defaultEntity(entities, chosen ? chosen.entity : initialEntity)
  const wantedSurface = chosen ? chosen.surface : initialSurface
  const surface: SurfaceKey | null = entity ? (entity.surfaces.find((candidate) => candidate.key === wantedSurface)?.key ?? entity.surfaces[0]?.key ?? null) : null

  // ── the form of that record on that screen ─────────────────────────────────────────────────────────────────────────
  const [formAttempt, setFormAttempt] = useState(0)
  const [loadedForm, setLoadedForm] = useState<Loaded<FormView> | null>(null)
  const entityKey = entity?.key ?? null
  const formKey = entityKey && surface ? `${entityKey}|${surface}` : null

  useEffect(() => {
    if (!formKey || !entityKey || !surface) return

    let cancelled = false

    Promise.resolve()
      .then(() => clientRef.current.getForm(entityKey, surface))
      .then((data) => {
        if (!cancelled) setLoadedForm({ key: formKey, data, error: null })
      })
      // A failed refresh keeps the form that is on screen and says so, instead of replacing the person's place with an error.
      .catch((cause: unknown) => {
        if (!cancelled) setLoadedForm((previous) => ({ key: formKey, data: previous !== null && previous.key === formKey ? previous.data : null, error: describePlatformError(cause, COPY.loadFailedTitle) }))
      })

    return () => {
      cancelled = true
    }
  }, [formKey, formAttempt, entityKey, surface])

  const formState = loadedForm !== null && loadedForm.key === formKey ? loadedForm : null
  const form = formState?.data ?? null
  const reload = useCallback(() => setFormAttempt((count) => count + 1), [])

  // ── what is open, and what has been said ───────────────────────────────────────────────────────────────────────────
  const [panel, setPanel] = useState<PanelState | null>(null)
  const [showHidden, setShowHidden] = useState(false)
  const [busyId, setBusyId] = useState<number | null>(null)
  const [problem, setProblem] = useState<string | null>(null)
  const [status, setStatus] = useState<Status | null>(null)
  const [said, setSaid] = useState('')
  const statusRef = useRef<HTMLParagraphElement | null>(null)

  // A line that follows an action which removed the button that was pressed takes focus. The panel hands focus back to where it opened from a moment after it
  // closes, so this waits that out.
  useEffect(() => {
    if (!status?.focus) return
    const timer = setTimeout(() => statusRef.current?.focus(), 60)
    return () => clearTimeout(timer)
  }, [status])

  // The panel is a dialog with no trigger of its own, so nothing hands focus back when it closes. The last button pressed is kept, and focus goes back to it.
  const lastPressed = useRef<HTMLElement | null>(null)
  const opener = useRef<HTMLElement | null>(null)

  const say = (text: string, focus: boolean) => setStatus((previous) => ({ n: (previous?.n ?? 0) + 1, text, focus }))
  /** What was said about the last thing done is no longer news once the person starts on something else. */
  const clearNotices = () => {
    setStatus(null)
    setProblem(null)
    setSaid('')
  }
  const openPanel = (next: { fieldId: number | null; section: string | null }) => {
    clearNotices()
    // Opening another field from inside the panel keeps the first opener: that is where the person came from.
    if (opener.current === null) opener.current = lastPressed.current
    setPanel((previous) => ({ session: (previous?.session ?? 0) + 1, ...next }))
  }
  const closePanel = () => {
    setPanel(null)
    const back = opener.current
    opener.current = null
    // After the panel has left the page. A button that is gone (a field that was hidden) is skipped, and a line that takes focus later wins.
    setTimeout(() => {
      if (back?.isConnected) back.focus()
    }, 0)
  }

  const rows = useMemo(() => rowsById(form), [form])
  const panelRow = panel?.fieldId != null ? (rows.get(panel.fieldId) ?? null) : null
  const existing = useMemo(() => (form ? [...form.sections.flatMap((section) => section.fields), ...form.hidden].map((row) => ({ id: row.id, label: row.label })) : []), [form])

  const organisation = catalogue?.organisation.name ?? ''
  const canManage = catalogue?.can_manage === true

  async function act(work: () => Promise<void>) {
    setProblem(null)
    try {
      await work()
    } catch (cause) {
      setProblem(describePlatformError(cause, COPY.actionFailed))
    }
  }

  async function move(row: FieldRow, direction: MoveDirection) {
    if (busyId !== null || !form) return

    const section = form.sections.find((candidate) => candidate.fields.some((field) => field.id === row.id))
    const at = section ? section.fields.findIndex((field) => field.id === row.id) : 0
    const total = section?.fields.length ?? 1

    setBusyId(row.id)
    await act(async () => {
      await clientRef.current.moveField(row.id, direction)
      setSaid(COPY.moved(row.label, direction, direction === 'up' ? at : at + 2, total))
      reload()
    })
    setBusyId(null)
  }

  async function showAgain(row: FieldRow) {
    await act(async () => {
      await clientRef.current.showField(row.id)
      say(COPY.shownDone(row.label, screensOf(entity)), true)
      reload()
    })
  }

  async function switchOffered(row: FieldRow, enabled: boolean) {
    setBusyId(row.id)
    await act(async () => {
      await clientRef.current.setOrgState(row.id, enabled)
      setSaid(enabled ? COPY.switchedOn(row.label, organisation) : COPY.switchedOff(row.label, organisation))
      reload()
    })
    setBusyId(null)
  }

  const changed = (change?: PanelChange) => {
    reload()
    if (change?.say) say(change.say, change.focusAfterClose ?? false)
  }

  const openRow = (row: FieldRow) => openPanel({ fieldId: row.id, section: row.section })

  // ── what to draw ───────────────────────────────────────────────────────────────────────────────────────────────────
  if (catalogueState === null) return <Loading />

  if (catalogueState.error !== null || catalogue === null) {
    return <Failure message={catalogueState.error ?? COPY.loadFailedTitle} onRetry={() => setAttempt((count) => count + 1)} />
  }

  if (entity === null || surface === null) {
    return <p className="text-sm text-muted-foreground">{moduleKey ? COPY.moduleEmpty(moduleLabel ?? modules[0]?.label ?? 'this module') : COPY.noRecords}</p>
  }

  const showPicker = entities.length > 1
  const surfaces = entity.surfaces
  const total = fieldCount(form)

  const chooseRecord = (key: string) => {
    clearNotices()
    setChosen({ entity: key, surface: null })
  }
  const chooseScreen = (key: string) => {
    clearNotices()
    setChosen({ entity: entity.key, surface: key })
  }

  const body = (
    <div className="flex flex-col gap-8">
      {formState?.error && form && <FormErrorSummary title={COPY.actionFailedTitle} messages={[formState.error]} />}

      {form === null && formState === null && <Loading />}
      {form === null && formState !== null && <Failure message={formState.error ?? COPY.loadFailedTitle} onRetry={reload} />}

      {form !== null && (
        <>
          {total === 0 && form.sections.length > 0 && <p className="text-sm text-muted-foreground">{COPY.emptyForm}</p>}
          {form.sections.length === 0 && <p className="text-sm text-muted-foreground">{COPY.screenEmpty}</p>}

          {form.sections.map((section) => (
            <SectionPreview key={section.key} section={section} canManage={canManage} busyId={busyId} onAdd={(sectionKey) => openPanel({ fieldId: null, section: sectionKey })} onOpen={openRow} onMove={(row, direction) => void move(row, direction)} />
          ))}

          {form.hidden.length > 0 && (
            <section className="flex flex-col gap-3">
              <button
                type="button"
                aria-expanded={showHidden}
                aria-controls={hiddenId}
                onClick={() => setShowHidden((open) => !open)}
                className="flex min-h-8 items-center gap-2 self-start rounded-md text-sm font-medium text-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <ChevronRight className={cn('size-4 transition-transform motion-reduce:transition-none', showHidden && 'rotate-90')} aria-hidden="true" />
                {COPY.hiddenToggle(form.hidden.length)}
              </button>
              <div id={hiddenId} hidden={!showHidden} className="flex flex-col gap-2">
                <p className="text-xs text-muted-foreground">{COPY.hiddenIntro}</p>
                <ul className="flex flex-col gap-2">
                  {form.hidden.map((row, index) => (
                    <FieldRowItem key={row.id} row={row} index={index} count={form.hidden.length} movable={false} busy={busyId !== null} onOpen={openRow} onShow={canManage && row.can_edit ? (hidden) => void showAgain(hidden) : undefined} />
                  ))}
                </ul>
              </div>
            </section>
          )}

          <OfferedStrip rows={form.offered} organisation={organisation} canManage={canManage} busyId={busyId} onOpen={openRow} onToggle={(row, enabled) => void switchOffered(row, enabled)} />
        </>
      )}
    </div>
  )

  return (
    <div
      className="flex flex-col gap-6"
      onClickCapture={(event) => {
        const pressed = (event.target as Element).closest('button, a, [role="tab"]')
        if (pressed instanceof HTMLElement) lastPressed.current = pressed
      }}
    >
      <header className="flex flex-col gap-1">
        <p className="text-sm text-muted-foreground">{COPY.purpose}</p>
        <p className="text-sm font-medium text-foreground">{COPY.forOrganisation(organisation)}</p>
      </header>

      {!canManage && <p className="rounded-lg border border-border bg-muted/40 px-3 py-2 text-sm text-muted-foreground">{COPY.noRights}</p>}

      {showPicker && <RecordPicker modules={modules} value={entity.key} grouped={moduleKey === null} onChange={chooseRecord} />}

      <p
        ref={statusRef}
        role="status"
        tabIndex={-1}
        className={cn(status ? 'flex items-center gap-2 rounded-lg border border-border bg-muted/40 px-3 py-2 text-sm text-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring' : 'sr-only')}
      >
        {status && (
          <>
            <CircleCheck className="size-4 shrink-0 text-success" aria-hidden="true" />
            {status.text}
          </>
        )}
      </p>
      <p role="status" className="sr-only">
        {said}
      </p>
      {problem && <FormErrorSummary title={COPY.actionFailedTitle} messages={[problem]} />}

      {surfaces.length > 1 ? (
        <div className="flex flex-col gap-6">
          <PageTabs
            tabs={surfaces.map((candidate) => ({ id: candidate.key, label: candidate.label }))}
            active={surface}
            onChange={chooseScreen}
            label={COPY.screensLabel(entity.label)}
            idPrefix="field-settings-screens"
          />
          <TabPanel id={surface} active={surface} idPrefix="field-settings-screens">
            {body}
          </TabPanel>
        </div>
      ) : (
        body
      )}

      {panel && catalogue && (
        <FieldPanel
          key={panel.session}
          row={panelRow}
          entity={entity}
          organisation={catalogue.organisation}
          startSection={panel.section}
          canManage={catalogue.can_manage}
          canOffer={catalogue.can_offer}
          existing={existing}
          client={client}
          screenHref={screenHref}
          onClose={closePanel}
          onChanged={changed}
          onOpenField={(id) => openPanel({ fieldId: id, section: null })}
        />
      )}
    </div>
  )
}

function Loading() {
  return (
    <div role="status" aria-busy="true" className="flex flex-col gap-3">
      <span className="sr-only">{COPY.loading}</span>
      <Skeleton className="h-6 w-48 motion-reduce:animate-none" />
      <Skeleton className="h-12 w-full motion-reduce:animate-none" />
      <Skeleton className="h-12 w-full motion-reduce:animate-none" />
    </div>
  )
}

function Failure({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <div role="alert" className="flex flex-col items-start gap-3 rounded-lg border border-destructive/30 bg-destructive/5 p-4">
      <p className="text-sm font-medium text-foreground">{COPY.loadFailedTitle}</p>
      {message !== COPY.loadFailedTitle && <p className="text-sm text-muted-foreground">{message}</p>}
      <Button type="button" variant="outline" onClick={onRetry}>
        {COPY.retry}
      </Button>
    </div>
  )
}
