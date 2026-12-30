import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import React, { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { applyChoice, getChoice, setChoice, trackEarlyAccessLead, trackSignupClick } from '../components/analytics/landingPixel'
import { SiteFooter } from '../components/brand/SiteFooter'
import { SiteNav } from '../components/brand/SiteNav'
import { SAVED_MESSAGE } from '../lib/earlyAccess/types'
import { cleanUtm, isUtmEntryPage, rememberUtm, UTM_KEYS, UTM_MAX_LENGTH, UTM_STORAGE_KEY, utmFromSearch } from '../lib/earlyAccess/utm'

// The test runner compiles JSX to React.createElement; Next doesn't need this.
Object.assign(globalThis, { React })

const read = (file: string) => readFileSync(file, 'utf8')
const home = read('app/page.tsx')
const form = read('components/early-access/EarlyAccess.tsx')
const text = (source: string) => source.replace(/<[^>]+>/g, '').replace(/\{"([^"]*)"\}/g, '$1').replace(/&amp;/g, '&')
const between = (source: string, from: string, to: string) => {
  const start = source.indexOf(from)
  assert.ok(start >= 0, from)
  return source.slice(start, source.indexOf(to, start))
}

function memoryStorage() {
  const items = new Map<string, string>()
  return { items, getItem: (key: string) => items.get(key) ?? null, setItem: (key: string, value: string) => { items.set(key, value) } }
}

test('the home page has the new title, hero and pricing copy', () => {
  assert.ok(home.includes(`const title = "DoughForge — Your DMs aren't an order system | Early access for independent bakeries"`))
  assert.ok(home.includes('DoughForge turns Messenger and Instagram order chaos into order forms, deposits, and a pickup calendar — so you get your evenings back.'))
  assert.equal(text(between(home, '<h1 id="headline">', '</h1>')), "Your DMs aren't an order system.")
  assert.ok(text(home).includes('For independent & cottage bakeries'))
  assert.equal(text(between(home, '<h2 id="pricing-title">', '</h2>')), '$99/month. The whole workspace. No percentage fees on your orders.')
  assert.match(home, /5% or more/)
  assert.match(home, /CREDIT_PACK_SIZE/)
  assert.match(home, /<h2 id="inbox-title">One inbox for every order<\/h2>/)
  assert.match(home, /Replies never send without your approval\./)
  assert.equal(SAVED_MESSAGE, "You're on the list. We'll email you when your spot opens.")
})

test('early access leads, and the sample shop and cookie cutter come after it', () => {
  const hero = between(home, 'aria-labelledby="headline"', '</section>')
  assert.deepEqual([...hero.matchAll(/href="([^"]+)"/g)].map(([, href]) => href), ['#early-access', '/shop'])
  assert.match(hero, /className="df-cta" href="#early-access"[^>]*>Get early access/)
  assert.match(hero, /className=\{styles\.second\} href="\/shop">See the sample shop/)
  for (const [, href] of home.matchAll(/className="df-cta" href="([^"]+)"/g)) assert.equal(href, '#early-access')

  const order = ['aria-labelledby="headline"', 'id="inbox"', 'id="pricing"', '<EarlyAccess', 'id="growth-title"', 'id="planner-title"', 'id="cottage-baker"', 'href="/cutter"']
    .map(mark => home.indexOf(mark))
  assert.ok(order.every((at, index) => at >= 0 && (index === 0 || at > order[index - 1])), String(order))
  assert.ok(home.indexOf('href="/demo"') > home.indexOf('<EarlyAccess'))
  // The target is on the section itself, so it exists while the form is closed.
  assert.match(form, /<section id="early-access"/)
})

test('the inbox mockup is a still picture with no photos or controls', () => {
  const mockup = between(home, 'function InboxMockup', 'export default')
  assert.doesNotMatch(mockup, /<Image|<img|<button|<input|<a /)
})

test('marketing menus put early access first, and other pages keep the old menu', () => {
  const links = (markup: string) => [...markup.matchAll(/<a [^>]*href="([^"]+)"/g)].map(([, href]) => href)
  assert.deepEqual(links(renderToStaticMarkup(createElement(SiteNav, { earlyAccessHref: '/#early-access' }))).slice(1, 3), ['/#early-access', '/demo'])
  assert.equal(links(renderToStaticMarkup(createElement(SiteFooter, { earlyAccessHref: '/#early-access' })))[0], '/#early-access')
  assert.deepEqual(links(renderToStaticMarkup(createElement(SiteNav))), ['/', '/demo', '/demo#popular', '/about', '/sign-in'])
  assert.doesNotMatch(renderToStaticMarkup(createElement(SiteFooter)), /early-access/)
  assert.doesNotMatch(read('components/legal/LegalPage.tsx'), /earlyAccessHref/)
  for (const file of ['app/page.tsx', 'app/about/page.tsx', 'components/Header.tsx']) assert.match(read(file), /earlyAccessHref="/, file)
  assert.match(read('components/site/SiteClient.tsx'), /earlyAccessHref=\{demo \?/)
  assert.match(read('components/shop/ShopClient.tsx'), /Powered by DoughForge/)
  assert.doesNotMatch(read('components/shop/ShopClient.tsx'), /<SiteNav|<AppChrome/)
})

test('the form asks for an email and a bakery name, and reports a lead only after success', () => {
  assert.deepEqual([...form.matchAll(/<input name="(\w+)"/g)].map(([, name]) => name), ['email', 'bakeryName'])
  assert.match(form, /\.\.\.\(utm && \{ utm \}\)/)
  assert.match(form, /if \(response\.ok && typeof payload\.message === 'string'\) \{[^}]*trackEarlyAccessLead\(\)/)
  assert.equal(form.match(/trackEarlyAccessLead\(/g)?.length, 1)
})

test('only the five campaign tags are kept, cleaned and shortened', () => {
  const all = Object.fromEntries(UTM_KEYS.map(key => [key, `${key}-value`]))
  assert.deepEqual(cleanUtm({ ...all, utm_id: '1', fbclid: 'x', $where: '1' }), all)
  assert.deepEqual(utmFromSearch('?utm_source=facebook&utm_campaign=Spring+%7C+Bakers&other=1'), { utm_source: 'facebook', utm_campaign: 'Spring | Bakers' })
  assert.deepEqual(cleanUtm({ utm_source: '  <b>news</b>\n\u200Bletter "x" ' }), { utm_source: 'bnews/b letter x' })
  assert.equal(cleanUtm({ utm_term: 'a'.repeat(5_000) })?.utm_term?.length, UTM_MAX_LENGTH)
  for (const bad of [null, 'utm_source=x', ['x'], {}, { utm_source: 5 }, { utm_source: { $gt: '' } }, { utm_source: '<>' }, { utm_content: 'alex@example.com' }]) {
    assert.equal(cleanUtm(bad), null, JSON.stringify(bad))
  }
})

test('campaign tags survive moving to another page in the same tab', () => {
  const storage = memoryStorage()
  assert.equal(rememberUtm('', storage), null)
  assert.deepEqual(rememberUtm('?utm_source=facebook&utm_medium=paid', storage), { utm_source: 'facebook', utm_medium: 'paid' })
  assert.deepEqual(rememberUtm('?page=2', storage), { utm_source: 'facebook', utm_medium: 'paid' })
  // A later tagged link replaces the whole set.
  assert.deepEqual(rememberUtm('?utm_source=newsletter', storage), { utm_source: 'newsletter' })
  assert.deepEqual(rememberUtm('', storage), { utm_source: 'newsletter' })

  storage.setItem(UTM_STORAGE_KEY, 'not json')
  assert.equal(rememberUtm('', storage), null)
  const blocked = { getItem: () => { throw new Error('blocked') }, setItem: () => { throw new Error('blocked') } }
  for (const none of [null, blocked]) {
    assert.deepEqual(rememberUtm('?utm_source=x', none), { utm_source: 'x' })
    assert.equal(rememberUtm('', none), null)
  }
  for (const path of ['/', '/about', '/demo', '/shop']) assert.ok(isUtmEntryPage(path), path)
  for (const path of ['/privacy', '/shop/some-bakery', '/workspace']) assert.ok(!isUtmEntryPage(path), path)
})

test('the Lead event needs consent and the live home page, and carries no form data', () => {
  const scripts: { src?: string }[] = []
  const fake: { location: { hostname: string; pathname: string }; localStorage: ReturnType<typeof memoryStorage>; fbq?: { queue: unknown[][] } } = {
    location: { hostname: 'www.doughforge.com', pathname: '/' }, localStorage: memoryStorage(),
  }
  Object.assign(globalThis, { window: fake, document: { createElement: () => ({}), head: { appendChild: (script: { src?: string }) => scripts.push(script) } } })
  try {
    const leads = () => (fake.fbq?.queue ?? []).filter(call => call[2] === 'Lead')

    // No choice, then a refusal.
    applyChoice(getChoice())
    trackEarlyAccessLead()
    applyChoice('decline')
    trackSignupClick('hero')
    trackEarlyAccessLead()
    assert.deepEqual([scripts.length, fake.fbq], [0, undefined])

    // Consent on another host or page does nothing.
    for (const location of [{ hostname: 'localhost', pathname: '/' }, { hostname: 'www.doughforge.com', pathname: '/demo' }]) {
      fake.location = location
      applyChoice('allow')
      trackEarlyAccessLead()
    }
    assert.equal(scripts.length, 0)

    fake.location = { hostname: 'www.doughforge.com', pathname: '/' }
    setChoice('allow')
    applyChoice(getChoice())
    assert.equal(scripts.length, 1)
    assert.deepEqual(fake.fbq!.queue.find(call => call[0] === 'set')?.slice(0, 3), ['set', 'autoConfig', false])
    assert.equal(fake.fbq!.queue.find(call => call[0] === 'init')?.length, 2)

    // Withdrawn before sending.
    applyChoice('decline')
    trackEarlyAccessLead()
    assert.equal(leads().length, 0)

    applyChoice('allow')
    trackSignupClick('pricing')
    trackSignupClick('made-up')
    assert.deepEqual(fake.fbq!.queue.filter(call => call[2] === 'SignupClick').map(call => call[3]), [{ placement: 'pricing' }])
    trackEarlyAccessLead()
    trackEarlyAccessLead()
    assert.deepEqual(leads().map(call => [call[0], ...call.slice(2)]), [['trackSingle', 'Lead', { content_name: 'DoughForge early access' }]])
    assert.equal(trackEarlyAccessLead.length, 0)
  } finally {
    Reflect.deleteProperty(globalThis, 'window')
    Reflect.deleteProperty(globalThis, 'document')
  }
})
