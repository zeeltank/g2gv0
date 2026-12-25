'use client'

/**
 * THE LAST NAVBAR BUTTON'S PANEL — PLATFORM SERVICES, AI AND INSIGHTS, SIGNAL ENGINE.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * WHY THIS FILE EXISTS (replacing `gtg-floating-toolbar.tsx`)
 * ═══════════════════════════════════════════════════════════════════════════
 *
 * This button used to open `RightFloatingToolbar`, a page-builder style panel
 * (Search / Text / Image / Layout / Chart / Table / Card / Design) whose
 * `OptionCard` buttons carried no `onClick` at all — fully decorative, dead UI.
 *
 * Meanwhile `gtg-user-menu.tsx` (the profile dropdown) carried the real
 * "Platform Services" and "AI & Intelligence" sections, 24 items that made the
 * account menu a 27-row scrolling list mixing "things about you" with
 * "platform admin consoles." That content moves here: same button, same
 * open/close/positioning mechanics, real content.
 *
 * Both sections come from `packages/`, which is also what builds their consoles
 * and every detail page. Adding or renaming an entry is a registry edit; this
 * file does not change. Neither section is gated by a hardcoded role check —
 * every entry is filtered individually by `usePlatformServicesAccess()`, the
 * same tblgroupwise_rights_g2g rows the API actually enforces via
 * `platformright` (routes/platform.php and routes/ai.php alike) — what appears
 * here is exactly what will not 403. A section with nothing visible does not
 * render at all, rather than showing a heading over an empty list.
 *
 * This file decides WHAT is in the panel and for whom; `platform-launcher-panel.tsx`
 * decides how it is laid out (one row of three sections, the Agent Management
 * dropdown) and holds the reasons for it.
 */

import { useEffect, useRef, useState, type RefObject } from 'react'
import { useRouter } from 'next/navigation'
import { AI_CAPABILITIES } from '@shared/ai-intelligence-core'
import { PLATFORM_MENU_SECTION } from '@shared/platform-services-core'
import { platformServiceIcon } from '@/lib/platform/icons'
import { SIGNALS_TABS } from '@/lib/signals-nav'
import { usePlatformDestination } from '@/hooks/use-platform-destination'
import { useCapabilityDestination } from '@/hooks/use-capability-destination'
import { usePlatformServicesAccess, type PlatformServicesAccessResult } from '@/hooks/use-platform-services-access'
import { useSidebarNavigation } from '@/hooks/use-sidebar-navigation'
import { useAuth } from '@/components/auth/gtg-auth'
import { isHrAdmin } from '@/types/role'
import {
  AG_AGENT_DASHBOARD_ACCESS_LINK,
  AG_AGENT_LIBRARY_ACCESS_LINK,
  AG_CREATE_AGENT_ACCESS_LINK,
  AG_RUN_LOG_ACCESS_LINK,
  AG_ANALYTICS_ACCESS_LINK,
  AG_MULTI_AGENT_ACCESS_LINK,
  AG_REFLECTION_ACCESS_LINK,
} from '@/lib/gtg-navigation'
import {
  MAX_ROWS_PER_COLUMN,
  PlatformLauncherPanel,
  splitIntoColumns,
  type MenuItem,
  type MenuLinkItem,
  type MenuSection,
} from '@/components/shell/platform-launcher-panel'
import type { PlatformService } from '@shared/platform-services-core'
import type { AiCapability } from '@shared/ai-intelligence-core'

/**
 * The seven Agentic AI screens, listed directly rather than as entries in the
 * shared `AI_CAPABILITIES` registry — that registry is a cross-product
 * capability catalog (purpose/whyCentral/solutions-consumption fields per
 * row, shared with LMS K-12 and Enterprise Brain), and these are literal
 * G2G module screens, not independent product capabilities. The single
 * `ai.agents` ("Agent Management") registry entry stays as-is — it still
 * backs `/ai/agents`'s description page and the roadmap — but is excluded
 * from the flat AI capability list below and replaced here by one "Agent
 * Management" row that opens a dropdown of its real screens, so seven rows
 * cost the panel one.
 *
 * No role check gates these: each is resolved per-screen against the
 * signed-in profile's own rights on its (pre-existing) tblmenumaster_g2g
 * row, exactly like RBAC/Mobile App Rights already are below. An
 * employee who was never granted view rights on these rows won't see them
 * here either — nothing new was seeded for this, so visibility is exactly
 * whatever it already was when these screens lived in the sidebar.
 */
