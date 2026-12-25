import { getAuth } from '@/lib/auth'
import { isWorkspaceConfigured } from '@/lib/workspace/config'
import { toNextJsHandler } from 'better-auth/next-js'
import { NextResponse } from 'next/server'

export const runtime = 'nodejs'

function unconfigured() {
  return NextResponse.json(
    { error: 'Bakery workspace authentication is not configured.', code: 'workspace_unconfigured' },
    { status: 503 }
  )
}

export async function GET(request: Request) {
  if (!isWorkspaceConfigured()) return unconfigured()
  const auth = await getAuth()
  return toNextJsHandler(auth).GET(request)
}

export async function POST(request: Request) {
  if (!isWorkspaceConfigured()) return unconfigured()
  const auth = await getAuth()
  return toNextJsHandler(auth).POST(request)
}
