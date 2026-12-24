'use client'

import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'
import { formatLevel } from '@/lib/competency/capability-report'
import { cn } from '@/lib/utils'
import type { KasbaRatingItem } from '@/services/organization/employee-profile-service'
import { sentenceOf, statusOf } from '../profile/shared'
import { itemTitle, itemWeight, provenanceText, typeWord } from './competency-model'
import { RatingScale } from './rating-scale'

/** The sentence for a rating the server refused. */
export function ratingProblem(cause: unknown): string {
  return statusOf(cause) === 403 ? 'You are not allowed to rate this person.' : sentenceOf(cause, 'That rating could not be saved.')
}

/**
 * The items a competency is made of, each with the rating given, its weight in the competency, who rated it and the note. HR rates by picking a number; the note is saved with
 * the rating it belongs to (see `noteToSend`). Anybody else sees the same list without controls.
 */
export function RatedItems({ items, flaggedItems, canEdit, onSave }: {
  items: ReadonlyArray<KasbaRatingItem>
  /** The items the server lists as mandatory and below the target. */
  flaggedItems: ReadonlySet<number>
  canEdit: boolean
  onSave: (item: KasbaRatingItem, rating: number, note?: string) => Promise<void>
}) {
  if (items.length === 0) return <p className="text-sm text-muted-foreground">This competency has no items to rate yet.</p>

  return (
    <ul className="divide-y divide-border border-y border-border">
      {items.map((item) => <RatedItem key={item.kasba_item_id} item={item} flagged={flaggedItems.has(item.kasba_item_id)} canEdit={canEdit} onSave={onSave} />)}
    </ul>
  )
}

function RatedItem({ item, flagged, canEdit, onSave }: {
  item: KasbaRatingItem
  flagged: boolean
  canEdit: boolean
  onSave: (item: KasbaRatingItem, rating: number, note?: string) => Promise<void>
}) {
  const [saving, setSaving] = useState(false)
  const [problem, setProblem] = useState('')
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState('')
  const title = itemTitle(item)
  const provenance = item.rating != null ? provenanceText(item) : ''

  const save = async (rating: number, note?: string) => {
    setSaving(true)
    setProblem('')
    try {
      await onSave(item, rating, note)
      setEditing(false)
    } catch (cause) {
      setProblem(ratingProblem(cause))
    } finally {
      setSaving(false)
    }
  }

  return (
    <li className="space-y-2 py-3">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <span className="w-20 shrink-0 text-xs text-muted-foreground">{typeWord(item.kasba_type)}</span>
        <span className={cn('min-w-[10rem] flex-1 break-words text-sm', item.title_missing ? 'italic text-destructive' : 'text-foreground')}>{title}</span>
        <span className="text-xs tabular-nums text-muted-foreground">Weight {itemWeight(item)}</span>
        {flagged && <span className="text-xs text-destructive">Mandatory, below target</span>}
        {canEdit ? (
          <div className="flex items-center gap-3">
            <RatingScale label={title} value={item.rating} disabled={saving} onPick={(level) => { void save(level) }} />
            <span className="w-24 text-xs text-muted-foreground">{item.rating == null ? 'Not assessed' : ''}</span>
          </div>
        ) : (
          <span className="text-sm tabular-nums text-foreground">{item.rating == null ? 'Not assessed' : `Level ${formatLevel(item.rating)}`}</span>
        )}
      </div>

      {(provenance || item.note) && (
        <div className="space-y-1 pl-24">
          {provenance && <p className="text-xs text-muted-foreground">{provenance}</p>}
          {item.note && !editing && <p className="break-words text-sm text-foreground">“{item.note}”</p>}
        </div>
      )}

      {canEdit && !editing && (
        <div className="pl-24">
          <Button type="button" variant="ghost" size="sm" disabled={saving} aria-label={`${item.note ? 'Edit note on' : 'Add note to'} ${title}`} onClick={() => { setDraft(item.note ?? ''); setEditing(true) }}>
            {item.note ? 'Edit note' : 'Add note'}
          </Button>
        </div>
      )}

      {canEdit && editing && (
        <div className="space-y-2 pl-24">
          <Textarea value={draft} maxLength={2000} rows={2} size="sm" aria-label={`Note for ${title}`} className="transition-colors" placeholder="What did you see that supports this rating?" onChange={(event) => setDraft(event.target.value)} />
          <div className="flex flex-wrap items-center gap-3">
            {/* A note belongs to a rating: without one there is nothing for it to be attached to. */}
            <Button type="button" size="sm" disabled={item.rating == null || saving} onClick={() => { void save(item.rating as number, draft.trim()) }}>Save note</Button>
            <Button type="button" variant="ghost" size="sm" disabled={saving} onClick={() => setEditing(false)}>Cancel</Button>
            {item.rating == null && <span className="text-xs text-muted-foreground">Rate this item first.</span>}
          </div>
        </div>
      )}

      {problem && <p role="alert" className="pl-24 text-sm text-destructive">{problem}</p>}
    </li>
  )
}
