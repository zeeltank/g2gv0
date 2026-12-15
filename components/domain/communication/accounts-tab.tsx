'use client'

import { useState } from 'react'
import { AlertCircle, CheckCircle2, Plus } from 'lucide-react'

import { Button } from '@/components/ui/button'
import { ErrorState } from '@/components/ui/error-state'
import { Input } from '@/components/ui/input'
import { Skeleton } from '@/components/ui/skeleton'
import { Field, useConfirm } from '@/components/shared/scaffolds'
import { connectionStatusWord, editChannelOf, groupAccounts, type AccountGroup } from '@/lib/communication/accounts'
import type { AccountChannel, AccountsPayload, AccountTestResult, CommunicationAccount } from '@/lib/communication/types'
import { PlatformApiError, describePlatformError } from '@/lib/platform/client'
import { deleteAccount, fetchAccounts, testAccount, updateAccount } from '@/services/communication'

import { AccountDrawer } from './account-drawer'
import { AccountStateBadge } from './state-badge'
import { useLoad } from './use-load'

interface TestState {
  running: boolean
  result: AccountTestResult | null
  /** A sentence when the test could not be run at all, which is not the same as a test that ran and failed. */
  error: string | null
  /** The server asked for an address or number to send the test to. */
  needsTarget: string | null
}

const IDLE: TestState = { running: false, result: null, error: null, needsTarget: null }

function AccountRow({
  account,
  moduleKey,
  onEdit,
  onSwitch,
  onRemove,
}: {
  account: CommunicationAccount
  moduleKey?: string
  onEdit: (account: CommunicationAccount) => void
  onSwitch: (account: CommunicationAccount) => void
  onRemove: (account: CommunicationAccount) => void
}) {
  const [test, setTest] = useState<TestState>(IDLE)
  const [target, setTarget] = useState('')

  async function runTest(to?: string) {
    setTest({ ...IDLE, running: true })

    try {
      const result = await testAccount(account.key, to, moduleKey)
      setTest({ ...IDLE, result })
    } catch (cause) {
      // A 422 on `to` means "send it to whom?": the person types an address or number and tries again, here in the row.
      const needsTarget = cause instanceof PlatformApiError ? (cause.fieldErrors.to?.[0] ?? null) : null
      setTest({ ...IDLE, error: describePlatformError(cause, 'The test could not be run. Check your connection and try again.'), needsTarget })
    }
  }

  const channel = editChannelOf(account)
  const switchedOff = account.state === 'disabled'
  const problem = account.last_error_sentence && account.last_error_sentence !== account.state_sentence ? account.last_error_sentence : null

  return (
    <li className="rounded-lg border border-border bg-card p-4">
      <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-2">
        <div className="min-w-0">
          <p className="break-words font-medium text-foreground">{account.label}</p>
          {account.identity && <p className="break-all text-sm text-muted-foreground">{account.identity}</p>}
        </div>
        <AccountStateBadge account={account} />
      </div>

      <p className="mt-2 text-sm text-foreground">{account.state_sentence}</p>
      {problem && <p className="mt-1 text-sm text-destructive">{problem}</p>}

      <dl className="mt-3 grid gap-x-6 gap-y-1 text-xs text-muted-foreground sm:grid-cols-3">
        <div>
          <dt>Last success</dt>
          <dd className="text-foreground">{account.last_ok_at_label ?? 'None yet'}</dd>
        </div>
        <div>
          <dt>Sent in the last 7 days</dt>
          <dd className="text-foreground">{account.sent_7d}</dd>
        </div>
        <div>
          <dt>Used by</dt>
          <dd className="text-foreground">{account.used_by.length > 0 ? account.used_by.map((use) => use.label).join(', ') : 'Nothing yet'}</dd>
        </div>
      </dl>

      <div className="mt-3 flex flex-wrap gap-2">
        {account.can.test && (
          <Button type="button" variant="outline" className="min-h-10" disabled={test.running} onClick={() => void runTest()}>
            {test.running ? 'Testing…' : 'Test'}
          </Button>
        )}
        {account.can.edit && channel !== null && (
          <Button type="button" variant="outline" className="min-h-10" onClick={() => onEdit(account)}>
            Edit
          </Button>
        )}
        {account.can.disable && (
          <Button type="button" variant="outline" className="min-h-10" onClick={() => onSwitch(account)}>
            {switchedOff ? 'Switch on' : 'Switch off'}
          </Button>
        )}
        {account.can.delete && (
          <Button type="button" variant="outline" className="min-h-10" onClick={() => onRemove(account)}>
            Remove
          </Button>
        )}
      </div>

      {/* Always in the page, so a screen reader hears the answer when it arrives. */}
      <div aria-live="polite" className="mt-3 text-sm">
        {test.result && (
          <p className="flex items-start gap-2">
            {test.result.ok
              ? <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-success" aria-hidden="true" />
              : <AlertCircle className="mt-0.5 size-4 shrink-0 text-destructive" aria-hidden="true" />}
            <span>
              <span className="font-medium">{test.result.ok ? 'The test worked. ' : 'The test failed. '}</span>
              {test.result.sentence}
              <span className="block text-xs text-muted-foreground">Checked {test.result.checked_at_label}</span>
            </span>
          </p>
        )}
        {test.error && (
          <p className="flex items-start gap-2 text-destructive">
            <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
            <span>{test.error}</span>
          </p>
        )}
      </div>

      {test.needsTarget !== null && (
        <form
          className="mt-3 flex flex-wrap items-end gap-2"
          onSubmit={(event) => {
            event.preventDefault()
            void runTest(target.trim())
          }}
        >
          <div className="min-w-0 flex-1 basis-56">
            <Field label="Send the test to" hint="Your own address or number, or one on the test list.">
              {(control) => <Input {...control} className="h-10" value={target} onChange={(event) => setTarget(event.target.value)} />}
            </Field>
          </div>
          <Button type="submit" className="min-h-10" disabled={test.running || target.trim() === ''}>Try again</Button>
        </form>
      )}
    </li>
  )
}

