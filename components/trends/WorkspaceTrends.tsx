'use client'

import type { Idea } from '@/lib/workspace/types'
import { TrendsHub } from './TrendsHub'
import { WorkspacePlanner } from './WorkspacePlanner'

export function WorkspaceTrends({ ideas, today, canEdit }: { ideas: Idea[]; today: string; canEdit: boolean }) {
  return <TrendsHub ideas={ideas} today={today} planner={(onIdea) => <WorkspacePlanner canEdit={canEdit} onIdea={onIdea} />} />
}
