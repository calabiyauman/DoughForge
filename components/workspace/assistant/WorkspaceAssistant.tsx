'use client'

import { ChatKit, useChatKit } from '@openai/chatkit-react'
import { MessagesSquare, Plus } from 'lucide-react'
import Script from 'next/script'
import { useCallback, useEffect, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import { AreaIcon, AreaTag } from '@/components/workspace/Area'
import type { ChatChanges, ChatSummary } from '@/lib/assistant/chats'
import type { Suggestion } from '@/lib/assistant/suggestions'
import { ActionReview } from './ActionReview'
import { ASK_EVENT, takeAsk } from './askBridge'
import { ChatList } from './ChatList'
import { createAssistantSession, RejectedAction, type AssistantSession } from './session'
import styles from './assistant.module.css'

const unavailable = 'The assistant couldn’t connect. This is usually temporary. Check your connection, then try again.'
const blocked = 'The chat window couldn’t load. Check your connection and any content blocker, then reload.'
const accessChanged = 'This chat closed because your workspace access may have changed. Reload to check your account.'
const chatsUnavailable = 'Your chats couldn’t be loaded. They’re still saved.'

type ChatOptions = { domainKey: string; suggestions: Suggestion[]; page: string; compact?: boolean }

export function WorkspaceAssistant({ scope, ...options }: ChatOptions & { scope: string }) {
  const { compact, page } = options
  const [session, setSession] = useState<AssistantSession | null>(null)
  const [attempt, setAttempt] = useState(0)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  // The open chat outlives the session, so coming back to the page reopens it.
  const openChat = useRef<string | null>(null)

  useEffect(() => {
    let current: AssistantSession | null = null
    let checking = false
    let stopped = false
    let shown = false

    function clear() {
      current?.close()
      current = null
      checking = false
      shown = false
      setSession(null)
      setNotice('')
    }

    function stop(message: string) {
      stopped = true
      clear()
      setError(message)
    }

    async function check() {
      if (document.hidden || stopped || checking) return
      checking = true
      current ??= createAssistantSession(scope, () => stop(accessChanged), setNotice, page)
      const candidate = current
      try {
        await candidate.actions({ type: 'check' })
        if (current !== candidate) return
        shown = true
        setSession(candidate)
      } catch (error) {
        if (current !== candidate) return
        // A dropped connection shouldn't close a chat that is already open.
        if (error instanceof RejectedAction) stop(error.message)
        else if (!shown) stop(unavailable)
      } finally {
        if (current === candidate) checking = false
      }
    }

    // Drop the frame and all previews before the page can enter the back/forward cache.
    const hide = () => flushSync(clear)
    const resume = () => void check()
    function storage(event: StorageEvent) {
      if (event.key === 'better-auth.message' || event.key === null) stop(accessChanged)
    }

    void check()
    window.addEventListener('pagehide', hide)
    window.addEventListener('pageshow', resume)
    window.addEventListener('focus', resume)
    window.addEventListener('storage', storage)
    document.addEventListener('visibilitychange', resume)
    const refresh = window.setInterval(check, 60_000)
    return () => {
      current?.close()
      current = null
      window.clearInterval(refresh)
      window.removeEventListener('pagehide', hide)
      window.removeEventListener('pageshow', resume)
      window.removeEventListener('focus', resume)
      window.removeEventListener('storage', storage)
      document.removeEventListener('visibilitychange', resume)
    }
  }, [scope, page, attempt])

  function restart() {
    openChat.current = null
    setSession(null)
    setError('')
    setNotice('')
    setAttempt(value => value + 1)
  }

  return (
    <div className={compact ? `${styles.assistant} ${styles.compact}` : styles.assistant}>
      {error ? <Failure message={error} onRestart={error === accessChanged ? undefined : restart} />
        : session ? <ChatSession session={session} notice={notice} onNotice={setNotice} openChat={openChat} onRestart={restart} {...options} />
        : <div className={styles.waiting}><p role="status">Opening the assistant…</p></div>}
    </div>
  )
}

function Failure({ message, onRestart }: { message: string; onRestart?: () => void }) {
  return <div className="card">
    <p role="alert">{message}</p>
    {onRestart
      ? <button type="button" className="secondary" onClick={onRestart}>Try again</button>
      : <a href="/workspace">Reload</a>}
  </div>
}

function ChatSession({ session, domainKey, notice, onNotice, suggestions, compact, openChat, onRestart }: Omit<ChatOptions, 'page'> & {
  session: AssistantSession; notice: string; onNotice: (message: string) => void
  openChat: { current: string | null }; onRestart: () => void
}) {
  const [ready, setReady] = useState(false)
  const [failed, setFailed] = useState(false)
  const [scriptFailed, setScriptFailed] = useState(false)
  // Fixed for this session: ChatKit starts over when its options change.
  const [initialThread] = useState(openChat.current)
  const [threadId, setThreadId] = useState(initialThread)
  const [responding, setResponding] = useState(false)
  const [revision, setRevision] = useState(0)
  const [chats, setChats] = useState<ChatSummary[] | null>(null)
  const [chatsProblem, setChatsProblem] = useState('')
  const [listOpen, setListOpen] = useState(false)
  const lists = useRef(0)
  const area = useRef<HTMLDivElement>(null)

  const { control, setThreadId: show, sendUserMessage, focusComposer } = useChatKit({
    api: { ...session.api, domainKey },
    initialThread,
    frameTitle: 'Chat with your bakery assistant',
    theme: { colorScheme: 'light', radius: 'soft', color: { accent: { primary: '#344bc4', level: 2 } } },
    header: { enabled: false },
    // Our own list shows areas and pins, which ChatKit's history can't.
    history: { enabled: false, showDelete: false, showRename: false },
    threadItemActions: { feedback: false, retry: false },
    commands: { enabled: false },
    composer: {
      placeholder: 'Ask about your bakery…',
      attachments: { enabled: false },
      dictation: { enabled: false },
    },
    startScreen: { greeting: 'What can I help you with?', prompts: [] },
    onReady: () => setReady(true),
    // Once the chat is running, a failed message is explained in place and the conversation stays.
    onError: () => { if (!ready) setFailed(true) },
    onThreadChange: event => {
      openChat.current = event.threadId
      setThreadId(event.threadId)
    },
    onResponseStart: () => setResponding(true),
    onResponseEnd: () => {
      setResponding(false)
      setRevision(value => value + 1)
    },
  })

  const loadChats = useCallback(async () => {
    const request = ++lists.current
    try {
      const next = await session.chats()
      if (request !== lists.current) return
      setChats(next)
      setChatsProblem('')
    } catch {
      if (request === lists.current) setChatsProblem(chatsUnavailable)
    }
  }, [session])

  // Questions started from elsewhere on the page.
  const [asked, setAsked] = useState(0)
  useEffect(() => {
    const listen = () => setAsked(value => value + 1)
    window.addEventListener(ASK_EVENT, listen)
    return () => window.removeEventListener(ASK_EVENT, listen)
  }, [])
  useEffect(() => {
    if (!ready || responding) return
    const prompt = takeAsk()
    if (prompt) void sendUserMessage({ text: prompt, newThread: true })
  }, [ready, responding, asked, sendUserMessage])

  // An answer can save a new chat, move it to the top or give it an area.
  useEffect(() => { void loadChats() }, [loadChats, revision])

  useEffect(() => {
    if (ready || failed) return
    const timeout = window.setTimeout(() => setFailed(true), 20_000)
    return () => window.clearTimeout(timeout)
  }, [ready, failed])

  async function open(id: string | null) {
    onNotice('')
    setListOpen(false)
    await show(id)
    await focusComposer()
  }

  async function update(run: () => Promise<unknown>, apply: (chats: ChatSummary[]) => ChatSummary[]): Promise<boolean> {
    // A list still on its way would bring back what this changes.
    lists.current++
    setChatsProblem('')
    try {
      await run()
      setChats(list => list && apply(list))
      return true
    } catch (error) {
      setChatsProblem(error instanceof RejectedAction ? error.message : 'That didn’t save. Try again.')
      return false
    } finally {
      void loadChats()
    }
  }

  function change(chat: ChatSummary, { title, area, pinned }: ChatChanges) {
    return update(async () => {
      if (title !== undefined) await session.rename(chat.id, title)
      if (area !== undefined) await session.actions({ type: 'organize', threadId: chat.id, area })
      if (pinned !== undefined) await session.actions({ type: 'organize', threadId: chat.id, pinned })
    }, list => list.map(entry => entry.id === chat.id ? { ...entry, ...(title && { title: title.trim() }), ...(area && { area }), ...(pinned !== undefined && { pinned }) } : entry))
  }

  async function remove(chat: ChatSummary) {
    const removed = await update(() => session.remove(chat.id), list => list.filter(({ id }) => id !== chat.id))
    if (removed && chat.id === threadId) await show(null)
    document.getElementById('chats-title')?.focus()
    return removed
  }

  async function removeAll() {
    const removed = await update(() => session.actions({ type: 'delete-all' }), () => [])
    if (removed) await show(null)
    document.getElementById('chats-title')?.focus()
    return removed
  }

  // A script that failed once stays failed until the page reloads.
  if (scriptFailed) return <Failure message={blocked} />
  if (failed) return <Failure message={unavailable} onRestart={onRestart} />

  const chat = chats?.find(({ id }) => id === threadId)
  return (
    <div className={styles.layout} data-list={listOpen || undefined}>
      <div className={styles.talk} data-started={threadId !== null || undefined}>
        <div className={styles.bar}>
          <p>{chat ? <><AreaTag area={chat.area} /><strong dir="auto">{chat.title}</strong></> : <strong>New chat</strong>}</p>
          <button type="button" className={`secondary ${styles.toggle}`} aria-expanded={listOpen} onClick={() => setListOpen(!listOpen)}>
            <MessagesSquare size={17} aria-hidden="true" />Chats{chats?.length ? ` (${chats.length})` : ''}
          </button>
          {threadId && <button type="button" className={`secondary ${styles.fresh}`} aria-label="New chat" disabled={responding} onClick={() => void open(null)}><Plus size={18} aria-hidden="true" /></button>}
        </div>
        {notice && <div className={styles.problem}>
          <p role="alert">{notice}</p>
          {threadId && <button type="button" className="secondary" onClick={() => void open(null)}>Start a new chat</button>}
        </div>}
        <Script src="https://cdn.platform.openai.com/deployments/chatkit/chatkit.js" onError={() => setScriptFailed(true)} />
        <section ref={area} className={styles.chat} aria-label="Conversation" aria-busy={!ready}>
          {!ready && <p className={styles.loading} role="status">Loading the assistant…</p>}
          <ChatKit control={control} />
        </section>
        <ActionReview key={threadId} threadId={threadId} responding={responding} revision={revision} session={session} />
        {!threadId && <div className={styles.starters} role="group" aria-label="Questions to start with">
          {suggestions.map(({ area, label, prompt }) => (
            <button key={label} type="button" className="secondary" disabled={!ready || responding} onClick={() => void sendUserMessage({ text: prompt, newThread: true })}>
              <AreaIcon area={area} />{label}
            </button>
          ))}
        </div>}
        <p className={styles.notice}>
          Your messages and the bakery details needed to answer, including customer names on orders, are shared with OpenAI.
          Leave out emails, phone numbers, addresses, passwords and payment details. <a href="/privacy">Privacy</a>
        </p>
      </div>
      <div className={compact ? styles.list : `card ${styles.list}`}>
        <ChatList
          chats={chats} problem={chatsProblem} current={threadId} busy={!ready || responding}
          onOpen={id => void open(id)} onNew={() => void open(null)} onChange={change} onDelete={remove} onDeleteAll={removeAll} onRetry={() => void loadChats()}
        />
      </div>
    </div>
  )
}
