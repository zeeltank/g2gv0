'use client'

/**
 * The whole screen for writing a post: who it goes to, the words, a photo or video, when, the checks, and a live preview per network. It is an inline editor (the workspace shows it
 * in its main area with this header), never a dialog. Track C2 of the Social Media Publishing round 2; the exported name and the props are the contract with the workspace.
 *
 * The pieces: account picker, text and link, media uploader, schedule picker, checks, previews (one file each), the controller hook (the form and the calls), the actions bar and the
 * result panel. The platform rules are mirrored from the server in `lib/social/content-rules.ts`.
 */
import { useLayoutEffect, useRef, useState } from 'react'
import { Eye, Lock, PenLine, TriangleAlert } from 'lucide-react'
import { ConfirmDialog } from '@/components/ui/confirm-dialog'
import { useReturnFocus } from '@/hooks/use-return-focus'
import { cn } from '@/lib/utils'
import type { LaravelContext } from '@/lib/laravel-context'
import type { CheckTarget } from '@/lib/social/composer-checks'
import { parseLocal } from '@/lib/social/composer-dates'
import { trackOf } from '@/lib/social/composer-result'
import { accountLabel, sentenceList } from '@/lib/social/composer-state'
import { capabilitiesFor } from '@/lib/social/content-rules'
import { scrollMainToTop } from '@/lib/social/scroll-top'
import type { SocialAccount, SocialLimits, SocialPost, SocialViewer } from '@/services/social'
import { SocialAccountPicker } from './social-account-picker'
import { SocialChecks } from './social-checks'
import { ComposerActions, saveStateOf } from './social-composer-actions'
import { useComposerController } from './social-composer-controller'
import { ComposerHeader } from './social-composer-header'
import { ComposerResult } from './social-composer-result'
import { ComposerSection } from './social-composer-section'
import { SocialComposerText } from './social-composer-text'
import { EASE, FOCUS_RING, TONE_BOX, TONE_TEXT } from './social-composer-tones'
import { SocialMediaUploader } from './social-media-uploader'
import { platformLabel } from './social-platform'
import { SocialPreviewPanel } from './social-previews'
import { SocialSchedulePicker } from './social-schedule-picker'
import { SocialYouTubeDetails } from './social-youtube-details'

export interface SocialComposerProps {
  /** null = a new post. Otherwise the post being edited (never a locked one: the workspace does not open the composer for a post that reached an account). */
  post: SocialPost | null
  accounts: SocialAccount[]
  viewer: SocialViewer
  limits: SocialLimits
  context: LaravelContext
  /** For a post started from the calendar: the time that was clicked (a date at 9 am when a month cell was clicked). */
  initialPlannedFor?: Date | null
  /** Accounts to tick in a new post (the account filter the person already chose). */
  initialConnectorIds?: number[]
  /** Called after the server accepted ANY change (save, submit, schedule, publish, delete) with the post as the server now holds it (null after a delete). The workspace refreshes its lists. */
  onSaved: (post: SocialPost | null) => void
  /** Leave the composer and go back to where the person came from. */
  onClose: () => void
}

/**
 * Starts a fresh editor whenever the workspace hands over a different post, and keeps the editor it has when the post it just created comes back as the `post` prop (so saving a draft
 * does not wipe the screen).
 */
export function SocialComposer(props: SocialComposerProps) {
  const propId = props.post?.id ?? null
  const [session, setSession] = useState({ propId, run: 0 })
  const [created, setCreated] = useState<number[]>([])
  if (session.propId !== propId) setSession({ propId, run: propId !== null && created.includes(propId) ? session.run : session.run + 1 })
  return <ComposerBody key={session.run} {...props} onCreated={(id) => setCreated((ids) => [...ids, id])} />
}

const STEPS = [['edit', 'Write', PenLine], ['preview', 'Preview', Eye]] as const

