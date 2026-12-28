import Image from 'next/image'
import {
  ArrowRight, ArrowUpRight, CalendarDays, Camera, Cookie, Facebook,
  Instagram, Mail, Store, TrendingUp, Wheat,
} from 'lucide-react'
import { LandingMetaPixel } from '@/components/analytics/LandingMetaPixel'
import { FirstPartyAnalyticsBeacon } from '@/components/analytics/FirstPartyAnalyticsBeacon'
import { AppChrome } from '@/components/brand/AppChrome'
import { EarlyAccess } from '@/components/early-access/EarlyAccess'
import { openEarlyAccess } from '@/lib/earlyAccess/gate'
import styles from './landing.module.css'

export const metadata = {
  title: 'DoughForge | Marketing and orders for bakeries',
  description: 'Plan bakery specials around holidays and events, turn photos into social and email drafts, and organize pickup requests.',
}

const drafts = [
  {
    channel: 'Instagram',
    icon: Instagram,
    copy: 'A bouquet you can eat. Our buttercream cupcakes are back this Saturday! Which bloom would you pick?',
  },
  {
    channel: 'Facebook',
    icon: Facebook,
    copy: 'We’re piping buttercream flowers for Saturday pickup. Would you go for a box of pink roses or a mix of colors?',
  },
  {
    channel: 'Email',
    icon: Mail,
    copy: 'This Saturday: buttercream bouquets by the half dozen. Reply by Thursday to reserve a box for pickup.',
  },
]

function DraftPreview() {
  return (
    <figure className={styles.preview}>
      <Image
        src="/landing/buttercream-cupcakes.webp"
        alt="Cupcakes piped with pink, peach and yellow buttercream flowers by Kay & Rose Bakery"
        width={1080}
        height={1075}
        priority
        unoptimized
      />
      <figcaption className={styles.draft}>
        <fieldset>
          <legend>Sample draft</legend>
          <div className={styles.channels}>
            {drafts.map(({ channel, icon: Icon, copy }, index) => (
              <div key={channel}>
                <input
                  type="radio"
                  id={`channel-${channel}`}
                  name="draft-channel"
                  value={channel}
                  defaultChecked={index === 0}
                  aria-describedby={`draft-${channel}`}
                />
                <label htmlFor={`channel-${channel}`}><Icon size={17} aria-hidden="true" />{channel}</label>
                <span id={`draft-${channel}`} className={styles.copy}>{copy}</span>
              </div>
            ))}
          </div>
        </fieldset>
      </figcaption>
    </figure>
  )
}

export default function Home() {
  return (
    <AppChrome
      className={styles.home}
      styles={`.${styles.home} a{min-height:44px}`}
      footerNote="Photography by Kay & Rose Bakery"
    >
      <FirstPartyAnalyticsBeacon path="/" surface="doughforge" />
      <main id="main-content">
        <section className={styles.hero} aria-labelledby="headline">
          <div>
            <span className={styles.kicker}><Wheat aria-hidden="true" size={21} />Marketing for independent bakeries</span>
            <h1 id="headline">
              Fresh bakes.<br />
              <em>Ready to <span>
                post.
                <svg aria-hidden="true" viewBox="0 0 200 20" fill="none">
                  <path d="M3 16 Q85 -2 196 9 Q129 7 62 17" stroke="currentColor" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              </span></em>
            </h1>
            <p>Plan weekly specials, draft social posts and emails from your photos, and organize pickup requests.</p>
            <div className={styles.actions}>
              <a className="df-cta" href="/demo">Try the demo <ArrowRight aria-hidden="true" size={19} /></a>
              <a className={styles.second} href="#early-access" data-df-signup-click="hero">Request early access</a>
            </div>
            <small>No sign-in needed. The demo uses a made-up bakery.</small>
          </div>
          <DraftPreview />
        </section>
        <section className={styles.tools} aria-label="From idea to pickup">
          <div>
            <TrendingUp aria-hidden="true" />
            <h2>Pick your next special</h2>
            <p>See which bakes people are reading about on Wikipedia and posting about on Mastodon.</p>
            <a href="/demo#popular">Explore bakery trends <ArrowUpRight aria-hidden="true" size={17} /></a>
          </div>
          <div>
            <Camera aria-hidden="true" />
            <h2>Get the word out</h2>
            <p>Pair a photo with your pickup details and edit each draft. Facebook and Instagram aren’t connected, so you copy each post and share it yourself.</p>
            <a href="/demo#photos">Start with a photo <ArrowUpRight aria-hidden="true" size={17} /></a>
          </div>
          <div>
            <Store aria-hidden="true" />
            <h2>Organize preorders</h2>
            <p>See how customers can choose a product and request a pickup for you to confirm.</p>
            <a href="/shop">Visit the sample shop <ArrowUpRight aria-hidden="true" size={17} /></a>
          </div>
        </section>
        <section className={styles.planner} aria-labelledby="planner-title">
          <figure>
            <Image
              src="/landing/strawberry-bow-cakes.webp"
              alt="Strawberry cakes decorated with pink gingham bows by Kay & Rose Bakery"
              width={1120}
              height={840}
              unoptimized
            />
            <figcaption>
              <span>Feb <strong>14</strong></span>
              <div>Valentine’s Day<small>Special idea: strawberry bow cakes</small></div>
            </figcaption>
          </figure>
          <div>
            <span className={styles.kicker}><CalendarDays aria-hidden="true" size={19} />Calendar · Trends · Events</span>
            <h2 id="planner-title">Get ahead of the holiday rush.</h2>
            <p>Switch between week and month views to see upcoming holidays, events and vendor deadlines. Pick an occasion to start a campaign draft on a suggested planning date.</p>
            <a href="/demo#planner">Plan for holidays and events <ArrowRight aria-hidden="true" size={18} /></a>
          </div>
        </section>
        <EarlyAccess contact={openEarlyAccess()} />
        <a href="/cutter" className={styles.cutter}><Cookie aria-hidden="true" size={18} />Design a cookie cutter <ArrowUpRight aria-hidden="true" size={16} /></a>
        <LandingMetaPixel />
      </main>
    </AppChrome>
  )
}
