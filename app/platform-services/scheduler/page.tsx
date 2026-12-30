'use client'

/**
 * The Schedules page: the route is kept, and the screen is now the System jobs tab (app/platform-services/workflow/engine/SystemJobsTab.tsx), so there is one screen with two
 * doors and not two screens that drift apart.
 *
 * ── WHY THIS SCREEN IS WORTH HAVING AT ALL ──────────────────────────────────
 *
 * `routes/console.php` carries a note about `app/Console/Kernel.php`, whose `schedule()` has never run on Laravel 11+: three tasks were written there and silently never
 * registered, and `events:project` was believed to be draining the event store every five minutes while in fact only running when somebody typed it. That went unnoticed
 * because nothing in the product showed what was scheduled. This is that thing, and it reads the live schedule rather than a list copied from that file, so the same class of
 * mistake cannot hide here.
 */

import { Suspense } from 'react'
import { ServiceShell } from '../_components/ServiceShell'
import { SystemJobsTab } from '../workflow/engine/SystemJobsTab'

export default function SchedulerPage() {
  return (
    <Suspense fallback={null}>
      <ServiceShell slug="scheduler" quietHeader>
        <div className="mt-6">
          <SystemJobsTab />
        </div>
      </ServiceShell>
    </Suspense>
  )
}
