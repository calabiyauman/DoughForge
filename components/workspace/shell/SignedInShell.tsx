'use client'

import { User } from 'lucide-react'
import { usePathname } from 'next/navigation'
import { type ReactNode } from 'react'
import { useWorkspaceBackend } from '@/components/workspace/backend'
import { ReconnectIcon } from '@/components/workspace/ReconnectIcon'
import { ReconnectNotices } from '@/components/workspace/ReconnectNotices'
import type { ReconnectNotice } from '@/lib/connections/reconnect'
import { WorkspaceSignOut } from '@/components/workspace/WorkspaceSignOut'
import { currentGroup, workspaceNavigation } from '@/lib/workspace/navigation'
import type { MembershipRole } from '@/lib/workspace/types'
import { PageTabs } from './PageTabs'
import { WorkspaceShell } from './WorkspaceShell'

type SignedInProps = {
  // Null until the person has a bakery. Then there is nothing to navigate yet.
  bakery: { name: string; logoId?: string; role: MembershipRole } | null
  // An extra link for site owners, decided and rendered on the server.
  admin?: ReactNode
  notices?: ReconnectNotice[]
  timeZone?: string
  children: ReactNode
}

export function SignedInShell({ bakery, admin, notices = [], timeZone = 'UTC', children }: SignedInProps) {
  const pathname = usePathname()
  const { photoSrc } = useWorkspaceBackend()
  const groups = bakery ? workspaceNavigation(bakery.role) : []
  const group = currentGroup(groups, pathname)
  const mark = notices.length ? (
    <ReconnectIcon
      state={notices.some(notice => notice.state === 'due') ? 'due' : 'soon'}
      label={`${notices.map(notice => notice.name).join(' and ')} ${notices.length > 1 ? 'need' : 'needs'} reconnecting`}
    />
  ) : undefined
  return (
    <WorkspaceShell
      groups={groups} current={group?.id} bakery={bakery?.name ?? 'Bakery workspace'} logo={bakery?.logoId && photoSrc(bakery.logoId)}
      marks={mark && { settings: mark }}
      foot={<>
        {admin}
        <a href="/account"><User size={18} aria-hidden="true" />Your account</a>
        <WorkspaceSignOut />
      </>}
    >
      <PageTabs group={group} current={pathname} marks={mark && { '/workspace/connections': mark }} />
      {notices.length && pathname !== '/workspace/connections' ? <ReconnectNotices notices={notices} timeZone={timeZone} /> : null}
      {children}
    </WorkspaceShell>
  )
}
