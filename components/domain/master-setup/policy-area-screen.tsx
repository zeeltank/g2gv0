'use client'

/**
 * Master setup: the screen of a versioned area (a rule that can differ by group, that has a history, and that starts on a day).
 *
 * Four regions and no more: the header (the area, whether it is in use, who it applies to), the rules, "What this does", and the bar that saves. What a rule IS (leave days, a
 * rating scale) is the area's `PolicyKind`; everything else is here, once, so a second area is a new kind and not a new screen.
 *
 * ── HOW A CHANGE TRAVELS ────────────────────────────────────────────────────
 *
 * What the form holds is a draft of ONE group's rule (`target`): everyone, a department, a category, one person, or an exception that has been added and not yet saved (it starts
 * as a copy of the rule for everyone). Every change of the draft is previewed by the server, nothing is written until Save, and Save writes a NEW change that starts on the day
 * chosen in the bar (never earlier than today). A refused save puts the server's sentence next to the field it is about, lists them in a summary above the form and moves focus to
 * the first one. A saved change is shown at once from what was just sent, so the form never flips back to the old rules while the screen reads them again.
 *
 * Every control on this screen calls a function of the client (`services/platform/master-setup.ts`); the client is handed in, so a test hands in a fake.
 */

import { useEffect, useMemo, useRef, useState } from 'react'
import { ArrowLeft } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { useConfirm } from '@/components/shared/scaffolds/use-confirm'
import {
  useAreaDetail,
  useImpact,
  useIsPhone,
  useLivePreview,
  usePolicyPreview,
  type MasterSetupClient,
} from '@/hooks/use-master-setup'
import { formatDay, isTodayOrLater, nextCycleStart } from '@/lib/master-setup/dates'
import { allSentences, failureOf, pathsOf, type Failure } from '@/lib/master-setup/failure'
import { basePayload, hasAnyRule, inForcePayload, isOrganisation, levelFor, organisationLevel, organisationScope, sameScope, scopeKey } from '@/lib/master-setup/levels'
import { chipKindOfDetail } from '@/lib/master-setup/status'
import type { AreaDetail, HistoryEntry, PersonHit, PolicyLevel } from '@/types/master-setup'
import { COPY } from './copy'
import { AppliesToChip, AppliesToDrawer, type EditTarget } from './applies-to'
import { HistoryDrawer } from './history-drawer'
import { LiveLine, StatusChip, TurnOnDrawer } from './live-state'
import { Notice, SignInAgain } from './notice'
import { PreviewPanel } from './preview-panel'
import type { PolicyKind } from './policy-kind'
import { SaveBar, WhenControl, whenDay, type When } from './save-bar'

export interface PolicyAreaScreenProps<P> {
  client: MasterSetupClient
  areaKey: string
  kind: PolicyKind<P>
  /** On the central page: the way back to the list. Left out when the screen is a tab of another page. */
  onBack?: () => void
  /** Called whenever the screen starts or stops holding changes that are not saved, for a host that guards its own tabs. */
  onDirtyChange?: (dirty: boolean) => void
  /** How long after the last change the server is asked what it does. 400 ms on screen. */
  previewDelayMs?: number
}

interface NoticeState {
  tone: 'success' | 'error' | 'info'
  text: string
  signedOut?: boolean
}

/** The screen of one area: it reads the area, and draws a problem or the editor. */
export function PolicyAreaScreen<P>(props: PolicyAreaScreenProps<P>) {
  const detail = useAreaDetail(props.client, props.areaKey)

  if (detail.value) return <PolicyEditor {...props} detail={detail.value} reload={detail.reload} refreshing={detail.phase === 'loading'} />

  if (detail.phase === 'error' && detail.failure) {
    const failure = detail.failure

    return (
      <div className="space-y-3">
        {props.onBack && <BackButton onBack={props.onBack} />}
        <Notice tone="error">
          <span className="min-w-0 break-words">{COPY.failure[failure.kind === 'invalid' ? 'other' : failure.kind]}</span>
          {failure.kind === 'signed_out' ? <SignInAgain /> : failure.kind !== 'forbidden' && (
            <Button type="button" variant="outline" size="sm" className="h-10 sm:h-8" onClick={detail.reload}>{COPY.retry}</Button>
          )}
        </Notice>
      </div>
    )
  }

  return (
    <div role="status" aria-label={COPY.loadingArea} className="space-y-3">
      <Skeleton className="h-8 w-64 motion-reduce:animate-none" />
      <Skeleton className="h-64 motion-reduce:animate-none" />
    </div>
  )
}

