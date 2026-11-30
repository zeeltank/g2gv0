'use client'

import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { useEffect, useState } from 'react'

/*
 * The client the mounted provider is using, so something that sits ABOVE it can
 * empty it. `AuthProvider` wraps this provider in app/layout.tsx, which means it
 * cannot call `useQueryClient()`; it still has to drop every cached answer when a
 * group admin moves to another institute, because each of those answers belongs
 * to the institute they just left.
 *
 * Registered in an effect rather than in the `useState` initialiser: React may run
 * an initialiser twice and keep only one result, and this must point at the client
 * that is actually committed. Always null on the server, where nothing calls it.
 */
let mountedClient: QueryClient | null = null

/** Empties the React Query cache. A no-op until the provider has mounted. */
export function clearQueryCache() {
  mountedClient?.clear()
}

export function QueryProvider({ children }: { children: React.ReactNode }) {
  const [client] = useState(() => new QueryClient({
    defaultOptions: {
      queries: {
        staleTime: 30_000,
        gcTime: 5 * 60_000,
        refetchOnWindowFocus: false,
        retry: (failureCount, error) => {
          const status = error && typeof error === 'object' && 'status' in error
            ? Number(error.status)
            : 0
          return ![401, 403, 404, 422].includes(status) && failureCount < 2
        },
      },
    },
  }))

  useEffect(() => {
    mountedClient = client

    return () => {
      if (mountedClient === client) mountedClient = null
    }
  }, [client])

  return <QueryClientProvider client={client}>{children}</QueryClientProvider>
}
