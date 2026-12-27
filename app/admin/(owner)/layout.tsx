import type { ReactNode } from 'react'
import { AdminNav } from '@/components/admin/AdminNav'
import { SkipOwnViews } from '@/components/admin/SkipOwnViews'
import { AppChrome } from '@/components/brand/AppChrome'
import { WorkspaceSignOut } from '@/components/workspace/WorkspaceSignOut'
import { workspaceStyles } from '@/components/workspace/workspace.css'
import { requireSiteOwner } from '@/lib/admin/access'

export default async function AdminLayout({ children }: { children: ReactNode }) {
  await requireSiteOwner()
  return (
    <AppChrome className="ws" styles={workspaceStyles} workspaceHref="/workspace" trailing={<WorkspaceSignOut />} subnav={<AdminNav />} footerNote="Only site owners can open these pages.">
      <SkipOwnViews />
      <main id="main-content">{children}</main>
    </AppChrome>
  )
}
