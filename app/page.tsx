import { FirstPartyAnalyticsBeacon } from '@/components/analytics/FirstPartyAnalyticsBeacon'
import { AppChrome } from '@/components/brand/AppChrome'

export const metadata = {
  title: 'DoughForge | Bakery marketing studio',
  description: 'Plan weekly specials, draft posts from bakery photos and organize preorders.',
}

export default function Home() {
  return (
    <AppChrome className="landing" footerNote="Photography by Kay & Rose Bakery">
      <FirstPartyAnalyticsBeacon path="/" surface="doughforge" />
      <main id="main-content">
        <section className="showcase">
          <div>
            <span className="overline">Marketing for independent bakeries</span>
            <h1>Fresh out of<br />the oven.<br /><em>Ready to post.</em></h1>
            <p>See what’s trending, choose a special and turn a bakery photo into social posts and an email. Review your drafts and organize pickups in one place.</p>
            <a className="df-cta" href="/studio.html">Try the bakery studio <span aria-hidden="true">→</span></a>
            <small>No sign-in needed. Demo changes stay in this browser.</small>
          </div>
          <figure>
            <img src="https://www.kayandrose.com/featured/strawberry-bow-cakes.jpg" alt="Strawberry bow cakes from Kay & Rose Bakery" />
            <figcaption><span className="overline">Sample draft</span>Strawberry bow cakes are back for Saturday. Which pickup spot works for you, Johnsonburg or Kane?</figcaption>
          </figure>
        </section>
        <section className="journey" aria-label="Plan a special">
          <a href="/studio.html#trends"><span className="overline">01 · Plan</span>Explore bakery trends ↗</a>
          <a href="/studio.html#photos"><span className="overline">02 · Create</span>Start with a photo ↗</a>
          <a href="/shop"><span className="overline">03 · Preorders</span>Visit the sample shop ↗</a>
        </section>
        <section className="welcome" aria-labelledby="workspace-title">
          <div>
            <span className="overline">Your bakery workspace</span>
            <h2 id="workspace-title">Keep the whole team on the same page.</h2>
            <p>Save products, review drafts and manage order requests by location. Demo data stays separate. You decide what to share.</p>
          </div>
          <a className="df-cta" href="/sign-up">Set up your bakery →</a>
        </section>
        <style>{`.landing .tool-link{min-height:44px}`}</style>
        <a href="/cutter" className="tool-link">Design a cookie cutter</a>
      </main>
    </AppChrome>
  )
}
