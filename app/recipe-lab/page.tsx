import { redirect } from 'next/navigation'
import { FirstPartyAnalyticsBeacon } from '@/components/analytics/FirstPartyAnalyticsBeacon'
import { AppChrome } from '@/components/brand/AppChrome'
import { Lab } from '@/components/recipe-lab/Lab'
import '@/components/recipe-lab/lab.css'
import { isWorkspaceConfigured } from '@/lib/workspace/config'
import { labStart, type LabSearch } from '@/lib/workspace/recipeLabStart'
import { getWorkspaceActor } from '@/lib/workspace/session'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'Recipe Lab | DoughForge' }

// Signed-in people use the one in their workspace, with their own stock and prices.
export default async function RecipeLabPage({ searchParams }: { searchParams: LabSearch }) {
  const start = labStart(searchParams)
  if (isWorkspaceConfigured() && await getWorkspaceActor()) {
    const query = new URLSearchParams(Object.entries(searchParams).flatMap(([key, value]) =>
      (key === 'topic' || key === 'video') && typeof value === 'string' && value ? [[key, value.slice(0, 100)]] : [])).toString()
    redirect(`/workspace/kitchen/recipe-lab${query && `?${query}`}`)
  }
  return (
    <AppChrome>
      <FirstPartyAnalyticsBeacon path="/recipe-lab" surface="doughforge" />
      <main id="main-content" className="recipe-lab">
        <a href="/demo#videos">← Bakery videos</a>
        <Lab {...start} ai={false} stock={[]} catalog={[]} />
      </main>
    </AppChrome>
  )
}
