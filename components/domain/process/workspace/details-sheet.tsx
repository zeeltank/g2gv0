'use client'

import { useState } from 'react'

import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { Field, FormErrorSummary, NativeSelect, RecordDrawer } from '@/components/shared/scaffolds'
import { groupsFor } from '@/lib/process/catalog'
import { createGroup, fetchCatalog, fetchProcess, saveDetails, type DetailsPatch } from '@/lib/process/client'
import { isStale, messageOf, staleMessage } from '@/lib/process/errors'
import type { Catalog, StartPolicy } from '@/lib/process/types'
import { GroupField } from '../hub/group-field'
import { useSource } from '../people'

export interface ProcessMeta {
  name: string
  description: string | null
  group_key: string | null
  group_label: string | null
  start_policy: StartPolicy
}

/**
 * "Details": the name, the group, a line about what the process is for, and who may start it. These are saved on their own (they are not steps), with the same stale-save
 * check as the steps, so renaming a process somebody else has just changed does not overwrite their change.
 */
export function DetailsSheet({
  onClose,
  processId,
  moduleKey,
  meta,
  etag,
  onSaved,
  onStale,
}: {
  onClose: () => void
  processId: number
  moduleKey: string
  meta: ProcessMeta
  etag: string
  onSaved: (next: ProcessMeta, etag: string) => void
  onStale: (message: string) => void
}) {
  const [name, setName] = useState(meta.name)
  const [description, setDescription] = useState(meta.description ?? '')
  const [groupKey, setGroupKey] = useState(meta.group_key ?? '')
  const [policy, setPolicy] = useState<StartPolicy>(meta.start_policy)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [made, setMade] = useState<Catalog['groups']>([])
  const catalog = useSource<Catalog | null>(() => fetchCatalog(), null, 'The groups could not be loaded.', 'details')

  const groups = [...(catalog.value ? groupsFor(catalog.value, moduleKey) : []), ...made.filter((group) => !catalog.value?.groups.some((known) => known.key === group.key))]
  const dirty = name !== meta.name || description !== (meta.description ?? '') || groupKey !== (meta.group_key ?? '') || policy !== meta.start_policy

  const save = async () => {
    if (name.trim() === '') {
      setError('A process needs a name.')
      return
    }
    setBusy(true)
    setError(null)
    const patch: DetailsPatch = { name: name.trim(), description: description.trim() === '' ? null : description.trim(), group_key: groupKey === '' ? null : groupKey, start_policy: policy }

    try {
      const result = await saveDetails(processId, patch, etag)
      const next = result.etag ?? result.detail?.etag ?? (await fetchProcess(processId)).etag
      const label = groups.find((group) => group.key === groupKey)?.label ?? null

      onSaved({ name: patch.name as string, description: patch.description ?? null, group_key: patch.group_key ?? null, group_label: groupKey === '' ? null : label, start_policy: policy }, next)
      onClose()
    } catch (cause) {
      if (isStale(cause)) {
        onStale(staleMessage(cause))
        onClose()
      } else {
        setError(messageOf(cause, 'The details could not be saved.'))
      }
    } finally {
      setBusy(false)
    }
  }

  return (
    <RecordDrawer
      open
      onClose={onClose}
      title="Process details"
      dirty={dirty}
      busy={busy}
      width="md"
      footer={(requestClose) => (
        <>
          <Button type="button" variant="outline" onClick={requestClose} disabled={busy}>
            Cancel
          </Button>
          <Button type="button" onClick={() => void save()} disabled={busy || !dirty}>
            {busy ? 'Saving…' : 'Save details'}
          </Button>
        </>
      )}
    >
      <div className="space-y-5">
        <FormErrorSummary messages={error ? [error] : []} title="The details could not be saved" />
        <Field label="Name" required>
          {(control) => <Input {...control} autoComplete="off" value={name} maxLength={191} onChange={(event) => setName(event.target.value)} />}
        </Field>
        <GroupField
          groups={groups}
          value={groupKey}
          onChange={setGroupKey}
          onCreate={async (label) => {
            const group = await createGroup({ label })
            setMade((previous) => [...previous, group])

            return group
          }}
        />
        <Field label="What it is for" hint="Optional, and one line is enough">
          {(control) => <Textarea {...control} rows={3} maxLength={1000} value={description} onChange={(event) => setDescription(event.target.value)} />}
        </Field>
        <Field label="Who can start it">
          {(control) => (
            <NativeSelect {...control} value={policy} onChange={(event) => setPolicy(event.target.value as StartPolicy)}>
              <option value="builders">Only people who manage processes</option>
              <option value="everyone">Anyone in the organisation</option>
            </NativeSelect>
          )}
        </Field>
      </div>
    </RecordDrawer>
  )
}
