'use client'

/**
 * THE WORKFLOW BUILDER: the drawer where a person makes a workflow or changes one.
 * (Docs/platform-services/workflows-schedules/briefs/T2b-front-end-builder.md; the API it speaks is lib/platform/automations.ts.)
 *
 * She is making a rule for the computer in her own words, "every Monday at 10 give everyone in my department a task". The form is that sentence in four parts she reads down
 * (who it is for, when it starts, only if, what should happen), the server reads it back to her as one sentence and says when it will really happen and who it will reach, and what
 * cannot work is said in words next to the field.
 *
 * ── HOW IT FLOWS ────────────────────────────────────────────────────────────
 *
 * Opening a NEW workflow shows the starting choices (the registry's ready-made workflows, and "Start from scratch"); opening an EXISTING one loads it. Everything after that is one
 * draft held as text (lib/automation/builder/draft.ts), the sections that edit it (this folder), and "Try it": after every change, half a second after the last, the server is asked
 * what the draft means and answers with a sentence, the next five times, who each step reaches, and what is still missing (use-preview.ts). Nothing is worked out in the browser
 * that the server knows better.
 *
 * ── SAVING ──────────────────────────────────────────────────────────────────
 *
 *   - a new workflow, or a draft: "Save as draft" (nothing starts) and "Save and switch on". A draft with things still missing is saved and says what is left (the server and the
 *     form each name what they can see; each thing is counted once); it cannot be switched on until they are done, and the form says so BEFORE anything is created. A draft is
 *     stopped only by what the server refuses in a draft: the name, the description, and the department or role of a workflow that is about to be made.
 *   - the department or role is needed to MAKE a workflow only: once it exists (stored before, or made by this builder) who it is for is shown as words and cannot be changed,
 *     because the server ignores the scope on a change.
 *   - a person who may only look at a workflow is never asked to "Try it" (the server would refuse her): she reads the sentence and the times that came with the workflow.
 *   - a workflow that is on or paused: one button, "Save changes", which publishes a new version; runs already going finish the old way.
 *   - once something has been created, a later save changes that one: pressing "Save and switch on" a second time (because switching on was refused) never makes a second draft.
 *   - what the server refuses comes back as a sentence per field, put under the field it is about, with a count at the top and the keyboard sent to the first; a 403 or a 409 is the
 *     server's own sentence, shown as written.
 *
 * Closing with unsaved changes asks first. The props are the contract with the screens that open it and are not to change; optional ones may be added.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Loader2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { ErrorState } from '@/components/ui/error-state'
import { Skeleton } from '@/components/ui/skeleton'
import { RecordDrawer } from '@/components/shared/scaffolds/record-drawer'
import { useConfirm } from '@/components/shared/scaffolds/use-confirm'
import {
  activateAutomation, createAutomation, fieldErrorsOf, updateAutomation, type AutomationDetail, type AutomationRegistry, type AutomationScopeType, type RegistryTemplate,
} from '@/lib/platform/automations'
import { NOTICE_TONE } from '@/lib/org-accounts/tones'
import { isDirty, snapshotOf } from '@/lib/automation/builder/dirty'
import {
  blankDraft, blockingProblems, draftFromDetail, draftFromTemplate, draftToCreate, draftToUpdate, localProblems, paramRankOf, previewInputOf, scopeNeedsRef, type BuilderDraft, type DraftContext,
  type SaveMode,
} from '@/lib/automation/builder/draft'
import { ids, keys, locate, remapStepKeys, sortKeys, thingsToFix } from '@/lib/automation/builder/errors'
import { todayIn } from '@/lib/automation/builder/labels'
import { usableTemplates } from '@/lib/automation/builder/offers'
import { mergeProblems, type Timers } from '@/lib/automation/builder/preview'
import { saveSentence } from '@/lib/automation/builder/sign-in'
import { cn } from '@/lib/utils'
import { BuilderForm } from './builder-form'
import type { ProblemView } from './fields'
import { FormProvider, type FormState } from './form-context'
import { StartingChoices } from './starting-choices'
import { useBuilderLoad, useLookups, type LoadState } from './use-builder-data'
import { usePreview, type PreviewView } from './use-preview'

export interface AutomationBuilderProps {
  open: boolean
  /** Closing without saving. The builder asks before it throws unsaved work away. */
  onClose: () => void
  /** `null`: make a new workflow. A number: edit that one (a live workflow publishes a new version when saved). */
  automationId: number | null
  /** New workflow only: start from this ready-made one. */
  template?: RegistryTemplate | null
  /**
   * New workflow only: what the host screen has already decided. A module's screen fixes `module`; "My workflows" fixes `scope_type: 'personal'`; a department
   * head's screen fixes `scope_type: 'department'` with the department.
   */
  defaults?: { scope_type?: AutomationScopeType; scope_ref?: number; module?: string }
  /** The scopes this host may offer. Left out: every scope the registry lists for this person. */
  allowedScopes?: AutomationScopeType[]
  /** After a successful save. `activated` is true when the person chose "Save and switch on" (or saved changes to a workflow that is already on). */
  onSaved: (result: { id: number; activated: boolean }) => void
  /** How long to wait after the last change before asking "Try it", in milliseconds. 500 unless a test says otherwise. */
  previewDelayMs?: number
  /** The clock that pause runs on. A test passes one it turns by hand; a screen never passes one. */
  previewTimers?: Timers
}

