'use client'

import { useEffect } from 'react'
import { PortalButton } from '@/components/portal/ui/controls'

export default function PortalErrorPage({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    console.error(error)
  }, [error])

  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col items-center justify-center gap-4 px-6 text-center">
      <h1 className="text-2xl font-bold">Something went wrong</h1>
      <p className="text-muted-foreground">Nothing you saved is lost. Please try again.</p>
      <PortalButton onClick={reset}>Try again</PortalButton>
    </main>
  )
}
