'use client'

import { ImagePlus, Loader2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { PICTURE_SOURCE_LABEL } from '@/lib/social/agent-words'
import { availableAttach, mediaVisible, videoWorking, type Attach } from '@/lib/social/agent-panel-state'
import { clockText } from '@/lib/social/composer-preview'
import type { AgentRun } from '@/services/social/agent'
import { SegmentedControl } from './social-filters'

export interface AgentMediaProps {
  run: AgentRun
  headline: string
  /** The headline was changed after the card was drawn: the card itself still shows the agent's. */
  headlineChanged: boolean
  attach: Attach | null
  onAttach: (next: Attach) => void
  /** A new picture is being asked for. */
  asking: boolean
  /** Something is in progress (a request, or the agent still working): the buttons wait. */
  disabled: boolean
  onNewPicture: () => void
  onUseCard: () => void
}

const SQUARE = 'aspect-square w-full max-w-72 rounded-lg border border-border bg-muted object-cover'

/** The picture the agent made (and the video, when there is one): where it came from in plain words, two ways to get another, and which of the two goes with the post. */
export function AgentMedia({ run, headline, headlineChanged, attach, onAttach, asking, disabled, onNewPicture, onUseCard }: AgentMediaProps) {
  const picture = run.picture
  const video = run.video
  const found = availableAttach(run)
  const isCard = picture?.provider === 'card'
  if (!mediaVisible(run)) return null
  return (
    <section aria-label="Picture and video" className="space-y-3">
      <h4 className="text-base font-semibold text-foreground">{video.state === 'ready' ? 'Picture and video' : 'Picture'}</h4>
      <div className="flex flex-wrap gap-5">
        {picture && (
          <div className="min-w-0 space-y-2">
            <img src={picture.url} alt={headline.trim() !== '' ? `Picture for the post: ${headline.trim()}` : 'Picture for the post'} width={1080} height={1080} className={SQUARE} />
            <p className="max-w-72 text-sm text-muted-foreground">
              {PICTURE_SOURCE_LABEL[picture.provider]}.{picture.note ? ` ${picture.note}` : ''}
            </p>
            {isCard && headlineChanged && <p className="max-w-72 text-sm text-foreground">The card still shows the headline the agent wrote. Your change goes on the post, not on the card.</p>}
            <div className="flex flex-wrap gap-2">
              <Button type="button" variant="outline" size="lg" disabled={disabled} onClick={onNewPicture}>
                {asking ? <Loader2 className="animate-spin motion-reduce:animate-none" aria-hidden="true" /> : <ImagePlus aria-hidden="true" />}
                {asking ? 'Making the picture…' : 'New picture'}
              </Button>
              {!isCard && <Button type="button" variant="outline" size="lg" disabled={disabled} onClick={onUseCard}>Use the card instead</Button>}
            </div>
          </div>
        )}
        {video.state === 'ready' && video.url && (
          <div className="min-w-0 space-y-2">
            <video src={video.url} controls preload="metadata" width={1080} height={1080} aria-label="Video for the post" className={SQUARE} />
            <p className="max-w-72 text-sm text-muted-foreground">{`Video${video.duration_ms ? `, ${clockText(video.duration_ms)}` : ''}.${video.note ? ` ${video.note}` : ''}`}</p>
          </div>
        )}
      </div>
      {videoWorking(run) && <p className="text-sm text-muted-foreground">The video is being made.</p>}
      {video.state === 'failed' && <p className="text-sm text-foreground">{video.note ?? 'The video could not be made.'} The post can still go out with the picture.</p>}
      {video.state === 'unavailable' && <p className="text-sm text-muted-foreground">{video.note ?? 'A video cannot be made here.'}</p>}
      {found.length > 1 && (
        <div className="space-y-1.5">
          <p className="text-sm font-medium text-foreground">The post goes out with</p>
          <SegmentedControl
            label="The post goes out with" value={attach ?? 'picture'} onChange={onAttach}
            options={[{ value: 'picture', label: 'The picture' }, { value: 'video', label: 'The video' }]}
          />
          <p className="text-xs text-muted-foreground">A post carries one of them. YouTube takes only the video.</p>
        </div>
      )}
    </section>
  )
}
