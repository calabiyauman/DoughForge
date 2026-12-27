import { NextResponse } from 'next/server'
import { withDeadline } from '@/lib/workspace/deadline'
import { getWorkspaceHealth, workspaceHealthOmitsSecrets } from '@/lib/workspace/health'
import { getMongoDb } from '@/lib/workspace/mongo'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export async function GET() {
  const health = await getWorkspaceHealth(() => withDeadline(getMongoDb().then(async (db) => { await db.command({ ping: 1 }) })))
  if (!workspaceHealthOmitsSecrets(health)) {
    return NextResponse.json({ ok: false, configured: health.configured, mongo: health.mongo }, { status: 503 })
  }
  return NextResponse.json(health, { status: health.ok ? 200 : 503 })
}
