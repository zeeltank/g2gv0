'use client'

import { useMemo, useState } from 'react'
import { Button } from '@/components/ui/button'
import { useConfirm } from '@/components/shared/scaffolds/use-confirm'
import { useReturnFocus } from '@/hooks/use-return-focus'
import { getLaravelContext } from '@/lib/laravel-context'
import {
  employeeRecordService,
  type EmergencyContact,
  type EmergencyContactList,
  type EmployeeRecordOptions,
} from '@/services/organization/employee-record'
import { EmergencyContactDialog } from './emergency-contact-dialog'
import { limitSentence, numberText, relationText } from './emergency-model'
import { Loading, PlainState, SectionHead } from './parts'
import { dataOf, readProblem, sentenceOf } from './shared'
import { useLoaded } from './use-loaded'

type Everything = { list: EmergencyContactList; options: EmployeeRecordOptions }

/**
 * The people to call if something happens. It reads and writes by itself (each add, change and removal is its own request, so it has no Save button and takes no part in the
 * Profile's unsaved changes). Who may change it is the server's answer (`can_edit`): the person themselves, or HR.
 */
export function EmergencyContactsSection({ employeeId, onNotice, onChanged }: {
  employeeId: number
  onNotice: (message: string) => void
  /** Something was added, changed or removed: the History tab is read again. */
  onChanged?: () => void
}) {
  const context = useMemo(() => getLaravelContext(), [])
  const { state, reload, refreshing } = useLoaded<Everything>(`contacts-${employeeId}`, async () => {
    const [list, options] = await Promise.all([
      employeeRecordService.emergencyContacts.list(context, employeeId),
      employeeRecordService.options(context),
    ])
    return { list: dataOf(list), options: dataOf(options) }
  })

  const [dialog, setDialog] = useState<{ contact: EmergencyContact | null } | null>(null)
  const [busy, setBusy] = useState(false)
  const { confirm, confirmDialog } = useConfirm()
  const { remember, onCloseAutoFocus } = useReturnFocus()

  const remove = async (contact: EmergencyContact) => {
    const yes = await confirm({
      title: `Remove ${contact.full_name}?`,
      description: 'They will no longer be listed as an emergency contact.',
      confirmLabel: 'Remove',
    })
    if (!yes) return
    setBusy(true)
    try {
      await employeeRecordService.emergencyContacts.remove(context, employeeId, contact.id)
      onNotice('Contact removed')
      onChanged?.()
      reload()
    } catch (cause) {
      onNotice(sentenceOf(cause, 'Could not remove this contact'))
    } finally {
      setBusy(false)
    }
  }

  const saved = async (message: string) => {
    setDialog(null)
    onNotice(message)
    onChanged?.()
    reload()
  }

  const head = <SectionHead title="Emergency contacts" purpose="People to call if something happens." />

  if (state.status === 'loading') return <div className="space-y-5">{head}<Loading>Loading emergency contacts…</Loading></div>

  if (state.status === 'failed') {
    return (
      <div className="space-y-5">
        {head}
        <PlainState tone="error" action={<Button type="button" variant="outline" size="sm" onClick={reload}>Try again</Button>}>
          {readProblem(state.cause, 'Emergency contacts could not be loaded')}
        </PlainState>
      </div>
    )
  }

  const { list, options } = state.value
  const max = list.max || options.limits.emergency_contacts
  const full = list.items.length >= max

  return (
    <div className="space-y-5" aria-busy={refreshing || busy}>
      {head}

      {list.can_edit && (
        <div className="flex flex-wrap items-center gap-3">
          {full
            ? <p className="text-sm text-muted-foreground">{limitSentence(max)}</p>
            : <Button type="button" size="sm" onClick={(event) => { remember(event.currentTarget); setDialog({ contact: null }) }}>Add contact</Button>}
        </div>
      )}

      {list.items.length === 0 ? (
        <PlainState>{list.can_edit ? 'No emergency contacts yet.' : 'No emergency contacts have been added.'}</PlainState>
      ) : (
        <ul className="divide-y divide-border border-y border-border">
          {list.items.map((contact) => (
            <li key={contact.id} className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2 py-3">
              <div className="min-w-0 space-y-1">
                <p className="flex flex-wrap items-baseline gap-x-2 text-sm font-medium text-foreground">
                  <span className="break-words">{contact.full_name}</span>
                  {contact.is_primary && <span className="text-xs font-normal text-muted-foreground">Main contact</span>}
                </p>
                <p className="text-sm text-muted-foreground">
                  {relationText(contact)} · <span className="tabular-nums">{numberText(contact.phone_country_code, contact.phone_number)}</span>
                </p>
                {contact.alt_phone_number && (
                  <p className="text-sm text-muted-foreground">
                    Second number <span className="tabular-nums">{numberText(contact.alt_phone_country_code, contact.alt_phone_number)}</span>
                  </p>
                )}
                {contact.email && <p className="break-all text-sm text-muted-foreground">{contact.email}</p>}
              </div>

              {list.can_edit && (
                <div className="flex shrink-0 gap-1">
                  <Button type="button" variant="ghost" size="sm" disabled={busy} aria-label={`Edit ${contact.full_name}`} onClick={(event) => { remember(event.currentTarget); setDialog({ contact }) }}>Edit</Button>
                  <Button type="button" variant="ghost" size="sm" disabled={busy} aria-label={`Remove ${contact.full_name}`} onClick={() => { void remove(contact) }}>Remove</Button>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}

      {dialog && (
        <EmergencyContactDialog
          key={dialog.contact?.id ?? 'new'}
          contact={dialog.contact}
          options={options}
          employeeId={employeeId}
          isFirst={list.items.length === 0}
          onClose={() => setDialog(null)}
          onSaved={saved}
          onCloseAutoFocus={onCloseAutoFocus}
        />
      )}
      {confirmDialog}
    </div>
  )
}
