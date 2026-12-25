'use client'

/**
 * What a project is for, under its name: the customer implementation it runs, and the products it builds or serves. Draws nothing when there is none, when the
 * person may not see products, or when the server does not have the Customer Portal: the project header is then as it was.
 */

import { useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { Building2, Package } from 'lucide-react'
import { productPageHref } from '@/components/domain/portfolio/product-page-link'
import { getLaravelContext, isLaravelContextReady } from '@/lib/laravel-context'
import { productLabel } from '@/lib/customer-products/format'
import { CHIP_BASE, CHIP_TONE } from '@/lib/org-accounts/tones'
import { cn } from '@/lib/utils'
import { customerProductsService } from '@/services/crm/customer-products'
import type { ProjectProducts } from '@/types/customer-products'
import { useOrganizationProductHref } from './use-organization-link'

const LINK_CHIP = 'max-w-full outline-none hover:border-primary focus-visible:ring-2 focus-visible:ring-ring'

/** The implementation a project runs. Its own component: the link needs the person's menu, which is asked for only when there is something to link to. */
function ImplementationChip({ implementation }: { implementation: NonNullable<ProjectProducts['implementation']> }) {
  const productHref = useOrganizationProductHref()
  const href = productHref(implementation.organizationId, implementation.customerProductId)
  const chip = (
    <>
      <Building2 className="size-3 shrink-0" aria-hidden="true" />
      <span className="min-w-0 truncate">{`${implementation.organizationName ?? 'Organisation'} · ${productLabel(implementation.productName)} implementation`}</span>
    </>
  )
  return href
    ? <Link href={href} className={cn(CHIP_BASE, CHIP_TONE.info, LINK_CHIP)}>{chip}</Link>
    : <span className={cn(CHIP_BASE, CHIP_TONE.info, 'max-w-full')}>{chip}</span>
}

export function ProjectCustomerChips({ projectId }: { projectId: string }) {
  const context = useMemo(() => getLaravelContext(), [])
  const [found, setFound] = useState<{ projectId: string; links: ProjectProducts } | null>(null)

  useEffect(() => {
    if (!isLaravelContextReady(context)) return
    let current = true
    customerProductsService.projectProducts(context, projectId)
      .then((response) => { if (current && response.data && !Array.isArray(response.data)) setFound({ projectId, links: response.data }) })
      .catch(() => { /* no right, or no Customer Portal on this server: nothing to say */ })
    return () => { current = false }
  }, [context, projectId])

  const links = found?.projectId === projectId ? found.links : null
  const implementation = links?.implementation ?? null
  const products = links?.products ?? []
  if (!implementation && products.length === 0) return null

  return (
    <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
      {implementation && <ImplementationChip implementation={implementation} />}
      {products.map((product) => (
        <Link key={product.id} href={productPageHref(product.productId)} className={cn(CHIP_BASE, CHIP_TONE.neutral, LINK_CHIP)}>
          <Package className="size-3 shrink-0" aria-hidden="true" />
          <span className="min-w-0 truncate">{productLabel(product.productName)}</span>
        </Link>
      ))}
    </div>
  )
}
