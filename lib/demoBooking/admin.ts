import type { Db } from 'mongodb'
import { isCalendarDate } from '@/lib/workspace/calendarDate'
import { WorkspaceValidationError } from '@/lib/workspace/errors'
import { siteSender, type SiteSender } from '@/lib/siteEmail'
import type { DemoAdminAction } from './adminActions'
import { sendDemoEmails, type DemoEvent } from './email'
import { demoSettings, parseDemoSettings, saveDemoSettings } from './settings'
import { demoStore, type Demo } from './store'
import { zonedTime } from './when'

type Env = Record<string, string | undefined>
type Body = Record<string, unknown>

function ownerTime(date: unknown, time: unknown, timeZone: string): Date {
  if (typeof date !== 'string' || !isCalendarDate(date) || typeof time !== 'string' || !/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) {
    throw new WorkspaceValidationError(['Enter a date and a time.'])
  }
  const { at, skipped } = zonedTime(date, time, timeZone)
  if (skipped) throw new WorkspaceValidationError(['The clocks go forward then, so that time doesn’t exist. Choose another.'])
  return new Date(at)
}

// `record` saves the change to the admin log.
export async function demoAdminAction(action: DemoAdminAction, demoId: string, body: Body, { db, env, record, sender = siteSender }: {
  db: Db; env: Env; record: <T>(change: () => Promise<T>) => Promise<T>; sender?: SiteSender
}): Promise<{ message: string }> {
  const store = demoStore(db)
  // The owner did this, so only the visitor is told.
  const tell = async (event: DemoEvent, demo: Demo) => {
    const { timeZone } = await demoSettings(db)
    const state = await sendDemoEmails(event, demo, { env, db, store, timeZone, tellOwner: false, sender })
    return state === 'sent' ? 'We emailed them.' : `We couldn’t confirm an email to them, so write to ${demo.email} yourself.`
  }

  switch (action) {
    case 'save-demo-settings': {
      const settings = parseDemoSettings(body.settings)
      await record(() => saveDemoSettings(db, settings))
      return { message: settings.hours.length ? 'Saved. People can book during these hours.' : 'Saved. You have no hours, so people can only ask for a demo.' }
    }
    case 'set-demo-time': {
      const start = ownerTime(body.date, body.time, (await demoSettings(db)).timeZone)
      const before = await store.find(demoId)
      const demo = await record(() => store.setTime(demoId, start))
      return { message: `Saved. ${await tell(before?.status === 'booked' ? 'moved' : 'booked', demo)}` }
    }
    case 'cancel-demo': {
      const demo = await record(() => store.cancel(demoId, 'owner'))
      return { message: demo.start ? `Cancelled. ${await tell('cancelled', demo)}` : 'Closed. No email was sent.' }
    }
    case 'finish-demo': {
      const outcome = body.outcome === 'done' || body.outcome === 'no-show' ? body.outcome : null
      if (!outcome) throw new WorkspaceValidationError(['Choose what happened.'])
      await record(() => store.finish(demoId, outcome))
      return { message: outcome === 'done' ? 'Marked as done.' : 'Marked as a no-show.' }
    }
    case 'note-demo': {
      const note = typeof body.note === 'string' ? body.note.trim() : ''
      if (note.length > 2_000) throw new WorkspaceValidationError(['The note must be 2,000 characters or fewer.'])
      await record(() => store.setNote(demoId, note))
      return { message: note ? 'Note saved.' : 'Note removed.' }
    }
    default: {
      const exhaustive: never = action
      return exhaustive
    }
  }
}
