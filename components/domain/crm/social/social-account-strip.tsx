'use client'

/**
 * The connected accounts, each with a small health word, above the calendar. Clicking an account narrows the whole screen to it (click again to let it go). Accounts that need an
 * administrator (a permission that ends soon, one that must be renewed, one never switched on) are named in one calm line under the strip, with the way to fix it.
 */
import Link from 'next/link'
import type { ComponentType } from 'react'
import { CheckCircle2, CircleSlash, Clock, TriangleAlert } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import { accountHealth, accountName, accountsNeedingAttention, attentionSentence, type AccountHealthKind } from '@/lib/social/workspace-accounts'
import type { SocialAccount } from '@/services/social'
import { PlatformIcon } from './social-platform'

type IconComponent = ComponentType<{ className?: string }>

const HEALTH_ICON: Record<AccountHealthKind, { Icon: IconComponent; tone: string }> = {
  ready: { Icon: CheckCircle2, tone: 'text-[color-mix(in_oklab,var(--success)_60%,var(--foreground))]' },
  expiring: { Icon: Clock, tone: 'text-[color-mix(in_oklab,var(--warning)_55%,var(--foreground))]' },
  renew: { Icon: TriangleAlert, tone: 'text-[color-mix(in_oklab,var(--destructive)_55%,var(--foreground))]' },
  not_enabled: { Icon: CircleSlash, tone: 'text-muted-foreground' },
}

const HEALTH_TEXT: Record<AccountHealthKind, string> = {
  ready: 'text-muted-foreground',
  expiring: 'text-[color-mix(in_oklab,var(--warning)_55%,var(--foreground))]',
  renew: 'text-[color-mix(in_oklab,var(--destructive)_55%,var(--foreground))]',
  not_enabled: 'text-muted-foreground',
}

export function SocialAccountStrip({ accounts, selectedIds, now, canDecide, onToggle, onClear }: {
  accounts: readonly SocialAccount[]
  selectedIds: readonly number[]
  now: Date
  canDecide: boolean
  onToggle: (connectorId: number) => void
  onClear: () => void
}) {
  if (accounts.length === 0) return null
  const attention = accountsNeedingAttention(accounts, now)

  return (
    <section aria-label="Connected accounts" className="space-y-2">
      <ul className="flex flex-wrap items-center gap-2">
        {accounts.map((account) => {
          const health = accountHealth(account, now)
          const { Icon, tone } = HEALTH_ICON[health.kind]
          const pressed = selectedIds.includes(account.id)
          return (
            <li key={account.id}>
              <button
                type="button"
                aria-pressed={pressed}
                title={`${health.detail} ${pressed ? 'Click to show every account again.' : 'Click to show only this account.'}`}
                onClick={() => onToggle(account.id)}
                className={cn(
                  'flex min-h-11 max-w-full items-center gap-2.5 rounded-lg border px-3 py-1.5 text-left transition-colors duration-150 ease-[cubic-bezier(0.22,1,0.36,1)] focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/50',
                  pressed ? 'border-primary bg-primary/10' : 'border-border bg-card hover:bg-accent',
                )}
              >
                <PlatformIcon platform={account.platform} boxed />
                <span className="min-w-0">
                  <span className="block max-w-56 truncate text-sm font-medium text-foreground">{accountName(account)}</span>
                  <span className={cn('flex items-center gap-1 text-xs', HEALTH_TEXT[health.kind])}>
                    <Icon className={cn('size-3.5 shrink-0', tone)} />
                    {health.label}
                  </span>
                </span>
              </button>
            </li>
          )
        })}
        {selectedIds.length > 0 && (
          <li>
            <Button type="button" variant="ghost" size="lg" className="max-sm:h-11" onClick={onClear}>Show every account</Button>
          </li>
        )}
      </ul>

      {attention.length > 0 && (
        <p className="flex items-start gap-2 text-sm text-muted-foreground">
          <TriangleAlert className="mt-0.5 size-4 shrink-0 text-[color-mix(in_oklab,var(--warning)_55%,var(--foreground))]" aria-hidden="true" />
          <span>
            {attention.map(attentionSentence).join('. ')}.{' '}
            {canDecide
              ? <Link href="/ingestion" className="font-medium text-primary underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/50">Fix this on the Connectors screen</Link>
              : 'Ask an administrator to fix this on the Connectors screen.'}
          </span>
        </p>
      )}
    </section>
  )
}
