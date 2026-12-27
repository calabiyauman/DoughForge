import { assistantRequest } from '@/lib/assistant/server'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export function POST(request: Request) {
  return assistantRequest(request, 'actions')
}
