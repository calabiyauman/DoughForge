'use client'

import { Sparkles, User } from 'lucide-react'
import { usePathname } from 'next/navigation'
import { type ReactNode } from 'react'
import { WorkspaceSignOut } from '@/components/workspace/WorkspaceSignOut'
import { currentGroup, workspaceNavigation } from '@/lib/workspace/navigation'
import type { MembershipRole } from '@/lib/workspace/types'
import { WorkspaceShell } from './WorkspaceShell'
import styles from './shell.module.css'

type SignedInProps = {
  // Null until the person has a bakery. Then there is nothing to navigate yet.
  bakery: { name: string; role: MembershipRole } | null
  // An extra link for site owners, decided and rendered on the server.
  admin?: ReactNode
  children: ReactNode
}


export function SignedInShell({ bakery, admin, children }: SignedInProps) {
  const pathname = usePathname()
  const groups = bakery ? workspaceNavigation(bakery.role) : []
  const group = currentGroup(groups, pathname)
  return (
    <WorkspaceShell
      groups={groups} current={group?.id} bakery={bakery?.name ?? 'Bakery workspace'}
      foot={<>
        {admin}
        <a href="/studio.html"><Sparkles size={18} aria-hidden="true" />Studio</a>
        <a href="/account"><User size={18} aria-hidden="true" />Your account</a>
        <WorkspaceSignOut />
      </>}
    >
      {group && group.pages.length > 1 && <>
        <nav className={styles.tabs} aria-label={`${group.label} pages`}>
          {group.pages.map(({ href, label }) => <a key={href} href={href} aria-current={href === pathname ? 'page' : undefined}>{label}</a>)}
        </nav>
        {/* The same links for phones, folded away so they don't push the page down. */}
        <details className={styles.tabMenu}>
          <summary><span>{group.label}:</span> {group.pages.find(({ href }) => href === pathname)?.label}</summary>
          <nav aria-label={`${group.label} pages`}>
            {group.pages.map(({ href, label }) => <a key={href} href={href} aria-current={href === pathname ? 'page' : undefined}>{label}</a>)}
          </nav>
        </details>
      </>}
      {children}
    </WorkspaceShell>
  )
}
