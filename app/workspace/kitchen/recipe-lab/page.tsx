import { Lab } from '@/components/recipe-lab/Lab'
import '@/components/recipe-lab/lab.css'
import { roleAllows } from '@/lib/workspace/authorization'
import { isWorkspaceConfigured } from '@/lib/workspace/config'
import { openWorkspacePage } from '@/lib/workspace/page'
import { labBakery, labStart, type LabSearch } from '@/lib/workspace/recipeLabStart'
import { calendarDateInTimeZone } from '@/lib/workspace/service'

export const dynamic = 'force-dynamic'

export default async function RecipeLabPage({ searchParams }: { searchParams: LabSearch }) {
  if (!isWorkspaceConfigured()) return null
  const { snapshot, role } = await openWorkspacePage('/workspace/kitchen/recipe-lab')
  const bakery = roleAllows(role, 'write-inventory') ? labBakery(snapshot, calendarDateInTimeZone(new Date(), snapshot.bakery.timezone)) : null
  return (
    <main id="main-content">
      <div className="recipe-lab">
        <Lab {...labStart(searchParams)} signedIn ai={Boolean(bakery && process.env.OPENAI_API_KEY?.trim())} {...(bakery ?? { stock: [], catalog: [] })} />
      </div>
    </main>
  )
}
