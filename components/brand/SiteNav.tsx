import type { ReactNode } from 'react'
import { DoughForgeLogo } from '@/components/brand/DoughForgeLogo'

const PRODUCT_LINKS = [
  { href: '/studio.html', label: 'Studio' },
  { href: '/studio.html#trends', label: 'Trends' },
  { href: '/shop', label: 'Shop' },
  { href: '/sign-in', label: 'Workspace' },
  { href: '/cutter', label: 'Cookie cutter' },
] as const

export function SiteNav({
  trailing,
  workspaceHref = '/sign-in',
}: {
  trailing?: ReactNode
  workspaceHref?: string
}) {
  return (
    <nav className="df-nav">
      <a className="df-lockup" href="/">
        <DoughForgeLogo />
        DoughForge
      </a>
      <div className="df-links">
        <a href="/">Home</a>
        {PRODUCT_LINKS.map((link) => (
          <a key={link.href} href={link.label === 'Workspace' ? workspaceHref : link.href}>
            {link.label}
          </a>
        ))}
        {trailing}
      </div>
    </nav>
  )
}
