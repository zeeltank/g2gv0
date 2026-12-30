'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { ApiError } from '@/services/core'
import { socialService, type SocialPost } from '@/services/social'
import { mustHaveSecondApprover, openingNote, primaryAction } from '@/lib/social/composer-actions'
import { evaluateChecks } from '@/lib/social/composer-checks'
import { isFarEnough, toInstant } from '@/lib/social/composer-dates'
import { classifyFile } from '@/lib/social/composer-media'
import { describeRefusal, summariseResult, type ComposerError, type ResultSummary } from '@/lib/social/composer-result'
import {
  buildInput, changesOf, initialForm, mediaFacts, platformsOf, sentenceList, snapshot, toggleAccount, type Baseline, type ComposerForm, type SendMode,
} from '@/lib/social/composer-state'
import { browserStorage, readRemembered, rememberKey, writeRemembered } from '@/lib/social/composer-storage'
import { PLATFORM_NAME, capabilitiesFor, counterReadings, isValidLink, phpTrim, characterCount, titleRule } from '@/lib/social/content-rules'
import type { SocialComposerProps } from './social-composer'
import { mediaProbe } from './social-media-probe'

export interface Busy {
  step: 'saving' | 'sending' | 'deleting'
  /** Which button the person pressed, so only that one says it is working. */
  origin: 'draft' | 'send' | 'delete'
  /** How much of a file is sent (0 to 1); null when no file is going. */
  fraction: number | null
}

const LOCKED_STATUSES = ['publishing', 'published', 'needs_check', 'removed']

/**
 * Everything the composer does that is not drawing: the form, what it is allowed to do now, the calls to the server and their order. One place, so the screen reads as a layout.
 * The order of a save then a send is the server's: a post is saved (`create` or `update`), then sent in one step (`release`) or submitted. A refusal in the second step leaves the
 * saved post where it is and says so.
 */
