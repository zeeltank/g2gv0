'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  Send,
  AlertCircle,
  CheckCircle2,
  Clock3,
  ExternalLink,
  Globe,
  Loader2,
  Plus,
  RefreshCw,
  Search,
  Settings2,
  KeyRound,
  ShieldCheck,
  Trash2,
  Wifi,
  XCircle,
  Zap,
  Activity,
  Layers,
  ChevronDown,
  ChevronUp,
  MoreHorizontal,
  Radar,
  Copy,
  Check,
} from 'lucide-react'
import {
  PlatformWebIcon,
  PlatformLinkedInIcon,
  PlatformYouTubeIcon,
  PlatformFacebookIcon,
  PlatformInstagramIcon,
  PlatformXIcon,
  PlatformRedditIcon,
  PlatformPinterestIcon,
  PlatformTelegramIcon,
  PlatformWhatsAppIcon,
  PlatformQuoraIcon,
  PlatformBlogIcon,
  PlatformMailIcon,
  PlatformStoreIcon,
} from './platform-icons'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import type { LaravelContext } from '@/lib/laravel-context'
import { withTimeout } from '@/lib/with-timeout'
import { apiErrorText } from '@/lib/api-messages'
import type { ProductInfo } from '@/services/portfolio/types'
import {
  opportunitiesService,
  type ConnectorType,
  type DataConnectorInfo,
  type DataConnectorsResponse,
} from '@/services/signals/opportunities'
import {
  connectorStage,
  friendlyConnectorMessage,
  finishedSyncs,
  latestStatuses,
  oauthReturnMessage,
  parseOAuthReturn,
  syncButtonState,
  syncRequestedMessage,
  syncRunDisplay,
  syncStageCounts,
  workerWaitHint,
} from '@/lib/signals/connector-diagnostics'
import { ConnectorFormDialog } from './connector-form-dialog'
import { ConnectorTokenDialog } from './connector-token-dialog'
import { ConnectorScheduleDialog } from './connector-schedule-dialog'
import { ConnectorMonitoringDialog } from './connector-monitoring-dialog'
import { ConnectorSyncReport } from './connector-sync-report'

export interface DataConnectorsPanelProps {
  context: LaravelContext
  /** How long to wait for the server before the screen stops waiting (tests use a short one). */
  requestTimeoutMs?: number
  productKey?: string | null
  productReady?: boolean
  products?: ProductInfo[] | null
  onSyncCompleted?: () => void
}

const PLATFORM_CONFIG: Record<
  DataConnectorInfo['type'],
  {
    name: string
    icon: React.ComponentType<{ className?: string }>
    color: string
    bg: string
    border: string
    badgeClass: string
    /** Short provider name, the kind of account it connects, and a soft accent for the card corner. */
    short: string
    account: string
    glow: string
  }
> = {
  public_web_page: {
    name: 'Public Web Page',
    short: 'Web pages',
    account: 'Web page source',
    glow: 'bg-[radial-gradient(circle_at_0%_100%,rgba(45,212,191,0.20),transparent_60%)]',
    icon: PlatformWebIcon,
    color: 'text-teal-600 dark:text-teal-400',
    bg: 'bg-teal-50 dark:bg-teal-950/40',
    border: 'border-teal-200 dark:border-teal-800',
    badgeClass: 'bg-teal-100 text-teal-800 dark:bg-teal-900/50 dark:text-teal-300',
  },
  linkedin: {
    name: 'LinkedIn Org',
    short: 'LinkedIn',
    account: 'Organization account',
    glow: 'bg-[radial-gradient(circle_at_0%_100%,rgba(14,165,233,0.18),transparent_60%)]',
    icon: PlatformLinkedInIcon,
    color: 'text-[#0077b5]',
    bg: 'bg-blue-50 dark:bg-blue-950/40',
    border: 'border-blue-200 dark:border-blue-800',
    badgeClass: 'bg-blue-100 text-blue-800 dark:bg-blue-900/50 dark:text-blue-300',
  },
  youtube: {
    name: 'YouTube Channel',
    short: 'YouTube',
    account: 'Channel source',
    glow: 'bg-[radial-gradient(circle_at_0%_100%,rgba(244,63,94,0.16),transparent_60%)]',
    icon: PlatformYouTubeIcon,
    color: 'text-[#ff0000]',
    bg: 'bg-red-50 dark:bg-red-950/40',
    border: 'border-red-200 dark:border-red-800',
    badgeClass: 'bg-red-100 text-red-800 dark:bg-red-900/50 dark:text-red-300',
  },
  facebook_page: {
    name: 'Facebook Page',
    short: 'Facebook',
    account: 'Page source',
    glow: 'bg-[radial-gradient(circle_at_0%_100%,rgba(59,130,246,0.18),transparent_60%)]',
    icon: PlatformFacebookIcon,
    color: 'text-[#1877f2]',
    bg: 'bg-indigo-50 dark:bg-indigo-950/40',
    border: 'border-indigo-200 dark:border-indigo-800',
    badgeClass: 'bg-indigo-100 text-indigo-800 dark:bg-indigo-900/50 dark:text-indigo-300',
  },
  instagram_business: {
    name: 'Instagram Business',
    short: 'Instagram',
    account: 'Professional account',
    glow: 'bg-[radial-gradient(circle_at_0%_100%,rgba(192,38,211,0.14),transparent_60%)]',
    icon: PlatformInstagramIcon,
    color: 'text-[#e1306c]',
    bg: 'bg-pink-50 dark:bg-pink-950/40',
    border: 'border-pink-200 dark:border-pink-800',
    badgeClass: 'bg-pink-100 text-pink-800 dark:bg-pink-900/50 dark:text-pink-300',
  },
  x_account: {
    name: 'X (Twitter)',
    short: 'X (Twitter)',
    account: 'Account',
    glow: 'bg-[radial-gradient(circle_at_0%_100%,rgba(15,23,42,0.14),transparent_60%)]',
    icon: PlatformXIcon,
    color: 'text-neutral-900 dark:text-neutral-100',
    bg: 'bg-slate-50 dark:bg-slate-900/40',
    border: 'border-slate-200 dark:border-slate-700',
    badgeClass: 'bg-slate-100 text-slate-800 dark:bg-slate-800/60 dark:text-slate-300',
  },
  reddit: {
    name: 'Reddit',
    short: 'Reddit',
    account: 'Account',
    glow: 'bg-[radial-gradient(circle_at_0%_100%,rgba(255,69,0,0.16),transparent_60%)]',
    icon: PlatformRedditIcon,
    color: 'text-[#ff4500]',
    bg: 'bg-orange-50 dark:bg-orange-950/40',
    border: 'border-orange-200 dark:border-orange-800',
    badgeClass: 'bg-orange-100 text-orange-800 dark:bg-orange-900/50 dark:text-orange-300',
  },
  pinterest: {
    name: 'Pinterest',
    short: 'Pinterest',
    account: 'Account',
    glow: 'bg-[radial-gradient(circle_at_0%_100%,rgba(230,0,35,0.14),transparent_60%)]',
    icon: PlatformPinterestIcon,
    color: 'text-[#e60023]',
    bg: 'bg-rose-50 dark:bg-rose-950/40',
    border: 'border-rose-200 dark:border-rose-800',
    badgeClass: 'bg-rose-100 text-rose-800 dark:bg-rose-900/50 dark:text-rose-300',
  },
  telegram_channel: {
    name: 'Telegram',
    short: 'Telegram',
    account: 'Channel or group',
    glow: 'bg-[radial-gradient(circle_at_0%_100%,rgba(34,158,217,0.18),transparent_60%)]',
    icon: PlatformTelegramIcon,
    color: 'text-[#229ed9]',
    bg: 'bg-sky-50 dark:bg-sky-950/40',
    border: 'border-sky-200 dark:border-sky-800',
    badgeClass: 'bg-sky-100 text-sky-800 dark:bg-sky-900/50 dark:text-sky-300',
  },
  whatsapp_business: {
    name: 'WhatsApp Business',
    short: 'WhatsApp',
    account: 'Business number',
    glow: 'bg-[radial-gradient(circle_at_0%_100%,rgba(37,211,102,0.18),transparent_60%)]',
    icon: PlatformWhatsAppIcon,
    color: 'text-[#25d366]',
    bg: 'bg-emerald-50 dark:bg-emerald-950/40',
    border: 'border-emerald-200 dark:border-emerald-800',
    badgeClass: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/50 dark:text-emerald-300',
  },
  blog_feed: {
    name: 'Blog',
    short: 'Blog feed',
    account: 'RSS / Atom feed',
    glow: 'bg-[radial-gradient(circle_at_0%_100%,rgba(249,115,22,0.18),transparent_60%)]',
    icon: PlatformBlogIcon,
    color: 'text-orange-600 dark:text-orange-400',
    bg: 'bg-orange-50 dark:bg-orange-950/40',
    border: 'border-orange-200 dark:border-orange-800',
    badgeClass: 'bg-orange-100 text-orange-800 dark:bg-orange-900/50 dark:text-orange-300',
  },
  newsletter_inbound: {
    name: 'Newsletter',
    short: 'Newsletter',
    account: 'Forwarded email',
    glow: 'bg-[radial-gradient(circle_at_0%_100%,rgba(99,102,241,0.18),transparent_60%)]',
    icon: PlatformMailIcon,
    color: 'text-indigo-600 dark:text-indigo-400',
    bg: 'bg-indigo-50 dark:bg-indigo-950/40',
    border: 'border-indigo-200 dark:border-indigo-800',
    badgeClass: 'bg-indigo-100 text-indigo-800 dark:bg-indigo-900/50 dark:text-indigo-300',
  },
  google_business_profile: {
    name: 'Google Business Profile',
    short: 'Business Profile',
    account: 'Needs Google approval',
    glow: 'bg-[radial-gradient(circle_at_0%_100%,rgba(66,133,244,0.14),transparent_60%)]',
    icon: PlatformStoreIcon,
    color: 'text-blue-600 dark:text-blue-400',
    bg: 'bg-blue-50 dark:bg-blue-950/40',
    border: 'border-blue-200 dark:border-blue-800',
    badgeClass: 'bg-blue-100 text-blue-800 dark:bg-blue-900/50 dark:text-blue-300',
  },
  quora: {
    name: 'Quora',
    short: 'Quora',
    account: 'No public API',
    glow: 'bg-[radial-gradient(circle_at_0%_100%,rgba(185,43,39,0.12),transparent_60%)]',
    icon: PlatformQuoraIcon,
    color: 'text-[#b92b27]',
    bg: 'bg-red-50 dark:bg-red-950/40',
    border: 'border-red-200 dark:border-red-800',
    badgeClass: 'bg-red-100 text-red-800 dark:bg-red-900/50 dark:text-red-300',
  },
}

