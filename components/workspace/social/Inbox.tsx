'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { useWorkspaceBackend } from '@/components/workspace/backend'
import { channelName, paymentLinkOf, replyProblem, type ConversationView, type MessageView } from '@/lib/social/rules'
import { messageOf, newKey, when } from './helpers'
import styles from './social.module.css'

const API = '/api/workspace/inbox'

async function send<T>(request: (url: string, init?: RequestInit) => Promise<Response>, body: Record<string, unknown>): Promise<T> {
  const response = await request(API, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }).catch(() => null)
  if (!response) throw new Error('We couldn’t reach DoughForge. Check your connection and try again.')
  const data = await response.json().catch(() => null) as (T & { error?: string }) | null
  if (!response.ok || !data) throw new Error(data?.error ?? 'That didn’t work. Refresh the page and try again.')
  return data
}

type InboxList = { conversations: ConversationView[]; more?: boolean; page?: number }
type Opened = { conversation: ConversationView; messages: MessageView[]; older?: boolean; newer?: boolean; conversations?: ConversationView[]; more?: boolean; page?: number }
export type InboxProduct = { id: string; name: string; priceCents: number }
export type InboxLocation = { id: string; name: string }

function mergeLatest(current: ConversationView[], latest: ConversationView[]): ConversationView[] {
  const seen = new Set(latest.map(chat => chat.id))
  return [...latest, ...current.filter(chat => !seen.has(chat.id))]
}

function appendPage(current: ConversationView[], next: ConversationView[]): ConversationView[] {
  const seen = new Set(current.map(chat => chat.id))
  return [...current, ...next.filter(chat => !seen.has(chat.id))]
}

export function Inbox({ bakeryId, initial, more: initialMore = false, products, locations, today, timeZone, sample }: {
  bakeryId: string; initial: ConversationView[]; more?: boolean; products: InboxProduct[]; locations: InboxLocation[]; today: string; timeZone: string
  sample?: boolean
}) {
  const { request } = useWorkspaceBackend()
  const [conversations, setConversations] = useState(initial)
  const [more, setMore] = useState(initialMore)
  const [loadingMore, setLoadingMore] = useState(false)
  const [opened, setOpened] = useState<Opened | null>(null)
  const [error, setError] = useState('')
  const openId = useRef('')
  const loadedPage = useRef(0)
  const moreRef = useRef(initialMore)
  const loadingMoreRef = useRef(false)
  const listRef = useRef<HTMLUListElement>(null)
  const moreMark = useRef<HTMLLIElement>(null)

  const open = useCallback(async (id: string) => {
    openId.current = id
    try {
      const data = await send<Opened>(request, { bakeryId, action: 'open', id })
      if (openId.current !== id) return
      setOpened(data)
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
    const timer = window.setInterval(() => {
      if (document.hidden) return
      send<InboxList>(request, { bakeryId, action: 'list', page: 0 }).then(data => {
        setConversations(current => mergeLatest(current, data.conversations))
        if (loadedPage.current === 0) {
          moreRef.current = data.more === true
          setMore(data.more === true)
        }
        const current = data.conversations.find(chat => chat.id === openId.current)
        if (current?.unread) void open(current.id)
      }, () => undefined)
    }, 15_000)
    return () => window.clearInterval(timer)
  }, [bakeryId, open, request])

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
    setOpened(data)
    setConversations(current => current.map(chat => chat.id === data.conversation.id ? data.conversation : chat))
  }

  return (
    <div className={styles.inbox}>
      <section className={`card ${styles.threads}`} aria-label="Conversations">
        <h2>Conversations</h2>
        {error ? <p className="error" role="alert">{error}</p> : null}
        {!conversations.length ? <p className="muted">No conversations yet.</p> : null}
        <ul ref={listRef}>
          {conversations.map(chat => (
            <li key={chat.id}>
              <button type="button" className={`secondary ${styles.thread}`} aria-current={opened?.conversation.id === chat.id} onClick={() => void open(chat.id)}>
                <span className={styles.threadTop}>
                  <strong>{chat.unread ? '● ' : ''}{chat.name}</strong>
                  <span className={styles.badge}>{channelName(chat.channel)}</span>
                </span>
                <span className={styles.clip}>{chat.lastText}</span>
                <span className="muted">{when(chat.lastAt, timeZone)}{chat.requestId ? ' · Order created' : ''}</span>
              </button>
            </li>
          ))}
          {more ? <li ref={moreMark} className={styles.moreMark} aria-hidden="true" /> : null}
        </ul>
        {loadingMore ? <p className="muted">Loading</p> : null}
      </section>
      {opened ? (
        <Conversation key={opened.conversation.id} bakeryId={bakeryId} opened={opened} products={products} locations={locations} today={today} timeZone={timeZone} sample={sample}
          updated={updated} removed={id => { openId.current = ''; setOpened(null); setConversations(current => current.filter(chat => chat.id !== id)) }} />
      ) : <section className="card"><p className="muted">Choose a conversation to read and reply.</p></section>}
    </div>
  )
}

