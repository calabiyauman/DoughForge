import type { ReactNode } from 'react'
import type { NavGroup } from '@/lib/workspace/navigation'
import styles from './shell.module.css'

// The pages inside one menu item, for the signed-in workspace and the demo.
export function PageTabs({ group, current, marks }: { group: NavGroup | undefined; current: string; marks?: Record<string, ReactNode> }) {
  if (!group || group.pages.length < 2) return null
  const links = group.pages.map(({ href, label }) => <a key={href} href={href} aria-current={href === current ? 'page' : undefined}>{label}{marks?.[href]}</a>)
  return (
    <>
      <nav className={styles.tabs} aria-label={`${group.label} pages`}>{links}</nav>
      {/* The same links for phones, folded away so they don't push the page down. */}
      <details key={current} className={styles.tabMenu}>
        <summary><span>{group.label}:</span> {group.pages.find(({ href }) => href === current)?.label}</summary>
        <nav aria-label={`${group.label} pages`}>{links}</nav>
      </details>
    </>
  )
}
