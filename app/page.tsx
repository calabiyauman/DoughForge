import Image from 'next/image'
import type { Metadata } from 'next'
import {
  ArrowRight, ArrowUpRight, BarChart3, CalendarDays, Calculator, Check, ClipboardList, Cookie,
  FlaskConical, Inbox, Link2, Megaphone, MessageCircle, ShieldCheck, Sparkles, TrendingUp, Wheat,
} from 'lucide-react'
import { LandingMetaPixel } from '@/components/analytics/LandingMetaPixel'
import { FirstPartyAnalyticsBeacon } from '@/components/analytics/FirstPartyAnalyticsBeacon'
import { AppChrome } from '@/components/brand/AppChrome'
import { EarlyAccess } from '@/components/early-access/EarlyAccess'
import { CREDIT_PACK_PRICE_CENTS, CREDIT_PACK_SIZE } from '@/lib/billing/sandboxCatalog'
import { openEarlyAccess } from '@/lib/earlyAccess/gate'
import styles from './landing.module.css'

const title = "DoughForge — Your DMs aren't an order system | Early access for independent bakeries"
const description = 'DoughForge turns Messenger and Instagram order chaos into order forms, deposits, and a pickup calendar — so you get your evenings back.'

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
    description: 'Plan seasonal offers and create marketing drafts. Facebook posts go out only after you review and approve them. Instagram posts are copied and shared by hand.',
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

const inboxPoints = [
  {
    name: 'Every message in one place',
    icon: Inbox,
    description: 'Messenger and Instagram messages land in the same inbox, so you stop switching between apps to find an order.',
  },
  {
    name: 'Replies drafted for you',
    icon: Sparkles,
    description: 'AI drafts a reply from your menu, prices and availability. You approve it in one tap.',
  },
  {
    name: 'From chat to order form',
    icon: ClipboardList,
    description: 'Turn the conversation into an order form with a deposit and a pickup date.',
  },
]

const sampleThreads = [
  { initials: 'NS', name: 'Noah S.', channel: 'Instagram', text: 'Hi! Can I get a birthday cake for 12 this Saturday?' },
  { initials: 'MS', name: 'Maya S.', channel: 'Messenger', text: 'A dozen cupcakes for Friday?' },
  { initials: 'LS', name: 'Lena S.', channel: 'Instagram', text: 'Is Sunday pickup possible?' },
]

const included = [
  'Messenger and Instagram inbox',
  'AI-drafted replies',
  'Order forms, deposits and pickups',
  'Recipes, costs, stock and sales reports',
  'Trends, campaigns and seasonal planning',
]

function OrderPreview() {
  return (
    <figure className={styles.preview}>
      <Image
        src="/landing/buttercream-cupcakes.webp"
        alt="Cupcakes piped with pink, peach and yellow buttercream flowers"
        width={1080}
        height={1075}
        priority
        unoptimized
      />
      <figcaption className={styles.workflow}>
        <span className={styles.exampleLabel}>Example order</span>
        <strong>Buttercream cupcake bouquets</strong>
        <ol className={styles.journey}>
          <li><MessageCircle size={19} aria-hidden="true" /><span>DM received</span></li>
          <li><ClipboardList size={19} aria-hidden="true" /><span>Order form filled</span></li>
          <li><Link2 size={19} aria-hidden="true" /><span>Deposit requested</span></li>
          <li><CalendarDays size={19} aria-hidden="true" /><span>Pickup on Saturday</span></li>
        </ol>
      </figcaption>
    </figure>
  )
}

// A still picture of the inbox, built from text. Nothing in it can be pressed or sent.
function InboxMockup() {
  return (
    <figure className={styles.mockup}>
      <figcaption className={styles.mockupBar}>
        <strong><Inbox size={18} aria-hidden="true" />Inbox</strong>
        <span className={styles.exampleLabel}>Example</span>
      </figcaption>
      <div className={styles.mockupBody}>
        <ul className={styles.threads} aria-label="Example conversations">
          {sampleThreads.map(({ initials, name, channel, text }, index) => (
            <li key={name} className={index === 0 ? styles.openThread : undefined}>
              <span className={styles.avatar} aria-hidden="true">{initials}</span>
              <span className={styles.threadText}>
                <strong>{name}</strong>
                <span className={styles.channel}>{channel}</span>
                <span className={styles.threadPreview}>{text}</span>
              </span>
            </li>
          ))}
        </ul>
        <div className={styles.thread}>
          <p className={styles.bubble}>Hi! Can I get a birthday cake for 12 this Saturday?</p>
          <div className={styles.draft}>
            <span className={styles.draftLabel}><Sparkles size={15} aria-hidden="true" />AI-drafted reply</span>
            <p>Yes, Saturday is open. Our celebration cake serves 12. Here’s the link for your deposit.</p>
            <span className={styles.approve}><Check size={16} aria-hidden="true" />Approve and send</span>
          </div>
          <div className={styles.orderCard}>
            <strong><ClipboardList size={16} aria-hidden="true" />Order form</strong>
            <dl>
              <div><dt>Order</dt><dd>Celebration cake</dd></div>
              <div><dt>Deposit</dt><dd>$20 · your payment link</dd></div>
              <div><dt>Pickup</dt><dd>Saturday</dd></div>
            </dl>
          </div>
        </div>
      </div>
    </figure>
  )
}

