import { getAuth } from '@/lib/auth'
import { installFacebookMockFetch, rewriteFacebookAuthResponse } from '@/lib/facebookLogin/fetch'
import { isWorkspaceConfigured } from '@/lib/workspace/config'
import { WorkspaceConfigError } from '@/lib/workspace/errors'
import { getMongoWorkspaceStore } from '@/lib/workspace/mongoStore'
import { recordSignupAnalyticsEvent } from '@/lib/workspace/service'
import { toNextJsHandler } from 'better-auth/next-js'
import { NextResponse } from 'next/server'

export const runtime = 'nodejs'

function unconfigured() {
  return NextResponse.json(
    { error: 'Sign-in isn’t available right now. Please try again later.', code: 'workspace_unconfigured' },
    { status: 503 }
  )
}

async function handleAuth(request: Request, method: 'GET' | 'POST') {
  if (!isWorkspaceConfigured()) return unconfigured()
  installFacebookMockFetch()
  try {
    const auth = await getAuth()
    switch (method) {
      case 'GET':
        return rewriteFacebookAuthResponse(await toNextJsHandler(auth).GET(request))
      case 'POST': {
        const response = await rewriteFacebookAuthResponse(await toNextJsHandler(auth).POST(request))
        if (response.ok && new URL(request.url).pathname.includes('/sign-up')) {
          try {
            const store = await getMongoWorkspaceStore()
            await recordSignupAnalyticsEvent(store)
          } catch {
            // Signup already succeeded. Local analytics must not undo account creation.
          }
        }
        return response
      }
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