const AGENTIC_SCREENS = [
  { id: 'agentic.dashboard', label: 'Agent Dashboard', accessLink: AG_AGENT_DASHBOARD_ACCESS_LINK },
  { id: 'agentic.library', label: 'Agentic Library', accessLink: AG_AGENT_LIBRARY_ACCESS_LINK },
  { id: 'agentic.create', label: 'Create Agent', accessLink: AG_CREATE_AGENT_ACCESS_LINK },
  { id: 'agentic.runlog', label: 'Run Log', accessLink: AG_RUN_LOG_ACCESS_LINK },
  { id: 'agentic.analytics', label: 'Analytics', accessLink: AG_ANALYTICS_ACCESS_LINK },
  { id: 'agentic.multiagent', label: 'Multi-Agent', accessLink: AG_MULTI_AGENT_ACCESS_LINK },
  { id: 'agentic.reflection', label: 'Reflection', accessLink: AG_REFLECTION_ACCESS_LINK },
] as const

/**
 * The single `ai.knowledge-graph` registry entry covers four distinct, now-real
 * screens, listed here as four menu rows the same way `ai.agents` is replaced by
 * `AGENTIC_SCREENS` above: the Centralized Explorer (every entity family, browsable
 * by label), the Context Graph (the evidence behind one recommendation, anchored in
 * the same canonical graph), Enrichment Review (the quarantine queue for entities the
 * Enrichment Engine could not auto-merge — Shared Graph Intelligence Epic 4) and
 * Graph Health (per-product quality scoring and fix proposals — Epic 6). Each carries
 * its own `href` rather than all four falling back to the capability's generic
 * description page.
 *
 * A fifth row, Competency Relationships (Self-Evolving KG phase 2), reuses this same
 * capability tile — its own write action is gated server-side by the dedicated
 * `/ai/knowledge-graph-competency-relationships,edit` right, not by this panel.
 *
 * A sixth row, Findings (Graph Reasoning), is the browser-reachable Finding contract
 * (VALIDATED_FACT/HYPOTHESIS/PREDICTION over `/api/ai/v1/findings/retrieve` and its
 * graph.patterns/graph.root-cause/graph.risk-indicators presets) — read-only, riding
 * the same `knowledge-graph,view` right the rest of this tile's rows already carry.
 *
 * A seventh row, Reasoning Detectors (Live), is `/ai/graph-reasoning` — a different
 * screen and a different capability from Findings above, not a duplicate of it: it
 * runs `graph.reason` over `InsightService`'s own deterministic HR/Commercial/
 * Platform/Cross detectors live, unpersisted and unclassified (no FACT/HYPOTHESIS/
 * PREDICTION label, no stored row), where Findings reads the already-classified,
 * already-persisted Finding contract. It was previously reachable only by typing
 * the URL directly, which — beside a same-named "Graph Reasoning" heading on the
 * Findings page — made the two trivially easy to confuse in a demo; the distinct
 * label here is deliberate disambiguation, not a rename of either screen.
 */
const KNOWLEDGE_GRAPH_SCREENS = [
  { id: 'knowledge-graph.centralized', label: 'Knowledge Graph', href: '/ai/knowledge-graph' },
  { id: 'knowledge-graph.context', label: 'Context Graph', href: '/ai/context-graph' },
  { id: 'knowledge-graph.quarantine', label: 'Enrichment Review', href: '/ai/graph-quarantine' },
  { id: 'knowledge-graph.health', label: 'Graph Health', href: '/ai/graph-health' },
  {
    id: 'knowledge-graph.competency-relationships',
    label: 'Competency Relationships',
    href: '/ai/knowledge-graph-competency-relationships',
  },
  {
    id: 'knowledge-graph.findings',
    label: 'Findings (Graph Reasoning)',
    href: '/ai/knowledge-graph-findings',
  },
  {
    id: 'knowledge-graph.reasoning-live',
    label: 'Reasoning Detectors (Live)',
    href: '/ai/graph-reasoning',
  },
  /*
   * An eighth row, Intelligence Quality, is `/ai/graph-intelligence-quality` — Engine 8
   * ("Graph Intelligence Evaluation and Controlled Self-Improvement"), the exam board that
   * scores how well Engines 1, 2, 4, 5, 6 and 7 are doing against a committed baseline.
   * Read-only: the evaluation itself only ever runs from the command line
   * (`php artisan intelligence:evaluate`), never from this screen.
   */
  {
    id: 'knowledge-graph.quality',
    label: 'Intelligence Quality',
    href: '/ai/graph-intelligence-quality',
  },
] as const

