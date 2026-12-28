import { CutterTool } from '@/components/cutter/CutterTool'
import { isWorkspaceConfigured } from '@/lib/workspace/config'
import { openWorkspacePage } from '@/lib/workspace/page'

export const dynamic = 'force-dynamic'

export default async function CutterPage() {
  if (!isWorkspaceConfigured()) return null
  await openWorkspacePage('/workspace/products/cutter')
  return (
    <main id="main-content">
      <h1>Cookie cutter</h1>
      <p>Design a custom cookie cutter, see it in 3D as you work, then download the file for your 3D printer.</p>
      <div className="cutter mt-6"><CutterTool /></div>
    </main>
  )
}
