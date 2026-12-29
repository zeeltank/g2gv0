'use client'

import { useId, useRef, useState, type DragEvent } from 'react'
import { ImagePlus, Loader2, Play, RefreshCw, Trash2, TriangleAlert } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Progress } from '@/components/ui/progress'
import { cn } from '@/lib/utils'
import { ACCEPT_FILES, kindWord, mediaRule, pickedAsMedia } from '@/lib/social/composer-media'
import type { PickedMedia, SavedMedia } from '@/lib/social/composer-state'
import type { SocialCapabilities, SocialLimits, SocialPlatform } from '@/services/social'
import { EASE, FOCUS_RING, TONE_BOX, TONE_TEXT } from './social-composer-tones'
import { PLATFORM_ORDER, mediaSummary } from './social-platform'

export interface MediaUploaderProps {
  picked: PickedMedia | null
  saved: SavedMedia | null
  limits: Pick<SocialLimits, 'max_image_mb' | 'max_video_mb'>
  /** The networks of the chosen accounts and what each takes, so the rules are read before a file is chosen. */
  platforms: readonly SocialPlatform[]
  capabilities: (platform: SocialPlatform) => SocialCapabilities
  /** A problem with the file the person just chose (wrong type, too large) or the server's answer to the upload. */
  error: string | null
  /** While the file is being sent: how far it is (0 to 1). */
  uploading: { fraction: number } | null
  onPick: (file: File) => void
  onRemove: () => void
  onCancelUpload: () => void
  disabled?: boolean
}

