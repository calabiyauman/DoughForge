import { useRouter } from 'next/navigation'
import { useState } from 'react'
import { useWorkspaceBackend } from '@/components/workspace/backend'

// Sends one change to the workspace. It returns null and sets the error when that fails.
export function useSave() {
  const router = useRouter()
  const { request, refresh = router.refresh } = useWorkspaceBackend()
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')

  async function save<T>(method: 'POST' | 'PATCH' | 'DELETE', url: string, body?: unknown): Promise<T | null> {
    setPending(true)
    setError('')
    try {
      const response = await request(url, {
        method, ...(body !== undefined && { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }),
      })
      const payload = await response.json().catch(() => null)
      if (!response.ok || !payload) {
        setError(payload?.error || 'That didn’t work. Try again.')
        return null
      }
      refresh()
      return payload as T
    } catch {
      setError('That didn’t work. Check your connection and try again.')
      return null
    } finally {
      setPending(false)
    }
  }
  return { save, pending, error, setError }
}
