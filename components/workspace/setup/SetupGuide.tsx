'use client'

import { Check, ListChecks, Minus, X } from 'lucide-react'
import { usePathname, useSearchParams } from 'next/navigation'
import { useCallback, useEffect, useState } from 'react'
import { isSetupStep, setupHref, type SetupChange, type SetupStepId, type SetupView } from '@/lib/workspace/setupGuide'
import { saveAllSettings, SETTINGS_SAVED } from '../settingsSave'
import styles from './setup.module.css'

function Progress({ view }: { view: SetupView }) {
  const total = view.steps.length
  return (
    <div className={styles.progress} role="progressbar" aria-label="Setup progress" aria-valuemin={0} aria-valuemax={total} aria-valuenow={view.finished}>
      <span style={{ width: `${(view.finished / total) * 100}%` }} />
    </div>
  )
}

export function SetupGuide({ initial }: { initial: SetupView }) {
  const pathname = usePathname()
  const asked = useSearchParams().get('setup')
  const here = initial.steps.filter(step => step.href.split('#')[0] === pathname)
  const current: SetupStepId | null = isSetupStep(asked) && here.some(step => step.id === asked) ? asked : here[0]?.id ?? null
  const [view, setView] = useState(initial)
  const [open, setOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const refresh = useCallback(async () => {
    const response = await fetch('/api/workspace/setup', { cache: 'no-store' }).catch(() => null)
    if (response?.ok) setView(await response.json())
  }, [])

  useEffect(() => { setError('') }, [pathname])

  useEffect(() => {
    const update = () => { void refresh() }
    window.addEventListener(SETTINGS_SAVED, update)
    window.addEventListener('focus', update)
    return () => {
      window.removeEventListener(SETTINGS_SAVED, update)
      window.removeEventListener('focus', update)
    }
  }, [refresh])

  useEffect(() => {
    if (!open) return
    const escape = (event: KeyboardEvent) => { if (event.key === 'Escape') setOpen(false) }
    document.addEventListener('keydown', escape)
    return () => document.removeEventListener('keydown', escape)
  }, [open])

  async function change(body: SetupChange): Promise<SetupView | null> {
    setBusy(true)
    setError('')
    try {
      await saveAllSettings()
      const response = await fetch('/api/workspace/setup', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
      })
      const result = await response.json().catch(() => null)
      if (!response.ok || !result) throw new Error(result?.error || 'Couldn’t update your setup. Try again.')
      setView(result)
      return result
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : 'Couldn’t update your setup. Try again.')
      return null
    } finally {
      setBusy(false)
    }
  }

  async function advance(action: 'done' | 'skip') {
    if (!current) return
    const next = await change({ action, step: current })
    if (!next) return
    if (next.next) window.location.assign(setupHref(next.next))
    else setOpen(true)
  }

  async function finish() {
    if (await change({ action: 'finish' })) window.location.assign('/workspace')
  }

  if (!view.active) return null
  const index = view.steps.findIndex(step => step.id === current)
  const step = index >= 0 ? view.steps[index] : null
  const total = view.steps.length

  return (
    <>
      {step ? (
        <section className={styles.walk} aria-label="Setup step">
          <div>
            <p><strong>Setup step {index + 1} of {total}: {step.title}.</strong> {step.text}</p>
            <Progress view={view} />
            <div className={styles.actions}>
              {view.next ? <button type="button" disabled={busy} onClick={() => void advance('done')}>{busy ? 'Saving…' : view.steps.some(item => item.status === 'todo' && item.id !== step.id) ? 'Done, next step' : 'Done'}</button>
                : <button type="button" disabled={busy} onClick={() => void finish()}>Open the assistant</button>}
              {step.status === 'todo' ? <button type="button" className="secondary" disabled={busy} onClick={() => void advance('skip')}>Skip for now</button> : null}
              <button type="button" className="secondary" onClick={() => setOpen(true)}>See all steps</button>
            </div>
            {error && !open ? <p className="error" role="alert">{error}</p> : null}
          </div>
        </section>
      ) : null}
      {open ? (
        <aside className={styles.panel} aria-labelledby="setup-title">
          <div className={styles.head}>
            <h2 id="setup-title">Setup guide</h2>
            <button type="button" className="secondary" aria-label="Close setup guide" onClick={() => setOpen(false)}><X size={20} aria-hidden="true" /></button>
          </div>
          <p>{view.finished} of {total} steps finished</p>
          <Progress view={view} />
          <ol className={styles.list}>
            {view.steps.map(item => (
              <li key={item.id} className={item.status === 'todo' ? undefined : styles[item.status]}>
                <a href={setupHref(item.id)} aria-current={item.id === current ? 'step' : undefined}>
                  <span className={styles.mark} aria-hidden="true">
                    {item.status === 'done' ? <Check size={14} /> : item.status === 'skipped' ? <Minus size={14} /> : null}
                  </span>
                  <span>
                    <strong>{item.title}{item.status === 'skipped' ? ' (skipped)' : ''}</strong>
                    <small>{item.status === 'done' ? 'Done' : item.text}</small>
                  </span>
                </a>
              </li>
            ))}
          </ol>
          {error ? <p className="error" role="alert">{error}</p> : null}
          <div className={styles.actions}>
            {view.next ? <a className="btn" href={setupHref(view.next)}>Continue setup</a> : null}
            <button type="button" className={view.next ? 'secondary' : undefined} disabled={busy} onClick={() => void finish()}>
              {view.next ? 'Finish later and open the assistant' : 'Open the assistant'}
            </button>
          </div>
        </aside>
      ) : (
        <div className={styles.launcher}>
          <button type="button" className="secondary" aria-expanded={false} onClick={() => { setOpen(true); void refresh() }}>
            <ListChecks size={20} aria-hidden="true" /> Setup {view.finished}/{total}
          </button>
        </div>
      )}
    </>
  )
}
