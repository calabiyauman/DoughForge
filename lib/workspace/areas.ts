// The one list of bakery areas and their colors. The navigation, saved chats, Today items
// and starter questions all read it. Icons are in components/workspace/Area.tsx, and color
// is never used without the icon and the label.
export const AREAS = ['orders', 'kitchen', 'products', 'marketing', 'sales', 'general'] as const
export type Area = (typeof AREAS)[number]

// "color" is used for text and icons, on white or on "soft". Every pair meets WCAG AA (4.5:1).
export const AREA_STYLE: Record<Area, { label: string; color: string; soft: string }> = {
  orders: { label: 'Orders', color: '#1d4fbf', soft: '#e6edfd' },
  kitchen: { label: 'Kitchen', color: '#8f3f00', soft: '#fdeedd' },
  products: { label: 'Products', color: '#6b2fa8', soft: '#f1e8fb' },
  marketing: { label: 'Marketing', color: '#a81d63', soft: '#fde8f1' },
  sales: { label: 'Sales', color: '#0b6650', soft: '#dff4ec' },
  general: { label: 'General', color: '#47506b', soft: '#eceef5' },
}

export function isArea(value: unknown): value is Area {
  return typeof value === 'string' && (AREAS as readonly string[]).includes(value)
}

const PAGES: Array<[string, Area]> = [
  ['/workspace/shop', 'orders'],
  ['/workspace/kitchen', 'kitchen'],
  ['/workspace/products', 'products'],
  ['/workspace/campaigns', 'marketing'],
  ['/workspace/calendar', 'marketing'],
  ['/workspace/photos', 'marketing'],
  ['/workspace/trends', 'marketing'],
  ['/workspace/site', 'marketing'],
  ['/workspace/sales', 'sales'],
]

export function areaOfPage(pathname: string): Area {
  return PAGES.find(([page]) => pathname === page || pathname.startsWith(`${page}/`))?.[1] ?? 'general'
}
