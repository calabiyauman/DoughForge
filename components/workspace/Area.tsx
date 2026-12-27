import { BarChart3, CakeSlice, ChefHat, ClipboardList, Megaphone, MessageCircle, type LucideIcon } from 'lucide-react'
import { AREA_STYLE, type Area } from '@/lib/workspace/areas'

const ICONS: Record<Area, LucideIcon> = {
  orders: ClipboardList, kitchen: ChefHat, products: CakeSlice, marketing: Megaphone, sales: BarChart3, general: MessageCircle,
}

export function AreaIcon({ area, size = 18 }: { area: Area; size?: number }) {
  const Icon = ICONS[area]
  return <Icon size={size} color={AREA_STYLE[area].color} aria-hidden="true" style={{ flex: 'none' }} />
}

// An area's color, icon and name together. Color alone never carries the meaning.
export function AreaTag({ area }: { area: Area }) {
  const { label, color, soft } = AREA_STYLE[area]
  return <span className="area-tag" style={{ color, background: soft }}><AreaIcon area={area} size={14} />{label}</span>
}