/**
 * Whether a platform service gets a tile in the panel, for the person whose access is `access`.
 *
 * Pulled out of `useMenuSections` so the rule can be tested without the shell. It is the same switch as before, with one case moved: Onboarding.
 */
export function isPlatformServiceVisible(
  service: PlatformService,
  access: Pick<
    PlatformServicesAccessResult,
    'anyModule' | 'processBuilder' | 'documentLibrary' | 'eventBus' | 'audit' | 'platformAdministration' | 'whatsComing'
  >,
  resolveService: (service: PlatformService) => { isRealScreen: boolean },
): boolean {
  switch (service.slug) {
    case 'rbac':
    case 'mobile-app-rights':
      // Ride real, never-hidden menu rows (Role & Permissions) — already
      // correctly rights-gated, no change needed.
      return resolveService(service).isRealScreen
    case 'onboarding':
      // The getting-started guide is an own route, which `isRealScreen` reports as false (it is the service's own page, not another screen), so it cannot ride the
      // case above. It needs no right: each step is filtered on the server by what this person may open, and a person with nothing to do sees a plain sentence.
      return true
    case 'releases':
      // Reading releases needs no right of its own: the server leaves out every change and doc of a module the person cannot open, so a person with nothing to read sees a plain sentence.
      return true
    case 'workflow':
    case 'scheduler':
    // Communication (accounts, wording, the record of every message, the rules) is what "Integrations" was for the four ways a message leaves. The Integrations service and its page
    // were removed on 21 Dec 2026 (owner decision); the connections that are not messages (Gemini, n8n, calendar, partners) are listed read-only on Communication > Accounts.
    case 'communication':
    case 'fields-configuration':
    case 'master-setup':
      return access.anyModule
    case 'add-process':
      // The module rows say who may work on a module's processes; the Process builder's own row says who may open the screen, so a holder of that row alone finds the tile too.
      return access.anyModule || access.processBuilder
    case 'document-library':
      return access.documentLibrary
    case 'event-bus':
      return access.eventBus
    case 'audit':
      return access.audit
    case 'platform-administration':
      return access.platformAdministration
    case 'decentralized-knowledge-graph':
    case 'whats-coming':
      // No tile in the nine-grid any more (owner request, 25 Dec 2026). Both keep their route, their rights and their pill in the Platform Services strip; the AI and insights section keeps its own Knowledge Graph rows.
      return false
    default:
      return false
  }
}

/**
 * The shared AI engine's screens: ask the engine anything (it finds or builds the agent and opens the course, content or test screens itself),
 * see the agents, read the guide. Shown to administrators and HR only, because those are the roles the engine accepts (the server checks again on every call).
 */
const AI_ENGINE_SCREENS = [
  { id: 'ai-engine.ask', label: 'Ask the AI engine (any module)', href: '/ai/engine' },
  { id: 'ai-engine.autopilot', label: 'Course autopilot (competencies)', href: '/ai/competency-autopilot' },
  { id: 'ai-engine.autopilot-skills', label: 'Course autopilot (skills)', href: '/ai/competency-autopilot?source=skill' },
  { id: 'ai-engine.guide', label: 'How to use AI (guide)', href: '/ai/guide' },
  { id: 'ai-engine.agents', label: 'All AI agents', href: '/ai/agent-engine' },
] as const

