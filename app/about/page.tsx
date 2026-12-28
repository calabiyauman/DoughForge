import Image from 'next/image'
import { ArrowRight, BarChart3, FlaskConical, Megaphone, Search, Store } from 'lucide-react'
import { FirstPartyAnalyticsBeacon } from '@/components/analytics/FirstPartyAnalyticsBeacon'
import { AppChrome } from '@/components/brand/AppChrome'
import styles from './about.module.css'

export const metadata = {
  title: 'Our story | DoughForge',
  description: 'Why DoughForge is building AI-powered market intelligence, product development and business tools for independent bakeries, inspired by the growth of Kay & Rose Bakery.',
}

const principles = [
  {
    name: 'Discover opportunities',
    description: 'Understand emerging products, seasonal trends and the demand signals that can inform what to bake next.',
    icon: Search,
  },
  {
    name: 'Develop better products',
    description: 'Explore recipe concepts and variations, then test them in your own kitchen before committing to production.',
    icon: FlaskConical,
  },
  {
    name: 'Understand profitability',
    description: 'Connect ingredient costs, packaging, labor and pricing to more informed decisions about the products you sell.',
    icon: BarChart3,
  },
  {
    name: 'Bring ideas to market',
    description: 'Plan product launches, create campaigns and reach customers with relevant offers at the right time.',
    icon: Megaphone,
  },
  {
    name: 'Learn from real results',
    description: 'Connect sales and operational insights to the next decision, so the bakery can grow without unnecessary complexity or waste.',
    icon: Store,
  },
]

export default function AboutPage() {
  return (
    <AppChrome className={styles.page} footerNote="DoughForge for independent bakeries">
      <FirstPartyAnalyticsBeacon path="/about" surface="doughforge" />
      <main id="main-content" className={styles.main}>
        <section className={styles.hero} aria-labelledby="story-title">
          <div className={styles.heroCopy}>
            <p className={styles.eyebrow}>Our story</p>
            <h1 id="story-title">Better decisions.<br /><em>Stronger bakeries.</em></h1>
            <p className={styles.intro}>DoughForge is being built to help independent bakeries turn their creativity into more informed, more profitable business decisions.</p>
            <a className={styles.textLink} href="#our-approach">Explore our approach <ArrowRight size={18} aria-hidden="true" /></a>
          </div>
          <figure className={styles.heroPhoto}>
            <Image
              src="/landing/buttercream-cupcakes.webp"
              alt="Hand-decorated buttercream flower cupcakes made by Kay & Rose Bakery"
              width={1080}
              height={1075}
              priority
              unoptimized
            />
            <figcaption>Made at Kay &amp; Rose Bakery, Pennsylvania</figcaption>
          </figure>
        </section>

        <section className={styles.story} aria-labelledby="why-title">
          <div className={styles.milestone}>
            <p>Kay &amp; Rose Bakery</p>
            <div className={styles.numbers} aria-label="From one location to two">
              <span>1</span><ArrowRight aria-hidden="true" /><span>2</span>
            </div>
            <strong>Locations in two years</strong>
          </div>
          <div className={styles.storyCopy}>
            <h2 id="why-title">Built from real bakery experience.</h2>
            <p>The idea behind DoughForge grew out of the experience of Kay &amp; Rose Bakery. In two years, the business expanded from one location to two.</p>
            <p>Behind that growth was a repeatable process: identify what customers are interested in, develop the right products, understand their costs, bring them to market and learn from the results.</p>
            <p>We started with a simple question: what if independent bakeries had access to that same way of thinking, without needing dedicated marketing, product development or business intelligence teams?</p>
            <p className={styles.storyNote}>DoughForge is inspired by the strategies and lessons behind that growth. It is being built to make those tools and workflows more accessible to other bakeries.</p>
          </div>
        </section>

        <section id="our-approach" className={styles.approach} aria-labelledby="approach-title">
          <div className={styles.sectionHeading}>
            <p className={styles.eyebrow}>What we’re building</p>
            <h2 id="approach-title">From the next idea to the next decision.</h2>
            <p>Rather than another collection of disconnected tools, our goal is a connected workspace where AI supports the entire product and business growth cycle.</p>
          </div>
          <ol className={styles.pillars}>
            {principles.map(({ name, description, icon: Icon }) => (
              <li key={name}>
                <div className={styles.icon}><Icon size={26} strokeWidth={1.7} aria-hidden="true" /></div>
                <div><h3>{name}</h3><p>{description}</p></div>
              </li>
            ))}
          </ol>
        </section>

        <section className={styles.belief} aria-labelledby="belief-title">
          <figure>
            <Image
              src="/landing/strawberry-bow-cakes.webp"
              alt="Handmade strawberry cakes with pink gingham bows by Kay & Rose Bakery"
              width={1120}
              height={840}
              unoptimized
            />
          </figure>
          <div>
            <h2 id="belief-title">Technology should work for the baker.</h2>
            <p>Every feature we build should have a purpose: help generate revenue, improve profitability, reduce unnecessary work or support a better decision.</p>
            <p>We believe AI should complement the baker’s expertise and judgment, not replace it. And we believe software should work with the systems a bakery already uses wherever possible.</p>
          </div>
        </section>

        <section className={styles.cta} aria-labelledby="join-title">
          <div>
            <h2 id="join-title">Let’s build stronger bakeries.</h2>
            <p>DoughForge is in early access. We’re building, testing and refining the platform around the real needs of independent bakery businesses.</p>
          </div>
          <a className="df-cta" href="/#early-access">Get early access <ArrowRight aria-hidden="true" size={19} /></a>
        </section>
      </main>
    </AppChrome>
  )
}
