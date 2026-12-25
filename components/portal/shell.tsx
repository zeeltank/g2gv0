'use client'

import { CircleHelp, House, LifeBuoy, Package, Receipt, UserRound } from 'lucide-react'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import type { ReactNode } from 'react'
import { flag } from '@/lib/portal/format'
import { useMe } from '@/lib/portal/queries'
import { cn } from '@/lib/utils'
import { FOCUS } from './ui/controls'

const NAV = [
  { href: '/portal', label: 'Home', icon: House, needs: null },
  { href: '/portal/products', label: 'Products', icon: Package, needs: null },
  { href: '/portal/support', label: 'Support', icon: LifeBuoy, needs: 'tickets' },
  { href: '/portal/billing', label: 'Billing', icon: Receipt, needs: 'billing' },
  { href: '/portal/help', label: 'Help', icon: CircleHelp, needs: null },
] as const

const ON_NAVY =
  'outline-none focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:ring-offset-brand-navy'

/** Header and navigation for every signed-in page: tabs under the header on a wide screen, a thumb bar on a phone. */
export function PortalShell({ children }: { children: ReactNode }) {
  const pathname = usePathname() ?? '/portal'
  const me = useMe()
  const permissions = me.data?.permissions
  const items = NAV.filter((item) => !item.needs || !permissions || flag(permissions[item.needs]))
  const active = (href: string) => (href === '/portal' ? pathname === href : pathname === href || pathname.startsWith(`${href}/`))

  return (
    <div className="flex min-h-dvh flex-col">
      <a
        href="#portal-main"
        className="sr-only focus:not-sr-only focus:absolute focus:left-3 focus:top-3 focus:z-50 focus:rounded-lg focus:bg-card focus:px-4 focus:py-3 focus:font-semibold focus:text-foreground focus:shadow-lg"
      >
        Skip to the page
      </a>

      <header className="bg-brand-navy text-white">
        <div className="mx-auto flex min-h-16 w-full max-w-3xl items-center gap-3 py-2 pl-[max(1rem,env(safe-area-inset-left))] pr-[max(1rem,env(safe-area-inset-right))]">
          <Link href="/portal" className={cn('min-w-0 flex-1 rounded-lg py-1', ON_NAVY)}>
            <span translate={me.data ? 'no' : undefined} className="block truncate text-lg font-semibold">
              {me.data?.supplier.name ?? 'Customer portal'}
            </span>
            {me.data && (
              <span translate="no" className="block truncate text-sm text-white/80">
                {me.data.organization.name}
              </span>
            )}
          </Link>
          <Link
            href="/portal/account"
            aria-current={active('/portal/account') ? 'page' : undefined}
            className={cn('inline-flex h-11 min-w-11 shrink-0 items-center justify-center gap-2 rounded-full bg-white/10 px-3 hover:bg-white/20', ON_NAVY)}
          >
            <UserRound aria-hidden="true" className="size-5" />
            <span className="sr-only sm:not-sr-only">Account</span>
          </Link>
        </div>
        <nav aria-label="Main" className="mx-auto hidden w-full max-w-3xl md:block pl-[max(1rem,env(safe-area-inset-left))] pr-[max(1rem,env(safe-area-inset-right))]">
          <ul className="flex gap-1">
            {items.map(({ href, label, icon: Icon }) => (
              <li key={href}>
                <Link
                  href={href}
                  aria-current={active(href) ? 'page' : undefined}
                  className={cn(
                    'inline-flex min-h-11 items-center gap-2 rounded-t-xl px-4 font-medium',
                    ON_NAVY,
                    active(href) ? 'bg-background text-foreground' : 'text-white/85 hover:bg-white/10',
                  )}
                >
                  <Icon aria-hidden="true" className="size-4" />
                  {label}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
      </header>

      <main id="portal-main" tabIndex={-1} className="mx-auto w-full max-w-3xl flex-1 space-y-6 pb-28 pt-5 outline-none md:pb-12 pl-[max(1rem,env(safe-area-inset-left))] pr-[max(1rem,env(safe-area-inset-right))]">
        {children}
      </main>

      <nav aria-label="Main" className="fixed inset-x-0 bottom-0 z-30 border-t border-border bg-card pb-[env(safe-area-inset-bottom)] pl-[env(safe-area-inset-left)] pr-[env(safe-area-inset-right)] md:hidden">
        <ul className="mx-auto grid max-w-md auto-cols-fr grid-flow-col">
          {items.map(({ href, label, icon: Icon }) => (
            <li key={href}>
              <Link
                href={href}
                aria-current={active(href) ? 'page' : undefined}
                className={cn(
                  'flex min-h-16 flex-col items-center justify-center gap-0.5 text-xs',
                  FOCUS,
                  'focus-visible:ring-inset focus-visible:ring-offset-0',
                  active(href) ? 'font-bold text-primary' : 'font-medium text-muted-foreground hover:text-foreground',
                )}
              >
                <span className={cn('flex h-7 w-12 items-center justify-center rounded-full', active(href) && 'bg-primary/15')}>
                  <Icon aria-hidden="true" className="size-5" />
                </span>
                {label}
              </Link>
            </li>
          ))}
        </ul>
      </nav>
    </div>
  )
}
