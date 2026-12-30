'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { useWorkspaceBackend } from '@/components/workspace/backend'
import { paymentServiceName, type PaymentService } from '@/lib/payments/handles'
import { channelName, paymentLinkOf, replyProblem, type ConversationView, type MessageView } from '@/lib/social/rules'
import { typedCents } from '@/lib/workspace/typedNumber'
import { messageOf, newKey, when } from './helpers'
import styles from './social.module.css'

const API = '/api/workspace/inbox'
const LIVE_MS = 2_000

async function send<T>(request: (url: string, init?: RequestInit) => Promise<Response>, body: Record<string, unknown>): Promise<T> {
  const response = await request(API, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }).catch(() => null)
  if (!response) throw new Error('We couldn’t reach DoughForge. Check your connection and try again.')
  const data = await response.json().catch(() => null) as (T & { error?: string }) | null
  if (!response.ok || !data) throw new Error(data?.error ?? 'That didn’t work. Refresh the page and try again.')
  return data
}

type InboxList = { conversations: ConversationView[]; more?: boolean; page?: number }
type LiveInbox = InboxList & { conversation?: ConversationView; messages?: MessageView[]; removed?: string[]; gone?: boolean }
type Opened = { conversation: ConversationView; messages: MessageView[]; older?: boolean; newer?: boolean; conversations?: ConversationView[]; more?: boolean; page?: number }
type LivePatch = { n: number; messages: MessageView[]; removed: string[] }
type DraftReply = { draft?: string; drafts?: string[] }

function suggestionsOf(data: DraftReply): string[] {
  const listed = Array.isArray(data.drafts) ? data.drafts : []
  const fromList = listed.filter((entry): entry is string => typeof entry === 'string' && !!entry.trim()).map(entry => entry.trim())
  if (fromList.length) return [...new Set(fromList)]
  return typeof data.draft === 'string' && data.draft.trim() ? [data.draft.trim()] : []
}
export type InboxProduct = { id: string; name: string; priceCents: number }
export type InboxLocation = { id: string; name: string }

function mergeLatest(current: ConversationView[], latest: ConversationView[]): ConversationView[] {
  const seen = new Set(latest.map(chat => chat.id))
  return [...latest, ...current.filter(chat => !seen.has(chat.id))].sort((left, right) => right.lastAt.localeCompare(left.lastAt))
}

function appendPage(current: ConversationView[], next: ConversationView[]): ConversationView[] {
  const seen = new Set(current.map(chat => chat.id))
  return [...current, ...next.filter(chat => !seen.has(chat.id))]
}

function mergeMessages(current: MessageView[], added: MessageView[], removed: string[]): MessageView[] {
  const gone = new Set(removed)
  const seen = new Set(current.filter(line => !gone.has(line.id)).map(line => line.id))
  return [...current.filter(line => !gone.has(line.id)), ...added.filter(line => !seen.has(line.id))]
    .sort((left, right) => left.at.localeCompare(right.at) || left.id.localeCompare(right.id))
}

function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean)
  return ((parts[0]?.[0] ?? '') + (parts[1]?.[0] ?? '')).toUpperCase() || '?'
}

