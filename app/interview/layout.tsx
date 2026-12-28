import type { Metadata } from 'next'
import type { ReactNode } from 'react'

/** The public page of an outside guest interviewer: never indexed, never followed (the response headers say the same: next.config.mjs). */
export const metadata: Metadata = {
  title: 'Your interview',
  robots: { index: false, follow: false },
}

export default function InterviewGuestLayout({ children }: { children: ReactNode }) {
  return children
}
