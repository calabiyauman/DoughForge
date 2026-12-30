import { NextResponse } from 'next/server'
import { readJsonBody, workspaceErrorResponse } from '@/lib/workspace/http'
import { parseReminderAnswer } from '@/lib/workspace/marketing'
import { getMongoWorkspaceStore } from '@/lib/workspace/mongoStore'
import { requireWorkspaceActor } from '@/lib/workspace/session'
import { answerReminder } from '@/lib/workspace/service'
import { parseBodyBakeryId } from '@/lib/workspace/validation'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export async function POST(request: Request) {
  try {
    const actor = await requireWorkspaceActor()
    const body = await readJsonBody(request)
    const answer = await answerReminder(await getMongoWorkspaceStore(), actor, parseReminderAnswer(body), parseBodyBakeryId(body))
    return NextResponse.json({ answer })
  } catch (error) {
    return workspaceErrorResponse(error)
  }
}
