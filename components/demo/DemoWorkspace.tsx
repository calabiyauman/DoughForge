'use client'

import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from 'react'
import { EarlyAccess } from '@/components/early-access/EarlyAccess'
import { WorkspaceShell } from '@/components/workspace/shell/WorkspaceShell'
import { WorkspaceBackendProvider, type WorkspaceBackend } from '@/components/workspace/backend'
import { OtherConnections } from '@/components/workspace/OtherConnections'
import { WorkspaceCampaignForm } from '@/components/workspace/WorkspaceCampaignForm'
import { WorkspaceCatalogForm } from '@/components/workspace/WorkspaceCatalogForm'
import { KitchenHistory, KitchenIngredients, KitchenRecipes } from '@/components/workspace/WorkspaceKitchenForm'
import { BakeryReport, Recommendations, Today } from '@/components/workspace/WorkspaceOverview'
import { WorkspaceProductionList } from '@/components/workspace/WorkspaceProductionList'
import { WorkspaceRequestInbox } from '@/components/workspace/WorkspaceRequestInbox'
import { WorkspaceSalesImport } from '@/components/workspace/WorkspaceSalesImport'

import { createDemoAssistant, type DemoAssistant } from '@/lib/demo/assistant'
import { createDemoWorld, demoRequest, readDemo, type DemoView, type DemoWorld } from '@/lib/demo/backend'
import type { EarlyAccessContact } from '@/lib/earlyAccess/contact'
import { workspaceNavigation } from '@/lib/workspace/navigation'
import { AssistantExample } from './AssistantExample'
import { AREA_SECTION, demoNavigation, SECTIONS, sectionFromHash, TOUR, type Section } from './sections'
import styles from './demo.module.css'

const GROUPS = demoNavigation(workspaceNavigation('owner'))

type Demo = { id: number; world: DemoWorld; assistant: DemoAssistant; view: DemoView }

