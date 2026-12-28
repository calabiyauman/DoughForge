import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import test from 'node:test'
import { daysIn, earliestDay, pageViewReport, parseRange } from '@/lib/admin/pageViews'
import { visitDetails } from '@/lib/workspace/pageView'
import { isBot, visitFrom } from '@/lib/workspace/pageVisit'
import { parsePublicAnalyticsIntake } from '@/lib/workspace/validation'

const read = (file: string) => readFileSync(path.join(__dirname, '..', '..', file), 'utf8')
const PHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 19_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/19.0 Mobile/15E148 Safari/604.1'
const DESKTOP = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36'
const TABLET = 'Mozilla/5.0 (Linux; Android 15; SM-X710) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36'

const visit = (sent: unknown, userAgent = DESKTOP) =>
  visitFrom(sent, new Request('https://doughforge.example/api/analytics/events', { headers: { 'user-agent': userAgent, host: 'doughforge.example' } }))

test('obvious bots and nameless requests are left out, ordinary browsers aren’t', () => {
  for (const bot of [null, '', ' ', 'Googlebot/2.1 (+http://www.google.com/bot.html)', 'Mozilla/5.0 (compatible; bingbot/2.0)', 'curl/8.9', 'python-requests/2.32',
    'facebookexternalhit/1.1', 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 HeadlessChrome/140.0.0.0', 'Mozilla/5.0 (compatible; AhrefsBot/7.0)', 'GPTBot/1.2']) {
    assert.equal(isBot(bot), true, String(bot))
  }
  for (const person of [PHONE, DESKTOP, TABLET, 'Mozilla/5.0 (Linux; Android 14; CUBOT KINGKONG) AppleWebKit/537.36 Chrome/140.0.0.0 Mobile Safari/537.36']) {
    assert.equal(isBot(person), false, person)
  }
})

test('a visit keeps the site name, device type and short tags, and nothing else', () => {
  assert.deepEqual(visit({ referrer: 'www.Google.com', source: ' Newsletter ', medium: 'email', campaign: 'May_2026', visitor: 'abc', ip: '1.2.3.4' }, PHONE), {
    referrer: 'google.com', device: 'phone', source: 'newsletter', medium: 'email', campaign: 'may_2026',
  })
  assert.deepEqual([visit({}, TABLET).device, visit({}).device], ['tablet', 'desktop'])
  assert.equal(visit({}).referrer, 'direct')
  assert.equal(visit({ referrer: 'www.doughforge.example' }).referrer, 'internal')
  for (const bad of ['https://example.com/orders?email=a@b.com', 'example.com/path', '192.168.1.20', 'a@example.com', 'localhost', 'x'.repeat(200) + '.com']) {
    assert.equal(visit({ referrer: bad }).referrer, 'other', bad)
  }
  for (const bad of ['someone@example.com', 'x'.repeat(61), '<b>hi</b>', 'a?b=c', 7, null]) assert.equal(visit({ source: bad }).source, undefined, String(bad))
  assert.doesNotMatch(JSON.stringify(visit({ referrer: 'google.com' }, PHONE)), /Mozilla|iPhone|Safari/)
})

test('the browser never sends the full address a visitor came from', () => {
  const details = visitDetails('https://search.example/results?q=private+words', '?utm_source=news&utm_campaign=may&email=a@b.com')
  assert.deepEqual(details, { referrer: 'search.example', source: 'news', medium: undefined, campaign: 'may' })
  assert.deepEqual(visitDetails('', ''), { referrer: '', source: undefined, medium: undefined, campaign: undefined })
})

test('privacy and terms each count one view, and old Studio links count none', () => {
  assert.doesNotMatch(read('public/studio.html') + read('public/studio-forward.js'), /analytics/)
  assert.throws(() => parsePublicAnalyticsIntake({ name: 'page_view', path: '/studio.html', surface: 'doughforge' }))
  for (const page of ['privacy', 'terms']) {
    assert.equal(read(`app/${page}/page.tsx`).split(`<FirstPartyAnalyticsBeacon path="/${page}" surface="doughforge" />`).length, 2)
    assert.equal(parsePublicAnalyticsIntake({ name: 'page_view', path: `/${page}`, surface: 'doughforge' }).path, `/${page}`)
  }
})

test('the intake checks the origin, size, bots, admin pages and the owner before saving', () => {
  const route = read('app/api/analytics/events/route.ts')
  const save = route.indexOf('await recordPublicAnalyticsEvent(')
  for (const check of ['isSameOrigin(request)', 'readSmallJson(request, 2_048)', 'isBot(', '/^\\/admin', 'isSiteOwner(']) {
    assert.ok(route.indexOf(check) > 0 && route.indexOf(check) < save, check)
  }
  assert.doesNotMatch(route, /x-forwarded-for|x-real-ip/)
  assert.doesNotMatch(read('lib/workspace/pageVisit.ts'), /x-forwarded-for|x-real-ip|cookie/i)
})

test('date ranges stay inside the days we keep', () => {
  const now = Date.parse('2026-05-10T15:00:00Z')
  assert.equal(earliestDay(now), '2026-02-10')
  assert.deepEqual(parseRange(undefined, undefined, now), { from: '2026-04-11', to: '2026-05-10' })
  assert.deepEqual(parseRange('2020-01-01', '2030-01-01', now), { from: '2026-02-10', to: '2026-05-10' })
  assert.deepEqual(parseRange('2026-05-09', '2026-05-01', now), { from: '2026-05-01', to: '2026-05-09' })
  for (const bad of ['2026-02-31', 'yesterday', ['2026-05-01'], '']) assert.equal(parseRange(bad, undefined, now).from, '2026-04-11')
  assert.equal(daysIn({ from: '2026-02-10', to: '2026-05-10' }).length, 90)
  const empty = pageViewReport([], { from: '2026-05-01', to: '2026-05-03' })
  assert.deepEqual([empty.total, empty.days.length, empty.pages], [0, 3, []])
})
