import Image from 'next/image'
import type { Metadata } from 'next'
import {
  ArrowRight, ArrowUpRight, BarChart3, CalendarDays, Calculator, Cookie,
  FlaskConical, Megaphone, TrendingUp, Wheat,
} from 'lucide-react'
import { LandingMetaPixel } from '@/components/analytics/LandingMetaPixel'
import { FirstPartyAnalyticsBeacon } from '@/components/analytics/FirstPartyAnalyticsBeacon'
import { AppChrome } from '@/components/brand/AppChrome'
import { EarlyAccess } from '@/components/early-access/EarlyAccess'
import { openEarlyAccess } from '@/lib/earlyAccess/gate'
import styles from './landing.module.css'

const title = 'DoughForge | Intelligent growth for independent bakeries'
const description = 'Discover bakery trends, develop product ideas, understand costs, plan launches and manage your business with an AI-powered bakery growth workspace.'

export const metadata: Metadata = {
  title,
  description,
  openGraph: { title, description, type: 'website', url: 'https://www.doughforge.com/' },
}

const pillars = [
  {
    name: 'Discover opportunities',
    icon: TrendingUp,
    description: 'Explore bakery trends and seasonal demand signals to decide which product ideas are worth investigating.',
    href: '/demo#popular',
    link: 'Explore trends',
  },
  {
    name: 'Develop products',
    icon: FlaskConical,
    description: 'Explore recipe concepts with AI, refine your ingredients and test new ideas in your own kitchen.',
    href: '/demo#recipe-lab',
    link: 'Explore Recipe Lab',
  },
  {
    name: 'Understand costs',
    icon: Calculator,
    description: 'Record product costs, evaluate prices and use the numbers to make smarter decisions about your menu.',
    href: '/demo#catalog',
    link: 'Explore products',
  },
  {
    name: 'Launch smarter',
    icon: Megaphone,
    description: 'Plan seasonal offers and create marketing drafts. Facebook and Instagram aren’t connected, so posts are copied and shared by hand.',
    href: '/demo#campaigns',
    link: 'Explore campaigns',
  },
  {
    name: 'Run and improve',
    icon: BarChart3,
    description: 'Track orders, stock and sales. Learn what performed well and use that information for the next decision.',
    href: '/demo#sales',
    link: 'Explore sales reports',
  },
]

function GrowthPreview() {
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
      <figcaption className={styles.workflow}>
        <span className={styles.exampleLabel}>Example product journey</span>
        <strong>Buttercream cupcake bouquets</strong>
        <ol className={styles.journey}>
          <li><TrendingUp size={19} aria-hidden="true" /><span>Discover demand</span></li>
          <li><FlaskConical size={19} aria-hidden="true" /><span>Develop a recipe</span></li>
          <li><Calculator size={19} aria-hidden="true" /><span>Evaluate the cost</span></li>
          <li><Megaphone size={19} aria-hidden="true" /><span>Launch and learn</span></li>
        </ol>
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
            <span className={styles.kicker}><Wheat aria-hidden="true" size={21} />AI-powered business intelligence for bakeries</span>
            <h1 id="headline">Better decisions.<br /><em>Stronger bakeries.</em></h1>
            <p>Discover new product opportunities, know what they cost, and connect your marketing and operations. DoughForge is building an intelligent growth workspace for independent bakeries.</p>
            <div className={styles.actions}>
              <a className="df-cta" href="/demo">Try the workspace demo <ArrowRight aria-hidden="true" size={19} /></a>
              <a className={styles.second} href="#early-access" data-df-signup-click="hero">Get early access</a>
            </div>
            <small>Open Sample Street Bakery with no sign-in. Ask the sample assistant, try Recipe Lab and run the day’s work.</small>
          </div>
          <GrowthPreview />
        </section>

        <section className={styles.growth} aria-labelledby="growth-title">
          <div className={styles.growthIntro}>
            <h2 id="growth-title">From the next idea to the next decision.</h2>
            <p>Five connected parts of a stronger bakery business. Explore the tools available in our demo as we build out the early-access platform.</p>
          </div>
          <div className={styles.tools}>
            {pillars.map(({ name, icon: Icon, description, href, link }) => (
              <div key={name}>
                <Icon aria-hidden="true" />
                <h3>{name}</h3>
                <p>{description}</p>
                <a href={href}>{link} <ArrowUpRight aria-hidden="true" size={16} /></a>
              </div>
            ))}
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
            <span className={styles.kicker}><CalendarDays aria-hidden="true" size={19} />Seasonal planning · Campaigns</span>
            <h2 id="planner-title">Spot the opportunity. Plan the launch.</h2>
            <p>Use calendar and trend tools to explore seasonal products, plan a campaign around an upcoming occasion and get your bakery ready ahead of time.</p>
            <a href="/demo#planner">Plan for holidays and events <ArrowRight aria-hidden="true" size={18} /></a>
          </div>
        </section>

        <section id="cottage-baker" className={styles.origin} aria-labelledby="origin-title">
          <div className={styles.originMark} aria-label="From one location to two in two years">
            <div>1 <ArrowRight size={34} aria-hidden="true" /> 2</div>
            <span>Kay &amp; Rose Bakery · Locations in two years</span>
          </div>
          <div>
            <span className={styles.kicker}>Small batches. Big ambitions.</span>
            <h2 id="origin-title">Go from Cottage Baker to Bakery Owner.</h2>
            <p><strong>You’ve mastered the baking. Now master the business.</strong></p>
            <p>Discover new products, price with confidence, attract more customers and take the next step toward your own storefront with DoughForge.</p>
            <p>Kay &amp; Rose Bakery grew from one location to two in two years. The lessons behind that growth inspired DoughForge.</p>
            <a href="/about">Read our story <ArrowRight size={18} aria-hidden="true" /></a>
          </div>
        </section>
        <EarlyAccess contact={openEarlyAccess()} />
        <p className={styles.cutter}><a href="/shop">Visit the sample shop</a> · <a href="/cutter"><Cookie aria-hidden="true" size={18} />Design a cookie cutter <ArrowUpRight aria-hidden="true" size={16} /></a></p>
        <LandingMetaPixel />
      </main>
    </AppChrome>
  )
}
