import { LoaderCircle } from 'lucide-react'
import * as React from 'react'
import { Button, type ButtonProps } from '@/components/ui/button'
import { Input, type InputProps } from '@/components/ui/input'
import { Textarea, type TextareaProps } from '@/components/ui/textarea'
import { cn } from '@/lib/utils'

/*
 * The repo's primitives at the portal's sizes: 44px targets for thumbs, 16px text in fields (a smaller size makes
 * iPhones zoom in on focus) and a focus ring that can be seen.
 */
export const FOCUS =
  'outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background'

const FIELD =
  'rounded-xl bg-card text-base focus-visible:border-primary focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:translate-y-0'

/** `busy` shows a spinner and blocks a second press while the request is on its way. Not for `asChild` links. */
export const PortalButton = React.forwardRef<HTMLButtonElement, ButtonProps & { busy?: boolean }>(
  ({ className, busy, disabled, children, ...props }, ref) => (
    <Button
      ref={ref}
      disabled={busy || disabled}
      className={cn(
        'h-11 rounded-xl px-5 text-base font-semibold focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2',
        className,
      )}
      {...props}
    >
      {busy ? (
        <>
          <LoaderCircle aria-hidden="true" className="animate-spin motion-reduce:animate-none" />
          {children}
        </>
      ) : (
        children
      )}
    </Button>
  ),
)
PortalButton.displayName = 'PortalButton'

export const PortalInput = React.forwardRef<HTMLInputElement, InputProps>(({ className, ...props }, ref) => (
  <Input ref={ref} className={cn('h-11', FIELD, className)} {...props} />
))
PortalInput.displayName = 'PortalInput'

export const PortalTextarea = React.forwardRef<HTMLTextAreaElement, TextareaProps>(({ className, ...props }, ref) => (
  <Textarea ref={ref} className={cn('min-h-32', FIELD, className)} {...props} />
))
PortalTextarea.displayName = 'PortalTextarea'

/** A native select, so a phone shows its own picker. */
export const PortalSelect = React.forwardRef<HTMLSelectElement, React.SelectHTMLAttributes<HTMLSelectElement>>(
  ({ className, ...props }, ref) => (
    <select
      ref={ref}
      className={cn('h-11 w-full border border-input px-3 text-foreground outline-none', FIELD, className)}
      {...props}
    />
  ),
)
PortalSelect.displayName = 'PortalSelect'
