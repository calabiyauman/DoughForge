'use client'

import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react'
import { EarlyAccess } from '@/components/early-access/EarlyAccess'
import { PageTabs } from '@/components/workspace/shell/PageTabs'
import { WorkspaceShell } from '@/components/workspace/shell/WorkspaceShell'
import { WorkspaceBackendProvider, type WorkspaceBackend } from '@/components/workspace/backend'
import { createDemoAssistant } from '@/lib/demo/assistant'
import { createDemoWorld, demoRequest, readDemo, type DemoView } from '@/lib/demo/backend'
import type { EarlyAccessContact } from '@/lib/earlyAccess/contact'
import { currentGroup, workspaceNavigation } from '@/lib/workspace/navigation'
import { DemoAskPanel } from './DemoAskPanel'
import { useDemoChat } from './DemoAssistant'
import { DemoSection, type Demo } from './DemoSection'
import { demoLink, demoNavigation, sectionFromHash, TOUR, type Section } from './sections'
import styles from './demo.module.css'

const GROUPS = demoNavigation(workspaceNavigation('owner'))

// "visit" goes up with every link that carries details, so the section starts again with them.
type Place = { section: Section; query: string; visit: number }

export function DemoWorkspace({ earlyAccess }: { earlyAccess: EarlyAccessContact | null }) {
  const [demo, setDemo] = useState<Demo | null>(null)
  const [failed, setFailed] = useState(false)
  const [{ section, query, visit }, setPlace] = useState<Place>({ section: 'overview', query: '', visit: 0 })
  const [revision, setRevision] = useState(0)
  const [step, setStep] = useState<number | null>(null)
  const [notice, setNotice] = useState('')
  const started = useRef(0)
  const content = useRef<HTMLDivElement>(null)
  const tourButton = useRef<HTMLButtonElement>(null)
  const tourHeading = useRef<HTMLHeadingElement>(null)
  const moved = useRef(false)
  const touring = useRef(false)
  touring.current = step !== null

  // Ignores a result that arrives after a reset.
  const show = useCallback((id: number, view: DemoView) => {
    setDemo((current) => current && current.id === id ? { ...current, view } : current)
  }, [])

  const start = useCallback(async () => {
    const id = ++started.current
    try {
      const world = await createDemoWorld()
      const reload = async () => {
        show(id, await readDemo(world))
      }
      const view = await readDemo(world)
      if (id !== started.current) return
      setDemo({ id, world, view, assistant: createDemoAssistant(world, reload) })
      setFailed(false)
    } catch {
      if (id === started.current) setFailed(true)
    }
  }, [show])

  useEffect(() => {
    const runs = started
    void start()
    const open = () => {
      const { hash } = window.location
      const next = sectionFromHash(hash)
      if (!next) return false
      const details = hash.split('?')[1] ?? ''
      setPlace((current) => ({ section: next, query: details, visit: current.visit + (details ? 1 : 0) }))
      return true
    }
    const follow = () => {
      if (open()) moved.current = true
    }
    open()
    window.addEventListener('hashchange', follow)
    return () => {
      runs.current++
      window.removeEventListener('hashchange', follow)
    }
  }, [start])

  // Only when the section changes. Links inside one, such as #manual-draft, are left to the browser.
  useEffect(() => {
    if (!moved.current) return
    const heading = content.current?.querySelector<HTMLElement>('h1')
    const part = window.location.hash.slice(1).split('?')[0]
    const target = content.current?.querySelector(`#${CSS.escape(part)}`) ?? heading
    target?.scrollIntoView({ block: 'start' })
    // The tour keeps focus in its own panel.
    if (!touring.current) heading?.focus({ preventScroll: true })
  }, [section, visit])

  useEffect(() => {
    if (step === null) return
    const target = TOUR[step].section
    if (sectionFromHash(window.location.hash) !== target) window.location.hash = target
    tourHeading.current?.focus({ preventScroll: true })
  }, [step])

  const chat = useDemoChat(demo?.assistant, demo?.world, demo?.id)
  const world = demo?.world
  const id = demo?.id
  const backend = useMemo<WorkspaceBackend>(() => ({
    async request(url, init) {
      if (!world || !id) throw new Error('The demo is still loading.')
      const response = await demoRequest(world, url, init)
      if (response.ok && init?.method && init.method !== 'GET') {
        show(id, await readDemo(world))
      }
      return response
    },
    link: demoLink,
    photoSrc: (photoId) => world?.photos.get(photoId) ?? '',
    // The signed-in orders page reloads after a change. Here the lists start again instead.
    refresh: () => setRevision((value) => value + 1),
  }), [world, id, show])

  // Rebuilding the order list drops the button that had focus.
  useEffect(() => {
    if (revision && section === 'orders') content.current?.querySelector<HTMLElement>('h1')?.focus({ preventScroll: true })
    // Only after a change, not when the section opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [revision])

  async function reset() {
    setNotice('')
    setStep(null)
    await start()
    setNotice('Demo reset. The sample bakery is back to where it started.')
  }

  function endTour() {
    setStep(null)
    tourButton.current?.focus({ preventScroll: true })
  }

  function onTourKey(event: KeyboardEvent) {
    if (event.key !== 'Escape') return
    event.preventDefault()
    endTour()
  }

  const page = section === 'assistant' ? '#overview' : `#${section}`
  const group = currentGroup(GROUPS, page)
  return (
    <WorkspaceShell
      groups={GROUPS} current={group?.id} bakery="Sample Street Bakery"
      className={styles.demo}
      note="Sample Street Bakery is made up"
      foot={<><a href="/">About DoughForge</a><a href="#early-access">Get early access</a></>}
      top={
        <div className={styles.bar} role="region" aria-label="Demo controls">
          <div>
            <button ref={tourButton} type="button" disabled={!demo} onClick={() => setStep(0)}>Take the tour</button>
            <button type="button" className="secondary" disabled={!demo} onClick={() => void reset()}>Reset demo</button>
          </div>
        </div>
      }
    >
      <PageTabs group={group} current={page} />
      <main id="main-content" className={step === null ? undefined : styles.touring}>
        <noscript><p>This demo runs in your browser and needs JavaScript. You can still <a href="/">read about DoughForge</a>.</p></noscript>
        <p role="status" className={notice ? 'ok' : styles.empty}>{notice}</p>
        {failed ? <p role="alert">The demo couldn’t start in this browser. Reload the page to try again.</p> : null}
        <div ref={content} key={demo?.id} className={styles.content}>
          {demo ? (
            <WorkspaceBackendProvider value={backend}>
              <DemoSection key={`${section} ${visit}`} section={section} query={query} demo={demo} revision={revision} chat={chat} />
            </WorkspaceBackendProvider>
          ) : failed ? null : <><h1 tabIndex={-1}>Bakery workspace demo</h1><p>Setting up the sample bakery…</p></>}
        </div>
        <EarlyAccess contact={earlyAccess} />
      </main>
      {demo && section !== 'overview' && section !== 'assistant'
        ? <DemoAskPanel assistant={demo.assistant} chat={chat} hidden={step !== null} />
        : null}
      {step === null ? null : (
        <section className={styles.tour} aria-labelledby="tour-title" onKeyDown={onTourKey}>
          <p className="overline">Tour · {step + 1} of {TOUR.length}</p>
          <h2 id="tour-title" ref={tourHeading} tabIndex={-1}>{TOUR[step].title}</h2>
          <p>{TOUR[step].text}</p>
          <div className={styles.tourButtons}>
            {step > 0 ? <button type="button" className="secondary" onClick={() => setStep(step - 1)}>Back</button> : null}
            {step < TOUR.length - 1
              ? <button type="button" onClick={() => setStep(step + 1)}>Next</button>
              : <a className="df-cta" href="#early-access" onClick={() => setStep(null)}>Get early access</a>}
            <button type="button" className="secondary" onClick={endTour}>End tour</button>
          </div>
        </section>
      )}
    </WorkspaceShell>
  )
}
