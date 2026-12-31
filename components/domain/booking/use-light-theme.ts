'use client'

import * as React from 'react'

/**
 * The booking page is always light, whatever the browser has stored: its visitor is a stranger, and an employee's saved dark theme on a shared computer is not theirs
 * (the same rule as /login and the Customer Portal; app/layout.tsx's first-paint script decides for every other path). The employee app puts its own choice back when it mounts.
 */
export function useLightTheme() {
  React.useEffect(() => {
    const root = document.documentElement
    const wasDark = root.classList.contains('dark')
    const scheme = root.style.colorScheme

    root.classList.remove('dark')
    root.style.colorScheme = 'light'

    return () => {
      if (wasDark) root.classList.add('dark')
      root.style.colorScheme = scheme
    }
  }, [])
}
