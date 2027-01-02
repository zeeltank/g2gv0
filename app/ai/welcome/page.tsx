'use client'

/**
 * The onboarding UI view is intentionally disabled; backend personal-agent APIs remain untouched.
 * Any direct visit redirects straight back to the main dashboard.
 */

import { useEffect } from 'react'
import { useRouter } from 'next/navigation'

export default function WelcomePage() {
  const router = useRouter()

  useEffect(() => {
    router.replace('/dashboard')
  }, [router])

  return null
}
