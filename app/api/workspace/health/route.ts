import { NextResponse } from 'next/server'
import { getWorkspaceHealth } from '@/lib/workspace/health'
import { getMongoDb } from '@/lib/workspace/mongo'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export async function GET() {
  const health = await getWorkspaceHealth(async () => {
    const db = await getMongoDb()
    await db.command({ ping: 1 })
  })
  return NextResponse.json(health, { status: health.ok ? 200 : 503 })
}
