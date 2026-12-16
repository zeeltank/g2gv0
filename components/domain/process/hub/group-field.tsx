'use client'

import { useId, useMemo, useState } from 'react'
import { Plus } from 'lucide-react'

import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { SearchableSelect } from '@/components/ui/searchable-select'
import { messageOf } from '@/lib/process/errors'
import type { CatalogGroup } from '@/lib/process/types'
import { Glyph } from '../glyph'
import { TEXT_DANGER } from '../tone'

/**
 * A process's group: a searchable list of the standard groups and this organisation's own, with a way to make a new one without leaving the form.
 *
 * "Create a group" opens one line (a name and a button) under the list, because the person who needs it has just failed to find theirs and typing it where they are is the
 * shortest way on. The new group is made at once, comes back from the server with its key, and is chosen. A group made here belongs to no module, so any module may use it.
 */
export function GroupField({ groups, value, onChange, onCreate, disabled = false }: { groups: CatalogGroup[]; value: string; onChange: (key: string) => void; onCreate: (label: string) => Promise<CatalogGroup>; disabled?: boolean }) {
  const labelId = useId()
  const [creating, setCreating] = useState(false)
  const [draft, setDraft] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const options = useMemo(
    () => [{ value: '', label: 'No group' }, ...groups.map((group) => ({ value: group.key, label: group.label, hint: group.is_custom ? 'Your group' : null }))],
    [groups],
  )

  const create = async () => {
    const label = draft.trim()
    if (!label || busy) return
    setBusy(true)
    setError(null)

    try {
      const group = await onCreate(label)
      onChange(group.key)
      setCreating(false)
      setDraft('')
    } catch (cause) {
      setError(messageOf(cause, 'The group could not be created.'))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <p id={labelId} className="text-sm font-medium text-foreground">
        Group
      </p>
      <SearchableSelect options={options} value={value} onChange={onChange} aria-label="Group" placeholder="Choose a group" searchPlaceholder="Search groups" emptyMessage="No group has that name" disabled={disabled} />

      {creating ? (
        <div className="mt-1 flex flex-wrap items-center gap-2">
          <Input
            aria-label="Name of the new group"
            autoComplete="off"
            value={draft}
            maxLength={191}
            placeholder="For example, Vendor checks"
            onChange={(event) => setDraft(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter') {
                event.preventDefault()
                void create()
              }
              if (event.key === 'Escape') {
                event.stopPropagation()
                setCreating(false)
              }
            }}
            className="min-w-0 flex-1"
          />
          <Button type="button" size="sm" onClick={() => void create()} disabled={busy || draft.trim() === ''}>
            {busy ? 'Creating…' : 'Create group'}
          </Button>
          <Button type="button" size="sm" variant="ghost" onClick={() => setCreating(false)} disabled={busy}>
            Cancel
          </Button>
          {error ? (
            <p role="alert" className={`w-full text-xs ${TEXT_DANGER}`}>
              {error}
            </p>
          ) : null}
        </div>
      ) : (
        <Button type="button" variant="ghost" size="sm" className="-ml-2 w-fit text-muted-foreground" onClick={() => setCreating(true)} disabled={disabled}>
          <Glyph icon={Plus} />
          Create a group
        </Button>
      )}
    </div>
  )
}
