import dynamic from 'next/dynamic'
import type { ReactNode } from 'react'
import { Lab } from '@/components/recipe-lab/Lab'
import '@/components/recipe-lab/lab.css'
import { TrendsHub } from '@/components/trends/TrendsHub'
import { MarketingCalendar } from '@/components/workspace/marketing/MarketingCalendar'
import { PhotoLibrary } from '@/components/workspace/marketing/PhotoLibrary'
import { Reminders } from '@/components/workspace/marketing/Reminders'
import { OtherConnections } from '@/components/workspace/OtherConnections'
import { WorkspaceCampaignForm } from '@/components/workspace/WorkspaceCampaignForm'
import { WorkspaceCatalogForm } from '@/components/workspace/WorkspaceCatalogForm'
import { KitchenHistory, KitchenIngredients, KitchenRecipes } from '@/components/workspace/WorkspaceKitchenForm'
import { SalesReport } from '@/components/workspace/SalesReport'
import { ShopOrderSummary } from '@/components/workspace/ShopOrderSummary'
import { BakeryReport, Recommendations, Today } from '@/components/workspace/WorkspaceOverview'
import { WorkspaceProductionList } from '@/components/workspace/WorkspaceProductionList'
import { Inbox } from '@/components/workspace/social/Inbox'
import { WorkspaceRequestInbox } from '@/components/workspace/WorkspaceRequestInbox'
import { WorkspaceSalesImport } from '@/components/workspace/WorkspaceSalesImport'
import type { DemoAssistant as DemoAssistantSession } from '@/lib/demo/assistant'
import type { DemoView, DemoWorld } from '@/lib/demo/backend'
import { listDemoInbox } from '@/lib/demo/inbox'
import { DEMO_ACTOR } from '@/lib/demo/sample'
import { PAYMENT_SERVICES } from '@/lib/payments/handles'
import { planningCalendar } from '@/lib/trends/planner'
import { greeting } from '@/lib/workspace/dailyWork'
import { locationLabel } from '@/lib/workspace/locations'
import { labBakery, labStart } from '@/lib/workspace/recipeLabStart'
import { buildSalesReport } from '@/lib/workspace/salesReport'
import { DemoAssistant, type DemoChat } from './DemoAssistant'
import { DemoPlanner } from './DemoPlanner'
import { demoLink, type Section } from './sections'

export type Demo = { id: number; world: DemoWorld; assistant: DemoAssistantSession; view: DemoView }

// Loaded when it's opened, because the 3D preview is large.
const CutterTool = dynamic(() => import('@/components/cutter/CutterTool').then(({ CutterTool: Tool }) => Tool), {
  ssr: false, loading: () => <p role="status">Opening the cookie cutter…</p>,
})

function Heading({ children }: { children: ReactNode }) {
  return <h1 tabIndex={-1}>{children}</h1>
}

