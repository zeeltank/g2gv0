'use client'

import { CircleCheck, CircleX, TriangleAlert } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { StatusBadge } from '@/components/ui/status-badge'
import { cn } from '@/lib/utils'
import { checksSummary, type CheckLevel, type CheckLine, type CheckTarget, type Checks } from '@/lib/social/composer-checks'
import { PlatformIcon } from './social-platform'
import { TONE_TEXT } from './social-composer-tones'

const FIX_LABEL: Record<CheckTarget, string> = {
  accounts: 'Choose accounts',
  text: 'Edit the text',
  link: 'Fix the link',
  media: 'Go to the file',
  youtube: 'Edit the YouTube details',
  when: 'Set the time',
}

const ICON: Record<CheckLevel, { Icon: typeof CircleCheck; tone: string; word: string }> = {
  ok: { Icon: CircleCheck, tone: TONE_TEXT.success, word: 'Fine' },
  blocker: { Icon: CircleX, tone: TONE_TEXT.error, word: 'Fix this' },
  advice: { Icon: TriangleAlert, tone: TONE_TEXT.warning, word: 'Note' },
}

/** The "Ready to send" list: one plain line per rule that applies to the chosen networks, with a tick or a warning and, for a problem, a button that takes the person to the fix. */
export function SocialChecks({ checks, onFix }: { checks: Checks; onFix: (target: CheckTarget) => void }) {
  return (
    <div className="space-y-3">
      <div aria-live="polite" className="flex items-center gap-2">
        <StatusBadge variant={checks.ready ? 'success' : 'error'} size="lg">
          {checks.ready ? <CircleCheck className="size-4" aria-hidden="true" /> : <CircleX className="size-4" aria-hidden="true" />}
          {checksSummary(checks)}
        </StatusBadge>
      </div>
      <ul className="divide-y divide-border rounded-lg border border-border bg-card" aria-label="What was checked">
        {checks.lines.map((line) => <CheckRow key={line.id} line={line} onFix={onFix} />)}
      </ul>
    </div>
  )
}

function CheckRow({ line, onFix }: { line: CheckLine; onFix: (target: CheckTarget) => void }) {
  const { Icon, tone, word } = ICON[line.level]
  return (
    <li className="flex items-start gap-3 px-3 py-2.5 text-sm">
      <Icon className={cn('mt-0.5 size-4 shrink-0', tone)} aria-hidden="true" />
      <span className="sr-only">{word}: </span>
      {line.platform && line.level !== 'ok' && <PlatformIcon platform={line.platform} className="mt-0.5" />}
      <span className={cn('min-w-0 flex-1', line.level === 'ok' ? 'text-muted-foreground' : 'text-foreground')}>{line.text}</span>
      {line.level === 'blocker' && line.target && (
        <Button type="button" variant="outline" size="sm" className="h-11 shrink-0 md:h-7" onClick={() => onFix(line.target as CheckTarget)}>{FIX_LABEL[line.target]}</Button>
      )}
    </li>
  )
}
