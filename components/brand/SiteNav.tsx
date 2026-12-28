import type { ReactNode } from 'react'
import { DoughForgeLogo } from '@/components/brand/DoughForgeLogo'

export function SiteNav({trailing, workspaceHref = '/sign-in'}: {
  trailing?: ReactNode
  workspaceHref?: string
}) {
  return (
    <nav className="df-nav" aria-label="Main">
      <a className="df-lockup" href="/"><DoughForgeLogo />DoughForge</a>
      <div className="df-links">
        <a href="/studio.html">Studio demo</a>
        <a href="/studio.html#trends">Trends</a>
        <a href="/about">Our story</a>
        <a href={workspaceHref}>{trailing ? 'My bakery' : 'Sign in'}</a>
        {trailing}
      </div>
    </nav>
  )
}
