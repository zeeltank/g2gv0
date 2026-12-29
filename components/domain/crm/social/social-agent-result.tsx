'use client'

import { CircleX } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import { canRedoPicture, cleanHeadline, mediaVisible, postText, previewMedia } from '@/lib/social/agent-panel-state'
import { AgentActions } from './social-agent-actions'
import type { AgentController } from './social-agent-controller'
import { AgentDraftEditor } from './social-agent-draft'
import { AgentMedia } from './social-agent-media'
import { AgentTrack } from './social-agent-track'
import { TONE_BOX, TONE_TEXT } from './social-composer-tones'
import { SocialPreviewPanel } from './social-previews'

const BLOCK = 'space-y-3 py-6 first:pt-0 last:pb-0'

/** Before anything has been asked: what will happen, in three plain lines. */
function AgentResultEmpty() {
  return (
    <div className="flex min-h-64 flex-col justify-center gap-3 rounded-xl border-2 border-dashed border-border bg-muted/30 px-6 py-10">
      <p className="text-sm font-medium text-foreground">The agent has not written anything yet.</p>
      <ul className="list-disc space-y-1.5 pl-5 text-sm text-muted-foreground marker:text-muted-foreground/60">
        <li>The agent writes the post and its hashtags from your words and the product.</li>
        <li>It makes the picture, and a short video if you switched that on.</li>
        <li>You read it, change what you like, then choose what happens to it.</li>
      </ul>
    </div>
  )
}

/** The agent did not finish: the run's own sentence, and the way forward that fits (the card when only the picture failed). */
function AgentFailure({ c }: { c: AgentController }) {
  const { run } = c
  if (!run || run.status !== 'failed') return null
  const pictureFailed = run.error?.code === 'picture_failed'
  // A failed run that has its words can have the picture made again, or the card used, whatever went wrong (the server redoes ready and failed runs that have a draft).
  const redo = canRedoPicture(run)
  const waiting = c.busy !== null
  return (
    <div role="alert" className={cn('space-y-3 rounded-lg border p-3 text-sm', TONE_BOX.error)}>
      <p className="flex items-start gap-2 text-foreground">
        <CircleX className={cn('mt-0.5 size-4 shrink-0', TONE_TEXT.error)} aria-hidden="true" />
        <span>{run.error?.message ?? 'The agent did not finish this post.'}</span>
      </p>
      <div className="flex flex-wrap gap-2">
        {redo && run.picture_mode !== 'card' && <Button type="button" size="lg" variant={pictureFailed ? 'default' : 'outline'} disabled={waiting} onClick={() => void c.newPicture('card')}>Use the card instead</Button>}
        {redo && <Button type="button" size="lg" variant="outline" disabled={waiting} onClick={() => void c.newPicture(run.picture_mode)}>Try the picture again</Button>}
        <Button type="button" size="lg" variant="outline" disabled={waiting || !c.runCheck.ok} onClick={(event) => { c.returnFocus.remember(event.currentTarget); c.pressWrite() }}>Write it again</Button>
      </div>
    </div>
  )
}

/** The right column: nothing yet, the agent at work, or the post it wrote with its picture, how it will look, and what happens next. */
export function AgentResult({ c }: { c: AgentController }) {
  const { run, edits, steps } = c
  if (!steps) return <AgentResultEmpty />

  const at = run?.schedule.when ? new Date(run.schedule.when) : null
  const when = at && !Number.isNaN(at.getTime()) ? at : null
  const asking = c.busy?.step === 'picture'
  const status = run?.status ?? 'writing'

  return (
    <div className="min-w-0">
      <div className="divide-y divide-border">
        <div className={BLOCK}>
          <AgentTrack steps={steps} status={status} problem={c.pollProblem && c.working} onCheckAgain={c.checkAgain} />
        </div>

        {run?.status === 'failed' && <div className={BLOCK}><AgentFailure c={c} /></div>}

        {run && edits && (
          <>
            <section aria-label="The post" className={BLOCK}>
              <div className="space-y-1">
                <h3 className="text-base font-semibold text-foreground">The post</h3>
                <p className="text-sm text-muted-foreground">The agent wrote this. Read it before it goes out.</p>
              </div>
              <AgentDraftEditor edits={edits} onEdit={c.edit} disabled={c.busy?.step === 'accepting'} />
            </section>

            {mediaVisible(run) && (
              <div className={BLOCK}>
                <AgentMedia
                  run={run} headline={edits.headline} headlineChanged={run.draft !== null && edits.headline !== run.draft.headline} attach={c.attach} onAttach={c.attachChoice}
                  asking={asking} disabled={c.busy !== null || c.working} onNewPicture={() => void c.newPicture(run.picture_mode)} onUseCard={() => void c.newPicture('card')}
                />
              </div>
            )}

            <section aria-label="How it will look" className={BLOCK}>
              <h3 className="text-base font-semibold text-foreground">How it will look</h3>
              <SocialPreviewPanel
                accounts={c.chosen} message={postText(edits)} linkUrl="" title={cleanHeadline(edits.headline)} media={previewMedia(run, c.attach)} when={when} problems={[]}
              />
            </section>
          </>
        )}
      </div>
      {run && edits && <AgentActions c={c} />}
    </div>
  )
}
