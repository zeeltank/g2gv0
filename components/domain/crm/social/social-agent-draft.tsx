'use client'

import { useId, useState, type KeyboardEvent } from 'react'
import { X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { cn } from '@/lib/utils'
import { CAPTION_MAX, HASHTAG_MAX, HEADLINE_MAX, addHashtags, postText, removeHashtag, type DraftEdits } from '@/lib/social/agent-panel-state'
import { characterCount, numberFormat, phpTrim } from '@/lib/social/content-rules'
import { EASE, FOCUS_RING } from './social-composer-tones'

export interface AgentDraftEditorProps {
  edits: DraftEdits
  onEdit: (patch: Partial<DraftEdits>) => void
  disabled: boolean
}

/** The words of the post the agent wrote, ready to be changed: the headline, the caption, and the hashtags as chips that can be taken off or added to. */
export function AgentDraftEditor({ edits, onEdit, disabled }: AgentDraftEditorProps) {
  const base = useId()
  const [typed, setTyped] = useState('')
  const full = edits.hashtags.length >= HASHTAG_MAX
  const total = characterCount(phpTrim(postText(edits)))

  const addTyped = () => {
    if (typed.trim() === '') return
    onEdit({ hashtags: addHashtags(edits.hashtags, typed) })
    setTyped('')
  }
  const onKey = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Enter' || event.key === ',') {
      event.preventDefault()
      addTyped()
    }
  }

  return (
    <div className="space-y-5">
      <div className="space-y-1.5">
        <Label htmlFor={`${base}-headline`}>Headline</Label>
        <Input id={`${base}-headline`} value={edits.headline} disabled={disabled} maxLength={HEADLINE_MAX} autoComplete="off" className="h-9" onChange={(event) => onEdit({ headline: event.target.value })} aria-describedby={`${base}-headline-note`} />
        <p id={`${base}-headline-note`} className="text-xs text-muted-foreground">Written on the card. It is also the title when the post goes to YouTube.</p>
      </div>

      <div className="space-y-1.5">
        <Label htmlFor={`${base}-caption`}>Caption</Label>
        <Textarea
          id={`${base}-caption`} value={edits.caption} disabled={disabled} rows={7} maxLength={CAPTION_MAX} data-no-ai-assist aria-describedby={`${base}-caption-count`}
          className="min-h-36 resize-y text-[15px] leading-relaxed" onChange={(event) => onEdit({ caption: event.target.value })}
        />
        <p id={`${base}-caption-count`} className="text-xs tabular-nums text-muted-foreground">{numberFormat(total)} characters with the hashtags</p>
      </div>

      <div className="space-y-2">
        <Label htmlFor={`${base}-tag`}>Hashtags</Label>
        {edits.hashtags.length > 0 ? (
          <ul className="flex flex-wrap gap-1.5" aria-label="Hashtags on the post">
            {edits.hashtags.map((tag) => (
              <li key={tag} className="inline-flex items-center gap-1 rounded-full border border-border bg-muted/50 py-0.5 pl-2.5 pr-1 text-sm text-foreground">
                {tag}
                <button
                  type="button" disabled={disabled} aria-label={`Take off ${tag}`} onClick={() => onEdit({ hashtags: removeHashtag(edits.hashtags, tag) })}
                  className={cn('inline-flex size-6 items-center justify-center rounded-full text-muted-foreground hover:bg-accent hover:text-foreground disabled:pointer-events-none disabled:opacity-50', EASE, FOCUS_RING)}
                >
                  <X className="size-3" aria-hidden="true" />
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-muted-foreground">No hashtags. The post goes out with the words alone.</p>
        )}
        <div className="flex items-center gap-2">
          <Input
            id={`${base}-tag`} value={typed} disabled={disabled || full} autoComplete="off" spellCheck={false} placeholder={full ? `Up to ${HASHTAG_MAX} hashtags` : 'Add a hashtag…'}
            className="h-9 max-w-60" onChange={(event) => setTyped(event.target.value)} onKeyDown={onKey}
          />
          <Button type="button" variant="outline" size="lg" disabled={disabled || full || typed.trim() === ''} onClick={addTyped}>Add</Button>
        </div>
      </div>
    </div>
  )
}
