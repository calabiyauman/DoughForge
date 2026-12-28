import { useCallback, useState, type FormEvent } from 'react'
import { BakeryPlanner, type Plan, type StartIdea } from '@/components/trends/BakeryPlanner'
import { readCalendar, readLocalPlan } from '@/lib/trends/publicReadings'

type Place = { zip: string; miles: number; stretch: number | null }

// The sample bakery has no real address, so visitors type a ZIP code to look up events.
export function DemoPlanner({ onIdea }: { onIdea: StartIdea }) {
  const [place, setPlace] = useState<Place | null>(null)
  const [problem, setProblem] = useState('')
  const load = useCallback(async (): Promise<Plan> => {
    const timezone = Intl.DateTimeFormat().resolvedOptions().timeZone
    const found = place ? await readLocalPlan({ ...place, timezone }) : { calendar: await readCalendar(timezone), region: '', area: null, notice: '' }
    return { ...found, selected: '', locations: [] }
  }, [place])

  function find(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    const miles = Number(form.get('miles'))
    const stretch = Number(form.get('stretch')) || null
    if (stretch && stretch <= miles) return setProblem('The longest trip has to be farther than the usual one.')
    setProblem('')
    setPlace({ zip: String(form.get('zip')), miles, stretch })
  }

  return (
    <>
      <form onSubmit={find}>
        <h2>Find events near you</h2>
        <div className="row">
          <label>ZIP code<input name="zip" required inputMode="numeric" pattern="[0-9]{5}" maxLength={5} title="Five digits" autoComplete="postal-code" /></label>
          <label>How far you usually go (miles)<input name="miles" type="number" required min={1} max={200} defaultValue={25} /></label>
          <label>Farthest you’d go for a big one (optional)<input name="stretch" type="number" min={2} max={200} /></label>
        </div>
        {problem ? <p role="alert" className="error">{problem}</p> : null}
        <button type="submit">Find events</button>
      </form>
      <BakeryPlanner load={load} onIdea={onIdea} />
    </>
  )
}
