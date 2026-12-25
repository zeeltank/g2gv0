'use client'

import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { useState, type ReactNode } from 'react'
import { PortalError } from '@/lib/portal/client'

/** The portal's own cache. It is separate from the employee app's and is gone on any full page load. */
export function PortalQueryProvider({ children }: { children: ReactNode }) {
  const [client] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            staleTime: 30_000,
            // A customer often comes back to an open tab to see whether anything moved.
            refetchOnWindowFocus: true,
            // A refusal (signed out, not found, bad request) does not change by asking again.
            retry: (count, error) =>
              !(error instanceof PortalError && error.status >= 400 && error.status < 500) && count < 1,
          },
          mutations: { retry: false },
        },
      }),
  )
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>
}