export function Inbox({ bakeryId, initial, more: initialMore = false, products, locations, today, timeZone, sample, payWith = [] }: {
  bakeryId: string; initial: ConversationView[]; more?: boolean; products: InboxProduct[]; locations: InboxLocation[]; today: string; timeZone: string
  sample?: boolean
  payWith?: readonly PaymentService[]
}) {
  const { request } = useWorkspaceBackend()
  const [conversations, setConversations] = useState(initial)
  const [more, setMore] = useState(initialMore)
  const [loadingMore, setLoadingMore] = useState(false)
  const [opened, setOpened] = useState<Opened | null>(null)
  const [live, setLive] = useState<LivePatch | null>(null)
  const [threadOpen, setThreadOpen] = useState(false)
  const [error, setError] = useState('')
  const openId = useRef('')
  const known = useRef<string[]>([])
  const loadedPage = useRef(0)
  const moreRef = useRef(initialMore)
  const loadingMoreRef = useRef(false)
  const listRef = useRef<HTMLUListElement>(null)
  const moreMark = useRef<HTMLLIElement>(null)
  const liveSeq = useRef(0)
  const remember = useCallback((ids: string[]) => { known.current = ids }, [])

  const applyList = useCallback((latest: ConversationView[], moreFlag?: boolean) => {
    setConversations(current => mergeLatest(current, latest))
    if (loadedPage.current === 0) {
      moreRef.current = moreFlag === true
      setMore(moreFlag === true)
    }
  }, [])

  const refreshLive = useCallback(async () => {
    try {
      const data = await send<LiveInbox>(request, { bakeryId, action: 'live', id: openId.current || undefined, known: known.current })
      applyList(data.conversations, data.more)
      if (data.gone && openId.current) {
        openId.current = ''
        known.current = []
        setOpened(null)
        setThreadOpen(false)
        setLive(null)
        return
      }
      if (data.conversation && data.conversation.id === openId.current) {
        setOpened(current => current && current.conversation.id === data.conversation!.id ? { ...current, conversation: data.conversation! } : current)
        setConversations(current => current.map(chat => chat.id === data.conversation!.id ? data.conversation! : chat))
        const added = data.messages ?? []
        const removed = data.removed ?? []
        if (added.length || removed.length) {
          liveSeq.current += 1
          setLive({ n: liveSeq.current, messages: added, removed })
        }
      }
      setError('')
    } catch {
      // Keep the open thread as it is if a live check fails.
    }
  }, [applyList, bakeryId, request])

  const open = useCallback(async (id: string) => {
    openId.current = id
    try {
      const data = await send<Opened>(request, { bakeryId, action: 'open', id })
      if (openId.current !== id) return
      known.current = data.messages.map(line => line.id)
      setOpened(data)
      setLive(null)
      setThreadOpen(true)
      setConversations(current => current.map(chat => chat.id === id ? data.conversation : chat))
      setError('')
    } catch (failure) {
      setError(messageOf(failure))
    }
  }, [bakeryId, request])

  const loadMore = useCallback(async () => {
    if (!moreRef.current || loadingMoreRef.current) return
    loadingMoreRef.current = true
    setLoadingMore(true)
    const next = loadedPage.current + 1
    try {
      const data = await send<InboxList>(request, { bakeryId, action: 'list', page: next })
      if (!data.conversations.length) {
        moreRef.current = false
        setMore(false)
      } else {
        loadedPage.current = next
        moreRef.current = data.more === true
        setConversations(current => appendPage(current, data.conversations))
        setMore(data.more === true)
      }
      setError('')
    } catch (failure) {
      setError(messageOf(failure))
    }
    loadingMoreRef.current = false
    setLoadingMore(false)
  }, [bakeryId, request])

  useEffect(() => {
    let stopped = false
    let source: EventSource | null = null
    let fallback: number | undefined
    const poll = () => {
      if (document.hidden || stopped) return
      void refreshLive()
    }
    const startPoll = (every: number) => {
      if (fallback !== undefined) return
      fallback = window.setInterval(poll, every)
    }
    if (sample) {
      startPoll(LIVE_MS)
    } else if (typeof EventSource === 'function') {
      source = new EventSource(`${API}/stream?bakeryId=${encodeURIComponent(bakeryId)}`)
      source.addEventListener('inbox', poll)
      source.onerror = () => {
        if (fallback !== undefined) window.clearInterval(fallback)
        fallback = undefined
        startPoll(LIVE_MS)
      }
      startPoll(5_000)
    } else {
      startPoll(LIVE_MS)
    }
    return () => {
      stopped = true
      source?.close()
      if (fallback !== undefined) window.clearInterval(fallback)
    }
  }, [bakeryId, refreshLive, sample])

  useEffect(() => {
    const root = listRef.current
    const mark = moreMark.current
    if (!root || !mark || !more) return
    const observer = new IntersectionObserver(entries => {
      if (entries[0]?.isIntersecting) void loadMore()
    }, { root, rootMargin: '80px' })
    observer.observe(mark)
    return () => observer.disconnect()
  }, [conversations.length, loadMore, more])

  function updated(data: Opened) {
    known.current = data.messages.map(line => line.id)
    setOpened(data)
    setLive(null)
    setConversations(current => mergeLatest(current.map(chat => chat.id === data.conversation.id ? data.conversation : chat), data.conversations ?? [data.conversation]))
  }

  return (
    <div className={`${styles.inbox} ${threadOpen ? styles.inboxOpen : ''}`}>
      <section className={styles.threads} aria-label="Conversations">
        {error ? <p className="error" role="alert">{error}</p> : null}
        {!conversations.length ? <p className={styles.empty}>No conversations yet.</p> : null}
        <ul ref={listRef}>
          {conversations.map(chat => (
            <li key={chat.id}>
              <button type="button" className={styles.thread} aria-current={opened?.conversation.id === chat.id} onClick={() => void open(chat.id)}>
                <span className={styles.avatar} aria-hidden="true">{initials(chat.name)}</span>
                <span className={styles.threadBody}>
                  <span className={styles.threadTop}>
                    <strong>{chat.name}</strong>
                    <time dateTime={chat.lastAt}>{when(chat.lastAt, timeZone)}</time>
                  </span>
                  <span className={styles.clip}>{chat.lastText}</span>
                  <span className={styles.threadMeta}>
                    <span className={styles.badge}>{channelName(chat.channel)}</span>
                    {chat.requestId ? <span>Order created</span> : null}
                    {chat.unread ? <span className={styles.unread} aria-label="Unread" /> : null}
                  </span>
                </span>
              </button>
            </li>
          ))}
          {more ? <li ref={moreMark} className={styles.moreMark} aria-hidden="true" /> : null}
        </ul>
        {loadingMore ? <p className={styles.empty}>Loading</p> : null}
      </section>
      {opened ? (
        <Conversation key={opened.conversation.id} bakeryId={bakeryId} opened={opened} live={live} products={products} locations={locations} today={today} timeZone={timeZone} sample={sample} payWith={payWith}
          known={remember}
          updated={updated} removed={id => { openId.current = ''; known.current = []; setOpened(null); setThreadOpen(false); setConversations(current => current.filter(chat => chat.id !== id)) }}
          back={() => setThreadOpen(false)} />
      ) : <section className={styles.pane}><p className={styles.empty}>Choose a conversation</p></section>}
    </div>
  )
}