/** Telegram and WhatsApp connect with credentials typed in a dialog; every other social platform signs in with OAuth; Quora cannot be connected. */
const TOKEN_TYPES: ConnectorType[] = ['telegram_channel', 'whatsapp_business', 'newsletter_inbound']
const NEW_SOCIAL_TYPES: ConnectorType[] = ['x_account', 'reddit', 'pinterest', 'telegram_channel', 'whatsapp_business', 'quora', 'blog_feed', 'newsletter_inbound', 'google_business_profile']
/** Types that need no sign-in at all: the address is the whole connection (a page, or a blog's feed). */
const DIRECT_URL_TYPES: ConnectorType[] = ['public_web_page', 'blog_feed']
/** Listed so people can see why they cannot be connected; never offered as a card or a filter. */
const UNAVAILABLE_TYPES: ConnectorType[] = ['quora', 'google_business_profile']
const QUORA_FALLBACK_REASON = 'Quora has no public API and scraping is not allowed, so it cannot be connected.'

/** The reason already points at Page or document on most servers; add the hint only when it is missing. */
function withPageHint(reason: string): string {
  return /use page or document/i.test(reason) ? reason : `${reason} Use Page or document.`
}

/**
 * A "Not Connected" card is only worth showing when pressing Connect can lead somewhere: the platform has an API this server offers, and (for a sign-in
 * platform) its application is configured. Platforms that cannot connect yet stay out of the list; an administrator still sets them up from Add connector,
 * and a connector that already exists is always shown.
 */
function canOfferNew(type: DataConnectorInfo['type'], catalog: DataConnectorsResponse['available']): boolean {
  if (type === 'public_web_page') return true
  const entry = catalog.find((e) => e.key === type)
  if (!entry || entry.available === false || entry.auth === 'unavailable') return false
  return !(entry.auth === 'oauth' && entry.ready === false)
}

function authKind(type: ConnectorType, catalogAuth?: DataConnectorsResponse['available'][number]['auth']): 'public_url' | 'oauth' | 'token' | 'unavailable' {
  if (UNAVAILABLE_TYPES.includes(type)) return 'unavailable'
  if (DIRECT_URL_TYPES.includes(type)) return 'public_url'
  if (TOKEN_TYPES.includes(type)) return 'token'
  return catalogAuth === 'token' || catalogAuth === 'unavailable' ? catalogAuth : 'oauth'
}

function connectorTarget(connector: DataConnectorInfo): { display: string | null; href: string | null } {
  const id = connector.external_account_id
  const brandNew = NEW_SOCIAL_TYPES.includes(connector.type)
  let display: string | null = connector.account_name || connector.url
  if (!display && id) {
    display = connector.type === 'reddit' ? `r/${id.replace(/^\/?r\//i, '')}`
      : connector.type === 'telegram_channel' ? id
        : connector.type === 'whatsapp_business' ? `Phone number ID: ${id}`
          : connector.type === 'newsletter_inbound' ? `Sender: ${id}`
          : `Org ID: ${id}`
  }
  const href = connector.url || (!brandNew && id ? `https://linkedin.com/company/${id}` : null)
  return { display, href }
}

/** The providers every organisation can set up; a provider with no connector yet is shown as "Not Connected" with a Connect action. */
const PLACEHOLDER_TYPES: DataConnectorInfo['type'][] = ['linkedin', 'youtube', 'facebook_page', 'instagram_business', 'x_account', 'reddit', 'pinterest', 'telegram_channel', 'whatsapp_business', 'public_web_page', 'blog_feed', 'newsletter_inbound', 'google_business_profile', 'quora']

function formatDate(value: string | null): string {
  if (!value) return 'Never'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return value
  const now = new Date()
  const diffMinutes = Math.floor((now.getTime() - date.getTime()) / (1000 * 60))
  if (diffMinutes < 1) return 'Just now'
  if (diffMinutes < 60) return `${diffMinutes}m ago`
  if (diffMinutes < 1440) return `${Math.floor(diffMinutes / 60)}h ago`
  return date.toLocaleDateString() + ' ' + date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
}

function formatNextDate(value: string | null): string {
  if (!value) return 'Manual only'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return value
  const now = new Date()
  const diffMinutes = Math.floor((date.getTime() - now.getTime()) / (1000 * 60))
  if (diffMinutes < 0) return 'Pending sync'
  if (diffMinutes < 60) return `in ${diffMinutes}m`
  if (diffMinutes < 1440) return `in ${Math.floor(diffMinutes / 60)}h`
  return date.toLocaleDateString()
}

