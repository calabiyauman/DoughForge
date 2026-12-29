'use client'

import { useCallback, useEffect, useId, useRef, useState } from 'react'
import { MAX_PLACE_INPUT, type Attribution, type Listing, type ListingMatch, type ListingStatus } from '@/lib/google-places/types'
import { askPlaces, GOOGLE_MAPS_LOGO } from '@/public/google-places/address.js'
import '@/public/google-places/places.css'
import styles from './listing.module.css'

type Props =
  | { bakeryId: string; linked: boolean; search: string }
  | { bakeryId?: undefined; value: string; search: string; onChange: (placeId: string) => void }

function statusText(status: ListingStatus): string {
  switch (status) {
    case 'temporarily-closed': return 'Temporarily closed'
    case 'closed': return 'Permanently closed'
    case 'open':
    case 'unknown': return ''
    default: {
      const exhaustive: never = status
      return exhaustive
    }
  }
}

function Credit({ providers }: { providers: Attribution[] }) {
  const unique = Array.from(new Map(providers.map(provider => [provider.name, provider])).values())
  return (
    <div className={styles.credit}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img className="gp-logo" src={GOOGLE_MAPS_LOGO} alt="Google Maps" width={98} height={18} translate="no" />
      {unique.length ? (
        <span>
          Data from {unique.map(({ name, url }, index) => (
            <span key={name}>{index ? ', ' : ''}{url ? <a href={url} target="_blank" rel="noopener noreferrer">{name}</a> : name}</span>
          ))}
        </span>
      ) : null}
    </div>
  )
}

function Details({ listing }: { listing: Listing }) {
  const state = statusText(listing.status)
  return (
    <div className={styles.content}>
      <div>
        <strong className={styles.name}>{listing.name}</strong>
        {listing.rating ? <p>{listing.rating.toFixed(1)} stars{listing.ratings ? ` from ${listing.ratings.toLocaleString('en-US')} ratings` : ''}</p> : null}
        {state ? <p className={styles.warning}>{listing.movedTo ? 'This listing has moved.' : state}</p> : null}
      </div>
      <dl className={styles.facts}>
        {listing.address ? <><dt>Address</dt><dd>{listing.address}</dd></> : null}
        {listing.phone ? <><dt>Phone</dt><dd><a href={`tel:${listing.phone.replace(/[^\d+]/g, '')}`}>{listing.phone}</a></dd></> : null}
        {listing.website ? <><dt>Website</dt><dd><a href={listing.website} target="_blank" rel="noopener noreferrer">{new URL(listing.website).hostname.replace(/^www\./, '')}</a></dd></> : null}
        {listing.hours.length ? <><dt>Hours</dt><dd><ul className={styles.hours}>{listing.hours.map(day => <li key={day}>{day}</li>)}</ul></dd></> : null}
      </dl>
      {listing.mapsUrl ? <a href={listing.mapsUrl} target="_blank" rel="noopener noreferrer">Open in Google Maps</a> : null}
      <Credit providers={listing.attributions} />
    </div>
  )
}

