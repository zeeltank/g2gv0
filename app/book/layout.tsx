import type { Metadata } from 'next'
import type { ReactNode } from 'react'

/** The public "Book a call" page: never indexed, never followed (the response headers say the same: next.config.mjs). The address carries the visitor's secret. */
export const metadata: Metadata = {
  title: 'Book a call',
  robots: { index: false, follow: false },
}

export default function BookingLayout({ children }: { children: ReactNode }) {
  return children
}
