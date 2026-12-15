'use client'

import Link from 'next/link'
import { ArrowUpRight } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { SectionBlock } from './section-primitives'

/**
 * AUDIT, in Settings, is now a pointer.
 *
 * The audit log has its own screen, Platform Services -> Audit Log (`/platform-services/audit-log`): grouped by day, readable sentences, before and after values, filters,
 * and "My activity". This section used to list a copy of the trail (`g2g_audit_log`, filled by a projector that only runs when a scheduled job does), and a second screen
 * for the same record is two places to keep honest, so it was replaced rather than left to drift.
 *
 * It stays in the Settings rail, with the same gating the rail already applies, so the people who used to find the audit trail here still do, and are handed to the
 * screen that replaced it. The old read-only endpoint (`GET /organization/audit`) is not called from here any more.
 */
export function AuditSection() {
  return (
    <SectionBlock title="Audit log">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <p className="max-w-xl text-sm text-muted-foreground">The audit log has moved to Platform Services &rarr; Audit Log.</p>
        <Button asChild>
          <Link href="/platform-services/audit-log">
            Open the audit log
            <ArrowUpRight className="size-4" aria-hidden="true" />
          </Link>
        </Button>
      </div>
    </SectionBlock>
  )
}