function Conversation({ bakeryId, opened, live, products, locations, today, timeZone, sample, payWith, known, updated, removed, back }: {
  bakeryId: string; opened: Opened; live: LivePatch | null; products: InboxProduct[]; locations: InboxLocation[]; today: string; timeZone: string
  sample?: boolean
  payWith: readonly PaymentService[]
  known: (ids: string[]) => void
  updated: (data: Opened) => void; removed: (id: string) => void; back: () => void
}) {
  const { request, link: pageLink } = useWorkspaceBackend()
  const { conversation: chat } = opened
  const [text, setText] = useState('')
  const [link, setLink] = useState('')
  const [amount, setAmount] = useState('')
  const [savedLink, setSavedLink] = useState('')
  const [suggestions, setSuggestions] = useState<string[]>([])
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')
  const [status, setStatus] = useState('')
  const [ordering, setOrdering] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const [lines, setLines] = useState(opened.messages)
  const [older, setOlder] = useState(opened.older === true)
  const [loadingOlder, setLoadingOlder] = useState(false)
  const canReply = Date.parse(chat.replyUntil) > Date.now()
  const id = chat.id
  const olderPage = useRef(0)
  const olderRef = useRef(opened.older === true)
  const loadingOlderRef = useRef(false)
  const messagesRef = useRef<HTMLOListElement>(null)
  const pinned = useRef(true)

  useEffect(() => {
    setLines(opened.messages)
    setOlder(opened.older === true)
    olderRef.current = opened.older === true
    olderPage.current = 0
    pinned.current = true
    const box = messagesRef.current
    if (box) box.scrollTop = box.scrollHeight
    known(opened.messages.map(line => line.id))
  }, [known, opened.conversation.id, opened.newer, opened.messages, opened.older])

  useEffect(() => {
    if (!live) return
    setLines(current => {
      const next = mergeMessages(current, live.messages, live.removed)
      known(next.map(line => line.id))
      return next
    })
    requestAnimationFrame(() => {
      const box = messagesRef.current
      if (box && pinned.current) box.scrollTop = box.scrollHeight
    })
  }, [known, live])

  const loadOlder = useCallback(async () => {
    if (!olderRef.current || loadingOlderRef.current) return
    loadingOlderRef.current = true
    setLoadingOlder(true)
    const next = olderPage.current + 1
    const box = messagesRef.current
    const height = box?.scrollHeight ?? 0
    const top = box?.scrollTop ?? 0
    try {
      const data = await send<Opened>(request, { bakeryId, action: 'open', id, messages: next })
      if (!data.messages.length) {
        olderRef.current = false
        setOlder(false)
      } else {
        olderPage.current = next
        olderRef.current = data.older === true
        setOlder(data.older === true)
        setLines(current => {
          const seen = new Set(current.map(line => line.id))
          const merged = [...data.messages.filter(line => !seen.has(line.id)), ...current]
          known(merged.map(line => line.id))
          return merged
        })
        requestAnimationFrame(() => {
          if (messagesRef.current) messagesRef.current.scrollTop = top + (messagesRef.current.scrollHeight - height)
        })
      }
      setError('')
    } catch (failure) {
      setError(messageOf(failure))
    }
    loadingOlderRef.current = false
    setLoadingOlder(false)
  }, [bakeryId, id, known, request])

  function onMessagesScroll() {
    const box = messagesRef.current
    if (!box) return
    pinned.current = box.scrollHeight - box.scrollTop - box.clientHeight < 80
    if (box.scrollTop < 48) void loadOlder()
  }

  useEffect(() => {
    const box = messagesRef.current
    if (box && older && box.scrollHeight <= box.clientHeight + 8) void loadOlder()
  }, [lines, older, loadOlder])

  async function run(name: string, work: () => Promise<void>) {
    setBusy(name)
    setError('')
    setStatus('')
    try {
      await work()
    } catch (failure) {
      setError(messageOf(failure))
    }
    setBusy('')
  }

  const suggest = () => run('draft', async () => {
    setSuggestions(suggestionsOf(await send<DraftReply>(request, { bakeryId, action: 'draft', id })))
  })

  useEffect(() => {
    if (!sample || !canReply || chat.manual) return
    let cancelled = false
    void send<DraftReply>(request, { bakeryId, action: 'draft', id }).then(data => {
      if (!cancelled) setSuggestions(suggestionsOf(data))
    }).catch(() => undefined)
    return () => { cancelled = true }
  }, [bakeryId, canReply, chat.manual, id, request, sample])

  function addLink() {
    const paymentLink = paymentLinkOf(link)
    if (!paymentLink) return setError('Use a payment link that starts with https://.')
    setError('')
    setLink(paymentLink)
    if (!text.includes(paymentLink)) setText(`${text.trimEnd()}${text.trim() ? '\n\n' : ''}You can pay the deposit here: ${paymentLink}`)
  }

  const addSavedLink = (service: PaymentService) => run('payment', async () => {
    const amountCents = amount.trim() ? typedCents(amount) : null
    const added = await send<{ line: string; url: string }>(request, { bakeryId, action: 'payment', id, service, amountCents })
    setSavedLink(added.url)
    setText(current => current.includes(added.line) ? current : `${current.trimEnd()}${current.trim() ? '\n\n' : ''}${added.line}`)
  })

  const sendNow = () => {
    const problem = replyProblem(chat.channel, text)
    if (problem) return setError(problem)
    const paymentLink = paymentLinkOf(link)
    if (paymentLink === null) return setError('Use a payment link that starts with https://.')
    if (paymentLink && !text.includes(paymentLink)) return setError('Add the payment link to the reply text before sending.')
    void run('send', async () => {
      const recorded = paymentLink || (savedLink && text.includes(savedLink) ? savedLink : '')
      updated(await send<Opened>(request, { bakeryId, action: 'send', id, approved: true, key: newKey(), text, paymentLink: recorded }))
      setText('')
      setLink('')
      setAmount('')
      setSavedLink('')
      setSuggestions([])
      setStatus(sample ? 'Reply added' : 'Sent')
    })
  }

  const takeover = () => run('manual', async () => {
    updated(await send<Opened>(request, { bakeryId, action: 'manual', id, manual: !chat.manual }))
    setSuggestions([])
  })

  const remove = () => run('delete', async () => {
    await send<InboxList>(request, { bakeryId, action: 'delete', id, approved: true })
    removed(id)
  })

  const customLink = (
    <div className={styles.row}>
      <label>Payment link
        <input type="url" placeholder="https://" value={link} disabled={!!busy} onChange={event => setLink(event.target.value)} />
      </label>
      <button type="button" className="secondary" disabled={!!busy || !link.trim()} onClick={addLink}>Add link</button>
    </div>
  )

  return (
    <section className={styles.pane} aria-label={`Conversation with ${chat.name}`}>
      <header className={styles.threadHead}>
        <button type="button" className={styles.back} onClick={back}>Back</button>
        <span className={styles.avatar} aria-hidden="true">{initials(chat.name)}</span>
        <div>
          <h2>{chat.name}</h2>
          <span className={styles.badge}>{channelName(chat.channel)}</span>
        </div>
      </header>
      {loadingOlder ? <p className={styles.empty}>Loading</p> : null}
      <ol className={styles.messages} ref={messagesRef} onScroll={onMessagesScroll}>
        {lines.map(line => (
          <li key={line.id} className={line.from === 'bakery' ? styles.mine : styles.theirs}>
            <span className={styles.text}>{line.text}</span>
            <small>{when(line.at, timeZone)}</small>
          </li>
        ))}
      </ol>

      {error ? <p className="error" role="alert">{error}</p> : null}
      {status ? <p className="ok" role="status">{status}</p> : null}

      <div className={payWith.length ? `${styles.composer} ${styles.composerScrolls}` : styles.composer}>
        {!canReply ? (
          <p className={styles.empty}>Reply closed</p>
        ) : (
          <>
            <div className={styles.actions}>
              {!chat.manual ? <button type="button" className="secondary" disabled={!!busy} onClick={suggest}>{busy === 'draft' ? 'Drafting…' : 'Suggest a reply'}</button> : null}
              <button type="button" className="secondary" disabled={!!busy} onClick={takeover}>{chat.manual ? 'Suggestions on' : 'Take over'}</button>
            </div>
            {!chat.manual && suggestions.length ? (
              <div className={styles.suggestions} role="list" aria-label="Suggested replies">
                {suggestions.map(suggestion => (
                  <div key={suggestion} role="listitem">
                    <button type="button" className={styles.suggestion} disabled={!!busy} onClick={() => setText(suggestion)}>
                      {suggestion}
                    </button>
                  </div>
                ))}
              </div>
            ) : null}
            <label className={styles.replyLabel}>Reply
              <textarea rows={3} value={text} disabled={!!busy} onChange={event => setText(event.target.value)} />
            </label>
            {payWith.length ? (
              <details className={styles.pay}>
                <summary>Add payment link</summary>
                <div className={styles.payRow} role="group" aria-label="Saved payment options">
                  <input aria-label="Amount in dollars (optional)" placeholder="$ Amount" inputMode="decimal" value={amount} disabled={!!busy} onChange={event => setAmount(event.target.value)} />
                  {payWith.map(service => (
                    <button key={service} type="button" className="secondary" disabled={!!busy} aria-label={`Add ${paymentServiceName(service)} link`} onClick={() => void addSavedLink(service)}>
                      {paymentServiceName(service)}
                    </button>
                  ))}
                </div>
                {customLink}
              </details>
            ) : customLink}
            <div className={styles.actions}>
              <button type="button" disabled={!!busy || !text.trim()} onClick={sendNow}>{busy === 'send' ? 'Sending…' : 'Send'}</button>
            </div>
          </>
        )}

        {chat.requestId ? (
          <p className={styles.orderNote}>Order created. <a href={pageLink('/workspace/shop#requests')}>Requests and pickups</a></p>
        ) : ordering ? (
          <OrderForm bakeryId={bakeryId} chat={chat} products={products} locations={locations} today={today}
            created={data => { updated(data); setOrdering(false); setStatus('Order created') }} cancel={() => setOrdering(false)} />
        ) : (
          <div className={styles.actions}><button type="button" className="secondary" disabled={!!busy} onClick={() => setOrdering(true)}>Create order</button></div>
        )}
        <div className={styles.actions}>
          {deleting ? (
            <>
              <button type="button" disabled={!!busy} onClick={remove}>Delete</button>
              <button type="button" className="secondary" disabled={!!busy} onClick={() => setDeleting(false)}>Keep</button>
            </>
          ) : <button type="button" className="secondary" disabled={!!busy} onClick={() => setDeleting(true)}>Delete conversation</button>}
        </div>
      </div>
    </section>
  )
}