export function DataConnectorsPanel({
  context,
  productKey,
  products,
  onSyncCompleted,
  requestTimeoutMs,
}: DataConnectorsPanelProps) {
  const timed = <T,>(request: Promise<T>) => withTimeout(request, requestTimeoutMs)
  // The Market Context of the next sync (a customer type). Empty = the connector's own configured context; a connector is never locked to one market.
  const [syncModel, setSyncModel] = useState<'' | 'b2b' | 'b2c' | 'b2g'>('')
  const [connectors, setConnectors] = useState<DataConnectorInfo[]>([])
  const [catalog, setCatalog] = useState<DataConnectorsResponse['available']>([])
  const [tablesMigrated, setTablesMigrated] = useState(true)
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  // The connectors with a request in flight: one connector's request never locks another's buttons.
  const [busyIds, setBusyIds] = useState<ReadonlySet<number>>(new Set())
  const startBusy = (id: number) => setBusyIds((b) => new Set(b).add(id))
  const endBusy = (id: number) => setBusyIds((b) => { const next = new Set(b); next.delete(id); return next })
  // The connector whose platform sign-in is opening (shown as Connecting, never as Connected).
  const [connectingId, setConnectingId] = useState<number | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  // A failed platform sign-in keeps its own message: the list reload that follows must not wipe it.
  const [returnError, setReturnError] = useState<string | null>(null)

  // Modals
  const [createDialogOpen, setCreateDialogOpen] = useState(false)
  // Connector Settings is for administrators: the server says who they are, and its routes refuse everyone else.
  const [canManageSettings, setCanManageSettings] = useState(false)
  const [createType, setCreateType] = useState<DataConnectorInfo['type'] | null>(null)
  const [editConnector, setEditConnector] = useState<DataConnectorInfo | null>(null)
  const [scheduleConnector, setScheduleConnector] = useState<DataConnectorInfo | null>(null)
  const [monitorConnector, setMonitorConnector] = useState<DataConnectorInfo | null>(null)
  // The Telegram / WhatsApp connector whose credentials are being entered.
  const [tokenConnector, setTokenConnector] = useState<DataConnectorInfo | null>(null)
  const [copiedWebhook, setCopiedWebhook] = useState<number | null>(null)
  const [reportTarget, setReportTarget] = useState<{ connectorId: number; syncId: number; name: string } | null>(null)

  // Filters & Search
  const [searchQuery, setSearchQuery] = useState('')
  const [platformFilter, setPlatformFilter] = useState<string>('all')

  // History expanded state
  const [expandedHistory, setExpandedHistory] = useState<Record<number, boolean>>({})
  // The connector list is open when you pick Connectors; the bar folds it. It re-opens by itself while a sync runs, so progress is never hidden.

  // Test connection feedback per connector
  const [testResults, setTestResults] = useState<Record<number, { healthy: boolean; latency: number; message: string }>>({})
  const [testingId, setTestingId] = useState<number | null>(null)
  // Account the user picked per connector (Facebook Page / Instagram account) before saving.
  const [accountChoice, setAccountChoice] = useState<Record<number, string>>({})

  const load = useCallback(async (isSilent = false) => {
    if (!isSilent) setLoading(true)
    try {
      const response = await timed(opportunitiesService.listConnectors(context))
      setConnectors(response.data || [])
      setCatalog(response.available || [])
      setCanManageSettings(response.can_manage_settings === true)
      setTablesMigrated(response.tables_migrated !== false)
      setError(null)
    } catch (err) {
      setError(apiErrorText(err, 'Failed to load data connectors.'))
    } finally {
      if (!isSilent) setLoading(false)
      setRefreshing(false)
    }
  }, [context])

  useEffect(() => {
    Promise.resolve().then(() => { void load() })
  }, [load])

  // The OAuth callback sends the browser back here with ?connector_oauth=...&reason=... Show the real
  // outcome once, then remove the parameters so a refresh does not repeat the message.
  useEffect(() => {
    if (typeof window === 'undefined') return
    const returned = parseOAuthReturn(window.location.search)
    if (!returned) return
    const message = oauthReturnMessage(returned)
    if (message.tone === 'danger') {
      setReturnError(message.text)
    } else {
      setNotice(message.text)
    }
    const params = new URLSearchParams(window.location.search)
    ;['connector_oauth', 'connector_id', 'reason'].forEach((key) => params.delete(key))
    const query = params.toString()
    window.history.replaceState(null, '', window.location.pathname + (query ? `?${query}` : '') + window.location.hash)
    void load(true)
  }, [load])

  // Periodic refresh when any sync run is active
  useEffect(() => {
    const hasRunning = connectors.some((c) =>
      c.history.some((h) => h.status === 'running' || h.status === 'queued'),
    )
    if (!hasRunning) return
    const interval = setInterval(() => { void load(true) }, 1500)
    return () => clearInterval(interval)
  }, [connectors, load])

  // Tell the page once, when a sync that was queued/running actually finished with data, so the signals list refreshes then and
  // not when the request was merely accepted. A failed or recovered sync never counts.
  const lastSyncStatuses = useRef<Record<number, string>>({})
  useEffect(() => {
    const finished = finishedSyncs(lastSyncStatuses.current, connectors)
    lastSyncStatuses.current = latestStatuses(connectors)
    if (finished.length > 0) onSyncCompleted?.()
  }, [connectors, onSyncCompleted])

  const handleManualRefresh = () => {
    setRefreshing(true)
    void load()
  }

  const handleSyncNow = async (connector: DataConnectorInfo) => {
    startBusy(connector.id)
    setError(null)
    setNotice(null)
    try {
      const res = await timed(opportunitiesService.syncConnector(context, connector.id, { interactive: true, context: syncModel ? { customerModel: syncModel } : undefined }))
      // The server answers 202 "queued": say that, never "synced". The card then follows the sync until it ends.
      setNotice(syncRequestedMessage(res.message, connector.name))
      await load(true)
    } catch (err) {
      setError(apiErrorText(err, 'Connector sync failed.'))
    } finally {
      endBusy(connector.id)
    }
  }

  const handleTestConnection = async (connector: DataConnectorInfo) => {
    setTestingId(connector.id)
    setError(null)
    try {
      const result = await timed(opportunitiesService.testConnector(context, connector.id))
      setTestResults((prev) => ({
        ...prev,
        [connector.id]: {
          healthy: result.healthy,
          latency: result.latency_ms,
          message: result.message,
        },
      }))
    } catch (err) {
      setTestResults((prev) => ({
        ...prev,
        [connector.id]: {
          healthy: false,
          latency: 0,
          message: apiErrorText(err, 'Connection test failed.'),
        },
      }))
    } finally {
      setTestingId(null)
    }
  }

  const handleConnect = async (connector: DataConnectorInfo) => {
    // Telegram and WhatsApp have no platform sign-in: the credentials are typed in a dialog. Quora cannot be connected at all.
    const kind = authKind(connector.type, catalog.find((entry) => entry.key === connector.type)?.auth)
    if (kind === 'unavailable') {
      setError(catalog.find((entry) => entry.key === connector.type)?.unavailable_reason || QUORA_FALLBACK_REASON)
      return
    }
    if (kind === 'token') {
      setError(null)
      setNotice(null)
      setTokenConnector(connector)
      return
    }
    startBusy(connector.id)
    setError(null)
    setNotice(null)
    try {
      if (DIRECT_URL_TYPES.includes(connector.type)) {
        await timed(opportunitiesService.connectConnector(context, connector.id))
        setNotice(`${connector.name} is enabled. Click Sync Now to fetch ${connector.type === 'blog_feed' ? 'the feed' : 'the page'}.`)
      } else {
        const provider = catalog.find((entry) => entry.key === connector.type)
        if (provider && provider.ready === false) {
          setError(provider.readiness_message || 'This platform is not configured on the server yet. Ask an administrator to complete provider setup.')
          return
        }
        const res = await timed(opportunitiesService.authorizeConnector(context, connector.id))
        const authUrl = res && 'data' in res && typeof res.data === 'object' && res.data && 'authorization_url' in res.data
          ? (res.data.authorization_url as string)
          : null
        if (!authUrl) {
          setError('The server did not return an authorization link. Nothing was connected.')
          return
        }
        // Leaves the app for the official provider sign-in; the callback returns to this screen.
        setConnectingId(connector.id)
        // eslint-disable-next-line @next/next/no-location-assign-relative-destination -- absolute provider URL issued by the server, not an internal route
        window.location.assign(authUrl)
        return
      }
      // Status always comes from the server; it is never assumed locally.
      await load(true)
    } catch (err) {
      setError(apiErrorText(err, 'Could not connect this provider.'))
      await load(true)
    } finally {
      endBusy(connector.id)
    }
  }

  const handleEnablePublishing = async (connector: DataConnectorInfo) => {
    startBusy(connector.id)
    setError(null)
    setNotice(null)
    try {
      const res = await timed(opportunitiesService.authorizePublishing(context, connector.id))
      // eslint-disable-next-line @next/next/no-location-assign-relative-destination -- absolute provider URL issued by the server, not an internal route
      window.location.assign(res.data.authorization_url)
    } catch (err) {
      setError(apiErrorText(err, 'Could not start the publish permission.'))
    } finally {
      endBusy(connector.id)
    }
  }

  const copyWebhook = async (connector: DataConnectorInfo) => {
    if (!connector.webhook_url) return
    try {
      await navigator.clipboard.writeText(connector.webhook_url)
      setCopiedWebhook(connector.id)
      setTimeout(() => setCopiedWebhook((current) => (current === connector.id ? null : current)), 1600)
    } catch {
      setError('Could not copy automatically. Select the address and copy it.')
    }
  }

  const handleSelectAccount = async (connector: DataConnectorInfo, accountId: string) => {
    if (!accountId) {
      setError('Choose an account first.')
      return
    }
    startBusy(connector.id)
    setError(null)
    setNotice(null)
    try {
      const res = await timed(opportunitiesService.selectConnectorAccount(context, connector.id, accountId))
      setNotice(`Connected ${res.data.account_name || connector.name}. You can now sync.`)
      await load(true)
    } catch (err) {
      setError(apiErrorText(err, 'Could not save the selected account.'))
    } finally {
      endBusy(connector.id)
    }
  }

  const handleDisconnect = async (connector: DataConnectorInfo) => {
    startBusy(connector.id)
    setError(null)
    try {
      const res = await timed(opportunitiesService.disconnectConnector(context, connector.id))
      // The server says whether the platform confirmed the revocation; never claimed here.
      setNotice(res.message || `Disconnected ${connector.name}`)
      await load(true)
    } catch (err) {
      setError(apiErrorText(err, 'Could not disconnect connector.'))
    } finally {
      endBusy(connector.id)
    }
  }

  const handleDelete = async (connector: DataConnectorInfo) => {
    if (typeof window !== 'undefined' && !window.confirm(`Are you sure you want to delete "${connector.name}"?`)) {
      return
    }
    startBusy(connector.id)
    setError(null)
    try {
      await timed(opportunitiesService.deleteConnector(context, connector.id))
      setNotice(`Deleted connector "${connector.name}".`)
      await load(true)
    } catch (err) {
      setError(apiErrorText(err, 'Could not delete connector.'))
    } finally {
      endBusy(connector.id)
    }
  }

  // Connectors belong to a product: everything on this screen (the bar, its counts, the list) is the selected product's own.
  const productConnectors = useMemo(
    () => connectors.filter((c) => !(productKey && c.product_key && c.product_key !== productKey)),
    [connectors, productKey],
  )
  const productLabel = products?.find((p) => p.key === productKey)?.label ?? 'this product'
  // Where the connectors that are NOT on this product live, so the empty state can say so instead of looking like nothing was saved.
  const otherProductNames = useMemo(() => {
    const names = new Set<string>()
    connectors.forEach((c) => {
      if (productKey && c.product_key && c.product_key !== productKey) {
        names.add(products?.find((p) => p.key === c.product_key)?.label ?? c.product_key)
      }
    })
    return Array.from(names)
  }, [connectors, productKey, products])

  // Filtered connectors
  const filteredConnectors = useMemo(() => {
    return connectors.filter((c) => {
      if (productKey && c.product_key && c.product_key !== productKey) {
        // Allow viewing all if productKey is not set, or match selected product
        return false
      }
      if (platformFilter !== 'all' && c.type !== platformFilter) {
        return false
      }
      if (searchQuery.trim()) {
        const query = searchQuery.toLowerCase().trim()
        const matchesName = c.name.toLowerCase().includes(query)
        const matchesUrl = c.url?.toLowerCase().includes(query) ?? false
        const matchesAccount = c.account_name?.toLowerCase().includes(query) ?? false
        if (!matchesName && !matchesUrl && !matchesAccount) return false
      }
      return true
    })
  }, [connectors, productKey, platformFilter, searchQuery])

  return (
    <section aria-labelledby="connectors-heading" className="space-y-5">
      {/* Header: title and subtitle on the left; the connector-level actions on the right */}
      <div className="space-y-3">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0 border-l-4 border-primary pl-3">
            <h2 id="connectors-heading" className="text-lg font-bold leading-tight text-foreground">Social Media Connectors</h2>
            <p className="text-sm text-muted-foreground">Connect social channels and public web sources to find buying signals.</p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="icon"
              onClick={handleManualRefresh}
              disabled={refreshing || loading}
              aria-label="Refresh sources"
              title="Refresh"
              className="size-9 rounded-xl bg-card"
            >
              <RefreshCw className={`size-4 ${refreshing ? 'animate-spin' : ''}`} />
            </Button>
            <Button
              type="button"
              size="sm"
              onClick={() => { setCreateType(null); setCreateDialogOpen(true) }}
              className="h-9 gap-1.5 rounded-xl px-3.5 font-semibold shadow-xs"
            >
              <Plus className="size-4" />
              Add connector
            </Button>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          <label htmlFor="sync-customer-type" className="font-medium text-muted-foreground">Market for the next sync</label>
          <select
            id="sync-customer-type"
            value={syncModel}
            onChange={(e) => setSyncModel(e.target.value as typeof syncModel)}
            className="h-8 rounded-lg border border-border bg-card px-2.5 text-xs text-foreground shadow-xs"
          >
            <option value="">The connector&apos;s own setting</option>
            <option value="b2b">B2B Customer Acquisition</option>
            <option value="b2c">B2B Partner Acquisition</option>
            <option value="b2g">B2G - Government</option>
          </select>
        </div>

        {/* Status notice */}
        {notice && (
          <div className="flex items-center justify-between rounded-xl border border-primary/20 bg-primary/5 px-4 py-2.5 text-xs text-primary">
            <span>{notice}</span>
            <button type="button" onClick={() => setNotice(null)} className="font-bold hover:opacity-80">
              ×
            </button>
          </div>
        )}

        {/* Storage not ready */}
        {!tablesMigrated && (
          <div className="flex items-center gap-2 rounded-xl border border-warning/30 bg-warning/10 px-4 py-2.5 text-xs text-foreground">
            <AlertCircle className="size-4 text-warning shrink-0" />
            <div className="flex-1">
              <span className="font-semibold">Connector storage is not set up on the server. </span>
              Connectors cannot be saved or synced until an administrator runs the pending database migration.
            </div>
          </div>
        )}

        {/* A platform application that is not configured: administrators are pointed to Add Connector, which holds the credentials; everyone else is told plainly */}
        {catalog.some((entry) => entry.auth === 'oauth' && entry.ready === false) && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-primary/25 bg-primary/5 px-4 py-2.5 text-xs text-foreground">
            <div className="flex min-w-0 items-center gap-2">
              <ShieldCheck className="size-4 shrink-0 text-primary" aria-hidden />
              <span>
                <span className="font-semibold">{catalog.filter((entry) => entry.auth === 'oauth' && entry.ready === false).map((entry) => entry.label).join(', ')}</span>
                {(() => {
                  const many = catalog.filter((entry) => entry.auth === 'oauth' && entry.ready === false).length > 1
                  return canManageSettings
                    ? ` ${many ? 'need' : 'needs'} provider credentials before accounts can be connected.`
                    : ` ${many ? 'are' : 'is'} not set up yet. An administrator needs to finish the one-time setup.`
                })()}
              </span>
            </div>
            {canManageSettings && (
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => {
                  const first = catalog.find((entry) => entry.auth === 'oauth' && entry.ready === false)
                  setCreateType((first?.key as DataConnectorInfo['type'] | undefined) ?? null)
                  setCreateDialogOpen(true)
                }}
                className="h-7 gap-1.5 text-xs"
              >
                <KeyRound className="size-3.5" />
                Set up in Add Connector
              </Button>
            )}
          </div>
        )}

        {/* Deployment warnings that would break the OAuth round trip (e.g. localhost redirect in production) */}
        {Array.from(new Set(catalog.flatMap((entry) => entry.warnings ?? []))).map((warning) => (
          <div key={warning} className="flex items-start gap-2 rounded-xl border border-primary/25 bg-primary/5 px-4 py-2.5 text-xs text-foreground">
            <AlertCircle className="mt-0.5 size-4 text-primary shrink-0" />
            <span>{warning}</span>
          </div>
        ))}

        {returnError && (
          <div role="alert" className="flex items-center gap-2 rounded-xl border border-primary/25 bg-primary/5 px-4 py-2.5 text-xs text-foreground">
            <AlertCircle className="size-4 shrink-0 text-primary" />
            <span>{returnError}</span>
          </div>
        )}

        {error && (
          <div className="flex items-center gap-2 rounded-xl border border-primary/25 bg-primary/5 px-4 py-2.5 text-xs text-foreground">
            <AlertCircle className="size-4 shrink-0 text-primary" />
            <span title={error}>{friendlyConnectorMessage(error)}</span>
          </div>
        )}

        {/* Search & Platform Filter Toolbar: only worth showing once there are many sources */}
        {productConnectors.length > 6 && (
        <div className="flex flex-wrap items-center justify-between gap-2.5 pt-1 border-t border-border/60">
          <div className="flex items-center gap-1.5 overflow-x-auto py-1">
            <button
              type="button"
              onClick={() => setPlatformFilter('all')}
              className={`px-2.5 py-1 rounded-lg text-xs font-medium transition-colors ${
                platformFilter === 'all'
                  ? 'bg-primary text-primary-foreground font-semibold shadow-2xs'
                  : 'bg-muted/40 text-muted-foreground hover:bg-muted hover:text-foreground'
              }`}
            >
              All Platforms ({productConnectors.length})
            </button>
            {Object.entries(PLATFORM_CONFIG).filter(([typeKey]) => !UNAVAILABLE_TYPES.includes(typeKey as ConnectorType)).map(([typeKey, cfg]) => {
              const count = productConnectors.filter((c) => c.type === typeKey).length
              return (
                <button
                  key={typeKey}
                  type="button"
                  onClick={() => setPlatformFilter(typeKey)}
                  className={`flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-medium transition-colors ${
                    platformFilter === typeKey
                      ? 'bg-primary text-primary-foreground font-semibold shadow-2xs'
                      : 'bg-muted/40 text-muted-foreground hover:bg-muted hover:text-foreground'
                  }`}
                >
                  <cfg.icon className="size-3" />
                  <span>{cfg.name}</span>
                  {count > 0 && <span className="opacity-75">({count})</span>}
                </button>
              )
            })}
          </div>

          <div className="relative min-w-48 flex-1 sm:max-w-xs">
            <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 size-3.5 text-muted-foreground" />
            <Input
              type="search"
              placeholder="Search connectors..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="h-8 pl-8 text-xs bg-background"
            />
          </div>
        </div>
        )}
      </div>

      {/* Connectors List / Cards (folded until the bar above is opened) */}
      <div id="connector-list">
      {loading ? (
        <div className="rounded-2xl border border-border bg-card p-8 text-center text-xs text-muted-foreground space-y-2">
          <Loader2 className="size-6 animate-spin mx-auto text-primary" />
          <p>Loading connectors...</p>
        </div>
      ) : filteredConnectors.length === 0 && (searchQuery || platformFilter !== 'all') ? (
        <div className="rounded-2xl border border-dashed border-border bg-card/50 p-10 text-center space-y-3">
          <div className="mx-auto size-12 rounded-2xl bg-primary/10 text-primary flex items-center justify-center">
            <Globe className="size-6" />
          </div>
          <div className="space-y-1">
            <h3 className="text-sm font-bold text-foreground">No connectors for {productLabel} yet</h3>
            <p className="text-xs text-muted-foreground max-w-sm mx-auto">
              {searchQuery || platformFilter !== 'all'
                ? 'No connectors match your current filters. Try resetting the search or platform tab.'
                : `Connectors belong to a product.${otherProductNames.length > 0 ? ` Your existing connectors are on ${otherProductNames.join(', ')}; switch product above to see them.` : ''} Add one for ${productLabel} to start finding its buying signals.`}
            </p>
          </div>
          <Button
            type="button"
            size="sm"
            onClick={() => setCreateDialogOpen(true)}
            className="gap-1.5 font-semibold"
          >
            <Plus className="size-3.5" />
            Add a connector for {productLabel}
          </Button>
        </div>
      ) : (
        <div className="space-y-3">
          {productConnectors.length === 0 && otherProductNames.length > 0 && (
            <p className="text-xs text-muted-foreground">No connectors for {productLabel} yet. Your existing connectors are on {otherProductNames.join(', ')}; switch product above to see them.</p>
          )}
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4" data-testid="connector-grid">
          {filteredConnectors.map((connector) => {
            const platform = PLATFORM_CONFIG[connector.type] || PLATFORM_CONFIG.public_web_page
            const Icon = platform.icon
            const isBusy = busyIds.has(connector.id)
            const isTesting = testingId === connector.id
            const testResult = testResults[connector.id]
            const historyOpen = Boolean(expandedHistory[connector.id])
            const { display: targetDisplay, href: targetHref } = connectorTarget(connector)

            const isConnected = connector.connection_status === 'connected'
            const isOauth = !DIRECT_URL_TYPES.includes(connector.type)
            // A website needs no sign-in: it can be synced from its first moment (status "not configured") and after an error, just not once disconnected.
            const canSync = isConnected || connector.connection_status === 'rate_limited' || (!isOauth && connector.connection_status !== 'disconnected')
            const provider = catalog.find((entry) => entry.key === connector.type)
            const kind = authKind(connector.type, provider?.auth)
            const isToken = kind === 'token'
            const isUnavailable = kind === 'unavailable'
            const unavailableReason = provider?.unavailable_reason || QUORA_FALLBACK_REASON
            const providerReady = provider?.ready !== false
            const needsAccount = connector.available_accounts.length > 0 && !isConnected
            const baseStatus = connectorStage(connector, connector.history, { oauth: isOauth, providerReady, needsAccount, connecting: connectingId === connector.id })
            // Token platforms have no sign-in page: say "enter credentials", not "sign in".
            const statusInfo = isToken && baseStatus.action?.includes('Connect Account')
              ? { ...baseStatus, action: 'Click Connect account and enter the credentials.' }
              : baseStatus
            const counts = syncStageCounts(connector.history[0])
            const chosenAccount = accountChoice[connector.id] ?? connector.available_accounts[0]?.id ?? ''
            const syncButton = syncButtonState(connector.history)

            return (
              <article
                key={connector.id}
                className="group relative flex flex-col gap-3 overflow-hidden rounded-2xl border border-border/70 bg-card p-4 shadow-xs transition-all hover:border-border hover:shadow-md"
                data-testid={`connector-card-${connector.id}`}
              >
                <span aria-hidden className={`pointer-events-none absolute inset-0 ${platform.glow}`} />
                <div className="relative flex items-start gap-3">
                  <div className="grid size-12 shrink-0 place-items-center rounded-xl border border-border/60 bg-white shadow-xs">
                    <Icon className={`size-7 ${platform.color}`} />
                  </div>
                  <div className="min-w-0 flex-1 space-y-1">
                    <h3 className="truncate text-sm font-bold text-foreground" title={connector.name}>{connector.name}</h3>
                    <p className="truncate text-xs text-muted-foreground">{platform.account}</p>
                    {/* Connection status (always the server's state) */}
                    <span
                      className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium ${statusInfo.tone === 'success' ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300' : 'bg-muted text-muted-foreground'}`}
                      title={statusInfo.action ?? undefined}
                    >
                      {isConnected ? <CheckCircle2 className="size-3" aria-hidden /> : <span className="size-1.5 rounded-full bg-muted-foreground/60" aria-hidden />}
                      {isUnavailable ? 'Not available' : statusInfo.label === 'Failed' ? 'Needs attention' : statusInfo.label}
                    </span>
                  </div>
                </div>

                {targetDisplay && (targetDisplay !== connector.name || targetHref) && (
                  <div className="relative flex items-center gap-1.5 text-xs text-muted-foreground">
                    {targetHref ? (
                      <a href={targetHref} target="_blank" rel="noreferrer" className="flex min-w-0 items-center gap-1 text-primary hover:underline">
                        <span className="truncate">{targetDisplay}</span>
                        <ExternalLink className="size-3 shrink-0 opacity-70" />
                      </a>
                    ) : (
                      <span className="truncate">{targetDisplay}</span>
                    )}
                  </div>
                )}

                {/* One main action, and everything else in the menu */}
                <div className="relative flex items-center gap-2">
                  {canSync ? (
                    <Button
                      type="button"
                      size="sm"
                      disabled={isBusy || !connector.sync_enabled || syncButton.disabled}
                      title={syncButton.hint ?? undefined}
                      onClick={() => void handleSyncNow(connector)}
                      className="h-9 flex-1 gap-1.5 rounded-xl text-xs font-semibold"
                    >
                      {isBusy || syncButton.disabled ? (
                        <Loader2 className="size-3.5 animate-spin" />
                      ) : (
                        <RefreshCw className="size-3.5" />
                      )}
                      {syncButton.label}
                    </Button>
                  ) : isUnavailable ? (
                    <Button type="button" size="sm" disabled title={unavailableReason} className="h-9 flex-1 rounded-xl text-xs font-semibold">
                      No public API
                    </Button>
                  ) : (
                    <Button
                      type="button"
                      size="sm"
                      disabled={isBusy || (isOauth && !providerReady)}
                      onClick={() => void handleConnect(connector)}
                      title={isOauth && !providerReady ? 'An administrator must complete platform setup first.' : undefined}
                      className="h-9 flex-1 rounded-xl text-xs font-semibold"
                    >
                      {!isOauth
                        ? 'Enable'
                        : ['token_expired', 'permission_required', 'error', 'rate_limited'].includes(connector.connection_status)
                          ? 'Reconnect'
                          : 'Connect account'}
                    </Button>
                  )}

                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <Button type="button" variant="outline" size="icon" className="size-9 rounded-xl" aria-label={`More actions for ${connector.name}`}>
                        {isTesting ? <Loader2 className="size-4 animate-spin" /> : <MoreHorizontal className="size-4" />}
                      </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end" className="w-44">
                      <DropdownMenuItem disabled={isTesting || isBusy} onSelect={() => void handleTestConnection(connector)}>
                        <Wifi className="size-3.5" /> Test connection
                      </DropdownMenuItem>
                      {canManageSettings && connector.publishing && canSync && (
                        <DropdownMenuItem disabled={isBusy} onSelect={() => void handleEnablePublishing(connector)}
                          title="Meta will ask for the current read permissions too. Keep them ticked, or signal sync may stop.">
                          <Send className="size-3.5" /> {connector.publishing.enabled ? 'Renew publishing' : 'Enable publishing'}
                        </DropdownMenuItem>
                      )}
                      <DropdownMenuItem onSelect={() => setScheduleConnector(connector)}>
                        <Clock3 className="size-3.5" /> Schedule
                      </DropdownMenuItem>
                      {connector.type !== 'public_web_page' && (
                        <DropdownMenuItem onSelect={() => setMonitorConnector(connector)}>
                          <Radar className="size-3.5" /> What to monitor
                        </DropdownMenuItem>
                      )}
                      <DropdownMenuItem onSelect={() => setEditConnector(connector)}>
                        <Settings2 className="size-3.5" /> Edit
                      </DropdownMenuItem>
                      {isToken && canSync && (
                        <DropdownMenuItem disabled={isBusy} onSelect={() => void handleConnect(connector)}>
                          <KeyRound className="size-3.5" /> Reconnect with new credentials
                        </DropdownMenuItem>
                      )}
                      {canSync && (
                        <DropdownMenuItem disabled={isBusy} onSelect={() => void handleDisconnect(connector)}>
                          <XCircle className="size-3.5" /> Disconnect
                        </DropdownMenuItem>
                      )}
                      <DropdownMenuSeparator />
                      <DropdownMenuItem disabled={isBusy} onSelect={() => void handleDelete(connector)} className="text-destructive focus:text-destructive">
                        <Trash2 className="size-3.5" /> Delete
                      </DropdownMenuItem>
                    </DropdownMenuContent>
                  </DropdownMenu>
                </div>

                {connector.publishing && (connector.publishing.enabled || connector.publishing.error) && (
                  <p className="text-xs text-muted-foreground">
                    {connector.publishing.enabled ? 'Publishing enabled.' : 'Publishing not enabled.'}
                    {connector.publishing.error ? ` ${connector.publishing.error}` : ''}
                  </p>
                )}

                {/* Test Result Notice */}
                {testResult && (
                  <div
                    className={`rounded-xl border px-3 py-2 text-xs flex items-center justify-between ${
                      testResult.healthy
                        ? 'border-emerald-500/30 bg-emerald-50/50 dark:bg-emerald-950/20 text-emerald-700 dark:text-emerald-300'
                        : 'border-primary/25 bg-primary/5 text-foreground'
                    }`}
                  >
                    <div className="flex items-center gap-2">
                      {testResult.healthy ? (
                        <CheckCircle2 className="size-4 shrink-0 text-emerald-500" />
                      ) : (
                        <AlertCircle className="size-4 shrink-0 text-primary" />
                      )}
                      <span title={testResult.message}>{friendlyConnectorMessage(testResult.message)}</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => setTestResults((prev) => {
                        const copy = { ...prev }
                        delete copy[connector.id]
                        return copy
                      })}
                      className="font-bold opacity-70 hover:opacity-100"
                    >
                      ×
                    </button>
                  </div>
                )}

                {/* Account selection after OAuth (Facebook Page / Instagram account) */}
                {needsAccount && (
                  <div className="flex flex-wrap items-center gap-2 rounded-xl border border-primary/25 bg-primary/5 px-3 py-2 text-xs">
                    <span className="font-medium text-foreground">Choose the account to monitor:</span>
                    <select
                      value={chosenAccount}
                      onChange={(e) => setAccountChoice((prev) => ({ ...prev, [connector.id]: e.target.value }))}
                      className="rounded-md border border-input bg-background px-2 py-1 text-xs"
                      aria-label={`Account for ${connector.name}`}
                    >
                      {connector.available_accounts.map((account) => (
                        <option key={account.id} value={account.id}>{account.name}</option>
                      ))}
                    </select>
                    <Button
                      type="button"
                      size="sm"
                      disabled={isBusy || !chosenAccount}
                      onClick={() => void handleSelectAccount(connector, chosenAccount)}
                      className="text-xs"
                    >
                      Use this account
                    </Button>
                  </div>
                )}

                {isUnavailable && (
                  <div className="relative flex items-start gap-2 rounded-xl border border-border/70 bg-muted/30 px-3 py-2 text-xs text-muted-foreground">
                    <AlertCircle className="mt-0.5 size-3.5 shrink-0" />
                    <span>{withPageHint(unavailableReason)}</span>
                  </div>
                )}

                {/* What to do next, when the connector is not working */}
                {!isConnected && !isUnavailable && statusInfo.action && !needsAccount && !connector.last_error && (
                  <div className="flex items-start gap-2 rounded-xl border border-border/70 bg-muted/30 px-3 py-2 text-xs text-muted-foreground">
                    <AlertCircle className="mt-0.5 size-3.5 shrink-0" />
                    <span>{statusInfo.action}</span>
                  </div>
                )}

                {/* Last Error banner */}
                {connector.last_error && (
                  <div className="rounded-xl border border-primary/25 bg-primary/5 px-3 py-2 text-xs text-foreground flex items-center gap-2">
                    <AlertCircle className="size-4 shrink-0 text-primary" />
                    <span className="flex-1" title={connector.last_error}>{friendlyConnectorMessage(connector.last_error)}</span>
                  </div>
                )}

                {/* Live progress while a sync runs: waiting for a worker, reading the platform, analysing posts */}
                {!counts?.done && connector.history[0] && (() => {
                  const run = connector.history[0]
                  const pct = Math.max(2, Math.min(100, run.progress ?? 5))
                  const stage = run.status === 'queued'
                    ? (workerWaitHint(run) ?? 'Waiting in the queue for a worker…')
                    : run.records_fetched === 0
                      ? 'Fetching from the platform (channels, videos, Shorts, comments)…'
                      : `Analysing posts: ${run.records_fetched - (run.records_pending ?? 0)} of ${run.records_fetched} handled, ${run.records_pending ?? 0} waiting…`
                  return (
                    <div className="space-y-1" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct} aria-label="Sync progress">
                      <div className="flex items-center justify-between text-[11px] text-muted-foreground">
                        <span>{stage}</span>
                        <span className="font-semibold text-foreground">{pct}%</span>
                      </div>
                      <div className="h-2 w-full overflow-hidden rounded-full bg-muted">
                        <div className="h-full rounded-full bg-primary transition-all duration-500" style={{ width: `${pct}%` }} />
                      </div>
                    </div>
                  )
                })()}

                {/* One summary line: when it last ran, what it found, when it runs next */}
                <div className="relative flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-t border-border/60 pt-2.5 text-[11px] text-muted-foreground">
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1" aria-label="Latest sync summary">
                    <span>Last sync <strong className="text-foreground">{formatDate(connector.last_sync_at)}</strong></span>
                    {counts && (
                      <>
                        <span aria-hidden>·</span>
                        <span><strong className="text-foreground">{counts.fetched}</strong> items read</span>
                        <span aria-hidden>·</span>
                        <span><strong className="text-primary">{counts.signals}</strong> signals found</span>
                        {!counts.done && <span className="italic">(in progress)</span>}
                      </>
                    )}
                    <span aria-hidden>·</span>
                    <span>Next: {formatNextDate(connector.next_sync_at)}</span>
                  </div>

                  <button
                    type="button"
                    onClick={() => setExpandedHistory((prev) => ({ ...prev, [connector.id]: !prev[connector.id] }))}
                    className="flex items-center gap-1 text-[11px] font-semibold text-primary hover:underline ml-auto"
                  >
                    <Activity className="size-3" />
                    <span>Details</span>
                    {historyOpen ? <ChevronUp className="size-3" /> : <ChevronDown className="size-3" />}
                  </button>
                </div>

                {/* Collapsible Sync History Table */}
                {historyOpen && (
                  <div className="rounded-xl border border-border/80 bg-muted/20 p-3 space-y-2 pt-2.5">
                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
                      <span><strong className="text-foreground">Source:</strong> {platform.name}</span>
                      <span><strong className="text-foreground">Market:</strong> {connector.customer_model.toUpperCase()}</span>
                      <span>
                        <strong className="text-foreground">Product:</strong> {connector.product_key.toUpperCase()}
                        {connector.offer_id ? ` · Offer: ${connector.offer_id}` : ' · Whole product'}
                      </span>
                      <span>
                        <strong className="text-foreground">Region:</strong>{' '}
                        {connector.regions && connector.regions.length > 0
                          ? connector.regions.map((r) => [r.country, r.state].filter(Boolean).join('/')).join(', ')
                          : 'Pan-India'}
                      </span>
                    </div>
                    {connector.type === 'whatsapp_business' && (
                      <div className="space-y-1 rounded-lg border border-border/70 bg-background px-2.5 py-2 text-xs">
                        <div className="flex items-center justify-between gap-2">
                          <strong className="text-foreground">Webhook URL</strong>
                          {connector.webhook_url && (
                            <button
                              type="button"
                              onClick={() => void copyWebhook(connector)}
                              className="flex items-center gap-1 text-[11px] font-semibold text-primary hover:underline"
                              aria-label={`Copy webhook URL for ${connector.name}`}
                            >
                              {copiedWebhook === connector.id ? <Check className="size-3" /> : <Copy className="size-3" />}
                              {copiedWebhook === connector.id ? 'Copied' : 'Copy'}
                            </button>
                          )}
                        </div>
                        {connector.webhook_url
                          ? <p className="break-all font-mono text-[11px] text-muted-foreground">{connector.webhook_url}</p>
                          : <p className="text-[11px] text-muted-foreground">Appears here once the number is connected.</p>}
                        <p className="text-[11px] text-muted-foreground">The verify token is shown once, when you connect. Reconnecting creates a new one.</p>
                      </div>
                    )}
                    {connector.type === 'newsletter_inbound' && (
                      <p className="rounded-lg border border-border/70 bg-background px-2.5 py-2 text-[11px] text-muted-foreground" data-testid="newsletter-note">
                        Only emails you forward to this connector&apos;s signed webhook are read; none arrive until that forwarding is set up. The address and secret were shown once when you connected; connect again to create new ones.
                      </p>
                    )}
                    {connector.history.length === 0 && <p className="text-xs text-muted-foreground">No syncs yet.</p>}
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold text-foreground flex items-center gap-1.5">
                        <Clock3 className="size-3.5 text-primary" />
                        Recent syncs
                      </span>
                      <span className="text-[10px] text-muted-foreground">Latest 5 runs</span>
                    </div>

                    <div className="divide-y divide-border/60">
                      {connector.history.slice(0, 5).map((run) => (
                        <div key={run.id} className="py-2 flex flex-wrap items-center justify-between gap-2 text-xs">
                          <div className="flex items-center gap-2">
                            {run.status === 'completed' ? (
                              <CheckCircle2 className="size-3.5 text-emerald-500" />
                            ) : run.status === 'failed' ? (
                              <AlertCircle className="size-3.5 text-primary" />
                            ) : run.status === 'partial' ? (
                              <AlertCircle className="size-3.5 text-primary" />
                            ) : run.status === 'skipped' ? (
                              <CheckCircle2 className="size-3.5 text-muted-foreground" />
                            ) : (
                              <Clock3 className="size-3.5 text-primary" />
                            )}
                            <span className="font-semibold text-foreground">{run.stage === 'interrupted' ? 'Interrupted' : run.status === 'failed' ? 'Needs attention' : run.stage === 'completed_with_errors' ? 'Completed with errors' : syncRunDisplay(run.status).label}</span>
                            <span className="text-[11px] text-muted-foreground">{formatDate(run.started_at)}</span>
                          </div>

                          <div className="flex items-center gap-3 text-[11px] text-muted-foreground">
                            <span>{run.records_fetched} fetched</span>
                            <span>{run.records_processed} processed</span>
                            <span className="font-semibold text-primary">{run.records_created} signals created</span>
                            <button
                              type="button"
                              onClick={() => setReportTarget({ connectorId: connector.id, syncId: run.id, name: `${connector.name} · ${formatDate(run.started_at)}` })}
                              className="font-semibold text-primary hover:underline"
                            >
                              Report
                            </button>
                            {run.error_message && (
                              <span className="text-primary max-w-xs truncate" title={run.error_message}>
                                {friendlyConnectorMessage(run.error_message)}
                              </span>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </article>
            )
          })}

            {!loading && platformFilter === 'all' && !searchQuery && PLACEHOLDER_TYPES.filter((type) => !productConnectors.some((c) => c.type === type) && canOfferNew(type, catalog)).map((type) => {
              const platform = PLATFORM_CONFIG[type]
              const Icon = platform.icon
              const entry = catalog.find((item) => item.key === type)
              const kind = authKind(type, entry?.auth)
              const isOauth = kind === 'oauth'
              const isUnavailable = kind === 'unavailable'
              const providerReady = entry?.ready !== false
              return (
                <article
                  key={`new-${type}`}
                  className="group relative flex flex-col gap-3 overflow-hidden rounded-2xl border border-border/70 bg-card p-4 shadow-xs transition-all hover:border-border hover:shadow-md"
                  data-testid={`connector-new-${type}`}
                >
                  <span aria-hidden className={`pointer-events-none absolute inset-0 ${platform.glow}`} />
                  <div className="relative flex items-start gap-3">
                    <div className="grid size-12 shrink-0 place-items-center rounded-xl border border-border/60 bg-white shadow-xs">
                      <Icon className={`size-7 ${platform.color}`} />
                    </div>
                    <div className="min-w-0 flex-1 space-y-1">
                      <h3 className="truncate text-sm font-bold text-foreground">{platform.short}</h3>
                      <p className="truncate text-xs text-muted-foreground">{platform.account}</p>
                      <span className="inline-flex items-center gap-1 rounded-full bg-muted px-2 py-0.5 text-[11px] font-medium text-muted-foreground">
                        <span className="size-1.5 rounded-full bg-muted-foreground/60" aria-hidden />
                        {isUnavailable ? 'Not available' : 'Not Connected'}
                      </span>
                    </div>
                  </div>
                  {isUnavailable && (
                    <div className="relative flex items-start gap-2 rounded-xl border border-border/70 bg-muted/30 px-3 py-2 text-xs text-muted-foreground">
                      <AlertCircle className="mt-0.5 size-3.5 shrink-0" />
                      <span>{withPageHint(entry?.unavailable_reason || QUORA_FALLBACK_REASON)}</span>
                    </div>
                  )}
                  <div className="relative">
                    {isUnavailable ? (
                      <Button type="button" size="sm" disabled title={entry?.unavailable_reason || QUORA_FALLBACK_REASON} className="h-9 w-full rounded-xl text-xs font-semibold">
                        No public API
                      </Button>
                    ) : (
                    <Button
                      type="button"
                      size="sm"
                      disabled={isOauth && !providerReady}
                      title={isOauth && !providerReady ? 'An administrator must complete platform setup first.' : undefined}
                      onClick={() => { setCreateType(type); setCreateDialogOpen(true) }}
                      className="h-9 w-full gap-1.5 rounded-xl text-xs font-semibold"
                    >
                      <Plus className="size-3.5" aria-hidden />
                      {kind === 'public_url' ? 'Add page' : 'Connect'}
                    </Button>
                    )}
                  </div>
                </article>
              )
            })}
          </div>
        </div>
      )}
      </div>

      {/* Add / Edit Dialog */}
      <ConnectorFormDialog
        context={context}
        open={createDialogOpen || Boolean(editConnector)}
        mode={editConnector ? 'edit' : 'create'}
        connector={editConnector}
        products={products ?? null}
        defaultProductKey={productKey ?? null}
        defaultType={createType}
        catalog={catalog}
        canManageSettings={canManageSettings}
        onCredentialsSaved={() => void load(true)}
        onClose={() => {
          setCreateDialogOpen(false)
          setEditConnector(null)
          setCreateType(null)
        }}
        onSaved={(saved) => {
          const justCreated = !editConnector
          setCreateDialogOpen(false)
          setEditConnector(null)
          setCreateType(null)
          void load(true)
          onSyncCompleted?.()
          // New OAuth connector: go straight to the official sign-in (blocked with a clear message if the platform is not set up).
          if (justCreated && saved && !DIRECT_URL_TYPES.includes(saved.type)) {
            void handleConnect(saved)
          }
        }}
      />

      <ConnectorTokenDialog
        context={context}
        open={Boolean(tokenConnector)}
        connector={tokenConnector}
        onClose={() => setTokenConnector(null)}
        onConnected={(message) => {
          setError(null)
          setNotice(message)
          void load(true)
          onSyncCompleted?.()
        }}
      />

      <ConnectorMonitoringDialog
        context={context}
        open={Boolean(monitorConnector)}
        connector={monitorConnector}
        onClose={() => setMonitorConnector(null)}
        onSaved={() => {
          void load(true)
          setMonitorConnector(null)
        }}
      />
      <ConnectorSyncReport context={context} target={reportTarget} onClose={() => setReportTarget(null)} />

      {/* Quick Schedule Dialog */}
      <ConnectorScheduleDialog
        context={context}
        open={Boolean(scheduleConnector)}
        connector={scheduleConnector}
        onClose={() => setScheduleConnector(null)}
        onSaved={() => {
          void load(true)
          setScheduleConnector(null)
        }}
      />
    </section>
  )
}
