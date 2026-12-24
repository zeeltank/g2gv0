'use client'

import { useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { Loader2, Plus } from 'lucide-react'

import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { HELP_GUIDES_KEY, HELP_LIST_ALL, useHelpGuides } from '@/hooks/use-help-guides'
import { describePlatformError } from '@/lib/platform/client'
import { createEntry, deleteEntry, updateEntry } from '@/services/help-guides'
import type { HelpEntry } from '@/services/help-guides/types'

import { placeText } from './guide-model'
import { HelpPlacementFields } from './help-placement-fields'
import { EMPTY_PLACEMENT, entryToPlacement, isPlacementReady, placementToEntryBody, type HelpPlacementValue } from './help-placement'

/**
 * The "Help guide" tab of a document's detail dialog: where this PDF is placed as a guide, and the way to place, move or take it off.
 *
 * Taking a guide off the Help guide removes the placement only; the document stays in the Document Library (contract 4, DELETE /entries). That is said
 * where the button is, because "Remove" next to a file reads as "delete the file".
 *
 * One document may sit in several places (a guide that applies to two modules), so this lists every placement and lets one more be added.
 */

type Editing = { kind: 'new'; value: HelpPlacementValue } | { kind: 'entry'; id: number; value: HelpPlacementValue } | null

export function HelpGuideDocumentPanel({ documentId, isPdf }: { documentId: number; isPdf: boolean }) {
  const queryClient = useQueryClient()
  const list = useHelpGuides(HELP_LIST_ALL)
  // Placing a document is Help add; changing or removing a placement is each entry's own `can_edit`.
  const canAdd = list.data?.can_add === true
  const placements = (list.data?.entries ?? []).filter((entry) => entry.document_id === documentId)

  const [editing, setEditing] = useState<Editing>(null)
  const [removing, setRemoving] = useState<number | null>(null)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<{ tone: 'ok' | 'error'; text: string } | null>(null)

  const refresh = () => queryClient.invalidateQueries({ queryKey: [HELP_GUIDES_KEY] })

  async function run(work: () => Promise<unknown>, done: string, failed: string) {
    setBusy(true)
    setMessage(null)

    try {
      await work()
      await refresh()
      setEditing(null)
      setRemoving(null)
      setMessage({ tone: 'ok', text: done })
    } catch (cause) {
      setMessage({ tone: 'error', text: describePlatformError(cause, failed) })
    } finally {
      setBusy(false)
    }
  }

  if (!isPdf) {
    return <p className="text-sm text-muted-foreground">Only a PDF can be a Help guide. This document is not a PDF.</p>
  }

  return (
    <div className="space-y-4">
      <p className="text-sm text-muted-foreground">
        A Help guide appears under the module you choose, in the Help guide screen and in the Help panel. The guide is this document, so a new version of the
        file shows there too.
      </p>

      <div aria-live="polite">
        {message && (
          <p role={message.tone === 'error' ? 'alert' : 'status'} className={message.tone === 'error' ? 'text-sm text-destructive' : 'text-sm text-foreground'}>
            {message.text}
          </p>
        )}
      </div>

      {list.isLoading ? (
        <p role="status" className="flex items-center gap-2 text-sm text-muted-foreground">
          <Loader2 className="size-4 animate-spin" aria-hidden="true" />
          Loading…
        </p>
      ) : placements.length === 0 && editing === null ? (
        <p className="text-sm text-foreground">Not a Help guide yet.</p>
      ) : (
        <ul className="divide-y divide-border rounded-lg border border-border">
          {placements.map((entry) => (
            <PlacementItem
              key={entry.id}
              entry={entry}
              busy={busy}
              editing={editing?.kind === 'entry' && editing.id === entry.id ? editing : null}
              removing={removing === entry.id}
              onEdit={() => {
                setMessage(null)
                setEditing({ kind: 'entry', id: entry.id, value: entryToPlacement(entry) })
              }}
              onChange={(value) => setEditing({ kind: 'entry', id: entry.id, value })}
              onCancel={() => setEditing(null)}
              onSave={(value) => void run(() => updateEntry(entry.id, placementToEntryBody(value)), 'Saved.', 'The change could not be saved.')}
              onAskRemove={() => setRemoving(entry.id)}
              onCancelRemove={() => setRemoving(null)}
              onRemove={() => void run(() => deleteEntry(entry.id), 'Removed from the Help guide. The document is still in the library.', 'It could not be removed.')}
            />
          ))}
        </ul>
      )}

      {editing?.kind === 'new' ? (
        <div className="space-y-3 rounded-lg border border-border p-3">
          <HelpPlacementFields value={editing.value} onChange={(value) => setEditing({ kind: 'new', value })} disabled={busy} />
          <div className="flex flex-wrap gap-2">
            <Button
              className="h-10 px-4"
              disabled={busy || !isPlacementReady(editing.value)}
              onClick={() =>
                void run(
                  () => createEntry({ document_id: documentId, ...placementToEntryBody(editing.value) }),
                  editing.value.publishNow ? 'Published. Readers can find it now.' : 'Saved as a draft. Only people who edit guides can see it.',
                  'It could not be added.',
                )
              }
            >
              {busy ? <Loader2 className="animate-spin" aria-hidden="true" /> : null}
              Add to Help guide
            </Button>
            <Button variant="ghost" className="h-10 px-4" disabled={busy} onClick={() => setEditing(null)}>
              Cancel
            </Button>
          </div>
        </div>
      ) : (
        editing === null &&
        canAdd && (
          <Button
            variant="outline"
            className="h-10 px-4"
            onClick={() => {
              setMessage(null)
              setEditing({ kind: 'new', value: { ...EMPTY_PLACEMENT } })
            }}
          >
            <Plus aria-hidden="true" />
            {placements.length === 0 ? 'Add to Help guide' : 'Add to another place'}
          </Button>
        )
      )}
    </div>
  )
}

function PlacementItem({
  entry,
  busy,
  editing,
  removing,
  onEdit,
  onChange,
  onCancel,
  onSave,
  onAskRemove,
  onCancelRemove,
  onRemove,
}: {
  entry: HelpEntry
  busy: boolean
  editing: { value: HelpPlacementValue } | null
  removing: boolean
  onEdit: () => void
  onChange: (value: HelpPlacementValue) => void
  onCancel: () => void
  onSave: (value: HelpPlacementValue) => void
  onAskRemove: () => void
  onCancelRemove: () => void
  onRemove: () => void
}) {
  if (editing) {
    return (
      <li className="space-y-3 p-3">
        <HelpPlacementFields value={editing.value} onChange={onChange} disabled={busy} />
        <div className="flex flex-wrap gap-2">
          <Button className="h-10 px-4" disabled={busy || !isPlacementReady(editing.value)} onClick={() => onSave(editing.value)}>
            {busy ? <Loader2 className="animate-spin" aria-hidden="true" /> : null}
            Save
          </Button>
          <Button variant="ghost" className="h-10 px-4" disabled={busy} onClick={onCancel}>
            Cancel
          </Button>
        </div>
      </li>
    )
  }

  return (
    <li className="space-y-2 p-3">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="text-sm font-medium break-words text-foreground">{placeText(entry)}</p>
          <p className="mt-0.5 text-xs text-muted-foreground">{entry.content_type_label}</p>
          {entry.summary && <p className="mt-1 text-sm text-muted-foreground">{entry.summary}</p>}
        </div>
        <Badge variant={entry.status === 'published' ? 'success' : 'muted'} className="shrink-0">
          {entry.status === 'published' ? 'Published' : 'Draft'}
        </Badge>
      </div>

      {removing ? (
        <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Confirm removal">
          <span className="text-sm text-foreground">Remove it from the Help guide? The document stays in the library.</span>
          <Button variant="destructive" className="h-10 px-4" disabled={busy} onClick={onRemove}>
            Remove
          </Button>
          <Button variant="ghost" className="h-10 px-4" disabled={busy} onClick={onCancelRemove}>
            Keep it
          </Button>
        </div>
      ) : entry.can_edit ? (
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" className="h-10 px-4" onClick={onEdit}>
            Edit
          </Button>
          <Button variant="ghost" className="h-10 px-4" onClick={onAskRemove}>
            Remove from Help guide
          </Button>
        </div>
      ) : null}
    </li>
  )
}
