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
  earlyAccessHref,
}: {
  children: ReactNode
  styles?: string
  className?: string
  trailing?: ReactNode
  workspaceHref?: string
  footerNote?: string
  subnav?: ReactNode
  earlyAccessHref?: string
}) {
  return (
    <div className={className ? `df-shell ${className}` : 'df-shell'}>
      {/* As plain children, React would escape ">" in selectors and break them. Only our own stylesheets are passed here. */}
      {styles ? <style dangerouslySetInnerHTML={{ __html: styles }} /> : null}
      <SiteNav trailing={trailing} workspaceHref={workspaceHref} earlyAccessHref={earlyAccessHref} />
      {subnav}
      {children}
      <SiteFooter note={footerNote} earlyAccessHref={earlyAccessHref} />
    </div>
  )
}
