'use client'

import { useCallback } from 'react'
import { useWorkspaceBackend } from '@/components/workspace/backend'
import { BakeryPlanner, type Plan, type StartIdea } from './BakeryPlanner'

export function WorkspacePlanner({ canEdit, onIdea }: { canEdit: boolean; onIdea: StartIdea }) {
  const { request } = useWorkspaceBackend()
  const load = useCallback(async (locationId: string | undefined, signal: AbortSignal): Promise<Plan> => {
    const response = await request('/api/workspace/trends', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, cache: 'no-store', body: JSON.stringify({ locationId }), signal,
    }).catch(() => null)
    const data = await response?.json().catch(() => null)
    if (!response?.ok || !data) throw new Error(data?.error || 'Unable to load this bakery. Check your connection.')
    return data
  }, [request])
  return <BakeryPlanner load={load} onIdea={onIdea} tools={canEdit ? <a href="/workspace/onboarding">Edit locations &amp; travel limits</a> : null} />
}
