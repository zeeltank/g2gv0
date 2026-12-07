import * as React from 'react'
import { cva, type VariantProps } from 'class-variance-authority'
import { cn } from '@/lib/utils'

/*
 * READABLE TEXT ON A TINT (UI-3, 7 Dec 2026; owner decision 1).
 *
 * The coloured variants drew the status colour itself as text on a 10% tint of the same colour. Measured from app/globals.css (a card, the page and a muted row, both themes):
 * success 2.11 to 1, warning 1.98, destructive 3.85 and primary 4.49 in the light theme, destructive 4.06 and primary 3.81 in the dark one; WCAG wants 4.5.
 * The text is now half the status colour and half the theme's own text colour (`color-mix` in oklab, the way Tailwind's `/10` is made): it keeps its hue, turns darker than the
 * colour in the light theme, and measures 5.4 to 1 or better on every surface (lib/competency/status-badge-contrast.test.ts holds the numbers). In the dark theme success and warning
 * already read at 7.9 to 1 or better, so they keep their own colour there (`dark:`); destructive and primary use the mix in both themes.
 * The class names are written out in full because Tailwind only generates a class it can read in the source.
 */
const statusBadgeVariants = cva(
  'inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-medium',
  {
    variants: {
      variant: {
        default:
          'border border-border bg-background text-foreground',
        active: 'border border-success/30 bg-success/10 text-[color-mix(in_oklab,var(--success)_50%,var(--foreground))] dark:text-success',
        success: 'border border-success/30 bg-success/10 text-[color-mix(in_oklab,var(--success)_50%,var(--foreground))] dark:text-success',
        inactive:
          'border border-muted-foreground/30 bg-muted text-muted-foreground',
        pending:
          'border border-warning/30 bg-warning/10 text-[color-mix(in_oklab,var(--warning)_50%,var(--foreground))] dark:text-warning',
        warning:
          'border border-warning/30 bg-warning/10 text-[color-mix(in_oklab,var(--warning)_50%,var(--foreground))] dark:text-warning',
        error:
          'border border-destructive/30 bg-destructive/10 text-[color-mix(in_oklab,var(--destructive)_50%,var(--foreground))]',
        processing:
          'border border-primary/30 bg-primary/10 text-[color-mix(in_oklab,var(--primary)_50%,var(--foreground))]',
        primary: 'border border-primary/30 bg-primary/10 text-[color-mix(in_oklab,var(--primary)_50%,var(--foreground))]',
      },
      size: {
        sm: 'text-xs px-2 py-0.5',
        default: 'text-xs px-2.5 py-1',
        lg: 'text-sm px-3 py-1.5',
      },
    },
    defaultVariants: {
      variant: 'default',
      size: 'default',
    },
  },
)

interface StatusBadgeProps
  extends React.HTMLAttributes<HTMLDivElement>,
    VariantProps<typeof statusBadgeVariants> {
  icon?: React.ReactNode
  status?: string
  label?: string
}

/**
 * Maps common status strings to variant values.
 * For domain-specific statuses, use a helper function that returns the appropriate variant.
 */
const statusVariantMap: Record<string, VariantProps<typeof statusBadgeVariants>['variant']> = {
  Active: 'active',
  active: 'active',
  Enabled: 'active',
  enabled: 'active',
  Published: 'active',
  published: 'active',
  Approved: 'active',
  approved: 'active',
  Complete: 'active',
  complete: 'active',
  Completed: 'active',
  completed: 'active',
  Verified: 'active',
  verified: 'active',
  Confirmed: 'active',
  confirmed: 'active',
  Inactive: 'inactive',
  inactive: 'inactive',
  Disabled: 'inactive',
  disabled: 'inactive',
  Archived: 'inactive',
  archived: 'inactive',
  Deleted: 'inactive',
  deleted: 'inactive',
  Pending: 'inactive',
  pending: 'inactive',
  PENDING: 'inactive',
  Draft: 'pending',
  draft: 'pending',
  'On Leave': 'pending',
  'on-leave': 'pending',
  OnHold: 'warning',
  'on-hold': 'warning',
  'On Hold': 'warning',
  'ON HOLD': 'warning',
  Processing: 'pending',
  processing: 'pending',
  Submitted: 'pending',
  submitted: 'pending',
  AwaitingReview: 'pending',
  'awaiting-review': 'pending',
  AwaitingApproval: 'pending',
  'awaiting-approval': 'pending',
  Rejected: 'error',
  rejected: 'error',
  Withdrawn: 'inactive',
  withdrawn: 'inactive',
  Failed: 'error',
  failed: 'error',
  Error: 'error',
  error: 'error',
  Cancelled: 'error',
  cancelled: 'error',
  Expired: 'error',
  expired: 'error',
  InProgress: 'processing',
  'in-progress': 'processing',
  'IN-PROGRESS': 'processing',
  'In Progress': 'processing',
  in_progress: 'processing',
  Ongoing: 'processing',
  ongoing: 'processing',
  Scheduled: 'processing',
  scheduled: 'processing',
  review: 'pending',
  blocked: 'error',
  BLOCKED: 'error',
  COMPLETED: 'active',
  PLANNING: 'inactive',
  'AT RISK': 'error',
  UPCOMING: 'processing',
  ARCHIVED: 'inactive',
  present: 'active',
  late: 'pending',
  absent: 'error',
  'half-day': 'pending',
  leave: 'default',
  Live: 'active',
  live: 'active',
  'sent-back': 'processing',
  'Verbal Warning': 'default',
  'Written Warning': 'warning',
  Suspension: 'error',
  'Training Assigned': 'processing',
  'Final Warning': 'error',
  'Escalated to HR': 'error',
}

const StatusBadge = React.forwardRef<HTMLDivElement, StatusBadgeProps>(
  ({ className, variant, status, label, size, icon, children, ...props }, ref) => {
    const activeVariant = status ? (statusVariantMap[status] || variant || 'default') : variant;
    
    return (
      <div
        ref={ref}
        className={cn(statusBadgeVariants({ variant: activeVariant, size, className }))}
        {...props}
      >
        {icon && <span>{icon}</span>}
        {children || label || (status ? status.replace(/-/g, ' ') : null)}
      </div>
    )
  },
)
StatusBadge.displayName = 'StatusBadge'

export { StatusBadge, statusBadgeVariants, statusVariantMap }
