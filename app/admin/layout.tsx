import type { ReactNode } from 'react'
import { adminTitle, requireSiteOwner } from '@/lib/admin/access'

export const dynamic = 'force-dynamic'
export const generateMetadata = () => adminTitle('Overview')

// Covers every page under /admin. Each page also checks for itself.
export default async function AdminGate({ children }: { children: ReactNode }) {
  await requireSiteOwner()
  return children
}
