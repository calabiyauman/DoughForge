import { NextResponse } from 'next/server'
import { WorkspaceError } from '@/lib/workspace/errors'

export function workspaceErrorResponse(error: unknown): NextResponse {
  if (error instanceof WorkspaceError) {
    return NextResponse.json(
      {
        error: error.message,
        code: error.code,
        issues: 'issues' in error ? error.issues : undefined,
      },
      { status: error.status }
    )
  }
  console.error(error)
  return NextResponse.json({ error: 'Bakery workspace request failed.', code: 'internal_error' }, { status: 500 })
}

export async function readJsonBody(request: Request): Promise<unknown> {
  try {
    return await request.json()
  } catch {
    return null
  }
}