const NOTICE_BOX = 'rounded-lg border p-4 text-sm'

// ─── the outside: a fresh builder each time it is opened ───────────────────────────────────────────────────────────────────────

export function AutomationBuilder(props: AutomationBuilderProps): React.ReactElement | null {
  // Every opening starts afresh: what was typed into the last one, and what the server said about it, is not carried over.
  const [session, setSession] = useState(0)
  const [wasOpen, setWasOpen] = useState(props.open)
  if (props.open !== wasOpen) {
    setWasOpen(props.open)
    if (props.open) setSession((n) => n + 1)
  }
  if (!props.open) return null

  return <BuilderSession key={`${session}:${props.automationId ?? 'new'}`} {...props} />
}

// ─── loading ───────────────────────────────────────────────────────────────────────────────────────────────────────────────────────

function LoadingBody() {
  return (
    <div role="status" aria-live="polite" className="space-y-6">
      <span className="sr-only">Loading the workflow…</span>
      <div aria-hidden="true" className="space-y-6">
        <Skeleton className="h-16 w-full animate-none" />
        <Skeleton className="h-9 w-2/3 animate-none" />
        <Skeleton className="h-24 w-full animate-none" />
        <Skeleton className="h-32 w-full animate-none" />
      </div>
    </div>
  )
}

function BuilderSession(props: AutomationBuilderProps) {
  const { state, retry } = useBuilderLoad(props.automationId)
  if (state.phase === 'ready') return <LoadedBuilder {...props} registry={state.registry} detail={state.detail} />

  return <WaitingDrawer {...props} state={state} onRetry={retry} />
}

/** The drawer while the workflow and the choices are being fetched, or when they could not be. */
function WaitingDrawer({ state, onRetry, automationId, onClose }: AutomationBuilderProps & { state: Exclude<LoadState, { phase: 'ready' }>; onRetry: () => void }) {
  return (
    <RecordDrawer
      open
      onClose={onClose}
      title={automationId === null ? 'New workflow' : 'Edit workflow'}
      width="xl"
      footer={(requestClose) => (
        <div className="flex w-full justify-end">
          <Button type="button" variant="outline" onClick={requestClose} className="min-h-10 flex-1 sm:min-h-8 sm:flex-none">Cancel</Button>
        </div>
      )}
    >
      {state.phase === 'loading' && <LoadingBody />}
      {state.phase === 'failed' && (
        <ErrorState
          className="py-8"
          title={state.notFound ? 'This workflow is not available to you' : 'This could not be loaded'}
          description={state.notFound ? 'It may have been removed, or you may not be allowed to see it.' : state.message}
          action={state.notFound ? undefined : <Button type="button" onClick={onRetry} className="min-h-10 sm:min-h-8">Try again</Button>}
        />
      )}
    </RecordDrawer>
  )
}

