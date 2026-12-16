'use client'

import { useState } from 'react'

import { Input } from '@/components/ui/input'
import { Field } from '@/components/shared/scaffolds'
import { startRun } from '@/lib/process/client'
import { messageOf } from '@/lib/process/errors'
import { newKey } from '@/lib/process/steps'
import { ActionDialog } from '../action-dialog'

/**
 * "Start": one use of a published process, for a person or a thing. One optional field says what it is about; nothing else is asked. The run is named after its process (the name
 * is what a person sees in lists that have no room for more), and the page of the run is titled by what it is about when that was said.
 *
 * The key that makes a start safe to repeat is made when the dialog opens, not when the button is pressed, so a double click or a second try after a slow answer starts one
 * run. The dialog is rendered only while it is open, so every opening gets a new key.
 */
export function StartRunDialog({ processId, processName, onClose, onStarted }: { processId: number; processName: string; onClose: () => void; onStarted: (runId: number) => void }) {
  const [key] = useState(() => newKey())
  const [about, setAbout] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const start = async () => {
    setBusy(true)
    setError(null)

    try {
      const runId = await startRun(processId, { subject_label: about, name: processName, idempotency_key: key })
      if (runId > 0) onStarted(runId)
      else setError('The run was started, but its page could not be opened. Find it under Runs.')
    } catch (cause) {
      setError(messageOf(cause, 'The run could not be started.'))
    } finally {
      setBusy(false)
    }
  }

  return (
    <ActionDialog open onClose={onClose} title="Start a run" description={`Each step of “${processName}” goes to its person in turn.`} confirmLabel="Start" busy={busy} error={error} onConfirm={() => void start()}>
      <Field label="What or who is it about?" hint="Optional. It shows on the run and on every task it makes.">
        {(control) => <Input {...control} autoComplete="off" value={about} maxLength={191} placeholder="For example, Asha Verma joins on 4 January" onChange={(event) => setAbout(event.target.value)} />}
      </Field>
    </ActionDialog>
  )
}
