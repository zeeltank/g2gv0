'use client'

import { Eye, EyeOff } from 'lucide-react'
import { forwardRef, useState } from 'react'
import type { InputProps } from '@/components/ui/input'
import { cn } from '@/lib/utils'
import { FOCUS, PortalInput } from '../ui/controls'

/** A password field with a show button, because typing blind on a phone is how sign-ins fail. */
export const PasswordInput = forwardRef<HTMLInputElement, InputProps>(({ className, ...props }, ref) => {
  const [shown, setShown] = useState(false)
  const Icon = shown ? EyeOff : Eye
  return (
    <div className="relative">
      <PortalInput
        ref={ref}
        {...props}
        type={shown ? 'text' : 'password'}
        autoCapitalize="none"
        spellCheck={false}
        className={cn('pr-12', className)}
      />
      <button
        type="button"
        aria-label={shown ? 'Hide password' : 'Show password'}
        onClick={() => setShown((value) => !value)}
        className={cn('absolute right-0 top-0 flex size-11 items-center justify-center rounded-xl text-muted-foreground', FOCUS, 'focus-visible:ring-offset-0')}
      >
        <Icon aria-hidden="true" className="size-5" />
      </button>
    </div>
  )
})
PasswordInput.displayName = 'PasswordInput'