// ─── the builder itself ────────────────────────────────────────────────────────────────────────────────────────────────────────────

function LoadedBuilder({ registry, detail, template, defaults, allowedScopes, onClose, onSaved, previewDelayMs, previewTimers }: AutomationBuilderProps & { registry: AutomationRegistry; detail: AutomationDetail | null }) {
  const editing = detail !== null
  const { confirm, confirmDialog } = useConfirm()
  const [ctx] = useState<DraftContext>(() => ({ registry, today: todayIn(registry.timezone), defaults, allowedScopes }))
  const templates = useMemo(() => usableTemplates(registry, allowedScopes, defaults?.scope_type), [registry, allowedScopes, defaults?.scope_type])

  const [phase, setPhase] = useState<'choose' | 'form'>(() => (editing || template || templates.length === 0 ? 'form' : 'choose'))
  const [initial] = useState<BuilderDraft>(() => (detail ? draftFromDetail(detail, ctx) : template ? draftFromTemplate(template, ctx) : blankDraft(ctx)))
  const [draft, setDraft] = useState<BuilderDraft>(initial)
  const [savedSnapshot, setSavedSnapshot] = useState(() => snapshotOf(initial))
  /** The number of the workflow once it exists: it is `automationId` for one being edited, or the one this builder has made. A second save changes it instead of making another. */
  const [savedId, setSavedId] = useState<number | null>(detail?.id ?? null)
  const [didSave, setDidSave] = useState(false)
  const [busy, setBusy] = useState<SaveMode | null>(null)
  const [attempted, setAttempted] = useState(false)
  const [saveErrors, setSaveErrors] = useState<Record<string, string>>({})
  const [general, setGeneral] = useState<string[]>([])
  const [notice, setNotice] = useState<string | null>(null)
  const [optionsOpen, setOptionsOpen] = useState(false)
  const [sampleUserId, setSampleUserId] = useState<number | null>(null)
  const [focusAsk, setFocusAsk] = useState<{ token: number; key: string | null }>({ token: 0, key: null })
  const lookups = useLookups()

  const status = detail ? detail.status : savedId !== null ? 'draft' : 'new'
  const live = status === 'active' || status === 'paused'
  const readOnly = editing && !detail.can.edit
  const dirty = phase === 'form' && isDirty(savedSnapshot, draft)
  /** The workflow exists (it was stored before, or this builder has made it): who it is for can no longer change, because the server ignores the scope on a change. */
  const scopeMade = savedId !== null
  const scopeLocked = scopeMade || defaults?.scope_type !== undefined

  // ─── what the server says about the form ──────────────────────────────────────────────────────────────────────────────────────

  const sampleId = draft.trigger.kind === 'event' ? sampleUserId : null
  // A person who may only look is not asked to try anything: the server would answer her with a refusal. What she reads is what the server sent with the workflow.
  const input = useMemo(() => (phase === 'form' && !readOnly ? previewInputOf(draft, registry, sampleId) : null), [phase, readOnly, draft, registry, sampleId])
  const blocked = scopeNeedsRef(draft.scopeType) && (draft.scopeRef === null || draft.scopeRef <= 0)
    ? (editing ? 'The department or role of this workflow is not known here, so it cannot be tried.' : `Choose the ${draft.scopeType === 'role' ? 'role' : 'department'} first, then this shows what the workflow does.`)
    : null
  const preview = usePreview(input, blocked, previewDelayMs, previewTimers)
  const lookingOnly = useMemo<PreviewView | null>(() => (readOnly && detail
    ? { data: { problems: {}, sentence: detail.sentence, next_runs: detail.next_runs, steps: [], modules: detail.modules }, stale: false, first: false, failure: null, blocked: null }
    : null), [readOnly, detail])
  const previewView = lookingOnly ?? preview.view

  // The department or role is needed to MAKE a workflow; a stored one is changed without it.
  const local = useMemo(() => localProblems(draft, { creating: savedId === null, registry }), [draft, savedId, registry])
  const seeded = useMemo(() => (detail && detail.is_draft ? detail.problems : {}), [detail])
  const fromServer = !readOnly && preview.view.data ? preview.view.data.problems : seeded
  const problems = useMemo(() => mergeProblems(saveErrors, local, fromServer), [saveErrors, local, fromServer])

  /** The sentence for a field. Before a save has been tried, what is missing is quiet; after, it is an error. The name is not nagged about before then. */
  const problemOf = useCallback((key: string): ProblemView | null => {
    const message = problems[key]
    if (!message) return null
    if (key === keys.name && !attempted && saveErrors[key] === undefined) return null

    return { message, tone: attempted ? 'error' : 'todo' }
  }, [problems, attempted, saveErrors])

  const update = useCallback((change: (d: BuilderDraft) => BuilderDraft) => {
    setDraft(change)
    // Whatever was refused was about the form as it was: it is read again from the server as soon as the change is made.
    setSaveErrors((errors) => (Object.keys(errors).length === 0 ? errors : {}))
    setGeneral((sentences) => (sentences.length === 0 ? sentences : []))
    setNotice(null)
  }, [])

  const { moveSteps } = preview
  const stepsMoved = useCallback((map: (index: number) => number | null) => {
    setSaveErrors((errors) => remapStepKeys(errors, map))
    moveSteps(map)
  }, [moveSteps])

  // ─── sending the keyboard to a problem ────────────────────────────────────────────────────────────────────────────────────────

  const latest = useRef({ problems, draft })
  useEffect(() => {
    latest.current = { problems, draft }
  })

  const focusProblem = useCallback((key: string | null) => setFocusAsk((ask) => ({ token: ask.token + 1, key })), [])

  useEffect(() => {
    if (focusAsk.token === 0) return
    const { problems: current, draft: d } = latest.current
    const key = focusAsk.key ?? sortKeys(Object.keys(current), paramRankOf(d, registry))[0]
    if (!key) return
    const where = locate(key)
    const find = (wanted: readonly string[]) => wanted.map((id) => document.getElementById(id)).find((el): el is HTMLElement => el !== null) ?? null
    const go = (el: HTMLElement | null) => {
      el?.focus()
      el?.scrollIntoView({ block: 'center' })
    }
    // A setting's own box comes first. When it is not on the page, the keyboard lands on the heading of More options (the last of its targets), which is always there: either the
    // options are folded (open them, then go) or the box is one that is not drawn for how this workflow starts (the options are open already, so go to the heading).
    const first = find(where.section === 'options' ? where.targets.filter((id) => id !== ids.optionsToggle) : where.targets)
    if (first === null && where.section === 'options' && document.getElementById('wfb-options-body') === null) {
      setOptionsOpen(true)
      requestAnimationFrame(() => go(find(where.targets)))

      return
    }
    go(first ?? find(where.targets))
  }, [focusAsk, registry])

  // ─── leaving ──────────────────────────────────────────────────────────────────────────────────────────────────────────────────

  // Closing the tab or reloading the page asks too.
  useEffect(() => {
    if (!dirty) return
    // Browsers ask for the confirmation in one of two ways: cancelling the event, or giving it a `returnValue` (Safari and older ones read only that).
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault()
      ;(event as { returnValue: unknown }).returnValue = ''
    }
    window.addEventListener('beforeunload', warn)

    return () => window.removeEventListener('beforeunload', warn)
  }, [dirty])

  const requestClose = useCallback(async () => {
    if (dirty && !(await confirm({ title: 'Leave without saving?', description: 'What you changed in this workflow has not been saved and will be lost.', confirmLabel: 'Leave without saving' }))) return
    // Something was saved while this was open (a draft made, then more changes asked about): the screen behind has a workflow to show that it did not have.
    if (didSave && savedId !== null) onSaved({ id: savedId, activated: false })
    else onClose()
  }, [dirty, didSave, savedId, confirm, onSaved, onClose])

  // ─── starting ─────────────────────────────────────────────────────────────────────────────────────────────────────────────────

  const start = (next: BuilderDraft) => {
    setDraft(next)
    setSavedSnapshot(snapshotOf(next))
    setPhase('form')
    // The pressed button is gone: the keyboard goes to the name when it still has to be typed, and to the top of the form when a ready-made one filled it in.
    requestAnimationFrame(() => document.getElementById(next.name === '' ? ids.name : ids.form)?.focus())
  }

  // ─── saving ───────────────────────────────────────────────────────────────────────────────────────────────────────────────────

  const save = async (mode: SaveMode) => {
    if (busy !== null || readOnly) return
    setNotice(null)
    setGeneral([])
    setSaveErrors({})

    // What the form can see for itself stops a save before anything is sent: nothing is made that the server would refuse for the same reason. A draft is stopped only by what
    // the server refuses in a draft (the name, the description, the department or role to make one): the rest it keeps, and says what is left.
    const stopping = blockingProblems(local, mode)
    if (Object.keys(stopping).length > 0) {
      setAttempted(true)
      focusProblem(sortKeys(Object.keys(stopping), paramRankOf(draft, registry))[0] ?? null)

      return
    }

    setBusy(mode)
    let id = savedId
    try {
      // "Switch on" is only tried once the form is known to be complete: otherwise a draft would be made and then refused, and the person left with something she did not ask for.
      if (mode === 'on') {
        const answer = await preview.flush()
        if (answer && Object.keys(answer.problems).length > 0) {
          setAttempted(true)
          focusProblem(null)

          return
        }
      }

      let leftOver: Record<string, string> = {}
      if (id === null) {
        const made = await createAutomation(draftToCreate(draft, registry))
        id = made.id
        leftOver = made.problems
        setSavedId(made.id)
      } else {
        leftOver = (await updateAutomation(id, draftToUpdate(draft, registry))).problems
      }
      setSavedSnapshot(snapshotOf(draft))
      setDidSave(true)
      setAttempted(false)

      if (mode === 'changes') {
        onSaved({ id, activated: status === 'active' })

        return
      }

      // What is left to do is what the server found and what only the form can see (an end that was chosen and left empty is "no end" to the server), each counted once.
      const left = Object.keys(mergeProblems(leftOver, local)).length
      if (left > 0) {
        // A draft with things missing is still saved. Say what is left, and stay: she is probably not finished.
        if (mode === 'on') {
          setAttempted(true)
          setSaveErrors(leftOver)
          setNotice('Saved as a draft, but it cannot be switched on yet.')
          focusProblem(null)
        } else {
          setNotice(`Saved as a draft. ${left === 1 ? '1 thing is' : `${left} things are`} still to do before it can be switched on.`)
        }

        return
      }

      if (mode === 'on') await activateAutomation(id)
      onSaved({ id, activated: mode === 'on' })
    } catch (error) {
      setAttempted(true)
      const fields = fieldErrorsOf(error)
      if (Object.keys(fields).length > 0) {
        setSaveErrors(fields)
        if (mode === 'on' && id !== null) setNotice('Saved as a draft, but it could not be switched on yet.')
        focusProblem(null)
      } else {
        setGeneral([saveSentence(error)])
        if (mode === 'on' && id !== null) setNotice('Saved as a draft, but it could not be switched on yet.')
      }
    } finally {
      setBusy(null)
    }
  }

  // ─── what is drawn ────────────────────────────────────────────────────────────────────────────────────────────────────────────

  const problemKeys = sortKeys(Object.keys(problems), paramRankOf(draft, registry))
  const top = (
    <>
      {readOnly && <p className={cn(NOTICE_BOX, 'border-border bg-muted text-foreground')}>You can look at this workflow, but you are not allowed to change it.</p>}
      {notice && <p role="status" className={cn(NOTICE_BOX, NOTICE_TONE.success)}>{notice}</p>}
      {general.length > 0 && (
        <div role="alert" className={cn(NOTICE_BOX, NOTICE_TONE.error)}>
          {general.map((sentence) => <p key={sentence} className="break-words">{sentence}</p>)}
        </div>
      )}
      {attempted && problemKeys.length > 0 && (
        <div className={cn(NOTICE_BOX, NOTICE_TONE.error)} aria-live="polite">
          <p className="font-medium">{thingsToFix(problemKeys.length)}</p>
          <ul className="mt-2 space-y-1">
            {problemKeys.map((key) => (
              <li key={key}>
                <button type="button" onClick={() => focusProblem(key)} className="min-h-10 text-left underline underline-offset-4 focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/50 sm:min-h-6">
                  {problems[key]}
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </>
  )

  const form: FormState = {
    registry,
    draft,
    update,
    problemOf,
    problems,
    focusProblem,
    stepsMoved,
    preview: previewView,
    retryPreview: preview.retry,
    lookups,
    readOnly,
    editing,
    scopeLabel: detail?.scope_label ?? '',
    scopeMade,
    scopeLocked,
    allowedScopes,
    defaults,
    sampleUserId,
    setSampleUserId,
  }

  const liveNote = status === 'active'
    ? 'This workflow is on. A new version starts with the next run; runs already going finish the old way.'
    : status === 'paused'
      ? 'This workflow is paused and stays paused. A new version starts with the next run; runs already going finish the old way.'
      : null

  const saving = (mode: SaveMode, label: string) => (busy === mode ? <><Loader2 className="size-4 animate-spin motion-reduce:animate-none" aria-hidden="true" />Saving…</> : label)
  const BUTTON = 'min-h-10 flex-1 sm:min-h-8 sm:flex-none'

  return (
    <>
      <RecordDrawer
        open
        onClose={() => void requestClose()}
        title={editing ? 'Edit workflow' : 'New workflow'}
        description={phase === 'choose' ? 'Start from a ready-made workflow, or from scratch.' : readOnly ? undefined : live ? 'Change what should happen, or when.' : 'Say what should happen, and when. Nothing starts until you switch it on.'}
        busy={busy !== null}
        width="xl"
        footer={(close) => (
          <div className="flex w-full flex-col gap-2">
            {phase === 'form' && liveNote && !readOnly && <p className="text-xs text-muted-foreground">{liveNote}</p>}
            <div className="flex w-full flex-wrap items-center justify-end gap-2">
              <Button type="button" variant="outline" onClick={close} disabled={busy !== null} className={BUTTON}>{!dirty && didSave ? 'Close' : 'Cancel'}</Button>
              {phase === 'form' && !readOnly && live && (
                <Button type="button" onClick={() => void save('changes')} disabled={busy !== null} className={BUTTON}>{saving('changes', 'Save changes')}</Button>
              )}
              {phase === 'form' && !readOnly && !live && (
                <>
                  <Button type="button" variant="outline" onClick={() => void save('draft')} disabled={busy !== null} className={BUTTON}>{saving('draft', 'Save as draft')}</Button>
                  <Button type="button" onClick={() => void save('on')} disabled={busy !== null} className={BUTTON}>{saving('on', 'Save and switch on')}</Button>
                </>
              )}
            </div>
          </div>
        )}
      >
        {phase === 'choose' ? (
          <StartingChoices templates={templates} onTemplate={(t) => start(draftFromTemplate(t, ctx))} onScratch={() => start(blankDraft(ctx))} />
        ) : (
          <FormProvider value={form}>
            <BuilderForm top={top} optionsOpen={optionsOpen} onToggleOptions={() => setOptionsOpen((open) => !open)} />
          </FormProvider>
        )}
      </RecordDrawer>
      {confirmDialog}
    </>
  )
}
