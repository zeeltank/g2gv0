import type { Metadata } from 'next'
import { ProductsView } from '@/components/portal/views/products-view'

export const metadata: Metadata = { title: 'Your products' }

export default function PortalProductsPage() {
  return <ProductsView />
}
