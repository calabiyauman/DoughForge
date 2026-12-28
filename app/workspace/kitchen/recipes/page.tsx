import { KitchenRecipes } from '@/components/workspace/WorkspaceKitchenForm'
import { roleAllows } from '@/lib/workspace/authorization'
import { isWorkspaceConfigured } from '@/lib/workspace/config'
import { openWorkspacePage } from '@/lib/workspace/page'

export const dynamic = 'force-dynamic'

export default async function RecipesPage() {
  if (!isWorkspaceConfigured()) return null
  const { snapshot, role } = await openWorkspacePage('/workspace/kitchen/recipes')
  return (
    <main id="main-content">
      <h1>Recipes</h1>
      <p>What goes into each product. Want to scale or cost a new idea first? <a href="/workspace/kitchen/recipe-lab">Open the Recipe Lab</a></p>
      <div className="card">
        <KitchenRecipes
          catalog={snapshot.catalog} ingredients={snapshot.ingredients} recipes={snapshot.recipes} canWrite={roleAllows(role, 'write-inventory')}
          productsHref="/workspace/products#add" ingredientsHref="/workspace/kitchen/ingredients"
        />
      </div>
    </main>
  )
}
