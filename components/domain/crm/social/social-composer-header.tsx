'use client'

import { ArrowLeft, Trash2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import type { SocialStatus } from '@/services/social'
import { StatusChip } from './social-platform'
import { TONE_TEXT } from './social-composer-tones'

/** The top of the composer: the way back, what this is ("New post" or "Edit post") and, for a saved post, where it stands. Deleting is here, away from the buttons that send. */
export function ComposerHeader({ isNew, status, author, onBack, onDelete, disabled }: { isNew: boolean; status: SocialStatus | null; author: string | null; onBack: () => void; onDelete: (() => void) | null; disabled: boolean }) {
  return (
    <header className="flex flex-wrap items-center gap-x-3 gap-y-2">
      <Button type="button" variant="ghost" className="-ml-2 h-11 px-3 md:h-9" onClick={onBack} disabled={disabled}>
        <ArrowLeft aria-hidden="true" />
        Back
      </Button>
      <h2 className="text-xl font-semibold text-foreground">{isNew ? 'New post' : 'Edit post'}</h2>
      {status && <StatusChip status={status} />}
      {author && <span className="text-sm text-muted-foreground">Written by {author}</span>}
      {onDelete && (
        <Button type="button" variant="ghost" className={cn('ml-auto h-11 md:h-9', TONE_TEXT.error, 'hover:text-[color-mix(in_oklab,var(--destructive)_50%,var(--foreground))]')} onClick={onDelete} disabled={disabled}>
          <Trash2 aria-hidden="true" />
          Delete post
        </Button>
      )}
    </header>
  )
}