/** One photo or one video per post: a drop zone, then the file with what the browser knows about it, and a real progress bar while it is sent. */
export function SocialMediaUploader({ picked, saved, limits, platforms, capabilities, error, uploading, onPick, onRemove, onCancelUpload, disabled = false }: MediaUploaderProps) {
  const inputId = useId()
  const input = useRef<HTMLInputElement>(null)
  const [dragging, setDragging] = useState(false)

  const choose = () => input.current?.click()
  const take = (files: FileList | null | undefined) => {
    const file = files?.[0]
    if (file) onPick(file)
  }
  const allowDrop = (event: DragEvent) => {
    if (disabled || uploading) return
    event.preventDefault()
    event.dataTransfer.dropEffect = 'copy'
  }

  // The shared summary starts with the kind ("Image · 1080×1080 · 34 KB"); the row's own title already says what it is.
  const detail = (summary: string) => summary.replace(/^(Image|Video)( · )?/, '')
  const file = picked
    ? { kind: picked.kind, url: picked.previewUrl, name: picked.file.name, summary: detail(mediaSummary(pickedAsMedia(picked))), reading: picked.reading === 'reading' }
    : saved
      ? { kind: saved.media.kind, url: saved.localUrl ?? saved.media.url, name: '', summary: detail(mediaSummary(saved.media)), reading: false }
      : null

  const percent = uploading ? Math.round(uploading.fraction * 100) : 0
  const rules = platforms.length > 0
    ? PLATFORM_ORDER.filter((platform) => platforms.includes(platform)).map((platform) => mediaRule(platform, capabilities(platform), limits.max_video_mb))
    : [`Photo: JPEG or PNG, up to ${limits.max_image_mb} MB. Video: MP4 or MOV, up to ${limits.max_video_mb} MB.`]

  return (
    <div className="space-y-3">
      <div
        onDragEnter={(event) => { allowDrop(event); if (!disabled && !uploading) setDragging(true) }}
        onDragOver={allowDrop}
        onDragLeave={(event) => { if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setDragging(false) }}
        onDrop={(event) => { allowDrop(event); setDragging(false); if (!disabled && !uploading) take(event.dataTransfer.files) }}
      >
        {/* Opened by the buttons below, so it is kept out of the way of the keyboard and of screen readers (a file box cannot be styled; the drop zone is the control). */}
        <input id={inputId} ref={input} type="file" accept={ACCEPT_FILES} className="hidden" tabIndex={-1} aria-hidden="true" disabled={disabled || Boolean(uploading)}
          onChange={(event) => { take(event.target.files); event.target.value = '' }} />

        {file ? (
          <div className={cn('flex flex-col gap-4 rounded-lg border bg-card p-3 @lg:flex-row', dragging ? 'border-primary bg-primary/5' : 'border-border')}>
            <div className={cn('relative shrink-0 overflow-hidden rounded-lg border border-border bg-muted', file.kind === 'video' ? 'w-full @lg:w-60' : 'w-full @lg:w-40')}>
              {file.kind === 'image' ? (
                <img src={file.url} alt="The photo that goes with the post" className="aspect-square w-full object-cover" />
              ) : (
                <video src={`${file.url}#t=0.1`} controls preload="metadata" playsInline aria-label="The video that goes with the post" className="aspect-video w-full bg-foreground/90 object-contain" />
              )}
            </div>
            <div className="flex min-w-0 flex-1 flex-col gap-3">
              <div className="min-w-0 space-y-1">
                <p className="flex items-center gap-2 text-sm font-medium text-foreground">
                  {file.kind === 'video' ? <Play className="size-4 shrink-0" aria-hidden="true" /> : <ImagePlus className="size-4 shrink-0" aria-hidden="true" />}
                  <span className="truncate" title={file.name || undefined}>{file.name || kindWord(file.kind)}</span>
                </p>
                {uploading ? (
                  <div className="space-y-2 pt-1">
                    <Progress value={percent} role="progressbar" aria-label="Sending the file" aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent} className="h-2" />
                    <p className="text-sm text-foreground">Sending the file… {percent}%</p>
                    <p className="sr-only" aria-live="polite">Sending the file: {Math.floor(percent / 10) * 10} percent</p>
                  </div>
                ) : file.reading ? (
                  <p className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="size-4 animate-spin motion-reduce:animate-none" aria-hidden="true" />Reading the video…</p>
                ) : (
                  <p className="text-sm text-muted-foreground">{file.summary}</p>
                )}
              </div>
              <div className="flex flex-wrap gap-2">
                {uploading ? (
                  <Button type="button" variant="outline" className="h-11 md:h-8" onClick={onCancelUpload}>Cancel upload</Button>
                ) : (
                  <>
                    <Button type="button" variant="outline" className="h-11 md:h-8" disabled={disabled} onClick={choose}><RefreshCw aria-hidden="true" />Replace</Button>
                    <Button type="button" variant="outline" className="h-11 md:h-8" disabled={disabled} onClick={onRemove}><Trash2 aria-hidden="true" />Remove</Button>
                  </>
                )}
              </div>
            </div>
          </div>
        ) : (
          <button
            type="button"
            onClick={choose}
            disabled={disabled}
            className={cn(
              'flex min-h-32 w-full flex-col items-center justify-center gap-2 rounded-lg border-2 border-dashed px-4 py-6 text-center disabled:cursor-not-allowed disabled:opacity-50',
              EASE, FOCUS_RING,
              dragging ? 'border-primary bg-primary/5' : 'border-border bg-card hover:border-primary/50 hover:bg-accent/40',
            )}
          >
            <ImagePlus className={cn('size-6', dragging ? 'text-primary' : 'text-muted-foreground')} aria-hidden="true" />
            <span className="text-sm font-medium text-foreground">{dragging ? 'Drop it here' : 'Add a photo or a video'}</span>
            <span className="text-sm text-muted-foreground">Drag it here, or <span className="font-medium text-primary underline underline-offset-4">choose a file</span></span>
          </button>
        )}
      </div>

      {error && (
        <p role="alert" className={cn('flex items-start gap-2 rounded-lg border px-3 py-2 text-sm text-foreground', TONE_BOX.error)}>
          <TriangleAlert className={cn('mt-0.5 size-4 shrink-0', TONE_TEXT.error)} aria-hidden="true" />
          <span>{error}</span>
        </p>
      )}

      <ul className="space-y-0.5 text-xs text-muted-foreground">
        {rules.map((rule) => <li key={rule}>{rule}</li>)}
        {platforms.length > 0 && <li>Photos up to {limits.max_image_mb} MB, videos up to {limits.max_video_mb} MB. One file per post.</li>}
      </ul>
    </div>
  )
}
