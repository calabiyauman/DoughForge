export const messageOf = (error: unknown) => error instanceof Error ? error.message : 'That didn’t work.'

export const newKey = () => crypto.randomUUID()

export function when(iso: string, timeZone: string): string {
  return new Date(iso).toLocaleString('en-US', { timeZone, month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })
}
