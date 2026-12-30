import type { ReactNode } from 'react'
import { DoughForgeLogo } from '@/components/brand/DoughForgeLogo'

// earlyAccessHref is set only on DoughForge's own marketing pages, where early access comes first.
export function SiteNav({trailing, workspaceHref = '/sign-in', earlyAccessHref}: {
  trailing?: ReactNode
  workspaceHref?: string
  earlyAccessHref?: string
}) {
  return (
    <nav className="df-nav" aria-label="Main">
      <a className="df-lockup" href="/"><DoughForgeLogo />DoughForge</a>
      <div className="df-links">
        {earlyAccessHref ? <a className="df-nav-join" href={earlyAccessHref} data-df-signup-click="nav">Get early access</a> : null}
        <a href="/demo">Demo</a>
        <a href="/demo#popular">Trends</a>
        <a href="/about">Our story</a>
        <a href={workspaceHref}>{trailing ? 'My bakery' : 'Sign in'}</a>
        {trailing}
      </div>
    </nav>
  )
}