function ComposerBody(props: SocialComposerProps & { onCreated: (id: number) => void }) {
  const { accounts, viewer, limits, onClose } = props
  const c = useComposerController(props)
  const root = useRef<HTMLDivElement>(null)
  const returnFocus = useReturnFocus()
  const [step, setStep] = useState<'edit' | 'preview'>('edit')

  // The shell has ONE scrolling content area (lib/social/scroll-top.ts), shared by the calendar and this screen, so a screen inherits the scroll position of the one before it. The big button is at
  // the bottom of a long form: without this, the result it brings, and the calendar after Done, open scrolled down. So the composer opens at its top, the result opens at its top (and the form
  // again after "Write another post"), and when the composer goes (Done, Back, a delete) the screen it hands back starts at its top. Before paint, so nobody sees the new screen at the old
  // position for a frame. It moves no focus: the result's heading keeps the focus it takes. An error does not send the form to its top: it sits in the bar that stays in view, which brings it in
  // by the least movement (ComposerActions).
  const phase = c.outcome ? 'result' : 'form'
  useLayoutEffect(() => { scrollMainToTop(root.current) }, [phase])
  useLayoutEffect(() => () => scrollMainToTop(), [])

  const chosenNames = c.chosen.map((account) => `${platformLabel(account.platform)} ${accountLabel(account)}`)
  const failedTargets = c.status === 'failed' ? (c.current?.targets ?? []).filter((target) => target.status === 'failed') : []
  const when = c.form.mode === 'now' && c.decides ? null : parseLocal(c.form.whenLocal)
  const approver = viewer.canDecide ? 'Another administrator' : 'An administrator'
  const chosenPlatforms = Array.from(new Set(c.chosen.map((account) => account.platform)))
  // The line under "Photo or video": which chosen networks cannot take a post without a file (Instagram: a photo or a video; YouTube: a video).
  const needsFile = chosenPlatforms.filter((platform) => !capabilitiesFor(platform, accounts).text)
  const needsVideo = needsFile.filter((platform) => { const caps = capabilitiesFor(platform, accounts); return caps.video && !caps.image })
  const mediaHint = needsFile.length === 0
    ? 'Optional. One photo or one video per post.'
    : needsFile.map((platform) => (needsVideo.includes(platform) ? `${platformLabel(platform)} needs a video (MP4).` : `${platformLabel(platform)} needs a photo or a video.`)).join(' ')

  /** Takes the person to the part of the form a check line is about. */
  const goTo = (target: CheckTarget) => {
    setStep('edit')
    requestAnimationFrame(() => {
      const name = target === 'link' ? 'text' : target
      const section = root.current?.querySelector<HTMLElement>(`[data-section="${name}"]`)
      if (!section) return
      const calm = typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
      section.scrollIntoView({ behavior: calm ? 'auto' : 'smooth', block: 'center' })
      const focusable = target === 'link'
        ? section.querySelector<HTMLElement>('input[type="url"]')
        : section.querySelector<HTMLElement>('textarea:not(:disabled), input:not([type="file"]):not(:disabled), button:not(:disabled)')
      focusable?.focus({ preventScroll: true })
    })
  }

  const onSend = (opener: HTMLElement) => {
    if (c.action.kind === 'publish_now') {
      returnFocus.remember(opener)
      c.setDialog('publish')
    } else {
      void c.send()
    }
  }

  if (c.outcome) {
    return (
      <div ref={root} className="@container animate-in fade-in-0 duration-200 motion-reduce:animate-none">
        <ComposerResult summary={c.outcome} onDone={onClose} onAnother={c.writeAnother} />
      </div>
    )
  }

  return (
    <div
      ref={root}
      className="@container animate-in fade-in-0 slide-in-from-bottom-2 duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:animate-none"
      onKeyDown={(event) => {
        if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's') { event.preventDefault(); void c.saveDraft() }
      }}
    >
      <div className="mx-auto w-full max-w-[75rem]">
        <ComposerHeader
          isNew={c.isNew} status={c.status} author={c.current?.created_by_name ?? null} disabled={c.busy !== null}
          onBack={() => { returnFocus.remember(document.activeElement); c.leave() }}
          onDelete={!c.isNew && !c.locked && c.current?.deletable !== false ? () => { returnFocus.remember(document.activeElement); c.setDialog('delete') } : null}
        />

        <div className="mt-3 space-y-2">
          {c.locked && (
            <p className={cn('flex items-start gap-2 rounded-lg border px-3 py-2 text-sm text-foreground', TONE_BOX.warning)}>
              <Lock className={cn('mt-0.5 size-4 shrink-0', TONE_TEXT.warning)} aria-hidden="true" />
              This post is being sent or is already on an account, so it can no longer be changed.
            </p>
          )}
          {c.current?.decision_note && c.status === 'draft' && (
            <p className={cn('flex items-start gap-2 rounded-lg border px-3 py-2 text-sm text-foreground', TONE_BOX.warning)}>
              <TriangleAlert className={cn('mt-0.5 size-4 shrink-0', TONE_TEXT.warning)} aria-hidden="true" />
              <span>An administrator sent this back: {c.current.decision_note}</span>
            </p>
          )}
          {failedTargets.length > 0 && (
            <div className={cn('space-y-1 rounded-lg border px-3 py-2 text-sm text-foreground', TONE_BOX.error)}>
              <p className="font-medium">This post did not go out. Change it here and send it again, or find it in the Posts list to retry it as it is.</p>
              <ul className="space-y-0.5 text-muted-foreground">
                {failedTargets.map((target) => <li key={target.id}>{platformLabel(target.platform)} {target.account_name}: {trackOf(target).text}</li>)}
              </ul>
            </div>
          )}
          {c.opening && !c.locked && <p className={cn('rounded-lg border px-3 py-2 text-sm text-foreground', TONE_BOX.info)}>{c.opening}</p>}
        </div>

        <div className="sticky top-0 z-20 mt-2 bg-background py-2 @4xl:hidden">
          <div role="group" aria-label="Show" className="flex w-full rounded-lg border border-border bg-muted p-0.5">
            {STEPS.map(([value, label, Icon]) => (
              <button
                key={value} type="button" aria-pressed={step === value} onClick={() => setStep(value)}
                className={cn('inline-flex min-h-11 flex-1 items-center justify-center gap-2 rounded-md px-3 text-sm font-medium', EASE, FOCUS_RING, step === value ? 'bg-card text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground')}
              >
                <Icon className="size-4" aria-hidden="true" />
                {label}
              </button>
            ))}
          </div>
        </div>

        <div className="mt-3 grid grid-cols-1 gap-x-10 gap-y-6 @4xl:mt-5 @4xl:grid-cols-[minmax(0,46rem)_26rem]">
          <div className={cn('min-w-0 divide-y divide-border', step === 'preview' && 'hidden @4xl:block')}>
            <ComposerSection
              section="accounts" title="Post to" hint="Choose the accounts this post goes to."
              aside={<span className="text-sm text-muted-foreground">{c.form.connectorIds.length === 0 ? 'None chosen' : `${c.form.connectorIds.length} chosen`}</span>}
            >
              <SocialAccountPicker
                accounts={accounts} selected={c.form.connectorIds} onToggle={c.toggle} max={limits.max_accounts} now={c.now} canDecide={viewer.canDecide}
                removed={c.removedAccounts} disabled={c.frozen}
              />
            </ComposerSection>

            <ComposerSection section="text" title="Write your post">
              <SocialComposerText
                message={c.form.message} linkUrl={c.form.linkUrl} onMessage={c.setMessage} onLink={c.setLink} readings={c.readings} plainCount={c.plainCount}
                fallbackLimit={limits.max_chars} linkError={c.linkError} disabled={c.frozen} autoFocus={c.isNew}
              />
            </ComposerSection>

            <ComposerSection section="media" title="Photo or video" hint={mediaHint}>
              <SocialMediaUploader
                picked={c.form.picked} saved={c.form.saved} limits={limits} platforms={chosenPlatforms}
                capabilities={(platform) => capabilitiesFor(platform, accounts)} error={c.mediaError} uploading={c.upload}
                onPick={c.pickFile} onRemove={c.removeFile} onCancelUpload={c.cancelUpload} disabled={c.frozen}
              />
            </ComposerSection>

            {c.videoFields && (
              <ComposerSection section="youtube" title="YouTube details" hint="YouTube asks for a title, and one answer about children.">
                <SocialYouTubeDetails
                  rule={c.videoFields} title={c.form.title} onTitle={c.setTitle} madeForKids={c.form.madeForKids} onMadeForKids={c.setMadeForKids}
                  asksKids={c.asksKids} disabled={c.frozen}
                />
              </ComposerSection>
            )}

            <ComposerSection section="when" title="When" hint={c.decides ? 'Send it now, or choose the time it goes out by itself.' : `You can suggest a date. ${approver} decides.`}>
              <SocialSchedulePicker
                canDecide={c.decides} approver={approver} mode={c.form.mode} onModeChange={c.setMode} whenLocal={c.form.whenLocal} onWhenChange={c.setWhen}
                now={c.now} disabled={c.frozen}
              />
            </ComposerSection>

            <ComposerSection section="checks" title="Before you send">
              <SocialChecks checks={c.checks} onFix={goTo} />
            </ComposerSection>
          </div>

          <aside aria-label="Live preview" className={cn('min-w-0 @4xl:sticky @4xl:top-4 @4xl:self-start', step === 'edit' && 'hidden @4xl:block')}>
            <h3 className="mb-3 text-base font-semibold text-foreground">Live preview</h3>
            <SocialPreviewPanel accounts={c.chosen} message={c.form.message} linkUrl={c.form.linkUrl} title={c.form.title} media={c.preview} when={when} problems={c.checks.platformsWithProblems} />
          </aside>
        </div>

        {!c.locked && (
          <ComposerActions
            action={c.action} busy={c.busy} canSaveDraft={c.canSaveDraft} canSend={c.canSend} blockers={c.checks.blockers} error={c.error} notice={c.notice}
            saveState={saveStateOf(c.isNew, c.dirty, c.savedAt)} onSaveDraft={() => void c.saveDraft()} onSend={onSend} onFix={goTo}
          />
        )}
      </div>

      <ConfirmDialog
        open={c.dialog === 'leave'} onOpenChange={(open) => { if (!open) c.setDialog(null) }} title="Leave without saving?"
        description="Your changes to this post have not been saved. If you leave now, you lose them." confirmLabel="Leave without saving"
        onConfirm={() => { c.setDialog(null); onClose() }} onCloseAutoFocus={returnFocus.onCloseAutoFocus}
      />
      <ConfirmDialog
        open={c.dialog === 'delete'} onOpenChange={(open) => { if (!open) c.setDialog(null) }} title="Delete this post?"
        description="It and its history are removed for good." confirmLabel="Delete post" busy={c.busy?.step === 'deleting'}
        onConfirm={() => void c.remove()} onCloseAutoFocus={returnFocus.onCloseAutoFocus}
      />
      <ConfirmDialog
        open={c.dialog === 'publish'} onOpenChange={(open) => { if (!open) c.setDialog(null) }} title="Publish now?" tone="default"
        description={`This goes live at once on ${sentenceList(chosenNames)}.`} confirmLabel="Publish now"
        onConfirm={() => void c.send()} onCloseAutoFocus={returnFocus.onCloseAutoFocus}
      />
    </div>
  )
}
