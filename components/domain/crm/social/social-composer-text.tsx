'use client'

import { useId } from 'react'
import { CircleX, TriangleAlert } from 'lucide-react'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Progress } from '@/components/ui/progress'
import { Textarea } from '@/components/ui/textarea'
import { cn } from '@/lib/utils'
import { limitSentence, numberFormat, type CounterReading } from '@/lib/social/content-rules'
import { PlatformIcon } from './social-platform'
import { TONE_TEXT } from './social-composer-tones'

export interface ComposerTextProps {
  message: string
  linkUrl: string
  onMessage: (value: string) => void
  onLink: (value: string) => void
  /** One reading per chosen network. */
  readings: CounterReading[]
  /** The characters of the words alone, shown when no network is chosen yet. */
  plainCount: number
  /** The longest text any network takes: the limit shown before a network is chosen. */
  fallbackLimit: number
  linkError: string | null
  disabled?: boolean
  autoFocus?: boolean
}

const STATE_WORD = { ok: '', near: ' is almost at its limit', over: ' is over its limit' } as const

/** The words of the post with a counter for every chosen network (amber from 90 %, red over), and the optional link. The text box never stops typing: people paste, the counter says what to do. */
export function SocialComposerText({ message, linkUrl, onMessage, onLink, readings, plainCount, fallbackLimit, linkError, disabled = false, autoFocus = false }: ComposerTextProps) {
  const base = useId()
  const limiting = readings.find((reading) => reading.limiting) ?? null
  const over = limiting?.state === 'over'
  const meter = limiting ? Math.min(100, limiting.ratio * 100) : Math.min(100, (plainCount / fallbackLimit) * 100)

  return (
    <div className="space-y-5">
      <div className="space-y-2">
        <Label htmlFor={`${base}-text`} className="sr-only">Post text</Label>
        <Textarea
          id={`${base}-text`} value={message} onChange={(event) => onMessage(event.target.value)} disabled={disabled} autoFocus={autoFocus}
          rows={8} placeholder="What do you want to say?" aria-invalid={over || undefined} aria-describedby={`${base}-count`}
          className="min-h-44 resize-y text-[15px] leading-relaxed"
        />
        {/* The bar only repeats what the numbers say, so it is not announced. */}
        <Progress value={meter} aria-hidden="true" variant={limiting?.state === 'over' ? 'destructive' : limiting?.state === 'near' ? 'warning' : 'primary'} className="h-1" />
        <div id={`${base}-count`} className="space-y-2">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
            {readings.length === 0 ? (
              <span className="text-muted-foreground">{`${numberFormat(plainCount)} characters. Choose an account to see each network's limit (up to ${numberFormat(fallbackLimit)}).`}</span>
            ) : readings.map((reading) => (
              <span
                key={reading.platform}
                className={cn(
                  'inline-flex items-center gap-1.5 rounded-md px-2 py-1 tabular-nums',
                  reading.limiting ? 'bg-muted font-medium' : '',
                  reading.state === 'over' ? TONE_TEXT.error : reading.state === 'near' ? TONE_TEXT.warning : reading.limiting ? 'text-foreground' : 'text-muted-foreground',
                )}
              >
                <PlatformIcon platform={reading.platform} />
                <span className="sr-only">{reading.label}: </span>
                {numberFormat(reading.length)} / {numberFormat(reading.limit)}
                {reading.state === 'over' && <CircleX className="size-3.5" aria-hidden="true" />}
                {reading.state === 'near' && <TriangleAlert className="size-3.5" aria-hidden="true" />}
              </span>
            ))}
          </div>
          {limiting && limiting.state !== 'ok' && (
            <p className={cn('flex items-start gap-2 text-sm', limiting.state === 'over' ? TONE_TEXT.error : TONE_TEXT.warning)}>
              {limiting.state === 'over' ? <CircleX className="mt-0.5 size-4 shrink-0" aria-hidden="true" /> : <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden="true" />}
              <span className="text-foreground">
                {limiting.state === 'over'
                  ? `${limitSentence(limiting.platform, limiting.limit, limiting.length)} Shorten it by ${numberFormat(limiting.length - limiting.limit)}, or take ${limiting.label} off this post.`
                  : `${numberFormat(limiting.limit - limiting.length)} characters left on ${limiting.label}.`}
              </span>
            </p>
          )}
          <p className="sr-only" aria-live="polite">{limiting && limiting.state !== 'ok' ? `${limiting.label}${STATE_WORD[limiting.state]}` : ''}</p>
        </div>
      </div>

      <div className="space-y-1.5">
        <Label htmlFor={`${base}-link`}>Link <span className="font-normal text-muted-foreground">(optional)</span></Label>
        <Input
          id={`${base}-link`} type="url" inputMode="url" autoComplete="off" spellCheck={false} placeholder="https://" value={linkUrl} disabled={disabled}
          onChange={(event) => onLink(event.target.value)} aria-invalid={linkError ? true : undefined} aria-describedby={linkError ? `${base}-link-error` : undefined}
          className="h-11 md:h-9"
        />
        {linkError && <p id={`${base}-link-error`} className={cn('text-sm', TONE_TEXT.error)}>{linkError}</p>}
      </div>
    </div>
  )
}
