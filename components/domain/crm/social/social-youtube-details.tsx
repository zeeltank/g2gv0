'use client'

import { useId } from 'react'
import { Info } from 'lucide-react'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { cn } from '@/lib/utils'
import { characterCount, numberFormat, phpTrim } from '@/lib/social/content-rules'
import { EASE, TONE_BOX, TONE_TEXT } from './social-composer-tones'

export interface YouTubeDetailsProps {
  /** What the chosen networks ask of the title (from their capabilities): whether it is required and how long it may be. */
  rule: { required: boolean; max_chars: number }
  title: string
  onTitle: (value: string) => void
  madeForKids: boolean
  onMadeForKids: (value: boolean) => void
  /** The network asks the "made for kids" question (from its capabilities). */
  asksKids: boolean
  disabled?: boolean
}

const PUBLIC_NOTE = "The video is uploaded as public. Check it on YouTube afterwards: your channel's own settings can keep it private."
const ANSWERS = [{ value: true, label: 'Yes' }, { value: false, label: 'No' }] as const

/**
 * The part of the composer that only a network like YouTube needs: the video's title (with its count and its one character rule) and the answer to "Is this video made for kids?". It is
 * drawn from the capabilities of the chosen accounts, never from a network's name, and the words above it in the composer become the video's description.
 */
export function SocialYouTubeDetails({ rule, title, onTitle, madeForKids, onMadeForKids, asksKids, disabled = false }: YouTubeDetailsProps) {
  const base = useId()
  const length = characterCount(phpTrim(title))
  const over = length > rule.max_chars
  const brackets = /[<>]/.test(title)
  const near = !over && length >= rule.max_chars * 0.9
  const problem = over
    ? `The title is ${numberFormat(length)} characters; the most is ${numberFormat(rule.max_chars)}.`
    : brackets
      ? 'Take out the < and > characters: YouTube does not accept them.'
      : null
  const hintId = `${base}-hint`
  const problemId = `${base}-problem`

  return (
    <div className="space-y-5">
      <div className="space-y-1.5">
        <div className="flex items-baseline justify-between gap-3">
          <Label htmlFor={`${base}-title`} className="text-sm font-medium text-foreground">Title{rule.required ? ' (required)' : ''}</Label>
          <span
            id={`${base}-count`} aria-live="polite"
            className={cn('text-xs tabular-nums', over ? TONE_TEXT.error : near ? TONE_TEXT.warning : 'text-muted-foreground')}
          >
            {numberFormat(length)} / {numberFormat(rule.max_chars)}
          </span>
        </div>
        <Input
          id={`${base}-title`} type="text" value={title} disabled={disabled} placeholder="What the video is called"
          aria-invalid={problem !== null || undefined} aria-describedby={problem ? `${hintId} ${problemId}` : hintId}
          onChange={(event) => onTitle(event.target.value)}
          className="h-11 md:h-9"
        />
        <p id={hintId} className="text-xs text-muted-foreground">Up to {numberFormat(rule.max_chars)} characters. The text you wrote above becomes the video description.</p>
        {problem && <p id={problemId} className={cn('text-sm', TONE_TEXT.error)}>{problem}</p>}
      </div>

      {asksKids && (
        <fieldset className="space-y-2" disabled={disabled}>
          <legend className="text-sm font-medium text-foreground">Is this video made for kids?</legend>
          <div className="inline-flex rounded-lg border border-border bg-muted p-0.5">
            {ANSWERS.map(({ value, label }) => (
              <label
                key={label}
                className={cn(
                  'inline-flex min-h-11 min-w-20 cursor-pointer items-center justify-center rounded-md px-4 text-sm font-medium md:min-h-9',
                  EASE, 'focus-within:ring-3 focus-within:ring-ring/50',
                  madeForKids === value ? 'bg-card text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground',
                  disabled && 'cursor-not-allowed opacity-50',
                )}
              >
                <input type="radio" name={`${base}-kids`} value={label} checked={madeForKids === value} disabled={disabled} onChange={() => onMadeForKids(value)} className="sr-only" />
                {label}
              </label>
            ))}
          </div>
          <p className="text-xs text-muted-foreground">YouTube asks this of every video and may limit comments and ads on videos made for kids.</p>
        </fieldset>
      )}

      <p className={cn('flex items-start gap-2 rounded-lg border px-3 py-2 text-sm text-foreground', TONE_BOX.info)}>
        <Info className={cn('mt-0.5 size-4 shrink-0', TONE_TEXT.info)} aria-hidden="true" />
        <span>{PUBLIC_NOTE}</span>
      </p>
    </div>
  )
}