export function useComposerController(props: SocialComposerProps & { onCreated?: (id: number) => void }) {
  const { post, accounts, viewer, limits, context, initialPlannedFor, initialConnectorIds, onSaved, onClose, onCreated } = props

  const [start] = useState(() => {
    const now = new Date()
    const key = rememberKey(context)
    return { ...initialForm({ post, accounts, viewer, now, initialPlannedFor, initialConnectorIds, remembered: post ? [] : readRemembered(browserStorage(), key) }), now }
  })
  const [typed, setForm] = useState<ComposerForm>(start.form)
  const [baseline, setBaseline] = useState<Baseline>(start.baseline)
  const [current, setCurrent] = useState<SocialPost | null>(post)
  const [now, setNow] = useState(start.now)
  const [busy, setBusy] = useState<Busy | null>(null)
  const [error, setError] = useState<ComposerError | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [mediaError, setMediaError] = useState<string | null>(null)
  const [savedAt, setSavedAt] = useState<Date | null>(null)
  const [outcome, setOutcome] = useState<ResultSummary | null>(null)
  const [dialog, setDialog] = useState<'leave' | 'delete' | 'publish' | null>(null)
  const [removedAccounts, setRemovedAccounts] = useState(start.removedAccounts)

  const aborter = useRef<AbortController | null>(null)
  const cancelled = useRef(false)
  const urls = useRef(new Set<string>())

  // the clock the checks read: a time that is close can become too close while the form is open
  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 30_000)
    return () => clearInterval(timer)
  }, [])

  // the browser's own copies of picked files are given back when the composer goes
  useEffect(() => {
    const held = urls.current
    return () => held.forEach((url) => URL.revokeObjectURL(url))
  }, [])

  const status = current?.status ?? null
  const locked = Boolean(current?.locked) || (status !== null && LOCKED_STATUSES.includes(status))
  const createdBy = current?.created_by ?? null
  // An administrator who may not approve what they wrote can only submit it, like a writer: the "send now / schedule" choice is not theirs, so the form is read as "a suggested date".
  const needsOtherApprover = mustHaveSecondApprover({ viewer, createdBy, status, contentChanged: changesOf(typed, viewer, baseline).content })
  const form = useMemo<ComposerForm>(() => (needsOtherApprover && typed.mode !== 'schedule' ? { ...typed, mode: 'schedule' } : typed), [typed, needsOtherApprover])
  const decides = viewer.canDecide && !needsOtherApprover
  const changes = useMemo(() => changesOf(form, viewer, baseline), [form, viewer, baseline])
  const action = useMemo(() => primaryAction({ viewer, status, createdBy, mode: form.mode, contentChanged: changes.content, changed: changes.any }), [viewer, status, createdBy, form.mode, changes.content, changes.any])
  const checks = useMemo(() => evaluateChecks({ form, accounts, viewer, now, needsOtherApprover, maxChars: limits.max_chars }), [form, accounts, viewer, now, needsOtherApprover, limits.max_chars])

  const chosen = useMemo(() => accounts.filter((account) => form.connectorIds.includes(account.id)), [accounts, form.connectorIds])
  const platforms = useMemo(() => platformsOf(form.connectorIds, accounts), [form.connectorIds, accounts])
  // what the chosen networks ask of a video besides the words: a title (and how long it may be) and the "made for kids" answer. Read from their capabilities, not from a network's name.
  const videoFields = useMemo(() => titleRule(platforms, (platform) => capabilitiesFor(platform, accounts)), [platforms, accounts])
  const asksKids = platforms.some((platform) => capabilitiesFor(platform, accounts).made_for_kids === true)
  const media = mediaFacts(form)
  const readings = useMemo(
    () => counterReadings({ message: form.message, linkUrl: form.linkUrl, platforms, hasMedia: media.kind !== null, capabilities: (platform) => capabilitiesFor(platform, accounts) }),
    [form.message, form.linkUrl, platforms, media.kind, accounts],
  )
  const frozen = locked || busy !== null
  const dirty = changes.any && !locked
  const isNew = current === null
  const canSaveDraft = !frozen && !outcome && (isNew || changes.any) && checks.saveBlockers.length === 0 && form.message.trim() !== ''
  const canSend = !frozen && !outcome && action.kind !== 'none' && !action.idle && checks.ready
  const linkError = isValidLink(form.linkUrl) ? null : 'Enter a full web address, like https://example.com/page.'
  const plainCount = characterCount(phpTrim(form.message))
  const preview = form.picked
    ? { kind: form.picked.kind, url: form.picked.previewUrl, durationMs: form.picked.durationMs }
    : form.saved ? { kind: form.saved.media.kind, url: form.saved.localUrl ?? form.saved.media.url, durationMs: form.saved.media.duration_ms } : null
  const upload = busy?.step === 'saving' && busy.fraction !== null ? { fraction: busy.fraction } : null
  const opening = status ? openingNote(status, decides) : null

  // the browser's own "leave this page?" question, only while there is something to lose
  useEffect(() => {
    if (!dirty) return
    const guard = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = '' }
    window.addEventListener('beforeunload', guard)
    return () => window.removeEventListener('beforeunload', guard)
  }, [dirty])

  // ── editing ────────────────────────────────────────────────────────────────

  const change = useCallback((patch: Partial<ComposerForm>) => { setForm((before) => ({ ...before, ...patch })); setError(null); setNotice(null) }, [])
  const setMessage = useCallback((message: string) => change({ message }), [change])
  const setLink = useCallback((linkUrl: string) => change({ linkUrl }), [change])
  const setMode = useCallback((mode: SendMode) => change({ mode }), [change])
  const setWhen = useCallback((whenLocal: string) => change({ whenLocal }), [change])
  const setTitle = useCallback((title: string) => change({ title }), [change])
  const setMadeForKids = useCallback((madeForKids: boolean) => change({ madeForKids }), [change])
  const toggle = useCallback((id: number) => {
    setRemovedAccounts([])
    setForm((before) => ({ ...before, connectorIds: toggleAccount(before.connectorIds, id, accounts, limits.max_accounts, new Date()) }))
    setError(null)
    setNotice(null)
  }, [accounts, limits.max_accounts])

  const pickFile = useCallback((file: File) => {
    const verdict = classifyFile(file, limits)
    if (!verdict.ok) { setMediaError(verdict.message); return }
    // every chosen network takes a video and no picture (YouTube alone): a photo is refused at once, with the reason
    if (verdict.kind === 'image' && platforms.length > 0 && platforms.every((platform) => { const caps = capabilitiesFor(platform, accounts); return caps.video && !caps.image })) {
      setMediaError(`${sentenceList(Array.from(new Set(platforms)).map((platform) => PLATFORM_NAME[platform]))} needs a video (MP4), not a photo. Choose an MP4 file.`)
      return
    }
    setMediaError(null)
    setError(null)
    setNotice(null)
    const url = URL.createObjectURL(file)
    urls.current.add(url)
    if (form.picked) { URL.revokeObjectURL(form.picked.previewUrl); urls.current.delete(form.picked.previewUrl) }
    setForm((before) => ({ ...before, picked: { file, kind: verdict.kind, mime: verdict.mime, previewUrl: url, width: null, height: null, durationMs: null, reading: verdict.kind === 'video' ? 'reading' : 'ready' } }))
    void mediaProbe.read(verdict.kind, url).then((result) => {
      if (verdict.kind === 'image' && !result.ok) {
        // an image the browser cannot open cannot be previewed or judged: say so and take it off
        setMediaError('This photo could not be opened. Choose another file.')
        setForm((before) => (before.picked?.previewUrl === url ? { ...before, picked: null } : before))
        return
      }
      setForm((before) => (before.picked?.previewUrl === url
        ? { ...before, picked: { ...before.picked, width: result.width, height: result.height, durationMs: result.durationMs, reading: result.ok ? 'ready' : 'unreadable' } }
        : before))
    })
  }, [form.picked, limits, platforms, accounts])

  const removeFile = useCallback(() => {
    if (form.picked) { URL.revokeObjectURL(form.picked.previewUrl); urls.current.delete(form.picked.previewUrl) }
    setMediaError(null)
    change({ picked: null, saved: null })
  }, [form.picked, change])

  // ── calls ──────────────────────────────────────────────────────────────────

  const refreshCurrent = useCallback(async () => {
    if (!current) return
    try {
      const fresh = (await socialService.post(context, current.id)).data
      setCurrent(fresh)
    } catch {
      // the first error is the one worth showing
    }
  }, [context, current])

  const fail = (reason: unknown, fallback: string, savedFirst: boolean, withFile: boolean) => {
    if (reason instanceof ApiError && reason.status === 0 && cancelled.current) {
      setNotice('Upload cancelled. Nothing was saved.')
      return
    }
    setError(describeRefusal(reason, fallback, { savedFirst, withFile }))
    if (current) void refreshCurrent()
  }

  /** Saves the form as it is (create or update). Returns what the server now holds, or null after showing why not. */
  const saveNow = async (origin: Busy['origin']): Promise<{ saved: SocialPost; next: ComposerForm } | null> => {
    const input = buildInput(form, viewer, Boolean(current?.media), videoFields !== null)
    const withFile = Boolean(input.image || input.video)
    const controller = new AbortController()
    aborter.current = controller
    cancelled.current = false
    setBusy({ step: 'saving', origin, fraction: withFile ? 0 : null })
    try {
      const onProgress = withFile ? (fraction: number) => setBusy({ step: 'saving', origin, fraction }) : undefined
      const response = current
        ? await socialService.update(context, current.id, input, onProgress, controller.signal)
        : await socialService.create(context, input, onProgress, controller.signal)
      const saved = response.data
      const next: ComposerForm = {
        ...form,
        picked: null,
        saved: saved.media ? { media: saved.media, localUrl: form.picked?.previewUrl ?? (form.saved && form.saved.media.url === saved.media.url ? form.saved.localUrl : undefined) } : null,
      }
      setCurrent(saved)
      setForm(next)
      setBaseline(snapshot(next, viewer))
      setRemovedAccounts([])
      setSavedAt(new Date())
      if (!current) {
        writeRemembered(browserStorage(), rememberKey(context), next.connectorIds)
        onCreated?.(saved.id)
      }
      onSaved(saved)
      return { saved, next }
    } catch (reason) {
      fail(reason, 'The post could not be saved.', false, withFile)
      return null
    } finally {
      aborter.current = null
    }
  }

  const saveDraft = async () => {
    if (!canSaveDraft) return
    setError(null)
    setNotice(null)
    const before = status
    const result = await saveNow('draft')
    setBusy(null)
    if (result && before && ['scheduled', 'approved', 'pending_approval'].includes(before) && result.saved.status === 'draft') {
      setNotice('Saved. It is a draft again, so it needs approval before it goes out.')
    }
  }

  /** The big button: save when something changed, then send in one step (an administrator) or submit (everyone else). */
  const send = async () => {
    if (!canSend) return
    setDialog(null)
    setError(null)
    setNotice(null)
    const kind = action.kind
    const sends = kind === 'publish_now' || kind === 'schedule' || kind === 'update_schedule'
    const when = form.mode === 'now' ? 'now' : toInstant(form.whenLocal)
    if (sends && when === null) { setError({ message: 'Choose a date and a time first.', target: null }); return }
    if (sends && when !== 'now' && !isFarEnough(form.whenLocal, new Date())) { setError({ message: 'That time is too close or has passed. Choose a later time.', target: null }); return }

    let working: { saved: SocialPost | null; next: ComposerForm } = { saved: current, next: form }
    const needsSave = current === null || (sends ? changes.content : changes.any)
    let savedFirst = false
    if (needsSave) {
      const result = await saveNow('send')
      if (!result) { setBusy(null); return }
      working = result
      savedFirst = true
    }
    const id = working.saved?.id
    if (id === undefined) { setBusy(null); return }
    setBusy({ step: 'sending', origin: 'send', fraction: null })
    try {
      if (sends && when !== 'now' && !isFarEnough(form.whenLocal, new Date())) throw new Error('That time passed while the post was being saved. Choose a later time.')
      // A post that is WAITING for approval is approved and sent in one step: the server needs the approver's hash of what they read, which is the hash of the post as it is now. A draft that
      // was just saved has no approval to match.
      const approverHash = working.saved?.status === 'pending_approval' ? working.saved.content_hash : null
      const response = sends ? await socialService.release(context, id, when as string, approverHash) : await socialService.act(context, id, 'submit')
      setCurrent(response.data)
      setBaseline(snapshot(working.next, viewer))
      onSaved(response.data)
      setOutcome(summariseResult(response.data, kind))
    } catch (reason) {
      fail(reason, 'The post could not be sent.', savedFirst, false)
    } finally {
      setBusy(null)
    }
  }

  const cancelUpload = () => {
    cancelled.current = true
    aborter.current?.abort()
  }

  const remove = async () => {
    if (!current) return
    setDialog(null)
    setBusy({ step: 'deleting', origin: 'delete', fraction: null })
    try {
      await socialService.remove(context, current.id)
      onSaved(null)
      onClose()
    } catch (reason) {
      fail(reason, 'The post could not be deleted.', false, false)
    } finally {
      setBusy(null)
    }
  }

  const leave = () => { if (dirty && !outcome) setDialog('leave'); else onClose() }

  const writeAnother = () => {
    const fresh = initialForm({ post: null, accounts, viewer, now: new Date(), initialConnectorIds: form.connectorIds })
    setCurrent(null)
    setForm(fresh.form)
    setBaseline(fresh.baseline)
    setOutcome(null)
    setSavedAt(null)
    setError(null)
    setNotice(null)
    setMediaError(null)
    setRemovedAccounts([])
  }

  return {
    // state
    form, current, now, busy, error, notice, mediaError, savedAt, outcome, dialog, removedAccounts,
    // derived
    status, locked, changes, dirty, isNew, action, checks, chosen, readings, frozen, canSaveDraft, canSend, linkError, plainCount, preview, upload, opening, needsOtherApprover, decides, videoFields, asksKids,
    // actions
    setMessage, setLink, setMode, setWhen, setTitle, setMadeForKids, toggle, pickFile, removeFile, cancelUpload, saveDraft, send, remove, leave, writeAnother, setDialog, setError,
  }
}

export type ComposerController = ReturnType<typeof useComposerController>