export function GoogleListing(props: Props) {
  const titleId = useId()
  const saved = props.bakeryId !== undefined
  const bakeryId = props.bakeryId
  const startsLinked = props.bakeryId !== undefined ? props.linked : !!props.value
  const initialId = props.bakeryId === undefined ? props.value : ''

  const [linked, setLinked] = useState(startsLinked)
  const [listing, setListing] = useState<Listing | null>(null)
  const [searching, setSearching] = useState(!startsLinked)
  const [typed, setTyped] = useState<string | null>(null)
  const query = typed ?? props.search
  const [matches, setMatches] = useState<ListingMatch[] | null>(null)
  const [busy, setBusy] = useState(startsLinked ? 'Loading your listing…' : '')
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  const run = useCallback(async (label: string, work: () => Promise<void>) => {
    setBusy(label)
    setError('')
    setNotice('')
    try {
      await work()
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : 'We couldn’t reach Google Maps. Try again.')
    } finally {
      setBusy('')
    }
  }, [])

  const load = useCallback(() => run('Loading your listing…', async () => {
    const reply = await askPlaces(bakeryId !== undefined ? { action: 'listing', bakeryId } : { action: 'preview', placeId: initialId })
    setListing(reply.listing)
    if (!reply.listing) {
      setLinked(!!reply.missing)
      setSearching(true)
      if (reply.missing) setError('Google Maps no longer has that listing. Find your bakery again.')
    }
  }), [bakeryId, initialId, run])

  // Load once when the card opens. Each load is a paid lookup.
  const loaded = useRef(false)
  useEffect(() => {
    if (loaded.current) return
    loaded.current = true
    if (startsLinked) void load()
  }, [load, startsLinked])

  function find() {
    if (query.trim().length < 2 || busy) return
    void run('Searching Google Maps…', async () => {
      setMatches(null)
      const reply = await askPlaces({ action: 'search', query })
      setMatches(reply.matches)
    })
  }

  function choose(placeId: string) {
    void run('Linking your listing…', async () => {
      const reply = await askPlaces(props.bakeryId !== undefined ? { action: 'link', bakeryId: props.bakeryId, placeId } : { action: 'preview', placeId })
      setListing(reply.listing)
      setLinked(true)
      setSearching(false)
      setMatches(null)
      if (props.bakeryId === undefined) props.onChange(reply.listing.placeId)
      setNotice(saved ? 'Listing linked.' : 'This listing will be linked when you save your bakery.')
    })
  }

  function remove() {
    void run('Removing the link…', async () => {
      if (props.bakeryId !== undefined) await askPlaces({ action: 'unlink', bakeryId: props.bakeryId })
      else props.onChange('')
      setListing(null)
      setLinked(false)
      setSearching(true)
      setMatches(null)
      setNotice('Listing unlinked.')
    })
  }

  return (
    <section id="google-listing" className={saved ? `card ${styles.card}` : styles.inline} aria-labelledby={titleId}>
      {saved ? <h2 id={titleId}>Your Google Maps listing</h2> : <h4 id={titleId}>Link your Google Maps listing</h4>}
      <p>See what customers see on Google Maps. DoughForge loads it fresh each time and keeps it separate from your own business details. It won’t fill in your setup forms for you.</p>

      {listing && !searching ? <Details listing={listing} /> : null}

      {searching ? (
        <div className={styles.search}>
          <label>Bakery name and city
            <input value={query} maxLength={MAX_PLACE_INPUT} placeholder="Harbor Loaf Bakery, Millford MN" onChange={event => setTyped(event.target.value)}
              onKeyDown={event => { if (event.key === 'Enter' && !event.nativeEvent.isComposing) { event.preventDefault(); find() } }} />
          </label>
          <div className="buttons">
            <button type="button" disabled={!!busy || query.trim().length < 2} onClick={find}>Search Google Maps</button>
            {linked ? <button type="button" className="secondary" disabled={!!busy} onClick={() => { setSearching(false); setMatches(null); setError('') }}>Cancel</button> : null}
            {linked && !listing ? <button type="button" className="secondary" disabled={!!busy} onClick={remove}>Unlink listing</button> : null}
          </div>
          {matches?.length ? (
            <div className={styles.content}>
              <ul className={styles.matches} aria-label="Search results">
                {matches.map(match => (
                  <li key={match.placeId}>
                    <button type="button" className="secondary" disabled={!!busy} onClick={() => choose(match.placeId)}>
                      <strong>{match.name}</strong>
                      {match.address ? <span>{match.address}</span> : null}
                      {statusText(match.status) ? <span className={styles.warning}>{statusText(match.status)}</span> : null}
                    </button>
                  </li>
                ))}
              </ul>
              <details className={styles.ranking}>
                <summary>How results are ordered</summary>
                <p>When searching for businesses or places near a location, Google Maps will show local results. Several factors — primarily relevance, distance and prominence — are combined to help find the best results for a search. Bakeries are favored in this search. <a href="https://support.google.com/contributionpolicy/answer/7422880" target="_blank" rel="noopener noreferrer">Learn more</a>.</p>
              </details>
              <Credit providers={matches.flatMap(match => match.attributions)} />
            </div>
          ) : matches ? <p role="status">We couldn’t find that bakery. Try adding your city or street.</p> : null}
        </div>
      ) : null}

      {busy ? <p role="status">{busy}</p> : null}
      {error ? <p className="error" role="alert">{error}</p> : null}
      {notice ? <p className="ok" role="status">{notice}</p> : null}

      {linked && !searching && !busy ? (
        <div className="buttons">
          {listing?.movedTo ? <button type="button" onClick={() => choose(listing.movedTo)}>Use the new location</button> : null}
          {!listing ? <button type="button" className="secondary" onClick={() => void load()}>Try again</button> : null}
          <button type="button" className="secondary" onClick={() => { setSearching(true); setError(''); setNotice('') }}>Change listing</button>
          <button type="button" className="secondary" onClick={remove}>Unlink listing</button>
        </div>
      ) : null}
    </section>
  )
}
