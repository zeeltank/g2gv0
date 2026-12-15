'use client'

/**
 * The Event Bus route, `/platform-services/event-bus` (the "Activity feed").
 *
 * The console itself moved to `_components/event-bus-console.tsx` so the Audit Log can mount the same console as its Pipeline tab. This route and every link to it
 * (`lib/intelligence-center/*`, bookmarks) keep working unchanged: the same header, the same console. The launcher no longer lists it as a tile of its own
 * (`listed: false` in the registry), but `access.eventBus` and this page are untouched.
 */

import { ServiceShell } from '../_components/ServiceShell'
import { EventBusConsole } from './_components/event-bus-console'

export default function EventBusPage() {
  return (
    <ServiceShell slug="event-bus">
      <EventBusConsole />
    </ServiceShell>
  )
}