function BackButton({ onBack }: { onBack: () => void }) {
  return (
    <button
      type="button"
      onClick={onBack}
      className="-ml-2 inline-flex min-h-10 items-center gap-1.5 rounded-lg px-2 text-sm font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/50 sm:min-h-8"
    >
      <ArrowLeft className="size-4" strokeWidth={1.5} aria-hidden="true" />
      {COPY.backToList}
    </button>
  )
}

function PolicyEditor<P>({ client, kind, detail, reload, refreshing, onBack, onDirtyChange, previewDelayMs = 400 }: PolicyAreaScreenProps<P> & { detail: AreaDetail; reload: () => void; refreshing: boolean }) {
  const key = detail.key
  const today = detail.today
  const canEdit = detail.can_edit
  const phone = useIsPhone()
  const { confirm, confirmDialog } = useConfirm()
  const root = useRef<HTMLDivElement>(null)
  const summary = useRef<HTMLDivElement>(null)

  // ── whose rule the form shows ─────────────────────────────────────────────────────────────────────────────────────
  const orgLevel = organisationLevel(detail.levels)
  const orgScope = organisationScope(detail.levels)
  const [target, setTarget] = useState<EditTarget>(() => ({ scope: orgScope, who: orgLevel?.applies_to ?? COPY.everyone, isNew: false }))
  const [choice, setChoice] = useState<'all' | 'only'>('only')
  const scope = isOrganisation(target.scope) ? orgScope : target.scope
  const targetKey = `${scopeKey(scope)}${target.isNew ? ':new' : ''}`
  const level = target.isNew ? null : levelFor(detail.levels, scope)

  // ── the draft ─────────────────────────────────────────────────────────────────────────────────────────────────────
  const baseRaw = target.isNew ? basePayload(orgLevel) : basePayload(level)
  const serverBase = useMemo(() => kind.read(baseRaw, detail), [kind, baseRaw, detail])
  // What was just saved stands in for the server's rule until the screen has read it again: the form never flips back to the old rules in between.
  const [saved, setSaved] = useState<{ key: string; draft: P; detail: AreaDetail } | null>(null)
  const base = saved && saved.key === targetKey && saved.detail === detail ? saved.draft : serverBase
  const [edits, setEdits] = useState<{ key: string; draft: P } | null>(null)
  const draft = edits && edits.key === targetKey ? edits.draft : base
  const dirty = edits !== null && edits.key === targetKey && !kind.same(base, edits.draft)

  const [saveFailure, setSaveFailure] = useState<Failure | null>(null)
  const [notice, setNotice] = useState<NoticeState | null>(null)
  const [saving, setSaving] = useState(false)
  const [view, setView] = useState<string | null>(null)
  const [person, setPerson] = useState<PersonHit | null>(null)
  const [drawer, setDrawer] = useState<'applies' | 'history' | null>(null)
  const [turnOnOpen, setTurnOnOpen] = useState(false)
  const [previewOpen, setPreviewOpen] = useState(false)
  const [focusRequest, setFocusRequest] = useState<{ path: string | null; n: number } | null>(null)

  const change = (next: P) => {
    setEdits({ key: targetKey, draft: next })
    setSaveFailure(null)
    setNotice(null)
  }

  const activeView = view ?? kind.firstView(draft, detail)
  const focus = kind.focus(draft, activeView, detail)

  useEffect(() => {
    onDirtyChange?.(dirty)
  }, [dirty, onDirtyChange])
  useEffect(() => () => onDirtyChange?.(false), [onDirtyChange])

  // ── what the server says the rule does ────────────────────────────────────────────────────────────────────────────
  const userPart = person ? { user_id: person.id } : {}
  const preview = usePolicyPreview(client, key, focus.hasRule ? { payload: kind.clean(draft), ...userPart } : null, previewDelayMs)
  const nowRaw = inForcePayload(target.isNew ? orgLevel : level)
  const inForce = nowRaw !== null
  const nowPreview = usePolicyPreview(client, key, nowRaw !== null && dirty ? { payload: kind.clean(kind.read(nowRaw, detail)), ...userPart } : null, 0)
  const comparison = inForce ? (dirty ? nowPreview : preview) : null
  const previewInvalid = preview.phase === 'error' && preview.failure?.kind === 'invalid'
  const previewFields = preview.failure?.kind === 'invalid' ? preview.failure.fields : {}
  const errors = { ...previewFields, ...(saveFailure?.kind === 'invalid' ? saveFailure.fields : {}) }

  // ── who it reaches ────────────────────────────────────────────────────────────────────────────────────────────────
  const onOrganisation = isOrganisation(scope)
  const orgImpact = useImpact(client, key, orgScope)
  const groupImpact = useImpact(client, key, onOrganisation ? null : scope)
  const headerImpact = onOrganisation ? orgImpact : groupImpact
  const saveForAll = target.isNew && choice === 'all'
  const saveScope = saveForAll ? orgScope : scope
  const saveImpact = saveForAll || onOrganisation ? orgImpact : groupImpact
  const people = saveImpact.value?.people ?? null
  const who = headerImpact.value?.applies_to ?? target.who

  // ── from when ─────────────────────────────────────────────────────────────────────────────────────────────────────
  const [when, setWhen] = useState<When>(() => ({ mode: inForce ? 'next' : 'today', date: today }))
  const nextDay = nextCycleStart(today, kind.cycleMonth(draft) ?? 0)
  const effective: When = when.mode === 'next' && !nextDay ? { ...when, mode: 'today' } : when
  const day = whenDay(effective, today, nextDay)
  const whenProblem = day !== null && !isTodayOrLater(day, today) ? COPY.dateNotBefore : saveFailure?.fields.effective_from
  const dayText = day ? formatDay(day, today) : ''
  // The phone's header names the day the SAVED rule started; only a draft in progress shows the day of the change.

  // ── turning on ────────────────────────────────────────────────────────────────────────────────────────────────────
  const liveCapable = detail.live !== null
  const isLiveNow = detail.live?.live === true
  const probe = useLivePreview(client, key, liveCapable && !isLiveNow)
  const supportsOn = probe.phase === 'ready' || (probe.phase === 'error' && probe.failure?.kind !== 'not_found')

  const chip = chipKindOfDetail(detail)

  // ── actions ───────────────────────────────────────────────────────────────────────────────────────────────────────
  const discardFirst = async (): Promise<boolean> => {
    if (!dirty) return true

    return confirm({ title: COPY.leaveTitle, description: COPY.leaveBody, confirmLabel: COPY.leaveConfirm })
  }

  const switchTarget = async (next: EditTarget) => {
    if (!(await discardFirst())) return

    setEdits(null)
    setSaveFailure(null)
    setNotice(next.isNew ? { tone: 'info', text: COPY.draftAdded(next.who) } : null)
    setTarget(next)
    setChoice('only')
    setView(null)
    setDrawer(null)
  }

  const goBack = async () => {
    if (await discardFirst()) onBack?.()
  }

  const cancel = () => {
    setEdits(null)
    setSaveFailure(null)
    setNotice(null)
  }

  const save = async () => {
    if (day === null || saving) return

    if (phone) {
      const ok = await confirm({ title: COPY.confirmSaveTitle, description: COPY.confirmSaveBody(people ?? 0, formatDay(day, today), kind.saveNote), confirmLabel: COPY.confirmSave, tone: 'default' })
      if (!ok) return
    }

    setSaving(true)
    setSaveFailure(null)
    setNotice(null)

    try {
      await client.saveChange(key, { scope_type: saveScope.scope_type, scope_id: saveScope.scope_id, state: 'set', payload: kind.clean(draft), effective_from: day })

      setSaved({ key: scopeKey(saveScope), draft, detail })
      setEdits(null)
      setTarget({ scope: saveScope, who: saveForAll ? (orgLevel?.applies_to ?? COPY.everyone) : target.who, isNew: false })
      setChoice('only')
      setWhen({ mode: 'next', date: today })
      setNotice({ tone: 'success', text: COPY.savedLine(saveForAll ? (orgLevel?.applies_to ?? COPY.everyone) : who, formatDay(day, today)) })
      reload()
      // A rule that is saved and not in use does nothing, so turning it on is the next step of saving.
      if (liveCapable && !isLiveNow && supportsOn) setTurnOnOpen(true)
    } catch (cause) {
      const failure = failureOf(cause)
      setSaveFailure(failure)

      if (failure.kind === 'invalid') {
        const first = pathsOf(failure)[0] ?? null
        const part = first ? kind.viewOfPath(first) : null
        if (part) setView(part)
        setFocusRequest((previous) => ({ path: first, n: (previous?.n ?? 0) + 1 }))
      } else {
        setNotice({ tone: 'error', text: COPY.failure[failure.kind], signedOut: failure.kind === 'signed_out' })
      }
    } finally {
      setSaving(false)
    }
  }

  // After a refused save, focus goes to the first field the server named; to the summary when no field can take it.
  useEffect(() => {
    if (!focusRequest) return

    const fields = Array.from(root.current?.querySelectorAll<HTMLElement>('[data-field]') ?? [])
    const path = focusRequest.path
    const match =
      path === null
        ? undefined
        : fields.find((element) => element.getAttribute('data-field') === path) ?? fields.find((element) => (element.getAttribute('data-field') ?? '').startsWith(`${path}.`))

    ;(match ?? summary.current)?.focus()
  }, [focusRequest])

  const endException = async (exception: PolicyLevel) => {
    const ok = await confirm({ title: COPY.endTitle(exception.applies_to), description: COPY.endBody(exception.applies_to), confirmLabel: COPY.endConfirm })
    if (!ok) return

    try {
      await client.saveChange(key, { scope_type: exception.scope_type, scope_id: exception.scope_id, state: 'inherit', effective_from: today })
      if (sameScope(scope, exception)) {
        setEdits(null)
        setTarget({ scope: orgScope, who: orgLevel?.applies_to ?? COPY.everyone, isNew: false })
      }
      setNotice({ tone: 'success', text: COPY.endedLine(exception.applies_to) })
      reload()
    } catch (cause) {
      const failure = failureOf(cause)
      setNotice({ tone: 'error', text: failure.kind === 'invalid' ? (allSentences(failure)[0] ?? COPY.failure.other) : COPY.failure[failure.kind], signedOut: failure.kind === 'signed_out' })
    }
    setDrawer(null)
  }

  const turnOff = async () => {
    const ok = await confirm({ title: COPY.turnOffTitle(detail.title), description: COPY.turnOffBody(detail.title), confirmLabel: COPY.turnOff })
    if (!ok) return

    try {
      await client.turnOff(key)
      setNotice({ tone: 'success', text: COPY.turnedOff(detail.title) })
      reload()
    } catch (cause) {
      const failure = failureOf(cause)
      setNotice({ tone: 'error', text: COPY.failure[failure.kind === 'invalid' ? 'other' : failure.kind], signedOut: failure.kind === 'signed_out' })
    }
  }

  const useAgain = (entry: HistoryEntry) => {
    setEdits({ key: targetKey, draft: kind.read(entry.payload, detail) })
    setSaveFailure(null)
    setNotice({ tone: 'info', text: COPY.restored })
    setDrawer(null)
  }

  const Form = kind.Form
  const unplaced = saveFailure?.kind === 'invalid' ? allSentences(saveFailure) : []
  const whenControl = <WhenControl when={effective} onWhen={setWhen} today={today} nextDay={nextDay} error={whenProblem} disabled={saving} />

  return (
    <div ref={root} className="space-y-4" aria-busy={refreshing || undefined}>
      <header className="space-y-3">
        {onBack && <BackButton onBack={() => void goBack()} />}

        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-3">
          <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-2">
            <h2 className="text-xl font-semibold text-foreground">{detail.title}</h2>
            {liveCapable ? (
              <LiveLine kind={chip} today={today}>
                {canEdit && !isLiveNow && supportsOn && hasAnyRule(detail) && (
                  <Button type="button" variant="outline" size="sm" className="h-10 sm:h-8" onClick={() => setTurnOnOpen(true)}>
                    {COPY.turnOn}
                  </Button>
                )}
                {canEdit && isLiveNow && (
                  <Button type="button" variant="ghost" size="sm" className="h-10 sm:h-8" onClick={() => void turnOff()}>
                    {COPY.turnOff}
                  </Button>
                )}
              </LiveLine>
            ) : (
              <StatusChip kind={chip} today={today} />
            )}
          </div>

          <div className="flex min-w-0 flex-wrap items-center gap-2">
            <AppliesToChip who={who} people={headerImpact.value?.people ?? null} from={dayText} level={target.isNew ? null : level} dirty={dirty} today={today} onOpen={() => setDrawer('applies')} />
            <Button type="button" variant="outline" size="sm" className="hidden h-10 sm:inline-flex sm:h-8" onClick={() => setDrawer('history')}>
              {COPY.history}
            </Button>
          </div>
        </div>

        {detail.purpose && <p className="text-sm text-muted-foreground">{detail.purpose}</p>}
      </header>

      {!canEdit && <Notice tone="info">{COPY.lookNotChange}</Notice>}

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,26rem)]">
        <div className="min-w-0 space-y-4">
          {notice && (
            <Notice tone={notice.tone}>
              <span className="min-w-0 break-words">{notice.text}</span>
              {notice.signedOut && <SignInAgain />}
            </Notice>
          )}

          {unplaced.length > 0 && (
            <div ref={summary} tabIndex={-1} role="alert" className="space-y-1 rounded-lg border border-destructive bg-card px-3 py-2 text-sm text-foreground outline-none focus-visible:ring-3 focus-visible:ring-ring/50">
              <p className="font-medium">{COPY.saveFailedTitle}</p>
              <ul className="list-disc space-y-0.5 pl-5">
                {unplaced.map((sentence) => (
                  <li key={sentence}>{sentence}</li>
                ))}
              </ul>
            </div>
          )}

          {!onOrganisation && <p className="text-sm text-foreground">{COPY.editingNow(target.who)}</p>}

          <Form detail={detail} draft={draft} onChange={change} errors={errors} disabled={!canEdit || saving} view={activeView} onView={setView} />
        </div>

        <PreviewPanel
          client={client}
          areaKey={key}
          focus={focus}
          Result={kind.Preview}
          byPerson={kind.byPerson !== false}
          preview={preview}
          now={comparison}
          inForce={inForce && dirty}
          person={person}
          onPerson={setPerson}
          people={people}
          today={today}
          expanded={previewOpen}
          onExpanded={setPreviewOpen}
        />
      </div>

      {canEdit && (
        <SaveBar
          people={people}
          note={kind.saveNote}
          when={effective}
          onWhen={setWhen}
          today={today}
          nextDay={nextDay}
          whenError={whenProblem}
          choice={target.isNew && inForce ? { who: target.who, everyone: orgImpact.value?.people ?? null, value: choice, onChange: setChoice } : null}
          phone={phone}
          checking={preview.phase === 'loading' && focus.hasRule}
          saving={saving}
          dirty={dirty}
          blocked={previewInvalid || (day !== null && !isTodayOrLater(day, today))}
          onCancel={cancel}
          onSave={() => void save()}
        />
      )}

      <AppliesToDrawer
        open={drawer === 'applies'}
        onClose={() => setDrawer(null)}
        client={client}
        areaKey={key}
        detail={detail}
        editing={target}
        draft={target.isNew ? target : null}
        canEdit={canEdit}
        whenSlot={whenControl}
        onEdit={(next) => void switchTarget(next)}
        onAdd={(next) => void switchTarget(next)}
        onRemoveDraft={() => void switchTarget({ scope: orgScope, who: orgLevel?.applies_to ?? COPY.everyone, isNew: false })}
        onEnd={(exception) => void endException(exception)}
        onHistory={() => setDrawer('history')}
      />

      <HistoryDrawer
        open={drawer === 'history'}
        onClose={() => setDrawer(null)}
        client={client}
        areaKey={key}
        scope={target.isNew ? orgScope : scope}
        today={today}
        focusId={focus.id}
        showYear={kind.Preview === undefined}
        canEdit={canEdit}
        onUseAgain={useAgain}
      />

      <TurnOnDrawer
        open={turnOnOpen}
        onClose={() => setTurnOnOpen(false)}
        client={client}
        areaKey={key}
        areaTitle={detail.title}
        today={today}
        onDone={(message) => {
          setTurnOnOpen(false)
          setNotice({ tone: 'success', text: message })
          reload()
        }}
      />

      {confirmDialog}
    </div>
  )
}
