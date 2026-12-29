'use client'

import { useId } from 'react'
import { CalendarClock, Globe, TriangleAlert } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { cn } from '@/lib/utils'
import type { WhenChoice } from '@/lib/social/agent-panel-state'
import { dateForTime, isFarEnough, joinLocal, matchingQuickChoice, minDay, parseLocal, quickChoices, splitLocal, toLocalValue } from '@/lib/social/composer-dates'
import { TONE_TEXT } from './social-composer-tones'
import { SegmentedControl } from './social-filters'
import { formatWhen, zoneLabel } from './social-platform'

export interface AgentWhenProps {
  choice: WhenChoice
  onChoice: (choice: WhenChoice) => void
  /** `YYYY-MM-DDTHH:mm` in the viewer's zone, or ''. */
  whenLocal: string
  onWhen: (value: string) => void
  now: Date
}

/**
 * "When it goes out" for one post: the agent reads a time from the words, or the person picks one. Not the composer's picker: here there is no "publish now" (that is the big button of
 * a finished post) and nobody is asked to only suggest a date, because the agent's post is sent for approval whenever the person is not allowed to schedule it.
 */
export function AgentWhen({ choice, onChoice, whenLocal, onWhen, now }: AgentWhenProps) {
  const base = useId()
  const { date, time } = splitLocal(whenLocal)
  const when = parseLocal(whenLocal)
  const past = when !== null && !isFarEnough(whenLocal, now)
  const activeQuick = matchingQuickChoice(whenLocal, now)
  const readout = `${base}-readout`

  return (
    <div className="space-y-3">
      <SegmentedControl
        label="When it goes out"
        value={choice}
        onChange={onChoice}
        options={[{ value: 'words', label: 'From my words' }, { value: 'picker', label: 'Pick a time' }]}
      />
      {choice === 'words' ? (
        <p className="text-sm text-muted-foreground">If your words name a time, such as “post on 2 Jan at 10 am”, the agent uses it. If they do not, no time is set.</p>
      ) : (
        <div className="space-y-3">
          <div className="flex flex-wrap items-end gap-3">
            <div className="space-y-1.5">
              <Label htmlFor={`${base}-date`} className="text-xs text-muted-foreground">Date</Label>
              <Input
                id={`${base}-date`} type="date" min={minDay(now)} value={date} aria-invalid={past || undefined} aria-describedby={readout} className="h-9 w-44"
                onChange={(event) => onWhen(event.target.value ? joinLocal(event.target.value, time) : '')}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor={`${base}-time`} className="text-xs text-muted-foreground">Time</Label>
              <Input
                id={`${base}-time`} type="time" step={300} value={time} aria-invalid={past || undefined} aria-describedby={readout} className="h-9 w-36"
                onChange={(event) => onWhen(joinLocal(date || dateForTime(event.target.value, now), event.target.value))}
              />
            </div>
            {whenLocal !== '' && <Button type="button" variant="ghost" size="lg" onClick={() => onWhen('')}>Clear</Button>}
          </div>
          <div className="flex flex-wrap gap-2" role="group" aria-label="Quick choices">
            {quickChoices(now).map((choiceOption) => (
              <Button key={choiceOption.id} type="button" variant="outline" size="lg" aria-pressed={activeQuick === choiceOption.id} onClick={() => onWhen(toLocalValue(choiceOption.date))}>
                {choiceOption.label}
              </Button>
            ))}
          </div>
          <div id={readout} aria-live="polite" className="space-y-1 text-sm">
            {when === null ? (
              <p className="text-muted-foreground">Choose a date and a time, or use a quick choice.</p>
            ) : past ? (
              <p className={cn('flex items-start gap-2', TONE_TEXT.error)}>
                <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
                <span>{formatWhen(when, { zone: true, year: true })} {when.getTime() <= now.getTime() ? 'has already passed.' : 'is too close to now.'} Choose a time in the future.</span>
              </p>
            ) : (
              <p className="flex items-start gap-2 font-medium text-foreground">
                <CalendarClock className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                <span>{formatWhen(when, { zone: true, year: true })}</span>
              </p>
            )}
            <p className="flex items-start gap-2 text-xs text-muted-foreground">
              <Globe className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
              <span>Times are in your time zone: {zoneLabel(when ?? now)}.</span>
            </p>
          </div>
        </div>
      )}
    </div>
  )
}