function useMenuSections(): MenuSection[] {
  const { user } = useAuth()
  const resolveService = usePlatformDestination()
  const resolveCapability = useCapabilityDestination()
  const access = usePlatformServicesAccess()
  const { resolveAccessLink, signalsTabs } = useSidebarNavigation()

  const isServiceVisible = (service: PlatformService): boolean => isPlatformServiceVisible(service, access, resolveService)

  // ai.agents has no case here — it's filtered out of the input list before
  // this runs (see the capabilityRows block below) and resolved separately via
  // AGENTIC_SCREENS instead.
  const isCapabilityVisible = (capability: AiCapability): boolean => {
    switch (capability.id) {
      case 'ai.providers': return access.ai.providers
      case 'ai.models': return access.ai.models
      case 'ai.prompts': return access.ai.prompts
      case 'ai.policies': return access.ai.policies
      case 'ai.conversational': return access.ai.conversational
      case 'ai.knowledge-rag': return access.ai.knowledge_rag
      case 'ai.recommendations': return access.ai.recommendations
      case 'ai.knowledge-graph': return access.ai.knowledge_graph
      case 'ai.evaluation': return access.ai.evaluation
      case 'ai.usage-cost': return access.ai.usage_cost
      case 'ai.audit': return access.ai.audit
      default: return false
    }
  }

  const platformColumns = PLATFORM_MENU_SECTION.columns
    .map((column) => ({
      label: column.label,
      items: column.items
        .filter(isServiceVisible)
        .map((service) => ({
          id: service.id,
          label: service.name,
          icon: platformServiceIcon(service.slug),
          /*
           * Resolved here so the caller reaches the real screen in one click.
           * A service whose screen lives in the module tree resolves against THIS
           * user's own menu, and one they have no rights to falls back to the
           * service's page — which explains it — rather than to a 404.
           */
          href: resolveService(service).href,
          // No `WIP` badge on any button (owner request, 25 Dec 2026): only a service that is not built at all says so.
          badge: service.status === 'coming-soon' ? 'Soon' : undefined,
        })),
    }))
    // A column every one of whose items is filtered out would render a bare
    // label over nothing.
    .filter((column) => column.items.length > 0)

  // ai.agents is excluded here — it's replaced by the "Agent Management"
  // dropdown row below, listing its real screens instead of the one generic
  // description page.
  const capabilityRows: MenuLinkItem[] = AI_CAPABILITIES.filter((c) => c.id !== 'ai.agents')
    .filter(isCapabilityVisible)
    .flatMap((capability) => {
      const badge = capability.status === 'coming-soon' ? 'Soon' : undefined

      if (capability.id === 'ai.knowledge-graph') {
        return KNOWLEDGE_GRAPH_SCREENS.map((screen) => ({
          id: screen.id,
          label: screen.label,
          icon: undefined,
          href: screen.href,
          badge,
        }))
      }

      return [
        {
          id: capability.id,
          label: capability.name,
          icon: undefined,
          href: resolveCapability(capability).href,
          badge,
        },
      ]
    })

  const agentLinks: MenuLinkItem[] = AGENTIC_SCREENS.filter((screen) => {
    const resolved = resolveAccessLink(screen.accessLink)
    return resolved !== '/dashboard'
  }).map((screen) => ({
    id: screen.id,
    label: screen.label,
    icon: undefined,
    href: resolveAccessLink(screen.accessLink),
    badge: undefined,
  }))

  // First in the list, so its dropdown opens over the rows beneath it and stays inside
  // the panel's own height. No row at all when none of the seven screens is in this
  // person's menu — a dropdown with nothing in it is worse than no dropdown.
  const aiEngineRows: MenuItem[] = isHrAdmin(user?.role)
    ? [
        {
          id: 'ai-engine',
          label: 'AI Engine',
          icon: undefined,
          items: AI_ENGINE_SCREENS.map((s) => ({ id: s.id, label: s.label, icon: undefined, href: s.href, badge: undefined })),
        },
      ]
    : []

  const aiRows: MenuItem[] = [
    ...aiEngineRows,
    ...(agentLinks.length > 0
      ? [{ id: 'agentic', label: 'Agent Management', icon: undefined, items: agentLinks }]
      : []),
    ...capabilityRows,
  ]

  /*
   * THE SIGNAL GENERATION ENGINE: the Signals screens (Market Signals, Ingestion Engine, Product Portfolio; Outreach is left out on purpose), listed directly like Agent Management above (they are G2G
   * module screens, not a cross-product capability, so the shared registry is left untouched). Shown only to a person whose own menu already contains Signals
   * (`signalsTabs` is null when it does not); the screens' own backend checks apply either way.
   */
  const signalRows: MenuLinkItem[] =
    signalsTabs === null
      ? []
      : SIGNALS_TABS.filter((tab) => tab.key !== 'outreach').map((tab) => ({
          id: `signals.${tab.key}`,
          label: tab.label,
          icon: undefined,
          href: tab.route as string,
          badge: undefined,
        }))

  const sections: MenuSection[] = []

  if (platformColumns.length > 0) {
    sections.push({
      id: PLATFORM_MENU_SECTION.id,
      label: PLATFORM_MENU_SECTION.label,
      href: PLATFORM_MENU_SECTION.href,
      columns: platformColumns,
    })
  }

  if (aiRows.length > 0) {
    sections.push({
      id: 'ai-intelligence',
      label: 'AI and insights',
      href: '/ai',
      columns: splitIntoColumns(aiRows, MAX_ROWS_PER_COLUMN).map((items) => ({ items })),
    })
  }

  // The heading opens the first screen, which is the engine's own front door.
  if (signalRows.length > 0) {
    sections.push({
      id: 'signal-engine',
      label: 'Signal engine',
      href: signalRows[0].href,
      columns: [{ items: signalRows }],
    })
  }

  return sections
}