function OrderForm({ bakeryId, chat, products, locations, today, created, cancel }: {
  bakeryId: string; chat: ConversationView; products: InboxProduct[]; locations: InboxLocation[]; today: string
  created: (data: Opened) => void; cancel: () => void
}) {
  const { request, link } = useWorkspaceBackend()
  const [customerName, setCustomerName] = useState(chat.name.endsWith(' customer') ? '' : chat.name)
  const [email, setEmail] = useState('')
  const [phone, setPhone] = useState('')
  const [preferredDate, setDate] = useState(today)
  const [fulfillment, setFulfillment] = useState('pickup')
  const [locationId, setLocation] = useState(locations[0]?.id ?? '')
  const [items, setItems] = useState([{ catalogItemId: products[0]?.id ?? '', quantity: 1 }])
  const [notes, setNotes] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const total = items.reduce((sum, item) => sum + (products.find(product => product.id === item.catalogItemId)?.priceCents ?? 0) * item.quantity, 0)
  const change = (index: number, next: Partial<(typeof items)[number]>) => setItems(current => current.map((item, at) => at === index ? { ...item, ...next } : item))

  if (!products.length) return <p>Add a product in <a href={link('/workspace/products')}>Products</a> before creating an order.</p>

  async function submit(event: React.FormEvent) {
    event.preventDefault()
    setBusy(true)
    setError('')
    try {
      created(await send<Opened>(request, { bakeryId, action: 'order', id: chat.id, customerName, email, phone, preferredDate, fulfillment, locationId, items, notes }))
    } catch (failure) {
      setError(messageOf(failure))
      setBusy(false)
    }
  }

  return (
    <form onSubmit={submit} aria-label="Create order">
      <h3>Create order</h3>
      <div className={styles.row}>
        <label>Customer name<input required value={customerName} onChange={event => setCustomerName(event.target.value)} /></label>
        <label>Date<input type="date" required min={today} value={preferredDate} onChange={event => setDate(event.target.value)} /></label>
      </div>
      <div className={styles.row}>
        <label>Email (optional)<input type="email" value={email} onChange={event => setEmail(event.target.value)} /></label>
        <label>Phone (optional)<input type="tel" value={phone} onChange={event => setPhone(event.target.value)} /></label>
      </div>
      <div className={styles.row}>
        <label>Fulfillment
          <select value={fulfillment} onChange={event => setFulfillment(event.target.value)}>
            <option value="pickup">Pickup</option>
            <option value="local_delivery">Local delivery</option>
          </select>
        </label>
        {locations.length > 1 ? (
          <label>Location
            <select value={locationId} onChange={event => setLocation(event.target.value)}>
              {locations.map(location => <option key={location.id} value={location.id}>{location.name}</option>)}
            </select>
          </label>
        ) : null}
      </div>
      {items.map((item, index) => (
        <div className={styles.row} key={index}>
          <label>Product
            <select value={item.catalogItemId} onChange={event => change(index, { catalogItemId: event.target.value })}>
              {products.map(product => <option key={product.id} value={product.id}>{product.name} · ${(product.priceCents / 100).toFixed(2)}</option>)}
            </select>
          </label>
          <label>Quantity<input type="number" min={1} max={100} required value={item.quantity} onChange={event => change(index, { quantity: Number(event.target.value) })} /></label>
          {items.length > 1 ? <button type="button" className="secondary" onClick={() => setItems(current => current.filter((_, at) => at !== index))}>Remove</button> : null}
        </div>
      ))}
      <button type="button" className="secondary" onClick={() => setItems(current => [...current, { catalogItemId: products[0].id, quantity: 1 }])}>Add another product</button>
      <label>Notes<textarea rows={2} maxLength={1000} value={notes} onChange={event => setNotes(event.target.value)} /></label>
      <p>Estimated total: <strong>${(total / 100).toFixed(2)}</strong></p>
      {error ? <p className="error" role="alert">{error}</p> : null}
      <div className={styles.actions}>
        <button type="submit" disabled={busy}>{busy ? 'Creating…' : 'Save order'}</button>
        <button type="button" className="secondary" disabled={busy} onClick={cancel}>Cancel</button>
      </div>
    </form>
  )
}