export function DemoWorkspace({ earlyAccess }: { earlyAccess: EarlyAccessContact | null }) {
  const [demo, setDemo] = useState<Demo | null>(null)
  const [failed, setFailed] = useState(false)
  const [section, setSection] = useState<Section>('overview')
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
    const follow = () => {
      const next = sectionFromHash(window.location.hash)
      if (!next) return
      moved.current = true
      setSection(next)
    }
    const first = sectionFromHash(window.location.hash)
    if (first) setSection(first)
    window.addEventListener('hashchange', follow)
    return () => {
      runs.current++
      window.removeEventListener('hashchange', follow)
    }
  }, [start])

  const focusSection = useCallback(() => {
    const heading = content.current?.querySelector<HTMLElement>('h1')
    heading?.scrollIntoView({ block: 'start' })
    // The tour keeps focus in its own panel.
    if (!touring.current) heading?.focus({ preventScroll: true })
  }, [])

  // Links inside a section, such as #manual-draft, are left to the browser.
  useEffect(() => {
    if (moved.current) focusSection()
  }, [section, focusSection])

  useEffect(() => {
    if (step === null) return
    const target = TOUR[step].section
    if (sectionFromHash(window.location.hash) !== target) window.location.hash = target
    tourHeading.current?.focus({ preventScroll: true })
  }, [step])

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

  return (
    <WorkspaceShell
      groups={GROUPS} current={SECTIONS.find(({ id: name }) => name === section)?.group} bakery="Sample Street Bakery"
      className={styles.demo}
      note="Sample Street Bakery is made up"
      foot={<><a href="/">About DoughForge</a><a href="#early-access">Get early access</a></>}
      top={
        <div className={styles.bar} role="region" aria-label="Demo controls">
          <p><strong>Demo: sample data</strong> <span>Changes stay in this tab and disappear when you reload.</span></p>
          <div>
            <button ref={tourButton} type="button" disabled={!demo} onClick={() => setStep(0)}>Take the tour</button>
            <button type="button" className="secondary" disabled={!demo} onClick={() => void reset()}>Reset demo</button>
          </div>
        </div>
      }
    >
      <main id="main-content" className={step === null ? undefined : styles.touring}>
        <noscript><p>This demo runs in your browser and needs JavaScript. You can still <a href="/">read about DoughForge</a>.</p></noscript>
        <p role="status" className={notice ? 'ok' : styles.empty}>{notice}</p>
        {failed ? <p role="alert">The demo couldn’t start in this browser. Reload the page to try again.</p> : null}
        <div ref={content} key={demo?.id} className={styles.content}>
          {demo ? (
            <WorkspaceBackendProvider value={backend}>
              <DemoSection section={section} demo={demo} revision={revision} />
            </WorkspaceBackendProvider>
          ) : failed ? null : <><h1 tabIndex={-1}>Bakery workspace demo</h1><p>Setting up the sample bakery…</p></>}
        </div>
        <EarlyAccess contact={earlyAccess} />
      </main>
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

function Heading({ children }: { children: ReactNode }) {
  return <h1 tabIndex={-1}>{children}</h1>
}

function DemoSection({ section, demo: { world, view, assistant }, revision }: { section: Section; demo: Demo; revision: number }) {
  const { snapshot, report, production, todo, emailResults } = view
  switch (section) {
    case 'overview':
    case 'assistant': return <>
      <Heading>Welcome to {snapshot.bakery.name}</Heading>
      <Today items={todo.map((item) => ({ ...item, href: AREA_SECTION[item.area] }))} />
      <AssistantExample assistant={assistant} />
    </>
    case 'orders': return <>
      <Heading>Requests and pickups</Heading>
      <p>Confirm an order or mark it ready to see the email a customer would get. Nothing is sent from this demo.</p>
      <div className="card" id="requests">
        <WorkspaceRequestInbox key={revision} requests={snapshot.requests} canWrite canMarkReady emailOn emailResults={emailResults} />
      </div>
    </>
    case 'kitchen': return <>
      <Heading>Kitchen</Heading>
      <p>See what to make, and record deliveries and waste. Recording a delivery doesn’t pay or order from a supplier.</p>
      <div className="card">
        <h2>Ingredients</h2>
        <KitchenIngredients ingredients={snapshot.ingredients} canWrite canRecordWaste today={world.today} />
      </div>
      <details>
        <summary>What to make</summary>
        <div className="card"><WorkspaceProductionList initial={production} locations={snapshot.locations} /></div>
      </details>
      <details>
        <summary>Recipes</summary>
        <div className="card">
          <KitchenRecipes
            catalog={snapshot.catalog} ingredients={snapshot.ingredients} recipes={snapshot.recipes} canWrite
            productsHref="#catalog" ingredientsHref="#kitchen"
          />
        </div>
      </details>
      <details>
        <summary>Stock history</summary>
        <div className="card"><KitchenHistory events={snapshot.inventoryEvents} /></div>
      </details>
    </>
    case 'catalog': return <>
      <Heading>Products</Heading>
      <p>Change a price, cost or daily limit for each location. Photo uploads are turned off in the demo.</p>
      <div className="card">
        <WorkspaceCatalogForm items={snapshot.catalog} locations={snapshot.locations} canWrite campaignsHref="#campaigns" />
      </div>
    </>
    case 'campaigns': return <>
      <Heading>Campaigns</Heading>
      <p>Choose a product to fill in a draft from a template, or write your own. Nothing is sent or posted.</p>
      <div className="card">
        <WorkspaceCampaignForm campaigns={snapshot.campaigns} catalog={snapshot.catalog} canApprove productsHref="#catalog" />
      </div>
      <div className="card">
        <h2>Ideas from your sales</h2>
        <Recommendations recommendations={snapshot.recommendations} />
      </div>
    </>
    case 'sales': return <>
      <Heading>Sales and reports</Heading>
      <BakeryReport report={report} />
      <div className="card" id="sales-import">
        <h2>Import sales</h2>
        <p>Use the sample file to see how an import is checked before it’s saved. If you choose a file of your own, it’s read in this tab and isn’t uploaded.</p>
        <WorkspaceSalesImport rows={snapshot.sales} canImport sample={world.sampleCsv} />
      </div>
    </>

    case 'connections': return <>
      <Heading>Connections</Heading>
      <p>Bring in information from the other tools your bakery uses. This is where each one stands today.</p>
      <section className="card" aria-label="Square">
        <h2>Square</h2>
        <p><strong>In testing</strong></p>
        <p>We’re testing a connection that brings in sales from Square. You can’t connect an account from this demo.</p>
      </section>
      <OtherConnections links={{ sales: '#sales', campaigns: '#campaigns' }} />
    </>
    default: {
      const exhaustive: never = section
      return exhaustive
    }
  }
}
