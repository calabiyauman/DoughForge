import { getAuth } from '@/lib/auth'
import { isWorkspaceConfigured } from '@/lib/workspace/config'
import { WorkspaceConfigError } from '@/lib/workspace/errors'
import { toNextJsHandler } from 'better-auth/next-js'
import { NextResponse } from 'next/server'

export const runtime = 'nodejs'

function unconfigured() {
  return NextResponse.json(
    { error: 'Bakery workspace authentication is not configured.', code: 'workspace_unconfigured' },
    { status: 503 }
  )
}

async function handleAuth(request: Request, method: 'GET' | 'POST') {
  if (!isWorkspaceConfigured()) return unconfigured()
  try {
    const auth = await getAuth()
    switch (method) {
      case 'GET':
        return toNextJsHandler(auth).GET(request)
      case 'POST':
        return toNextJsHandler(auth).POST(request)
      default: {
        const exhaustive: never = method
        return exhaustive
      }
    }
  } catch (error) {
    if (error instanceof WorkspaceConfigError) return unconfigured()
    throw error
  }
}

export async function GET(request: Request) {
  return handleAuth(request, 'GET')
}

export async function POST(request: Request) {
  return handleAuth(request, 'POST')
}
