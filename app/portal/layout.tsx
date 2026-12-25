import type { Metadata, Viewport } from 'next'
import type { ReactNode } from 'react'
import './portal.css'

/*
 * The Customer Portal (hp_erp docs/customer-portal/CONTRACT.md section 7). Its visitors are customers of our users:
 * app/layout.tsx gives these pages none of the employee app's providers (see components/portal/portal-boundary.tsx).
 */
export const metadata: Metadata = {
  title: { default: 'Customer portal', template: '%s | Customer portal' },
  description: 'Follow your setup, ask for help, and find your quotations and invoices.',
  robots: { index: false, follow: false },
}

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  // Lets the bottom bar keep clear of the home indicator on phones without a home button.
  viewportFit: 'cover',
  themeColor: '#071943',
}

export default function PortalLayout({ children }: Readonly<{ children: ReactNode }>) {
  return <div className="portal min-h-dvh bg-background text-foreground">{children}</div>
}
