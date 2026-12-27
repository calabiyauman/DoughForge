export type SquareReply = Record<string, unknown> & { error?: string; code?: string }

// Every call goes to one route, which checks the role again.
export async function squareRequest(body: Record<string, unknown>): Promise<{ ok: boolean; data: SquareReply }> {
  try {
    const response = await fetch('/api/workspace/connections/square', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
    })
    return { ok: response.ok, data: await response.json() as SquareReply }
  } catch {
    return { ok: false, data: { error: 'We couldn’t reach DoughForge. Check your connection and refresh the page.' } }
  }
}
