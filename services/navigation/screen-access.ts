/**
 * Screen access service
 * Backs the shell's "no access" screen: which of the menu's screens the signed-in person's role does NOT hold View on.
 *
 * The shell opens a screen from the ADDRESS, through a static content map, so on its own it cannot tell a screen the role holds from one it does not. The sidebar
 * cannot say either: it only lists what the role holds, and a screen whose menu row is hidden is reached from other pages without ever being in it. So the server
 * decides, with the same rule as every other gate, and answers for the caller's own role (identity from the token):
 *
 *   { status_code: 1, message: 'Success', data: { administrator: false, denied_links: ['/module/...', ...] } }
 *
 * `denied_links` is the `access_link` of every normal menu screen the role is NOT allowed to open. An administrator gets `administrator: true` and no links.
 * Any link that is not in the list - a detail page, a settings page, the dashboard, a row that is not a menu row at all - is allowed.
 *
 * This call is advice, never a lock: when it cannot be had (an older server, an error, a body that is not this) the shell opens the screen as it always did, and
 * the screen's own API still decides. See hooks/use-screen-access.ts.
 */

import { webClient } from '@/services/core'
import type { LaravelContext } from '@/lib/laravel-context'
import { withLaravelParams } from '@/lib/laravel-context'

export interface ScreenAccessData {
  /** True for the Administrator role, which is never refused a screen. */
  administrator: boolean
  /** The `access_link` of each screen the role may not open. Empty for an administrator. */
  denied_links: string[]
}

export interface ScreenAccessResponse {
  status_code: number
  message: string
  data: ScreenAccessData
}

export const screenAccessService = {
  get: (context: LaravelContext) =>
    webClient.get<ScreenAccessResponse>('/user/ajax_screen_access_g2g', withLaravelParams(context)),
}