export default function PlatformServicesLauncher({
  isAgentOpen,
  open,
  onOpenChange,
  triggerRef,
}: {
  isAgentOpen: boolean
  open: boolean
  onOpenChange: (open: boolean) => void
  triggerRef?: RefObject<HTMLButtonElement | null>
}) {
  const router = useRouter()
  const sections = useMenuSections()
  const containerRef = useRef<HTMLDivElement>(null)
  const [topOffset, setTopOffset] = useState(56)

  const go = (href: string) => {
    onOpenChange(false)
    router.push(href)
  }

  useEffect(() => {
    if (isAgentOpen) {
      onOpenChange(false)
    }
  }, [isAgentOpen, onOpenChange])

  useEffect(() => {
    if (!open) {
      return
    }

    const updatePosition = () => {
      const trigger = triggerRef?.current
      if (!trigger) {
        setTopOffset(56)
        return
      }

      const rect = trigger.getBoundingClientRect()
      setTopOffset(rect.bottom + 8)
    }

    updatePosition()
    window.addEventListener('resize', updatePosition)
    window.addEventListener('scroll', updatePosition, true)

    return () => {
      window.removeEventListener('resize', updatePosition)
      window.removeEventListener('scroll', updatePosition, true)
    }
  }, [open, triggerRef])

  useEffect(() => {
    if (!open) {
      return
    }

    const handlePointerDown = (event: PointerEvent) => {
      const target = event.target
      if (!(target instanceof Node)) {
        return
      }

      if (containerRef.current?.contains(target)) {
        return
      }

      if (triggerRef?.current?.contains(target)) {
        return
      }

      onOpenChange(false)
    }

    const handleEscape = (event: KeyboardEvent) => {
      // An open Agent Management dropdown takes the key first and marks it handled.
      if (event.key === 'Escape' && !event.defaultPrevented) {
        onOpenChange(false)
      }
    }

    document.addEventListener('pointerdown', handlePointerDown)
    document.addEventListener('keydown', handleEscape)

    return () => {
      document.removeEventListener('pointerdown', handlePointerDown)
      document.removeEventListener('keydown', handleEscape)
    }
  }, [onOpenChange, open, triggerRef])

  if (isAgentOpen || !open) {
    return null
  }

  return (
    <div
      ref={containerRef}
      className="fixed right-0 z-50 flex items-start pr-4"
      style={{ top: topOffset }}
    >
      {/*
        * No `backdrop-blur`, `transform` or `filter` on this box or above it: the Agent
        * Management dropdown is `fixed` and would then be placed against this box, not the
        * screen (see platform-launcher-panel.tsx). The height is whatever the screen has
        * below the button, not a share of it, so the panel scrolls only on a window too
        * short for its seven rows.
        */}
      <div
        role="dialog"
        aria-modal="false"
        aria-label="Platform services and AI and insights"
        className="pointer-events-auto flex w-[min(calc(100vw-1.5rem),18rem)] flex-col overflow-hidden rounded-lg border border-border bg-popover text-popover-foreground shadow-xl sm:w-auto"
        style={{ maxHeight: `calc(100dvh - ${topOffset}px - 1rem)` }}
      >
        <div className="min-h-0 flex-1 overflow-y-auto p-3">
          <PlatformLauncherPanel sections={sections} onNavigate={go} />
        </div>
      </div>
    </div>
  )
}
