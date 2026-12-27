'use client'

import { useEffect, useState } from 'react'
import { howItHappens, type DemoView } from '@/lib/demoBooking/types'
import { showWhen, zoneName } from '@/lib/demoBooking/when'

export function DemoDetails({ demo, timeZone }: { demo: DemoView; timeZone: string }) {
  return (
    <>
      {demo.start ? <p><strong>{showWhen(demo.start, timeZone)}</strong><br />{zoneName(timeZone)} · about {demo.minutes} minutes</p> : null}
      <p>{howItHappens(demo)}{demo.videoLink ? <> <a href={demo.videoLink} target="_blank" rel="noreferrer">{demo.videoLink}</a></> : null}</p>
    </>
  )
}

export function CalendarLink({ calendar, className }: { calendar: string; className?: string }) {
  const [href, setHref] = useState('')
  useEffect(() => {
    const url = URL.createObjectURL(new Blob([calendar], { type: 'text/calendar;charset=utf-8' }))
    setHref(url)
    return () => URL.revokeObjectURL(url)
  }, [calendar])
  return href ? <a className={className} href={href} download="doughforge-demo.ics">Add to calendar</a> : null
}