function Conversation({ bakeryId, opened, products, locations, today, timeZone, sample, updated, removed }: {
  bakeryId: string; opened: Opened; products: InboxProduct[]; locations: InboxLocation[]; today: string; timeZone: string
  sample?: boolean
  updated: (data: Opened) => void; removed: (id: string) => void
}) {
  const { request, link: pageLink } = useWorkspaceBackend()
  const { conversation: chat } = opened
  const [text, setText] = useState('')
  const [link, setLink] = useState('')
  const [review, setReview] = useState<{ key: string; text: string; paymentLink: string } | null>(null)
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

  useEffect(() => {
    setLines(opened.messages)
    setOlder(opened.older === true)
    olderRef.current = opened.older === true
    olderPage.current = 0
    const box = messagesRef.current
    if (box) box.scrollTop = box.scrollHeight
  }, [opened.conversation.id, opened.newer, opened.messages, opened.older])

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
          return [...data.messages.filter(line => !seen.has(line.id)), ...current]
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
  }, [bakeryId, id, request])

  function onMessagesScroll() {
    const box = messagesRef.current
    if (box && box.scrollTop < 48) void loadOlder()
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
    const { draft } = await send<{ draft: string }>(request, { bakeryId, action: 'draft', id })
    setText(draft)
    setStatus(sample ? 'Suggested reply ready. Edit it before you approve it. This demo keeps the reply here.' : 'Suggested reply ready. Edit it before you send.')
  })

  function addLink() {
    const paymentLink = paymentLinkOf(link)
    if (!paymentLink) return setError('Use a payment link that starts with https://.')
    setError('')
    setLink(paymentLink)
    if (!text.includes(paymentLink)) setText(`${text.trimEnd()}${text.trim() ? '\n\n' : ''}You can pay the deposit here: ${paymentLink}`)
  }

  function check() {
    const problem = replyProblem(chat.channel, text)
    if (problem) return setError(problem)
    const paymentLink = paymentLinkOf(link)
    if (paymentLink === null) return setError('Use a payment link that starts with https://.')
    if (paymentLink && !text.includes(paymentLink)) return setError('Add the payment link to the reply text before sending.')
    setError('')
    setStatus('')
    setReview({ key: newKey(), text, paymentLink })
  }

  const approve = () => review && run('send', async () => {
    updated(await send<Opened>(request, { bakeryId, action: 'send', id, approved: true, ...review }))
    setReview(null)
    setText('')
    setLink('')
    setStatus(sample ? `Demo only. No real ${channelName(chat.channel)} message was sent.` : `Reply sent on ${channelName(chat.channel)}.`)
  })

  const takeover = () => run('manual', async () => {
    updated(await send<Opened>(request, { bakeryId, action: 'manual', id, manual: !chat.manual }))
  })

  const remove = () => run('delete', async () => {
    await send<InboxList>(request, { bakeryId, action: 'delete', id, approved: true })
    removed(id)
  })

  return (
    <section className="card" aria-label={`Conversation with ${chat.name}`}>
      <h2>{chat.name} <span className={styles.badge}>{channelName(chat.channel)}</span></h2>
      {loadingOlder ? <p className="muted">Loading</p> : null}
      <ol className={styles.messages} ref={messagesRef} onScroll={onMessagesScroll}>
        {lines.map(line => (
          <li key={line.id} className={line.from === 'bakery' ? styles.mine : styles.theirs}>
            <span className={styles.text}>{line.text}</span>
            <small>{line.from === 'bakery' ? 'You' : chat.name} · {when(line.at, timeZone)}</small>
          </li>
        ))}
      </ol>

      {error ? <p className="error" role="alert">{error}</p> : null}
      <p className="ok" role="status">{status}</p>

      {!canReply ? (
        <p className="muted">More than 24 hours have passed since this customer last wrote. Meta only allows replies within 24 hours, so you can reply here after they write again.</p>
      ) : review ? (
        <div className={styles.preview}>
          <h3>Send this reply to {chat.name}?</h3>
          <p className={styles.text}>{review.text}</p>
          <div className={styles.actions}>
            <button type="button" disabled={!!busy} onClick={approve}>{busy === 'send' ? 'Sending…' : 'Approve and send'}</button>
            <button type="button" className="secondary" disabled={!!busy} onClick={() => setReview(null)}>Back to editing</button>
          </div>
        </div>
      ) : (
        <div>
          <p className="muted">You can reply until {when(chat.replyUntil, timeZone)}. Nothing is sent until you approve it.</p>
          <div className={styles.actions}>
            {!chat.manual ? <button type="button" className="secondary" disabled={!!busy} onClick={suggest}>{busy === 'draft' ? 'Drafting…' : 'Suggest a reply'}</button> : null}
            <button type="button" className="secondary" disabled={!!busy} onClick={takeover}>{chat.manual ? 'Turn suggested replies back on' : 'Take over manually'}</button>
          </div>
          {chat.manual ? <p className="muted">You took over this conversation. Suggested replies are off.</p> : null}
          <label>Reply
            <textarea rows={6} value={text} disabled={!!busy} onChange={event => setText(event.target.value)} />
          </label>
          <div className={styles.row}>
            <label>Deposit or payment link (optional)
              <input type="url" placeholder="https://" value={link} disabled={!!busy} onChange={event => setLink(event.target.value)} />
            </label>
            <button type="button" className="secondary" disabled={!!busy || !link.trim()} onClick={addLink}>Add link to reply</button>
          </div>
          <div className={styles.actions}>
            <button type="button" disabled={!!busy || !text.trim()} onClick={check}>Review reply</button>
          </div>
        </div>
      )}

      <hr />
      {chat.requestId ? (
        <p>Order created from this conversation. <a href={pageLink('/workspace/shop#requests')}>Open Requests and pickups</a>{chat.paymentLink ? ' · Payment link sent' : ''}</p>
      ) : ordering ? (
        <OrderForm bakeryId={bakeryId} chat={chat} products={products} locations={locations} today={today}
          created={data => { updated(data); setOrdering(false); setStatus('Order created.') }} cancel={() => setOrdering(false)} />
      ) : (
        <div className={styles.actions}><button type="button" className="secondary" disabled={!!busy} onClick={() => setOrdering(true)}>Create order</button></div>
      )}
      <div className={styles.actions}>
        {deleting ? (
          <>
            <button type="button" disabled={!!busy} onClick={remove}>Delete from DoughForge</button>
            <button type="button" className="secondary" disabled={!!busy} onClick={() => setDeleting(false)}>Keep</button>
          </>
        ) : <button type="button" className="secondary" disabled={!!busy} onClick={() => setDeleting(true)}>Delete conversation</button>}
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
