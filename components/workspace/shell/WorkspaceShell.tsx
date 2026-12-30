'use client'

import { Home, Menu, Settings, X } from 'lucide-react'
import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { DoughForgeLogo } from '@/components/brand/DoughForgeLogo'
import { AreaIcon } from '@/components/workspace/Area'
import { workspaceStyles } from '@/components/workspace/workspace.css'
import { AREA_STYLE } from '@/lib/workspace/areas'
import type { NavGroup } from '@/lib/workspace/navigation'
import styles from './shell.module.css'

type ShellProps = {
  groups: NavGroup[]
  current: string | undefined
  bakery: string
  // The address of the bakery's own picture. Without one, the DoughForge mark shows.
  logo?: string
  note?: string
  className?: string
  top?: ReactNode
  // A small mark after one menu item, such as a reminder.
  marks?: Partial<Record<NavGroup['id'], ReactNode>>
  foot: ReactNode
  children: ReactNode
}

function GroupIcon({ group }: { group: NavGroup }) {
  if (group.area) return <AreaIcon area={group.area} size={20} />
  const Icon = group.id === 'home' ? Home : Settings
  return <Icon size={20} aria-hidden="true" />
}

// The workspace frame: a sidebar on a computer and a Menu button on a phone. The public demo
// uses it too, so everything about the signed-in person arrives through props.
export function WorkspaceShell({ groups, current, bakery, logo, note, className = '', top, marks, foot, children }: ShellProps) {
  const [open, setOpen] = useState(false)
  const button = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    if (!open) return
    function escape(event: KeyboardEvent) {
      if (event.key !== 'Escape') return
      setOpen(false)
      button.current?.focus()
    }
    document.addEventListener('keydown', escape)
    return () => document.removeEventListener('keydown', escape)
  }, [open])

  return (
    <div className={`df-shell ws ${styles.shell} ${className}`}>
      {/* As plain children, React would escape ">" in selectors and break them. Only our own stylesheet is passed here. */}
      <style dangerouslySetInnerHTML={{ __html: workspaceStyles }} />
      <a className={styles.skip} href="#main-content">Skip to the page</a>
      {top}
      <div className={styles.frame}>
        <header className={styles.side}>
          <div className={styles.head}>
            <a className={styles.logo} href={groups[0]?.pages[0].href ?? '/'}>{logo ? <img src={logo} alt="" /> : <DoughForgeLogo />}<span>DoughForge<small>{bakery}</small></span></a>
            <button ref={button} type="button" className={`secondary ${styles.menu}`} aria-expanded={open} aria-controls="workspace-menu" onClick={() => setOpen(!open)}>
              {open ? <X size={20} aria-hidden="true" /> : <Menu size={20} aria-hidden="true" />}Menu
            </button>
          </div>
          <div id="workspace-menu" className={open ? `${styles.drawer} ${styles.open}` : styles.drawer}>
            <nav aria-label="Workspace">
              {groups.map((group) => (
                <a
                  key={group.id} href={group.pages[0].href} aria-current={group.id === current ? 'page' : undefined} onClick={() => setOpen(false)}
                  style={group.area ? { '--area': AREA_STYLE[group.area].color, '--soft': AREA_STYLE[group.area].soft } as CSSProperties : undefined}
                >
                  <GroupIcon group={group} />{group.label}{marks?.[group.id]}
                </a>
              ))}
            </nav>
            <div className={styles.foot}>{foot}</div>
          </div>
        </header>
        <div className={styles.page}>
          {children}
          <footer className={styles.legal}>{note && <span>{note}</span>}<a href="/privacy">Privacy</a><a href="/terms">Terms</a></footer>
        </div>
      </div>
    </div>
  )
}
