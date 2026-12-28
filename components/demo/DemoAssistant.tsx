'use client'

import { useEffect, useRef, useState, type FormEvent } from 'react'
import { ActionReview } from '@/components/workspace/assistant/ActionReview'
import assistantStyles from '@/components/workspace/assistant/assistant.module.css'
import { demoBrief } from '@/lib/demo/brief'
import type { DemoWorld } from '@/lib/demo/backend'
import { STARTERS, type DemoAssistant as DemoAssistantSession } from '@/lib/demo/assistant'
import styles from './demo.module.css'

export type DemoChat = {
  messages: { question: string; reply: string }[]
  asking: boolean
  revision: number
  ask: (question: string) => Promise<void>
}

export function useDemoChat(assistant: DemoAssistantSession | undefined, world: DemoWorld | undefined, demoId: number | undefined): DemoChat {
  const [messages, setMessages] = useState<{ question: string; reply: string }[]>([])
  const [asking, setAsking] = useState(false)
  const [revision, setRevision] = useState(0)
  const started = useRef(demoId)

  useEffect(() => {
    if (started.current === demoId) return
    started.current = demoId
    setMessages([])
    setAsking(false)
    setRevision(0)
  }, [demoId])

  async function ask(question: string) {
    const text = question.trim()
    if (!assistant || !text || asking) return
    setAsking(true)
    let reply = 'This example couldn’t run. Reset the demo to try again.'
    try {
      if (world) {
        const response = await fetch('/api/demo/assistant', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ question: text, brief: await demoBrief(world), history: messages.slice(-6) }),
        })
        const payload = await response.json()
        if (response.ok && typeof payload.reply === 'string' && payload.reply.trim()) reply = payload.reply.trim()
        else reply = await assistant.ask(text)
      } else reply = await assistant.ask(text)
      await assistant.prepare(text)
    } catch {
      try { reply = await assistant.ask(text) } catch { /* The reply above says what to do. */ }
    }
    setMessages((current) => [...current, { question: text, reply }])
    setRevision((value) => value + 1)
    setAsking(false)
  }

  return { messages, asking, revision, ask }
}

export function DemoAssistant({ assistant, chat, compact }: { assistant: DemoAssistantSession; chat: DemoChat; compact?: boolean }) {
  const [draft, setDraft] = useState('')
  const log = useRef<HTMLDivElement>(null)
  const field = useRef<HTMLTextAreaElement>(null)
  const started = chat.messages.length > 0

  useEffect(() => {
    log.current?.lastElementChild?.scrollIntoView({ block: 'nearest' })
  }, [chat.messages.length, chat.asking])

  async function send(event?: FormEvent) {
    event?.preventDefault()
    const text = draft
    setDraft('')
    await chat.ask(text)
    field.current?.focus()
  }

  return (
    <div className={`${assistantStyles.assistant} ${compact ? `${assistantStyles.compact} ${styles.panelChat}` : styles.example}`}>
      <div className={compact ? undefined : styles.homeChat}>
        <div className={assistantStyles.talk} data-started={started || undefined}>
          <div className={assistantStyles.bar}>
            <p><strong>{started ? 'Sample Street Bakery' : 'New chat'}</strong></p>
          </div>
          <section className={`${assistantStyles.chat} ${styles.chat}`} aria-label="Conversation" aria-busy={chat.asking}>
            {!started && <p className={styles.greeting}>What can I help you with?</p>}
            <div ref={log} role="log" aria-label="Sample conversation" className={styles.log}>
              {chat.messages.map(({ question, reply }, index) => (
                <div key={index}>
                  <p className={styles.question}><span className="overline">You</span>{question}</p>
                  <p><span className="overline">DoughForge</span>{reply}</p>
                </div>
              ))}
              {chat.asking ? <p role="status">Looking at the sample bakery…</p> : null}
            </div>
            <form className={styles.composer} onSubmit={(event) => void send(event)}>
              <label className={styles.sr} htmlFor={compact ? 'demo-ask-panel' : 'demo-ask-home'}>Ask about this bakery</label>
              <textarea
                id={compact ? 'demo-ask-panel' : 'demo-ask-home'}
                ref={field}
                rows={2}
                maxLength={500}
                value={draft}
                disabled={chat.asking}
                placeholder="Ask about your bakery…"
                onChange={(event) => setDraft(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter' && !event.shiftKey) {
                    event.preventDefault()
                    void send()
                  }
                }}
              />
              <button type="submit" disabled={chat.asking || !draft.trim()}>Send</button>
            </form>
          </section>
          <ActionReview
            key={chat.revision} session={assistant.session} threadId={started ? 'demo' : null}
            responding={chat.asking} revision={chat.revision} note="Confirmed changes show up in the rest of this demo. Proposals expire after five minutes."
          />
          {!started && <div className={assistantStyles.starters} role="group" aria-label="Questions to start with">
            {STARTERS.slice(0, compact ? 3 : 4).map(({ id, question }) => (
              <button key={id} type="button" className="secondary" disabled={chat.asking} onClick={() => void chat.ask(question)}>{question}</button>
            ))}
          </div>}
          <p className={assistantStyles.notice}>
            This chat uses the sample bakery. Nothing changes until you confirm a review card.
            In your own workspace the assistant works from your bakery. <a href="#early-access">Get early access</a>
          </p>
        </div>
      </div>
    </div>
  )
}
