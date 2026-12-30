import type { Metadata } from 'next'
import type { PublicStorefront } from '@/lib/workspace/types'

export function shopMetadata(storefront: PublicStorefront, slug: string | undefined, productId: string | undefined, origin: string): Metadata {
  const item = storefront.catalog.find(row => row.id === productId)
  const title = item ? `${item.name} | ${storefront.bakery.name}` : `${storefront.bakery.name} | Bakery shop`
  const description = item?.description || storefront.bakery.storefront.intro || `Browse the menu at ${storefront.bakery.name}.`
  const path = slug ? `/shop/${encodeURIComponent(slug)}` : '/shop'
  const url = new URL(path, origin)
  if (item) url.searchParams.set('product', item.id)
  const imageItem = item || storefront.catalog.find(row => row.photoId || row.photoUrl)
  const photo = imageItem?.photoId && slug
    ? `/api/storefront/${encodeURIComponent(slug)}/photos/${encodeURIComponent(imageItem.photoId)}`
    : imageItem?.photoUrl || ''
  let image: string | undefined
  try {
    const parsed = photo ? new URL(photo, origin) : null
    if (parsed && (parsed.protocol === 'https:' || parsed.origin === new URL(origin).origin)) image = parsed.href
  } catch { /* Keep sharing without an image if an old photo URL is invalid. */ }
  return { title, description, openGraph: { title, description, url: url.href, ...(image && { images: [{ url: image }] }) }, twitter: { card: 'summary_large_image', title, description, ...(image && { images: [image] }) } }
}

export function shopOrigin(configured: string | undefined): string {
  try {
    const url = new URL(configured || 'https://www.doughforge.com')
    return url.protocol === 'https:' || url.hostname === 'localhost' ? url.origin : 'https://www.doughforge.com'
  } catch { return 'https://www.doughforge.com' }
}
