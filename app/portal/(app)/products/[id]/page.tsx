import type { Metadata } from 'next'
import { ProductView } from '@/components/portal/views/product-view'

export const metadata: Metadata = { title: 'Product' }

export default async function PortalProductPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  return <ProductView id={id} />
}
