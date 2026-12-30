export async function send<T>(url: string, body: Record<string, unknown>): Promise<T> {
  const response = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }).catch(() => null)
  if (!response) throw new Error('We couldn’t reach DoughForge. Check your connection and try again.')
  const data = await response.json().catch(() => null) as (T & { error?: string }) | null
  if (!response.ok || !data) throw new Error(data?.error ?? 'That didn’t work. Refresh the page and try again.')
  return data
}

export const messageOf = (error: unknown) => error instanceof Error ? error.message : 'That didn’t work.'

export const newKey = () => crypto.randomUUID()

export function when(iso: string, timeZone: string): string {
  return new Date(iso).toLocaleString('en-US', { timeZone, month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })
}
