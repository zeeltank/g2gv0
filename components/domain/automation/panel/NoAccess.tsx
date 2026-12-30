import { Lock } from 'lucide-react'

/**
 * What a person sees when the server says they may not look at this. Nothing is broken and trying again cannot help, so there is no red and no "Try again": a plain note that says
 * what it is, in the server's own words, and who to ask.
 */
export function NoAccess({ title, reason }: { title: string; reason: string }) {
  const said = reason.trim()

  return (
    <div className="flex flex-col items-center rounded-xl border border-border bg-muted/40 px-6 py-10 text-center">
      <Lock className="mb-3 size-6 text-muted-foreground" strokeWidth={1.5} aria-hidden="true" />
      <h3 className="text-base font-medium text-foreground">{title}</h3>
      <p className="mt-1 max-w-prose text-sm text-muted-foreground">{/[.!?]$/.test(said) ? said : `${said}.`} Ask an administrator if you need access.</p>
    </div>
  )
}