export default function Home() {
  return (
    <AppChrome
      className={styles.home}
      styles={`.${styles.home} a{min-height:44px}`}
      footerNote="DoughForge for independent bakeries"
      earlyAccessHref="#early-access"
    >
      <FirstPartyAnalyticsBeacon path="/" surface="doughforge" />
      <main id="main-content">
        <section className={styles.hero} aria-labelledby="headline">
          <div>
            <span className={styles.kicker}><Wheat aria-hidden="true" size={21} />For independent &amp; cottage bakeries</span>
            <h1 id="headline">{"Your DMs aren't"} <em>an order system.</em></h1>
            <p>{description}</p>
            <div className={styles.actions}>
              <a className="df-cta" href="#early-access" data-df-signup-click="hero">Get early access <ArrowRight aria-hidden="true" size={20} /></a>
              <a className={styles.second} href="/shop">See the sample shop</a>
            </div>
          </div>
          <OrderPreview />
        </section>

        <section id="inbox" className={styles.inbox} aria-labelledby="inbox-title">
          <div>
            <span className={styles.kicker}><MessageCircle aria-hidden="true" size={19} />Messenger + Instagram</span>
            <h2 id="inbox-title">One inbox for every order</h2>
            <ul className={styles.points}>
              {inboxPoints.map(({ name, icon: Icon, description }) => (
                <li key={name}>
                  <Icon aria-hidden="true" />
                  <div><h3>{name}</h3><p>{description}</p></div>
                </li>
              ))}
            </ul>
            <p className={styles.promise}><ShieldCheck aria-hidden="true" size={22} />Replies never send without your approval.</p>
          </div>
          <InboxMockup />
        </section>

        <section id="pricing" className={styles.pricing} aria-labelledby="pricing-title">
          <div>
            <span className={styles.kicker}>Pricing</span>
            <h2 id="pricing-title"><span className={styles.price}>$99/month.</span> The whole workspace. <em>No percentage fees on your orders.</em></h2>
            <p>Some order tools take 5% or more of every sale, so the busier your month, the more they cost. At 5%, $4,000 in orders means $200 in fees. DoughForge stays at $99/month whether you fill ten orders or a hundred.</p>
            <p className={styles.fine}>Customers pay deposits through your own payment link. DoughForge takes no cut, and your payment provider’s usual processing fees still apply.</p>
          </div>
          <div className={styles.plan}>
            <h3>Everything in one plan</h3>
            <ul>
              {included.map(item => <li key={item}><Check size={18} aria-hidden="true" />{item}</li>)}
            </ul>
            <a className="df-cta" href="#early-access" data-df-signup-click="pricing">Get early access <ArrowRight aria-hidden="true" size={19} /></a>
            <p className={styles.fine}>Optional add-on: if you need more than your included AI credits, extra credits come in prepaid packs of {CREDIT_PACK_SIZE} for ${CREDIT_PACK_PRICE_CENTS / 100}. You choose when to buy, and nothing is topped up automatically.</p>
          </div>
        </section>

        <EarlyAccess contact={openEarlyAccess()} />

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
              alt="Strawberry cakes decorated with pink gingham bows"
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
          <div className={styles.originMark} aria-label="From a first counter to a growing bakery">
            <div>1 <ArrowRight size={34} aria-hidden="true" /> 2</div>
            <span>Independent bakeries · Room to grow</span>
          </div>
          <div>
            <span className={styles.kicker}>Small batches. Big ambitions.</span>
            <h2 id="origin-title">Go from Cottage Baker to Bakery Owner.</h2>
            <p><strong>You’ve mastered the baking. Now master the business.</strong></p>
            <p>Discover new products, price with confidence, attract more customers and take the next step toward your own storefront with DoughForge.</p>
            <p>DoughForge is built for independent bakeries that want a clearer way to choose products, understand costs and learn from what sells.</p>
            <a href="/about">Read our story <ArrowRight size={18} aria-hidden="true" /></a>
          </div>
        </section>
        <p className={styles.cutter}>
          <a href="/demo">Try the workspace demo</a>
          <a href="/shop">Visit the sample shop</a>
          <a href="/cutter"><Cookie aria-hidden="true" size={18} />Design a cookie cutter <ArrowUpRight aria-hidden="true" size={16} /></a>
        </p>
        <LandingMetaPixel />
      </main>
    </AppChrome>
  )
}
