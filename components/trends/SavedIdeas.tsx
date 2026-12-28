'use client'

import { useState, type FormEvent } from 'react'
import { useWorkspaceBackend } from '@/components/workspace/backend'
import { FormHeading } from '@/components/workspace/FormHeading'
import { useSave } from '@/components/workspace/useSave'
import { campaignLink } from '@/lib/workspace/campaignLinks'
import { compareBatches, dayLabel } from '@/lib/workspace/marketing'
import type { BatchPick, BatchTest, Idea, IdeaInput } from '@/lib/workspace/types'
import styles from './trends.module.css'

type Side = { change: string; cost: string; made: string }
type Draft = { name: string; topic: string; url: string; notes: string; date: string; test: { price: string; a: Side; b: Side; notes: string; pick: BatchPick } | null }
const NO_SIDE: Side = { change: '', cost: '', made: '' }
const PICKS: Record<BatchPick, string> = { undecided: 'Not decided', a: 'Batch A', b: 'Batch B' }
const money = (value: number) => `$${value.toFixed(2)}`
const typed = (value: number | null) => value === null ? '' : String(value)
const amount = (value: string) => value.trim() === '' ? null : Number(value)

function draftOf(idea: Partial<IdeaInput>): Draft {
  const side = ({ change, cost, made }: BatchTest['a']): Side => ({ change, cost: typed(cost), made: typed(made) })
  return {
    name: idea.name ?? '', topic: idea.topic ?? '', url: idea.url ?? '', notes: idea.notes ?? '', date: idea.date ?? '',
    test: idea.test ? { price: typed(idea.test.price), a: side(idea.test.a), b: side(idea.test.b), notes: idea.test.notes, pick: idea.test.pick } : null,
  }
}

function testOf({ price, a, b, notes, pick }: NonNullable<Draft['test']>): BatchTest {
  const side = ({ change, cost, made }: Side) => ({ change, cost: amount(cost), made: amount(made) })
  return { price: amount(price), a: side(a), b: side(b), notes, pick }
}

