import { NextResponse } from 'next/server'
import { WorkspaceConfigError, WorkspaceError } from '@/lib/workspace/errors'

export function workspaceErrorResponse(error: unknown): NextResponse {
  if (error instanceof WorkspaceConfigError) {
    // The message can name a missing setting, so it goes to the log and not to the bakery.
    console.error(error.message)
    return NextResponse.json({ error: new WorkspaceConfigError().message, code: error.code }, { status: error.status })
  }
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
  return NextResponse.json({ error: 'Something went wrong. Please try again.', code: 'internal_error' }, { status: 500 })
}

export async function readJsonBody(request: Request, maxBytes = Infinity): Promise<unknown> {
  if (Number(request.headers.get('content-length')) > maxBytes) {
    throw new WorkspaceError(413, 'request_too_large', 'This file is too large to import. Export a shorter date range.')
  }
  try {
    return await request.json()
  } catch {
    return null
  }
}