// Uses the same components and page names as app/workspace.
export function DemoSection({ section, query, demo: { world, view, assistant }, revision, chat }: { section: Section; query: string; demo: Demo; revision: number; chat: DemoChat }) {
  const { snapshot, report, production, todo, emailResults } = view
  const { bakery, campaigns, catalog, photos } = snapshot
  const { today } = world
  switch (section) {
    case 'overview':
    case 'assistant': return <>
      <Heading>{greeting(new Date(), bakery.timezone)}, {bakery.name}</Heading>
      <Today items={todo.map((item) => ({ ...item, href: demoLink(item.href) }))} />
      <section aria-label="Assistant"><DemoAssistant assistant={assistant} chat={chat} /></section>
    </>
    case 'orders': return <>
      <Heading>Requests and pickups</Heading>
      <p>Confirm an order or mark it ready to see the email a customer would get. Nothing is sent from this demo.</p>
      <div className="card" id="requests">
        <WorkspaceRequestInbox key={revision} requests={snapshot.requests} invoices={snapshot.invoices} canWrite canMarkReady emailOn emailResults={emailResults} />
      </div>
    </>
    case 'inbox': return <>
      <Heading>Inbox</Heading>
      <p>Sample conversations</p>
      <Inbox
        bakeryId={world.membership.bakeryId} initial={listDemoInbox(world.inbox)} timeZone={bakery.timezone} today={today} sample payWith={PAYMENT_SERVICES}
        products={catalog.map(({ id, name, priceCents }) => ({ id, name, priceCents }))}
        locations={snapshot.locations.map(location => ({ id: location.id, name: locationLabel(location) }))}
      />
    </>
    case 'kitchen': return <>
      <Heading>What to make</Heading>
      <p>Everything on confirmed orders for the day you choose, with the ingredients your recipes need.</p>
      <div className="card"><WorkspaceProductionList initial={production} locations={snapshot.locations} /></div>
    </>
    case 'ingredients': return <>
      <Heading>Ingredients</Heading>
      <p>What you have on hand. Recording a delivery is for your own books. It doesn’t pay or order from a supplier.</p>
      <div className="card"><KitchenIngredients ingredients={snapshot.ingredients} canWrite canRecordWaste today={today} /></div>
    </>
    case 'recipes': return <>
      <Heading>Recipes</Heading>
      <p>What goes into each product. Want to scale or cost a new idea first? <a href="#recipe-lab">Open the Recipe Lab</a></p>
      <div className="card">
        <KitchenRecipes catalog={catalog} ingredients={snapshot.ingredients} recipes={snapshot.recipes} canWrite />
      </div>
    </>
    case 'recipe-lab': return (
      <div className="recipe-lab">
        <Lab {...labStart(Object.fromEntries(new URLSearchParams(query)))} {...labBakery(snapshot, today)} signedIn ai={false} sampleDraft liveAi />
      </div>
    )
    case 'history': return <>
      <Heading>Stock history</Heading>
      <p>Every delivery, waste record and stock correction.</p>
      <div className="card"><KitchenHistory events={snapshot.inventoryEvents} /></div>
    </>
    case 'catalog': return <>
      <Heading>Products</Heading>
      <p>What you sell, what it costs and how many you can make.</p>
      <div className="card">
        <WorkspaceCatalogForm items={catalog} locations={snapshot.locations} canWrite campaignsHref="#campaigns" />
      </div>
    </>
    case 'cutter': return <>
      <Heading>Cookie cutter</Heading>
      <p>Design a custom cookie cutter, see it in 3D as you work, then download the file for your 3D printer.</p>
      <div className="cutter mt-6"><CutterTool /></div>
    </>
    case 'campaigns': return <>
      <Heading>Campaigns</Heading>
      <p>Write posts and emails, and pick a day for each. Facebook posts go out only after you review and approve them. Instagram posts are copied and shared by hand.</p>
      <div className="card">
        <WorkspaceCampaignForm
          campaigns={campaigns} catalog={catalog} photos={photos} bakery={bakery.name} today={today} userId={DEMO_ACTOR.userId}
          canApprove productsHref="#catalog"
        />
      </div>
      <div className="card">
        <h2>Ideas from your sales</h2>
        <Recommendations recommendations={snapshot.recommendations} reportsHref="#sales" />
      </div>
    </>
    case 'calendar': return <>
      <Heading>Calendar</Heading>
      <p>See what you plan to post and when. Choose a day to plan something for it. You post it yourself when the day comes.</p>
      <MarketingCalendar campaigns={campaigns} holidays={planningCalendar(new Date(), bakery.timezone).events} today={today} />
      <section className="card" id="reminders">
        <h2>Reminders</h2>
        <Reminders campaigns={campaigns} answers={snapshot.reminderAnswers} today={today} />
      </section>
    </>
    case 'photos': return <>
      <Heading>Photos</Heading>
      <p>Your own pictures, ready to use in posts and on products. Photos you add here stay on your device.</p>
      <div className="card"><PhotoLibrary photos={photos} campaigns={campaigns} catalog={catalog} userId={DEMO_ACTOR.userId} canChangeAll /></div>
    </>
    case 'trends': return <TrendsHub ideas={snapshot.ideas} today={today} planner={(onIdea) => <DemoPlanner onIdea={onIdea} />} />
    case 'sales': return <>
      <Heading>Reports</Heading>
      <SalesReport
        report={buildSalesReport({ ...snapshot, today }, { period: new URLSearchParams(query).get('period'), location: new URLSearchParams(query).get('location') })}
        base="#sales" importHref="#sales-import"
      />
      <BakeryReport report={report} />
      <ShopOrderSummary requests={snapshot.requests} invoices={snapshot.invoices} />
    </>
    case 'sales-import': return <>
      <Heading>Import sales</Heading>
      <p>Use the sample file to see how an import is checked before it’s saved. A file of your own is read in this tab and isn’t uploaded.</p>
      <div className="card"><WorkspaceSalesImport rows={snapshot.sales} locations={snapshot.locations} timezone={bakery.timezone} canImport sample={world.sampleCsv} /></div>
    </>
    case 'connections': return <>
      <Heading>Connected Accounts</Heading>
      <p>Bring in information from the other tools your bakery uses. This is where each one stands today.</p>
      <section className="card" aria-label="Inbox">
        <h2>Messenger and Instagram</h2>
        <p><strong>Sample inbox</strong></p>
        <p>This demo shows a made-up inbox with Messenger and Instagram conversations. You can’t connect a Facebook Page here, and no real message is sent. <a href="#inbox">Open Inbox</a></p>
      </section>
      <section className="card" aria-label="Square">
        <h2>Square</h2>
        <p><strong>In testing</strong></p>
        <p>We’re testing a connection that brings in sales from Square. You can’t connect an account from this demo.</p>
      </section>
      <OtherConnections links={{ sales: '#sales-import', campaigns: '#campaigns' }} />
    </>
    default: {
      const exhaustive: never = section
      return exhaustive
    }
  }
}
