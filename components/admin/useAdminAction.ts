'use client'

import { useRouter } from 'next/navigation'
import { useState } from 'react'
import type { AdminResult } from '@/lib/admin/actions'
import type { AdminActionName } from '@/lib/admin/audit'
import type { DemoSettings } from '@/lib/demoBooking/types'

export interface AdminRequest {
  action: AdminActionName
  // Not needed for someone being invited. The server works it out from their email.
  target?: string
  name?: string
  bakeryName?: string
  email?: string
  reason?: string
  password?: string
  note?: string
  noteId?: string
  budgetUsd?: number | null
  settings?: DemoSettings
  date?: string
  time?: string
  outcome?: 'done' | 'no-show'
}

export function useAdminAction() {
  const router = useRouter()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')

  async function run(request: AdminRequest): Promise<AdminResult | null> {
    setBusy(true)
    setError('')
    setMessage('')
    try {
      const response = await fetch('/api/admin/actions', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(request),
      })
      // Signed out, or no longer a site owner. The answer is plain text then.
      if (response.status === 404 && !response.headers.get('content-type')?.includes('json')) {
        setError('You’re signed out. Nothing was changed. Sign in and try again.')
        return null
      }
      const body = await response.json()
      if (!response.ok) {
        setError(body.error || 'That didn’t work. Reload the page to check.')
        return null
      }
      if (body.signedOut) window.location.href = '/sign-in?next=/admin'
      setMessage(body.message)
      router.refresh()
      return body
    } catch {
      setError('We couldn’t tell whether that worked. Reload the page to check.')
      return null
    } finally {
      setBusy(false)
    }
  }

  return { run, busy, error, message }
}
