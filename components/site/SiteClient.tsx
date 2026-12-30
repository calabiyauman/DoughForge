import { AppChrome } from '@/components/brand/AppChrome'
import { ChatBubble } from '@/components/shop/ChatBubble'
import { siteStyles } from '@/components/site/site.css'
import { SAMPLE_CHAT, type ChatLink } from '@/lib/social/chatLinks'
import type { PublicBakerySite, PublicCatalogItem } from '@/lib/workspace/types'

function money(cents: number) {
  return `$${(cents / 100).toFixed(2)}`
}

function photoSrc(item: PublicCatalogItem, slug?: string) {
  if (item.photoId && slug) return `/api/site/${slug}/photos/${item.photoId}`
  return item.photoUrl
}

function hoursLabel(day: string, closed: boolean, open: string, close: string) {
  if (closed) return `${day}: closed`
  return `${day}: ${open}–${close}`
}

export function SiteClient({
  site,
  slug,
  demo = false,
  chat = [],
}: {
  site: PublicBakerySite
  slug?: string
  demo?: boolean
  chat?: ChatLink[]
}) {
  const shopHref = demo ? '/shop' : `/shop/${slug}`
  return (
    <AppChrome
      className="site"
      styles={siteStyles}
      earlyAccessHref={demo ? '/#early-access' : undefined}
      footerNote={site.bakery.locations.map((location) => `${location.name} · ${location.city}, ${location.region}`).join(' · ') || site.bakery.name}
    >
      {site.bakery.storefront.banner ? <div className="banner">{site.bakery.storefront.banner}</div> : null}
      <main id="main-content">
        <p className="site-kicker">{site.bakery.logoId && slug ? <img src={`/api/site/${slug}/photos/${site.bakery.logoId}`} alt="" /> : null}{site.bakery.name} · Bakery site</p>
        <h1>{site.bakery.storefront.headline}</h1>
        <p>{site.bakery.storefront.about || site.bakery.storefront.intro}</p>
        <p>{site.bakery.storefront.pickupNote} {site.bakery.storefront.deliveryNote}</p>
        {site.shopOpen ? <p><a className="btn" href={shopHref}>Request an order</a></p> : <p className="muted">Online order requests are closed right now.</p>}
        <div className="card">
          <h2>Hours and locations</h2>
          <p className="muted">{site.bakery.timezone}</p>
          <ul>
            {site.bakery.hours.map((entry) => (
              <li key={entry.day}>{hoursLabel(entry.day, entry.closed, entry.open, entry.close)}</li>
            ))}
          </ul>
          <ul>
            {site.bakery.locations.map((location) => (
              <li key={`${location.city}-${location.region}`}>{location.name} · {location.city}, {location.region}</li>
            ))}
          </ul>
        </div>
        <h2>Specials</h2>
        {site.catalog.length === 0 ? <p className="muted">No listed specials yet.</p> : (
          <div className="grid">
            {site.catalog.map((item) => (
              <article key={item.id}>
                {photoSrc(item, slug) ? <img src={photoSrc(item, slug)} alt={item.name} /> : null}
                <h3>{item.name}</h3>
                <p>{item.description}</p>
                <p className="price">{money(item.priceCents)}</p>
                <p className="muted">{item.noticeLabel}</p>
              </article>
            ))}
          </div>
        )}
      </main>
      <ChatBubble name={site.bakery.name} links={demo ? SAMPLE_CHAT : chat} sample={demo} />
    </AppChrome>
  )
}
