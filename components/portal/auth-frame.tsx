import type { ReactNode } from 'react'

/** The sign-in and activation screens: the same navy band, one column, nothing else to tap. */
export function AuthFrame({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-dvh flex-col">
      <header className="bg-brand-navy py-5 text-white pl-[max(1rem,env(safe-area-inset-left))] pr-[max(1rem,env(safe-area-inset-right))]">
        <p className="mx-auto w-full max-w-md text-lg font-semibold">Customer portal</p>
      </header>
      <main className="mx-auto w-full max-w-md flex-1 space-y-5 py-8 pl-[max(1rem,env(safe-area-inset-left))] pr-[max(1rem,env(safe-area-inset-right))]">{children}</main>
    </div>
  )
}
