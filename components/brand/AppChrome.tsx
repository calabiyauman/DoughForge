import type { ReactNode } from 'react'
import { SiteFooter } from '@/components/brand/SiteFooter'
import { SiteNav } from '@/components/brand/SiteNav'

export function AppChrome({
  children,
  styles,
  className,
  trailing,
  workspaceHref,
  footerNote,
  subnav,
}: {
  children: ReactNode
  styles?: string
  className?: string
  trailing?: ReactNode
  workspaceHref?: string
  footerNote?: string
  subnav?: ReactNode
}) {
  return (
    <div className={className ? `df-shell ${className}` : 'df-shell'}>
      {styles ? <style>{styles}</style> : null}
      <SiteNav trailing={trailing} workspaceHref={workspaceHref} />
      {subnav}
      {children}
      <SiteFooter note={footerNote} />
    </div>
  )
}
