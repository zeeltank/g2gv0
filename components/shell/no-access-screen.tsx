'use client'

import { useId, type ReactNode } from 'react'
import Link from 'next/link'
import { PanelLeftDashed, ShieldOff, type LucideIcon } from 'lucide-react'
import { buttonVariants } from '@/components/ui/button'

/**
 * The two things the shell has to say instead of a screen: "your role does not include this one" and "your role has none". Drawn the way the shell draws
 * its own coming-soon screen (a dashed card, an icon in a quiet square, a heading and a sentence), because they are the same kind of thing - a place where a
 * screen would have been - and neither is an error: nothing is broken, a person has to ask for something.
 */
function QuietNotice({ icon: Icon, heading, body, children }: { icon: LucideIcon; heading: string; body: string; children?: ReactNode }) {
  const headingId = useId()
  return (
    <section aria-labelledby={headingId} className="flex min-h-[420px] flex-col items-center justify-center rounded-xl border border-dashed border-border bg-card px-6 py-16 text-center">
      <div className="mb-5 flex size-14 items-center justify-center rounded-lg bg-accent text-accent-foreground" aria-hidden="true">
        <Icon className="size-7 opacity-50" />
      </div>
      <h2 id={headingId} className="text-xl font-semibold text-foreground">{heading}</h2>
      <p className="mt-2 max-w-md text-pretty text-sm leading-relaxed text-muted-foreground">{body}</p>
      {children}
    </section>
  )
}

/**
 * The screen was asked for by its address and the person's role does not hold View on it.
 *
 * `screenName` is optional because the client often has no name to give: a screen the role cannot open is not in the menu the server sent, so the only
 * label on hand would be its neighbour's. Without one the sentence says "this screen", which is true.
 */
export function NoAccessScreen({ screenName, homeHref }: { screenName?: string | null; homeHref: string }) {
  const subject = screenName ? `"${screenName}"` : 'this screen'
  return (
    <QuietNotice
      icon={ShieldOff}
      heading="You don't have access to this screen"
      body={`Your role does not include ${subject}. Ask an administrator to give your role View on it in Role & Permissions.`}
    >
      <div className="mt-5">
        <Link href={homeHref} className={buttonVariants({ variant: 'outline', size: 'lg' })}>
          Back to my screens
        </Link>
      </div>
    </QuietNotice>
  )
}

/**
 * The menu came back empty: the role holds no screen at all. There is nowhere to send the person, so there is no button.
 */
export function NoScreensYetScreen() {
  return (
    <QuietNotice
      icon={PanelLeftDashed}
      heading="Your role has no screens yet"
      body="An administrator has not given your role any screens. Ask them to open Role & Permissions and give it View on at least one screen."
    />
  )
}
