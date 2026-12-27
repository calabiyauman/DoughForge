import { KitchenIngredients } from '@/components/workspace/WorkspaceKitchenForm'
import { roleAllows } from '@/lib/workspace/authorization'
import { isWorkspaceConfigured } from '@/lib/workspace/config'
import { openWorkspacePage } from '@/lib/workspace/page'
import { calendarDateInTimeZone } from '@/lib/workspace/service'

export const dynamic = 'force-dynamic'

export default async function IngredientsPage() {
  if (!isWorkspaceConfigured()) return null
  const { snapshot, role } = await openWorkspacePage('/workspace/kitchen/ingredients')
  return (
    <main id="main-content">
      <h1>Ingredients</h1>
      <p>What you have on hand. Recording a delivery is for your own books. It doesn’t pay or order from a supplier.</p>
      <div className="card">
        <KitchenIngredients
          ingredients={snapshot.ingredients}
          canWrite={roleAllows(role, 'write-inventory')}
          canRecordWaste={roleAllows(role, 'record-waste')}
          today={calendarDateInTimeZone(new Date(), snapshot.bakery.timezone)}
        />
      </div>
    </main>
  )
}
