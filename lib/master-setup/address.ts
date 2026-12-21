/**
 * Master setup: the address of the page, with the module it is pinned to and the area that is open. Pure, so the Back button and a shared link can be tested without a browser.
 */

/** `/platform-services/master-setup`, `?module=hrms` pins it to one module, `?area=leave.policy` opens one area. A module is always kept: it is the page's own pin. */
export function masterSetupHref(pathname: string, pin: { module: string | null; area: string | null }): string {
  const query = new URLSearchParams()
  if (pin.module) query.set('module', pin.module)
  if (pin.area) query.set('area', pin.area)

  const search = query.toString()

  return search ? `${pathname}?${search}` : pathname
}
