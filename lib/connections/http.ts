import type { NextResponse } from 'next/server'
import { WorkspaceError } from '@/lib/workspace/errors'
import { workspaceErrorResponse } from '@/lib/workspace/http'

// The shared helper logs unknown errors in full. An error here could hold a database
// record or a request, so only its type is logged.
export function connectionErrorResponse(error: unknown): NextResponse {
  if (error instanceof WorkspaceError) return workspaceErrorResponse(error)
  console.error('Connection request failed:', error instanceof Error ? error.name : 'unknown')
  return workspaceErrorResponse(new WorkspaceError(500, 'internal_error', 'That didn’t work. Refresh the page to see where things stand.'))
}