function GroupBlock({
  group,
  moduleKey,
  onAdd,
  onEdit,
  onSwitch,
  onRemove,
}: {
  group: AccountGroup
  moduleKey?: string
  onAdd: (channel: AccountChannel) => void
  onEdit: (account: CommunicationAccount) => void
  onSwitch: (account: CommunicationAccount) => void
  onRemove: (account: CommunicationAccount) => void
}) {
  const headingId = `communication-group-${group.id}`

  return (
    <section aria-labelledby={headingId} className="space-y-3">
      <div>
        <h2 id={headingId} className="text-base font-semibold text-foreground">{group.title}</h2>
        <p className="text-sm text-muted-foreground">{group.about}</p>
      </div>

      {group.accounts.length > 0 ? (
        <ul className="space-y-3">
          {group.accounts.map((account) => (
            <AccountRow key={account.key} account={account} moduleKey={moduleKey} onEdit={onEdit} onSwitch={onSwitch} onRemove={onRemove} />
          ))}
        </ul>
      ) : (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-dashed border-border p-4">
          <p className="text-sm text-muted-foreground">Nothing is set up for {group.title} yet.</p>
          {group.addChannel && (
            <Button type="button" variant="outline" className="min-h-10" onClick={() => onAdd(group.addChannel as AccountChannel)}>
              Add {group.title}
            </Button>
          )}
        </div>
      )}
    </section>
  )
}

/**
 * Accounts: every place a message can be sent from, grouped by channel.
 *
 * A secret is never on this screen: the API sends the identity already masked and no secret at all, and the add and edit forms treat every secret as write-only.
 * A Test result is drawn in the row it was run from, as a sentence with the time, in a live region.
 */
