'use client'

import type { ReactNode } from 'react'
import { useScreenAccess } from '@/hooks/use-screen-access'
import { NoAccessScreen } from '@/components/shell/no-access-screen'

/**
 * The same placeholder the shell draws while a screen is being found (`ContentSkeleton` in gtg-app-shell.tsx), repeated here rather than imported: the shell
 * imports this file, and a module that imports the shell back would load the whole application chrome into anything that only wants the gate. If the shell's
 * look changes, change this with it (lib/screen-access/content-gate.test.tsx compares the two).
 */
function GateSkeleton() {
  return (
    <div className="space-y-4 rounded-xl border border-border bg-card p-6">
      <div className="h-8 w-40 rounded-md bg-muted/70" />
      <div className="grid gap-3">
        <div className="h-24 rounded-lg bg-muted/40" />
        <div className="h-24 rounded-lg bg-muted/40" />
        <div className="h-24 rounded-lg bg-muted/40" />
      </div>
    </div>
  )
}

interface ContentGateProps {
  /** The menu address of the screen about to be opened. Without one there is nothing to judge, and nothing is asked of the server. */
  accessLink?: string | null
  /** The screen's name, when the caller has it, for the sentence "Your role does not include ...". */
  screenName?: string | null
  /** Where "Back to my screens" goes. */
  homeHref: string
  children: ReactNode
}

/**
 * Opens a screen only if the person's role may open it.
 *
 * The shell chooses a screen from the ADDRESS, so it used to mount it whether or not the role held View on it, and what a person then saw depended on the
 * screen's own API refusing them. This holds the screen back until the server has said which screens the role may not open (hooks/use-screen-access.ts):
 * while that is on its way the shell's placeholder shows and the screen is NOT mounted - it would only start calls the role is about to be refused -, a screen in
 * the list is replaced by the "no access" screen, and everything else is opened.
 *
 * It fails open. When the server's answer cannot be had (an older server, an error, a body that is not an answer) the screen opens, exactly as before.
 */
export function ContentGate({ accessLink, screenName, homeHref, children }: ContentGateProps) {
  // Two components, so that the call is only made for a screen with an address: a hook cannot be skipped from inside one component.
  if (!accessLink) return <>{children}</>
  return (
    <JudgedScreen accessLink={accessLink} screenName={screenName} homeHref={homeHref}>
      {children}
    </JudgedScreen>
  )
}

function JudgedScreen({ accessLink, screenName, homeHref, children }: ContentGateProps & { accessLink: string }) {
  const access = useScreenAccess()

  if (access.status === 'loading') return <GateSkeleton />
  if (access.status === 'ready' && access.isDenied(accessLink)) return <NoAccessScreen screenName={screenName} homeHref={homeHref} />
  return <>{children}</>
}
