'use client'

/**
 * The accounts that can publish, above the calendar: one equal tile per account (logo, name on one line, one short status). Clicking a tile narrows the whole screen to that account
 * (click again to let it go). Accounts that cannot publish are not shown here and are not talked about: the strip is for the ones in use. The one exception is when NO account can
 * publish: then one calm line takes the place of the tiles, with the way to the Connectors screen for an administrator.
 */
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import { accountLabel } from '@/lib/social/account-label'
import { accountHealth, accountName } from '@/lib/social/workspace-accounts'
import type { SocialAccount } from '@/services/social'
import { platformLabel } from './social-platform'
import { AccountBadge, HealthMark } from './social-account-badge'
import { SocialAccountsNotice } from './social-accounts-notice'
import { EASE, FOCUS_RING } from './social-composer-tones'

export function SocialAccountStrip({ accounts, selectedIds, now, canDecide, onToggle, onClear }: {
  accounts: readonly SocialAccount[]
  selectedIds: readonly number[]
  now: Date
  canDecide: boolean
  onToggle: (connectorId: number) => void
  onClear: () => void
}) {
  if (accounts.length === 0) return null
  const ready = accounts.filter((account) => account.ready)
  if (ready.length === 0) {
    return (
      <section aria-label="Connected accounts">
        <SocialAccountsNotice lead="No account can publish yet." follow={canDecide ? undefined : 'Ask an administrator to switch publishing on.'} fix={canDecide} />
      </section>
    )
  }
  const shown = ready.filter((account) => selectedIds.includes(account.id)).length

  return (
    <section aria-label="Connected accounts" className="space-y-2">
      <ul className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,11.5rem),1fr))] gap-2">
        {ready.map((account) => {
          const health = accountHealth(account, now)
          const name = accountName(account)
          const pressed = selectedIds.includes(account.id)
          return (
            <li key={account.id} className="flex min-w-0">
              <button
                type="button"
                aria-pressed={pressed}
                aria-label={`${platformLabel(account.platform)} ${name}: ${health.label}`}
                title={`${health.detail} ${pressed ? 'Click to show every account again.' : 'Click to show only this account.'}`}
                onClick={() => onToggle(account.id)}
                className={cn(
                  'flex h-16 w-full min-w-0 items-center gap-3 rounded-xl border p-3 text-left',
                  EASE,
                  FOCUS_RING,
                  pressed ? 'border-primary bg-primary/[0.06] ring-1 ring-primary/25' : 'border-border bg-card hover:border-input hover:bg-accent/50',
                )}
              >
                <AccountBadge platform={account.platform} />
                <span className="min-w-0 flex-1">
                  <span translate="no" className="block truncate text-sm font-medium leading-5 text-foreground">{accountLabel(name)}</span>
                  <HealthMark kind={health.kind}>{health.label}</HealthMark>
                </span>
              </button>
            </li>
          )
        })}
      </ul>

      {selectedIds.length > 0 && (
        <div className="flex items-center justify-between gap-3 px-1 text-sm text-muted-foreground">
          <span>Showing {shown} of {ready.length} {ready.length === 1 ? 'account' : 'accounts'}</span>
          <Button type="button" variant="ghost" size="lg" className="max-sm:h-11" onClick={onClear}>Show every account</Button>
        </div>
      )}
    </section>
  )
}
