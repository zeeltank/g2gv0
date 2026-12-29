'use client'

/**
 * The workspace's one transient message, with an optional action ("Undo"). The shared `Toast` in components/ui has no action and sits at the same layer as the post drawer,
 * so a message raised while the drawer is open would be hidden behind it; this one sits above both. It stays while the pointer or the keyboard is on it, so Undo can be reached.
 */
import { useCallback, useEffect, useRef, useState } from 'react'
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion'
import { CheckCircle2, CircleAlert, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { crossFade, toastSlideUp } from '@/lib/motion/variants'
import { cn } from '@/lib/utils'

export interface WorkspaceToast {
  /** A new number for every message, so the same words twice still restart the timer. */
  id: number
  message: string
  tone: 'success' | 'error'
  action?: { label: string; run: () => void }
}

export function SocialWorkspaceToast({ toast, onDismiss }: { toast: WorkspaceToast | null; onDismiss: () => void }) {
  const reduceMotion = useReducedMotion()
  const [held, setHeld] = useState(false)
  const id = toast?.id
  const milliseconds = toast?.tone === 'error' ? 9000 : toast?.action ? 9000 : 5000

  useEffect(() => {
    if (id === undefined || held) return
    const timer = window.setTimeout(onDismiss, milliseconds)
    return () => window.clearTimeout(timer)
  }, [id, held, milliseconds, onDismiss])

  return (
    <div
      className="pointer-events-none fixed inset-x-4 bottom-4 z-[100] flex justify-center sm:inset-x-auto sm:right-4 sm:justify-end"
      role="status"
      aria-live="polite"
      aria-atomic="true"
    >
      <AnimatePresence>
        {toast && (
          <motion.div
            key={toast.id}
            variants={reduceMotion ? crossFade : toastSlideUp}
            initial="initial"
            animate="animate"
            exit="exit"
            onMouseEnter={() => setHeld(true)}
            onMouseLeave={() => setHeld(false)}
            onFocusCapture={() => setHeld(true)}
            onBlurCapture={() => setHeld(false)}
            className={cn(
              'pointer-events-auto flex w-full max-w-md items-center gap-3 rounded-xl border bg-card px-3 py-2.5 shadow-lg sm:w-auto sm:min-w-72',
              toast.tone === 'error' ? 'border-destructive/40' : 'border-border',
            )}
          >
            {toast.tone === 'error'
              ? <CircleAlert className="size-4 shrink-0 text-destructive" aria-hidden="true" />
              : <CheckCircle2 className="size-4 shrink-0 text-success" aria-hidden="true" />}
            <p className="min-w-0 flex-1 text-sm text-foreground">{toast.message}</p>
            {toast.action && (
              <Button
                type="button"
                size="sm"
                variant="outline"
                className="max-sm:h-9"
                onClick={() => {
                  toast.action?.run()
                  onDismiss()
                }}
              >
                {toast.action.label}
              </Button>
            )}
            <button
              type="button"
              aria-label="Dismiss"
              onClick={onDismiss}
              className="inline-flex size-7 shrink-0 items-center justify-center rounded-md text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/50 max-sm:size-9"
            >
              <X className="size-4" aria-hidden="true" />
            </button>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}

/** The one message the workspace shows at a time: `notify` replaces it (a new id restarts the timer), `dismiss` clears it. */
export function useWorkspaceToast() {
  const [toast, setToast] = useState<WorkspaceToast | null>(null)
  const count = useRef(0)
  const notify = useCallback((message: string, tone: 'success' | 'error' = 'success', action?: WorkspaceToast['action']) => {
    count.current += 1
    setToast({ id: count.current, message, tone, action })
  }, [])
  const dismiss = useCallback(() => setToast(null), [])
  return { toast, notify, dismiss }
}