function IdeaForm({ idea, start, onSaved, onCancel }: { idea: Idea | null; start: Partial<IdeaInput>; onSaved: (idea: Idea) => void; onCancel: () => void }) {
  const { save, pending, error } = useSave()
  const [draft, setDraft] = useState(() => draftOf(start))
  const { test } = draft
  const result = test && compareBatches(testOf(test))
  const set = (changes: Partial<Draft>) => setDraft((current) => ({ ...current, ...changes }))
  const setTest = (changes: Partial<NonNullable<Draft['test']>>) => setDraft((current) => current.test ? { ...current, test: { ...current.test, ...changes } } : current)

  async function onSubmit(event: FormEvent) {
    event.preventDefault()
    const body = { ...draft, test: test && testOf(test) }
    const saved = await (idea ? save<{ idea: Idea }>('PATCH', `/api/workspace/ideas/${idea.id}`, body) : save<{ idea: Idea }>('POST', '/api/workspace/ideas', body))
    if (saved) onSaved(saved.idea)
  }

  const batch = (key: 'a' | 'b', label: string) => {
    if (!test) return null
    const change = (changes: Partial<Side>) => setTest({ [key]: { ...test[key], ...changes } })
    const outcome = result?.[key]
    return <fieldset className={styles.batch}>
      <legend>{label}</legend>
      <label>What did you change?<input value={test[key].change} maxLength={300} onChange={(event) => change({ change: event.target.value })} /></label>
      <div className="row">
        <label>Cost of the whole batch ($)<input type="number" min="0" step="0.01" value={test[key].cost} onChange={(event) => change({ cost: event.target.value })} /></label>
        <label>How many you can sell<input type="number" min="1" step="1" value={test[key].made} onChange={(event) => change({ made: event.target.value })} /></label>
      </div>
      <output>{outcome ? `${money(outcome.each)} each${outcome.left === null ? '' : `, ${money(outcome.left)} left if they all sell`}` : ''}</output>
    </fieldset>
  }

  return <form onSubmit={onSubmit}>
    <FormHeading>{idea ? `Edit ${idea.name}` : 'Save an idea'}</FormHeading>
    <label>Idea<input value={draft.name} maxLength={120} required onChange={(event) => set({ name: event.target.value })} /></label>
    <label>Link<input type="url" value={draft.url} maxLength={500} placeholder="https://" onChange={(event) => set({ url: event.target.value })} /></label>
    <label>Notes<textarea value={draft.notes} maxLength={2000} rows={4} onChange={(event) => set({ notes: event.target.value })} /></label>
    {test ? <>
      <h3 className="form-title">Compare two batches</h3>
      <p>Count labor and packaging in the cost. Leave anything you don’t know blank.</p>
      <label>Price for one ($)<input type="number" min="0" step="0.01" value={test.price} onChange={(event) => setTest({ price: event.target.value })} /></label>
      {batch('a', 'Batch A')}
      {batch('b', 'Batch B')}
      <p role="status">{result?.note}</p>
      <label>Taste and baking notes<textarea value={test.notes} maxLength={1000} rows={3} onChange={(event) => setTest({ notes: event.target.value })} /></label>
      <label>Which would you make again?<select value={test.pick} onChange={(event) => setTest({ pick: event.target.value as BatchPick })}>
        {Object.entries(PICKS).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
      </select></label>
    </> : <div><button type="button" className="secondary" onClick={() => set({ test: { price: '', a: NO_SIDE, b: NO_SIDE, notes: '', pick: 'undecided' } })}>Compare two test batches</button></div>}
    {error ? <p role="alert" className="error">{error}</p> : null}
    <div className="buttons">
      <button type="submit" disabled={pending}>{pending ? 'Saving…' : 'Save idea'}</button>
      <button type="button" className="secondary" disabled={pending} onClick={onCancel}>Cancel</button>
    </div>
  </form>
}

export function SavedIdeas({ ideas, start, today, onChange, onStart, onFind }: {
  ideas: Idea[]
  // An idea begun on another part of the page, or null.
  start: { idea: Idea | null; fields: Partial<IdeaInput> } | null
  today: string
  onChange: (ideas: Idea[]) => void
  onStart: (start: { idea: Idea | null; fields: Partial<IdeaInput> } | null) => void
  onFind: (topic: string) => void
}) {
  const { link } = useWorkspaceBackend()
  const { save, pending, error } = useSave()
  const [status, setStatus] = useState('')

  if (start) return <IdeaForm key={start.idea?.id ?? start.fields.name ?? 'new'} idea={start.idea} start={start.fields} onCancel={() => onStart(null)} onSaved={(saved) => {
    onChange([saved, ...ideas.filter(({ id }) => id !== saved.id)])
    setStatus(`${saved.name} saved.`)
    onStart(null)
  }} />

  async function remove(idea: Idea) {
    if (!window.confirm(`Delete ${idea.name}? This can’t be undone.`)) return
    if (!await save('DELETE', `/api/workspace/ideas/${idea.id}`)) return
    onChange(ideas.filter(({ id }) => id !== idea.id))
    setStatus(`${idea.name} deleted.`)
  }

  return <section className="card">
    <div className="actions">
      <h2>Saved ideas</h2>
      <button type="button" onClick={() => { setStatus(''); onStart({ idea: null, fields: { date: today } }) }}>Add an idea</button>
    </div>
    <p role="status" className={status ? 'ok' : ''}>{status}</p>
    {error ? <p role="alert" className="error">{error}</p> : null}
    {ideas.length ? null : <p>Save something from Popular now or Videos, or add your own idea to try later.</p>}
    {ideas.map((idea) => {
      const result = idea.test && compareBatches(idea.test)
      return <article key={idea.id} className={styles.idea}>
        <h3>{idea.name}</h3>
        {idea.date ? <small>{dayLabel(idea.date, today)}</small> : null}
        {idea.notes ? <p>{idea.notes}</p> : null}
        {idea.test ? <p><strong>Batch test: {PICKS[idea.test.pick].toLowerCase()}.</strong> {result?.note} {idea.test.notes}</p> : null}
        <div className="actions">
          <a href={link(campaignLink({ title: idea.name.slice(0, 100), topic: idea.topic }))} aria-label={`Plan a post for ${idea.name}`}>Plan a post</a>
          {idea.url ? <a href={idea.url} target="_blank" rel="noopener noreferrer" aria-label={`Open the link for ${idea.name}`}>Open link</a> : null}
          {idea.topic ? <button type="button" className="secondary" aria-label={`See how popular ${idea.topic} is`} onClick={() => onFind(idea.topic)}>See how popular it is</button> : null}
          <button type="button" className="secondary" aria-label={`Edit ${idea.name}`} onClick={() => { setStatus(''); onStart({ idea, fields: idea }) }}>Edit</button>
          <button type="button" className="secondary" aria-label={`Delete ${idea.name}`} disabled={pending} onClick={() => void remove(idea)}>Delete</button>
        </div>
      </article>
    })}
  </section>
}
