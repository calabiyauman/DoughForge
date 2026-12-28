'use client'

import { useState } from 'react'
import { useWorkspaceBackend } from '@/components/workspace/backend'
import { useSave } from '@/components/workspace/useSave'
import { campaignLink } from '@/lib/workspace/campaignLinks'
import { openReminders, REMINDER_OFF, WEEKLY_REMINDER, type Reminder } from '@/lib/workspace/marketing'
import type { Campaign, ReminderAnswer } from '@/lib/workspace/types'

function action({ kind }: Reminder): string {
  switch (kind) {
    case 'photo': return 'Add a photo'
    case 'price': return 'Add a price'
    case 'weekly': return 'Plan a post'
    default: {
      const exhaustive: never = kind
      return exhaustive
    }
  }
}

// Shown only in the workspace. Nothing is texted or emailed.
export function Reminders({ campaigns, answers, today }: { campaigns: Campaign[]; answers: ReminderAnswer[]; today: string }) {
  const { link } = useWorkspaceBackend()
  const { save, pending, error } = useSave()
  const [saved, setSaved] = useState<{ key: string; until: string }[]>(answers)
  const [status, setStatus] = useState('')
  const reminders = openReminders({ campaigns, answers: saved, today })
  const off = saved.some(({ key, until }) => key === WEEKLY_REMINDER && until === REMINDER_OFF)

  async function answer(key: string, days: number | null, done: string) {
    const result = await save<{ answer: ReminderAnswer | null }>('POST', '/api/workspace/reminders', { key, days })
    if (!result) return
    setSaved((current) => [...current.filter((entry) => entry.key !== key), ...(result.answer ? [result.answer] : [])])
    setStatus(done)
  }

  return (
    <>
      <p role="status" className={status ? 'ok' : 'muted'}>{status || (reminders.length ? '' : 'You’re caught up.')}</p>
      {error ? <p role="alert" className="error">{error}</p> : null}
      <ul className="rows">
        {reminders.map((reminder) => (
          <li key={reminder.key} className="entry">
            <div><strong>{reminder.text}</strong></div>
            <div className="buttons">
              <a className="btn" href={link(campaignLink(reminder.campaignId ? { edit: reminder.campaignId } : { new: '1' }))}>{action(reminder)}</a>
              <button type="button" className="secondary" disabled={pending} aria-label={`Ask tomorrow: ${reminder.text}`} onClick={() => void answer(reminder.key, 1, 'We’ll ask again tomorrow.')}>Ask tomorrow</button>
              <button type="button" className="secondary" disabled={pending} aria-label={`Ask next week: ${reminder.text}`} onClick={() => void answer(reminder.key, 7, 'We’ll ask again next week.')}>Next week</button>
              {reminder.kind === 'weekly' ? <button type="button" className="secondary" disabled={pending} onClick={() => void answer(reminder.key, null, 'The weekly reminder is off.')}>Turn off</button> : null}
            </div>
          </li>
        ))}
      </ul>
      {off ? <button type="button" className="secondary" disabled={pending} onClick={() => void answer(WEEKLY_REMINDER, 0, 'The weekly reminder is on.')}>Turn the weekly reminder back on</button> : null}
    </>
  )
}
