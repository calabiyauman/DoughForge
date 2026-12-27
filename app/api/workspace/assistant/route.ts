import { assistantRequest } from '@/lib/assistant/server'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
export const maxDuration = 60

export function POST(request: Request) {
  return assistantRequest(request, 'chat')
}
