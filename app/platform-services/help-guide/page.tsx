'use client'

/**
 * Help guide: short guides for every module and screen, found by module or by search, read on the page.
 *
 * The page itself is only the frame every Platform Services screen shares (`ServiceShell`); the screen, its rules and its tests are in
 * `components/domain/help-guides/`. `?module=` pins it to one module exactly as on the other consoles, and it also takes a module link, which is how
 * the in-module Help sheet's "See all help" link says which module to open.
 */

import { HelpGuideScreen } from '@/components/domain/help-guides/help-guide-screen'

import { ServiceShell } from '../_components/ServiceShell'

export default function HelpGuidePage() {
  return (
    <ServiceShell slug="help-guide" quietHeader>
      <HelpGuideScreen />
    </ServiceShell>
  )
}