export function AccountsTab({ module: moduleKey }: { module?: string }) {
  const accounts = useLoad<AccountsPayload>(() => fetchAccounts(moduleKey), 'The accounts could not be loaded.', moduleKey ?? '')
  const { confirm, confirmDialog } = useConfirm()
  const [drawer, setDrawer] = useState<{ account: CommunicationAccount | null; channel: AccountChannel } | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [problem, setProblem] = useState<string | null>(null)

  const data = accounts.data

  function replaceInList(next: CommunicationAccount, created: boolean) {
    if (!data) return

    accounts.set({
      ...data,
      accounts: created ? [...data.accounts, next] : data.accounts.map((row) => (row.key === next.key ? next : row)),
    })
  }

  async function switchAccount(account: CommunicationAccount) {
    const turningOff = account.state !== 'disabled'

    if (turningOff) {
      const yes = await confirm({
        title: `Switch off ${account.label}?`,
        description: 'Nothing will be sent through it until you switch it on again. Its settings are kept.',
        confirmLabel: 'Switch off',
        tone: 'default',
      })
      if (!yes) return
    }

    setProblem(null)
    setNotice(null)

    try {
      const answer = await updateAccount(account.key, { fields: { is_active: turningOff ? 0 : 1 } }, moduleKey)
      replaceInList(answer.account, false)
      setNotice(turningOff ? `${account.label} is switched off.` : `${account.label} is switched on.`)
    } catch (cause) {
      setProblem(describePlatformError(cause, `${account.label} could not be changed. Check your connection and try again.`))
    }
  }

  async function removeAccount(account: CommunicationAccount) {
    const users = account.used_by.map((use) => use.label)
    const yes = await confirm({
      title: `Remove ${account.label}?`,
      description: users.length > 0
        ? `Messages for ${users.join(', ')} will stop going out through it. Anything that used only this account falls back to the organisation default, if there is one.`
        : 'Nothing uses it at the moment. It will be removed from this list.',
      confirmLabel: 'Remove',
    })
    if (!yes) return

    setProblem(null)
    setNotice(null)

    try {
      await deleteAccount(account.key, moduleKey)
      if (data) accounts.set({ ...data, accounts: data.accounts.filter((row) => row.key !== account.key) })
      setNotice(`${account.label} is removed.`)
    } catch (cause) {
      setProblem(describePlatformError(cause, `${account.label} could not be removed. Check your connection and try again.`))
    }
  }

  if (accounts.loading && !data) {
    return (
      <div className="space-y-3" aria-busy="true">
        <Skeleton className="h-28 w-full" />
        <Skeleton className="h-28 w-full" />
      </div>
    )
  }

  if (!data) {
    return <ErrorState title="The accounts could not be loaded" description={accounts.error ?? 'Check your connection and try again.'} retry={accounts.reload} />
  }

  const groups = groupAccounts(data.accounts, data.options.channels)
  const firstAddable = data.options.channels[0] ?? null

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="max-w-2xl text-sm text-muted-foreground">
          The accounts messages are sent from. Test one to see that it can send. Passwords and keys are saved encrypted and are never shown again.
        </p>
        {firstAddable && (
          <Button type="button" className="min-h-10" onClick={() => setDrawer({ account: null, channel: firstAddable })}>
            <Plus aria-hidden="true" />
            Add account
          </Button>
        )}
      </div>

      <div aria-live="polite">
        {notice && <p className="text-sm text-foreground">{notice}</p>}
        {problem && <p className="text-sm text-destructive">{problem}</p>}
        {accounts.error && <p className="text-sm text-muted-foreground">The list could not be refreshed. What is shown may be out of date.</p>}
      </div>

      {groups.map((group) => (
        <GroupBlock
          key={group.id}
          group={group}
          moduleKey={moduleKey}
          onAdd={(channel) => setDrawer({ account: null, channel })}
          onEdit={(account) => {
            const channel = editChannelOf(account)
            if (channel) setDrawer({ account, channel })
          }}
          onSwitch={(account) => void switchAccount(account)}
          onRemove={(account) => void removeAccount(account)}
        />
      ))}

      {data.other_connections.length > 0 && (
        <details className="rounded-lg border border-border px-4 py-3">
          <summary className="min-h-6 cursor-pointer text-sm font-medium text-foreground">Other connections ({data.other_connections.length})</summary>
          <ul className="mt-3 space-y-1 text-sm">
            {data.other_connections.map((connection) => (
              <li key={connection.key} className="flex flex-wrap justify-between gap-2">
                <span className="text-foreground">{connection.label}</span>
                <span className="text-muted-foreground">{connectionStatusWord(connection.status)}</span>
              </li>
            ))}
          </ul>
        </details>
      )}

      {drawer && (
        <AccountDrawer
          // A new drawer for each account or channel it opens on, so no typed text carries over from the one before.
          key={drawer.account?.key ?? `add-${drawer.channel}`}
          account={drawer.account}
          startChannel={drawer.channel}
          emailModules={data.options.email_modules}
          channels={data.options.channels}
          moduleKey={moduleKey}
          onClose={() => setDrawer(null)}
          onSaved={(saved, created) => {
            replaceInList(saved, created)
            setNotice(created ? `${saved.label} is added. Use Test to check that it can send.` : `${saved.label} is saved.`)
            setProblem(null)
            setDrawer(null)
          }}
        />
      )}

      {confirmDialog}
    </div>
  )
}
