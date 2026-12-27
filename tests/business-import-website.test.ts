import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import test, { type TestContext } from 'node:test'
import { gzipSync } from 'node:zlib'
import { readHtml } from '../lib/business-settings/html'
import type { ImportLimits } from '../lib/business-settings/importLimits'
import { isPublicAddress, MAX_BYTES, USER_AGENT } from '../lib/business-settings/publicFetch'
import { publicUrl } from '../lib/business-settings/publicUrl'
import { parseRobots, robotsAllow } from '../lib/business-settings/robots'
import { sitePageReader } from '../lib/business-settings/sitePage'
import { importWebsite, parseWebsiteAddress, readWebsitePage, readWebsitePages } from '../lib/business-settings/website'
import { MemoryWorkspaceStore } from '../lib/workspace/memoryStore'
import { KAY_AND_ROSE_PILOT_FIXTURE } from '../lib/workspace/pilotFixture'
import { applyWebsiteImport, completeOnboarding, previewWebsiteImport } from '../lib/workspace/service'
import type { WorkspaceActor } from '../lib/workspace/types'
import { parseWebsiteImportInput } from '../lib/workspace/validation'
import { parseWebsiteHtml } from '../lib/workspace/websiteImport'
import { readHours } from '../public/business-settings/hours.js'
import { compareProfile } from '../public/business-settings/import.js'
import { answer, FakeWeb, html, PUBLIC, redirect } from './helpers/FakeWeb'

const UNREACHABLE = { status: 422, code: 'website_unreachable', message: 'We couldn’t read that website. Check the address and try again, or use “Other ways to import”.' }

async function web(t: TestContext) {
  const fake = await new FakeWeb().start()
  t.after(() => fake.stop())
  return fake
}

const values = ({ found }: Awaited<ReturnType<typeof importWebsite>>) => {
  const first: Record<string, string> = {}
  for (const { key, value } of found) first[key] ??= value
  return first
}

test('only public addresses pass, in every way of writing them', () => {
  for (const address of [PUBLIC, '1.1.1.1', '100.63.255.255', '100.128.0.1', '172.15.0.1', '172.32.0.1', '2606:4700::1111', '2a00:1450:4001::200e']) assert.equal(isPublicAddress(address), true, address)
  for (const address of [
    '0.0.0.0', '10.1.2.3', '100.64.0.1', '100.100.100.200', '127.0.0.1', '127.255.0.9', '169.254.169.254', '172.16.0.1', '172.31.255.255', '192.168.1.1', '192.0.0.192', '192.0.2.1',
    '192.88.99.1', '198.18.0.1', '198.51.100.1', '203.0.113.9', '224.0.0.1', '239.255.255.250', '240.0.0.1', '255.255.255.255', '168.63.129.16',
    '::', '::1', '::ffff:127.0.0.1', '::ffff:7f00:1', '::ffff:93.184.216.34', '::127.0.0.1', '64:ff9b::a00:1', '64:ff9b:1::1', '100::1', 'fc00::1', 'fd00:ec2::254', 'fe80::1', 'fe80::1%eth0', 'fec0::1', 'ff02::1',
    '2001::1', '2001:db8::1', '2002:7f00:1::', '2002:a00:1::1', '3fff::1', '5f00::1', '4000::1', '', 'localhost', '127.1',
  ]) assert.equal(isPublicAddress(address), false, address)
})

test('addresses must be https, on the usual port, with a real domain name', () => {
  assert.equal(parseWebsiteAddress(' www.FlourHouse.com/home#top ').href, 'https://www.flourhouse.com/home')
  assert.equal(parseWebsiteAddress('http://flourhouse.com').href, 'https://flourhouse.com/')
  assert.equal(parseWebsiteAddress('https://flourhouse.com:443/').href, 'https://flourhouse.com/')
  assert.equal(parseWebsiteAddress('bücher.de').hostname, 'xn--bcher-kva.de')
  for (const address of [
    '', ' ', null, 7, {}, 'bakery', 'localhost', 'localhost:3000', 'http://localhost', 'https://127.0.0.1', '127.0.0.1', 'https://127.1', 'https://0x7f.1', 'https://2130706433', 'https://017700000001', 'https://[::1]', 'https://[::ffff:169.254.169.254]/',
    'flourhouse.com:8080', 'https://flourhouse.com:22', 'http://flourhouse.com:443', 'https://user:pass@flourhouse.com', 'https://user@flourhouse.com', 'ftp://flourhouse.com', 'file:///etc/passwd', 'javascript:alert(1)', 'data:text/html,hi', 'gopher://flourhouse.com',
    'https://metadata.google.internal', 'https://printer.local', 'https://nas.lan', 'https://app.localhost', 'https://flourhouse.com.', 'https://１２７.０.０.１', `https://${'a'.repeat(600)}.com`,
  ]) assert.throws(() => parseWebsiteAddress(address), { status: 422, code: 'website_address' }, String(address))
  assert.throws(() => publicUrl('//169.254.169.254/latest', new URL('https://flourhouse.com')))
})

test('private lookups are refused before any connection, and look the same as a site that is down', async t => {
  const fake = await web(t)
  for (const addresses of [['127.0.0.1'], ['10.0.0.5'], ['169.254.169.254'], ['100.64.1.1'], ['::1'], ['::ffff:10.0.0.1'], ['fd00:ec2::254'], ['fe80::1'], [PUBLIC, '192.168.0.1'], [PUBLIC, '::1'], []]) {
    fake.addresses['flourhouse.com'] = addresses
    await assert.rejects(importWebsite(fake.network, 'flourhouse.com'), UNREACHABLE)
  }
  assert.equal(fake.dialled.length, 0)
  assert.equal(fake.visited.length, 0)
  const refused = { ...fake.network, resolve: async () => { throw Object.assign(new Error('getaddrinfo ENOTFOUND db.internal'), { code: 'ENOTFOUND' }) } }
  await assert.rejects(importWebsite(refused, 'flourhouse.com'), UNREACHABLE)
})

test('the connection goes to the checked address, so a changed lookup can’t redirect it', async t => {
  const fake = await web(t)
  fake.pages['flourhouse.com/'] = '<title>Flour House</title><a href="/contact">Contact</a>'
  fake.pages['flourhouse.com/contact'] = '<a href="tel:+16175550142">Call</a>'
  // Public when robots.txt and the home page are checked, private by the time of the contact page.
  fake.addresses['flourhouse.com'] = [[PUBLIC], ['1.1.1.1'], ['127.0.0.1']]
  const result = await importWebsite(fake.network, 'flourhouse.com')
  assert.deepEqual(fake.dialled.map(({ host, servername, port }) => [host, servername, port]), [[PUBLIC, 'flourhouse.com', 443], ['1.1.1.1', 'flourhouse.com', 443]])
  assert.ok(fake.dialled.every(({ rejectUnauthorized, lookup }) => rejectUnauthorized === true && lookup === undefined))
  assert.deepEqual(fake.visited, ['flourhouse.com/robots.txt', 'flourhouse.com/'])
  assert.equal(values(result).phone, undefined)
  assert.match(result.notes[0], /one page/)
  // Private straight after the first check.
  fake.addresses['flourhouse.com'] = [[PUBLIC], ['10.0.0.1']]
  await assert.rejects(importWebsite(fake.network, 'flourhouse.com'), UNREACHABLE)
})

test('every redirect is checked again, and there can only be a few', async t => {
  const fake = await web(t)
  fake.addresses['inside.com'] = ['10.0.0.1']
  for (const to of [
    'http://127.0.0.1/', 'https://169.254.169.254/latest/meta-data/', 'https://[::1]/', 'http://localhost/', 'https://inside.com/', 'https://user:pass@flourhouse.com/', 'https://flourhouse.com:8443/', 'file:///etc/passwd', 'ftp://flourhouse.com/', '//2130706433/', '',
  ]) {
    fake.pages['flourhouse.com/'] = redirect(to)
    const before = fake.dialled.length
    await assert.rejects(importWebsite(fake.network, 'flourhouse.com'), UNREACHABLE, to)
    assert.equal(fake.dialled.length - before, to ? 2 : 6, to)
  }
  fake.pages['flourhouse.com/'] = redirect('/')
  fake.visited.length = 0
  await assert.rejects(importWebsite(fake.network, 'flourhouse.com'), UNREACHABLE)
  assert.equal(fake.visited.filter(visit => visit === 'flourhouse.com/').length, 5)

  // A normal move to www works, and the new address's own robots file is read first.
  fake.visited.length = 0
  fake.pages['flourhouse.com/'] = redirect('http://www.flourhouse.com/', 301)
  fake.pages['www.flourhouse.com/'] = '<meta property="og:site_name" content="Flour House">'
  assert.equal(values(await importWebsite(fake.network, 'flourhouse.com')).name, 'Flour House')
  assert.deepEqual(fake.visited, ['flourhouse.com/robots.txt', 'flourhouse.com/', 'www.flourhouse.com/robots.txt', 'www.flourhouse.com/'])
})

test('social pages are kept as links and never opened', async t => {
  const fake = await web(t)
  for (const [address, key] of [['https://www.facebook.com/flourhouse', 'facebook'], ['instagram.com/flourhouse', 'instagram'], ['https://www.tiktok.com/@flourhouse', 'tiktok'], ['https://maps.app.goo.gl/abc123', 'google']]) {
    const result = await importWebsite(fake.network, address)
    assert.deepEqual(result.found.map(row => row.key), [key])
    assert.match(result.notes[0], /doesn’t let us read pages automatically/)
  }
  assert.deepEqual((await importWebsite(fake.network, 'https://www.yelp.com/biz/flour-house')).found, [])
  assert.equal(fake.lookups.length, 0)
  fake.pages['flourhouse.com/'] = redirect('https://www.facebook.com/flourhouse')
  assert.deepEqual((await importWebsite(fake.network, 'flourhouse.com')).found.map(row => row.value), ['https://www.facebook.com/flourhouse'])
  fake.pages['flourhouse.com/'] = `<a href="/about">About</a><a href="https://www.facebook.com/flourhouse?ref=x">Facebook</a><a href="https://www.facebook.com/sharer/sharer.php?u=x">Share</a>
    <a href="https://www.instagram.com/p/abc/">Post</a><a href="https://www.instagram.com/flourhouse/">Instagram</a><a href="https://www.instagram.com/wix">Wix</a><a href="https://policies.google.com/privacy">Privacy</a>`
  fake.pages['flourhouse.com/about'] = redirect('https://www.instagram.com/flourhouse/')
  const found = (await importWebsite(fake.network, 'flourhouse.com')).found.map(row => row.value)
  assert.deepEqual(found, ['https://flourhouse.com/', 'https://www.facebook.com/flourhouse', 'https://www.instagram.com/flourhouse/'])
  assert.deepEqual([...new Set(fake.lookups)], ['flourhouse.com'])
})

test('robots.txt is obeyed, and an unreadable one means stay out', async t => {
  const fake = await web(t)
  fake.pages['flourhouse.com/'] = '<title>Flour House</title><a href="/contact">Contact</a><a href="/about-us">About</a>'
  fake.pages['flourhouse.com/contact'] = '<a href="tel:6175550142">Call</a>'
  fake.pages['flourhouse.com/about-us'] = '<a href="mailto:hi@flourhouse.com">Email</a>'
  fake.pages['flourhouse.com/robots.txt'] = answer(200, 'User-agent: *\nDisallow: /contact', { 'Content-Type': 'text/plain' })
  const partial = values(await importWebsite(fake.network, 'flourhouse.com'))
  assert.deepEqual([partial.phone, partial.email], [undefined, 'hi@flourhouse.com'])
  assert.ok(!fake.visited.includes('flourhouse.com/contact'))
  for (const file of ['User-agent: *\nDisallow: /', 'User-agent: doughforge\nDisallow: /\n\nUser-agent: *\nAllow: /']) {
    fake.pages['flourhouse.com/robots.txt'] = answer(200, file)
    fake.visited.length = 0
    await assert.rejects(importWebsite(fake.network, 'flourhouse.com'), { code: 'website_not_allowed' })
    assert.deepEqual(fake.visited, ['flourhouse.com/robots.txt'])
  }
  for (const reply of [answer(500), answer(503), answer(429), redirect('http://127.0.0.1/robots.txt'), redirect('https://www.facebook.com/robots.txt')]) {
    fake.pages['flourhouse.com/robots.txt'] = reply
    await assert.rejects(importWebsite(fake.network, 'flourhouse.com'), UNREACHABLE)
  }
  for (const status of [401, 403, 404, 410]) {
    fake.pages['flourhouse.com/robots.txt'] = answer(status)
    assert.equal(values(await importWebsite(fake.network, 'flourhouse.com')).name, 'Flour House')
  }

  const allowed = (rules: string, url: string) => robotsAllow(parseRobots(rules, 'DoughForge'), new URL(url, 'https://flourhouse.com'))
  assert.equal(allowed('User-agent: *\nDisallow: /a\nAllow: /a/b', '/a/b/c'), true)
  assert.equal(allowed('User-agent: *\nDisallow: /a\nAllow: /a/b', '/a/c'), false)
  assert.equal(allowed('User-agent: *\nDisallow: /*.php$', '/x/y.php'), false)
  assert.equal(allowed('User-agent: *\nDisallow: /*.php$', '/x/y.php?z'), true)
  assert.equal(allowed('User-agent: other\nUser-agent: DOUGHFORGE/2 # us\nDisallow: /x', '/x'), false)
  assert.equal(allowed('User-agent: other\nDisallow: /', '/x'), true)
  assert.equal(allowed('User-agent: *\nDisallow:', '/x'), true)
  assert.equal(allowed('User-agent: *\r\nDisallow: /caf%c3%a9', '/café'), false)
  const started = Date.now()
  allowed(`User-agent: *\n${`Disallow: /${'*a'.repeat(240)}$\n`.repeat(4000)}`, `/${'a'.repeat(1500)}b`)
  assert.ok(Date.now() - started < 3000)
})

test('size, time and page type are limited', async t => {
  const fake = await web(t)
  const top = '<title>Flour House</title>'
  // An endless page. Reading stops at the limit and what came first is used.
  let sent = 0
  fake.pages['flourhouse.com/'] = (_request, response) => {
    response.writeHead(200, { 'Content-Type': 'text/html' }).write(top)
    const more = () => { while (!response.destroyed && response.write('x'.repeat(65_536))) sent += 65_536 }
    response.on('drain', more)
    more()
  }
  assert.equal(values(await importWebsite(fake.network, 'flourhouse.com')).name, 'Flour House')
  assert.ok(sent < MAX_BYTES * 10, String(sent))
  // A small file that unpacks to 100 MB.
  const bomb = gzipSync(Buffer.concat([Buffer.from(top), Buffer.alloc(100_000_000, 32)]))
  fake.pages['flourhouse.com/'] = (_request, response) => { response.writeHead(200, { 'Content-Type': 'text/html', 'Content-Encoding': 'gzip' }).end(bomb) }
  assert.equal(values(await importWebsite(fake.network, 'flourhouse.com')).name, 'Flour House')

  for (const reply of [
    answer(200, top, { 'Content-Type': 'application/pdf' }), answer(200, '{"a":1}', { 'Content-Type': 'application/json' }), answer(200, top), answer(200, top, { 'Content-Type': 'text/html', 'Content-Encoding': 'gzip' }),
    answer(200, top, { 'Content-Type': 'text/html', 'Content-Encoding': 'mystery' }), answer(404, top), answer(500, 'SECRET stack trace'), answer(200, top, { 'Content-Type': 'text/html', 'X-Big': 'x'.repeat(40_000) }),
  ]) {
    fake.pages['flourhouse.com/'] = reply
    await assert.rejects(importWebsite(fake.network, 'flourhouse.com'), UNREACHABLE)
  }

  const quickly = async (work: Promise<unknown>) => {
    const started = Date.now()
    await assert.rejects(work, UNREACHABLE)
    assert.ok(Date.now() - started < 2000)
  }
  // Never answers, then sends one letter at a time, then a lookup that hangs.
  fake.pages['flourhouse.com/'] = () => undefined
  await quickly(importWebsite(fake.network, 'flourhouse.com', 400))
  fake.pages['flourhouse.com/'] = (_request, response) => {
    response.writeHead(200, { 'Content-Type': 'text/html' })
    const timer = setInterval(() => response.write('<'), 50)
    response.on('close', () => clearInterval(timer))
  }
  await quickly(importWebsite(fake.network, 'flourhouse.com', 400))
  await quickly(importWebsite({ ...fake.network, resolve: () => new Promise(() => undefined) }, 'flourhouse.com', 400))
})

test('requests are honest, carry nothing from the user, and stay few', async t => {
  const fake = await web(t)
  const kinds = ['contact', 'about', 'hours', 'locations', 'visit-us', 'our-story', 'contact-form', 'find-us']
  fake.pages['flourhouse.com/'] = `${kinds.map(kind => `<a href="/${kind}">${kind}</a>`).join('')}<a href="/contact#map">Map</a><a href="/about.pdf">About</a><a href="https://elsewhere.com/contact">Contact</a><a href="/contact" onclick="x">Again</a>`
  for (const kind of kinds) fake.pages[`flourhouse.com/${kind}`] = (_request, response) => { response.writeHead(200, { 'Content-Type': 'text/html', 'Set-Cookie': 'track=1' }).end('hello') }
  await importWebsite(fake.network, 'flourhouse.com')
  assert.deepEqual(fake.visited, ['/robots.txt', '/', '/contact', '/hours', '/locations', '/about'].map(page => `flourhouse.com${page}`))
  for (const headers of fake.headers) {
    assert.equal(headers['user-agent'], USER_AGENT)
    assert.deepEqual(Object.keys(headers).sort(), ['accept', 'accept-encoding', 'connection', 'host', 'user-agent'])
  }
  assert.match(USER_AGENT, /^DoughForge\//)
})

const BAKERY = `<!doctype html><html><head><title>Home | Flour House</title>
  <meta name="description" content="Sourdough &amp; pies">
  <script type="application/ld+json">{"@context":"https://schema.org","@graph":[{"@type":"WebSite","name":"Wrong"},{"@type":"Bakery","name":"Flour House Bakery","telephone":"(617) 555-0142",
    "address":{"@type":"PostalAddress","streetAddress":"12 Mill St","addressLocality":"Salem","addressRegion":"MA","postalCode":"01970"},
    "openingHoursSpecification":[{"dayOfWeek":["https://schema.org/Tuesday","Wednesday","Thursday","Friday"],"opens":"07:00","closes":"15:00"},{"dayOfWeek":"Saturday","opens":"08:00:00","closes":"13:00:00"},
      {"dayOfWeek":"Friday","opens":"00:00","closes":"00:00","validFrom":"2026-12-25","validThrough":"2026-12-25"}],
    "sameAs":["https://www.instagram.com/flourhouse","https://www.yelp.com/biz/flour-house"]}]}</script></head>
  <body><a href="https://flourhouse.square.site/order?ref=home">Order Online</a><a href="mailto:Hello@flourhouse.com?subject=Hi">Email us</a><p>Bakery phone 617-555-0199</p></body></html>`

test('a typical bakery site gives name, contact details, address, hours and links, each with its page', async t => {
  const fake = await web(t)
  fake.pages['flourhouse.com/'] = `${BAKERY}<a href="/contact">Contact</a>`
  fake.pages['flourhouse.com/contact'] = '<address>12 Mill St<br>Salem, MA 01970</address><a href="tel:+1-617-555-0142">Call</a>'
  const result = await importWebsite(fake.network, 'flourhouse.com')
  assert.deepEqual(values(result), {
    website: 'https://flourhouse.com/', name: 'Flour House Bakery', phone: '6175550142', address: '12 Mill St, Salem, MA, 01970', hours: 'Tue–Fri 7 am–3 pm\nSat 8 am–1 pm',
    instagram: 'https://www.instagram.com/flourhouse', orderUrl: 'https://flourhouse.square.site/order', email: 'hello@flourhouse.com', about: 'Sourdough & pies',
  })
  assert.ok(result.found.every(({ source, from }) => source === 'Bakery website' && from))
  // The contact page repeats the phone and address in other forms, so only the first of each is kept.
  assert.deepEqual(result.found.filter(({ key }) => ['phone', 'address'].includes(key)).map(({ value, from }) => [value, from]), [['6175550142', 'home page'], ['12 Mill St, Salem, MA, 01970', 'home page'], ['6175550199', 'home page']])
  assert.deepEqual(result.notes, [])
})

const read = (body: string) => values(readWebsitePages([{ url: new URL('https://flourhouse.com/'), html: body }]))
const hoursOf = (body: string) => readWebsitePages([{ url: new URL('https://flourhouse.com/'), html: body }]).found.filter(({ key }) => key === 'hours').map(({ value, unsure }) => [value, !!unsure])

test('hours are used only when they have one meaning', () => {
  assert.deepEqual(hoursOf('<table><tr><td>Tuesday &ndash; Friday</td><td>7am - 3pm</td></tr><tr><td>Sunday</td><td>Closed</td></tr></table>'), [['Tue–Fri 7 am–3 pm\nSun closed', false]])
  assert.deepEqual(hoursOf('<dl><dt>Mon</dt><dd>8:30 a.m. to 4 p.m.</dd></dl>'), [['Mon 8:30 am–4 pm', false]])
  assert.deepEqual(hoursOf('<p>Tue-Sat 8-4</p>'), [['Tue-Sat 8-4', true]])
  assert.deepEqual(hoursOf('<p>Mon 9am-5pm</p><p>Mon 10am-6pm</p>'), [['Mon 9am-5pm\nMon 10am-6pm', true]])
  assert.deepEqual(hoursOf('<p>Saturday March 4</p><p>Sunday bread is best</p>'), [])
  assert.deepEqual(hoursOf('<script type="application/ld+json">{"@type":"Bakery","openingHoursSpecification":[{"dayOfWeek":"Monday","opens":"09:00"}]}</script>'), [['Mon hours unclear', true]])
  // Clear hours win over unclear ones.
  assert.deepEqual(hoursOf('<script type="application/ld+json">{"@type":"Bakery","openingHours":"Mo-Fr 09:00-17:00"}</script><p>Mon-Fri 9-5</p>'), [['Mon–Fri 9 am–5 pm', false]])
  for (const [raw, text] of [['Mon 8–4 pm', 'Mon 8 am–4 pm'], ['Daily 7am to noon', 'Mon–Sun 7 am–12 pm'], ['Mon 09:00–12:00\nMon 13:00–18:00', 'Mon 9 am–12 pm, 1 pm–6 pm'], ['Monday: 09:00–17:00\nTuesday: Closed', 'Mon 9 am–5 pm\nTue closed']]) {
    assert.deepEqual(readHours(raw), { text, sure: true })
  }
  for (const raw of ['Mon 9–5', 'Fri 7-9pm', 'Fri 18:00–02:00', 'Mon 00:00–00:00', 'Mon 8am-11', 'Sat 9am-1pm or sold out', 'Mon 25:00-26:00', 'by appointment', '']) assert.equal(readHours(raw).sure, false, raw)
})

test('hostile and broken pages are read as plain text, quickly', () => {
  assert.deepEqual(read(''), { website: 'https://flourhouse.com/' })
  const found = read(`<title>&lt;img src=x onerror=alert(1)&gt; Flour House</title><script>document.write('<a href="tel:6175550142">')</script><style>a{content:"b@c.com"}</style>
    <!-- <a href="mailto:hidden@flourhouse.com"> --><a href="javascript:alert(1)">Order now</a><a href="mailto:<script>@x.com">x</a><a href="tel:<b>1</b>">x</a>
    <a href='https://user:pass@facebook.com/flourhouse'>x</a><a href="https://facebook.com.evil.com/flourhouse">x</a><textarea>real@flourhouse.com</textarea>
    <script type="application/ld+json">{"@type":"Bakery","name":"A\u202Eb","telephone":["bad",{"x":1},null],"description":"<b>Good</b> bread","address":{"streetAddress":{"a":1}},"__proto__":{"email":"no@flourhouse.com"},"constructor":"x"}</script>
    <script type="application/ld+json">{broken</script><script type="application/ld+json">${'['.repeat(100_000)}</script>`)
  assert.deepEqual(found, { website: 'https://flourhouse.com/', name: 'A b', about: 'Good bread' })
  assert.doesNotMatch(JSON.stringify(readWebsitePages([{ url: new URL('https://flourhouse.com/'), html: found.name }])), /[<>\u202e]/)
  assert.equal(({} as Record<string, unknown>).email, undefined)
  // Website builders' own sample text isn't the bakery's.
  assert.deepEqual(read('<p>123-456-7890</p><p>info@mysite.com</p><p>500 Terry Francois Street, San Francisco, CA 94158</p>'), { website: 'https://flourhouse.com/' })

  for (const [name, part] of [
    ['open tags', '<a '], ['spaces', '<a                    '], ['quotes', '<a b="'], ['mixed quotes', `<a b="'<a c='"`], ['comments', '<!--'], ['scripts', '<script'], ['data', '<script type="application/ld+json">'],
    ['brackets', '<'], ['entities', '&#'], ['streets', '1 A 2 B, Salem, MA 0197 '], ['street lines', '<p>1 A1 Bbbb Cccc Dddd, Eeee MA 0197</p>'], ['phones', '<p>(617) 555-014</p>'], ['emails', `<p>${'a.'.repeat(90)}@</p>`], ['days', '<p>Mon </p>'],
    ['addresses', '<address>'], ['links', '<a href=/contact>x'], ['rows', '<tr><td>Mon<td>9am-5pm'],
  ]) {
    const started = Date.now()
    read(part.repeat(Math.ceil(MAX_BYTES / part.length)))
    assert.ok(Date.now() - started < 3000, `${name} took ${Date.now() - started} ms`)
  }
  assert.deepEqual(readHtml('a < b <a href=x>c</a> 3 <4').links, [{ href: 'x', text: 'c' }])
})

test('new values are ready to import, clashes keep the current value, and matches are left out', () => {
  const { found } = readWebsitePages([{ url: new URL('https://flourhouse.com/'), html: BAKERY }])
  const rows = compareProfile(found, { name: 'My bakery', phone: '617-555-0142', hours: 'Tuesday: 07:00–15:00\nWednesday: 07:00–15:00\nThursday: 07:00–15:00\nFriday: 07:00–15:00\nSaturday: 08:00–13:00', email: '' })
  const byKey = new Map(rows.map(row => [row.key, row]))
  assert.deepEqual([byKey.get('name')?.conflict, byKey.get('name')?.current], [true, 'My bakery'])
  assert.equal(byKey.get('email')?.conflict, false)
  assert.ok(!byKey.has('hours'))
  assert.deepEqual(rows.filter(({ key }) => key === 'phone').map(({ value }) => value), ['6175550199'])
})

// ---- The Bakery site import, which reads one page with the same reader ----

const owner: WorkspaceActor = { userId: 'site-owner', email: 'owner@example.test', name: 'Owner' }
const MENU = '<title>Flour House</title><meta name="description" content="Bread in Salem."><p>Saturday 8-1. Find us in Salem, MA.</p><h2>Rye loaf</h2><p>$9.50</p><img src="https://cdn.flourhouse.com/rye.jpg"><a href="/contact">Contact</a>'

async function site(t: TestContext) {
  const fake = await web(t)
  const store = new MemoryWorkspaceStore()
  const { bakery, membership } = await completeOnboarding(store, owner, KAY_AND_ROSE_PILOT_FIXTURE)
  const taken: string[][] = []
  const limits: ImportLimits = { take: async (...who) => { taken.push(who); return taken.length <= 6 } }
  const readPage = sitePageReader(async () => limits, fake.network)
  const preview = (url: string, actor = owner, html = '') => previewWebsiteImport(store, actor, { url, html }, bakery.id, {}, readPage)
  return { fake, store, bakery, membership, taken, readPage, preview }
}

test('the Bakery site import gives the same results through the safe reader, and never opens images', async t => {
  const { fake, store, bakery, taken, readPage, preview } = await site(t)
  fake.pages['flourhouse.com/menu'] = redirect('https://www.flourhouse.com/menu')
  fake.pages['www.flourhouse.com/menu'] = MENU
  const result = await preview('https://flourhouse.com/menu')
  assert.deepEqual(result, parseWebsiteHtml(MENU, 'https://www.flourhouse.com/menu'))
  assert.deepEqual([result.name, result.intro, result.menuCues[0].priceCents, result.photoUrls], ['Flour House', 'Bread in Salem.', 950, ['https://cdn.flourhouse.com/rye.jpg']])
  assert.deepEqual(fake.visited, ['flourhouse.com/robots.txt', 'flourhouse.com/menu', 'www.flourhouse.com/robots.txt', 'www.flourhouse.com/menu'])
  const applied = await applyWebsiteImport(store, owner, { url: 'https://flourhouse.com/menu', html: '' }, bakery.id, {}, readPage)
  assert.deepEqual(applied.createdItems, ['Rye loaf'])
  assert.equal((await store.getBakery(bakery.id))?.storefront.importedFromUrl, 'https://www.flourhouse.com/menu')
  assert.deepEqual(taken, [[owner.userId, bakery.id], [owner.userId, bakery.id]])
  // Pasted text needs no connection and doesn't use up a try.
  fake.visited.length = 0
  assert.equal((await preview('https://flourhouse.com', owner, MENU)).name, 'Flour House')
  assert.deepEqual([fake.visited.length, taken.length], [0, 2])
})

test('the Bakery site import refuses private networks, blocked pages, other file types and too many tries', async t => {
  const { fake, store, bakery, membership, taken, preview } = await site(t)
  for (const url of ['http://flourhouse.com', 'https://127.0.0.1/', 'https://localhost/', 'https://[::1]/', 'https://metadata.google.internal/', 'https://flourhouse.com:8443/', 'https://me:pw@flourhouse.com/', 'nonsense']) {
    assert.throws(() => parseWebsiteImportInput({ url }), { status: 400 }, url)
    await assert.rejects(preview(url), { status: 400 }, url)
  }
  assert.equal(taken.length, 0)
  const unreachable = { status: 422, code: 'website_unreachable', message: 'We couldn’t read that page. Check the address and try again, or paste the page’s HTML.' }
  fake.addresses['inside.com'] = ['169.254.169.254']
  await assert.rejects(preview('https://inside.com/'), unreachable)
  fake.pages['flourhouse.com/'] = redirect('https://inside.com/latest/meta-data/')
  await assert.rejects(preview('https://flourhouse.com/'), unreachable)
  fake.pages['flourhouse.com/'] = answer(200, '%PDF', { 'Content-Type': 'application/pdf' })
  await assert.rejects(preview('https://flourhouse.com/'), unreachable)
  // The first lookup is public, the next one isn't.
  fake.pages['flourhouse.com/'] = MENU
  fake.addresses['flourhouse.com'] = [[PUBLIC], ['10.0.0.1']]
  await assert.rejects(preview('https://flourhouse.com/'), unreachable)
  fake.addresses['flourhouse.com'] = [PUBLIC]
  fake.pages['flourhouse.com/robots.txt'] = answer(200, 'User-agent: *\nDisallow: /')
  await assert.rejects(preview('https://flourhouse.com/'), { status: 422, code: 'website_not_allowed' })
  await assert.rejects(preview('https://www.facebook.com/flourhouse'), { status: 422, code: 'website_not_allowed' })
  const visits = fake.visited.length
  await assert.rejects(preview('https://flourhouse.com/'), { status: 429, code: 'import_limit' })

  // Someone who can't edit the site can't make the server read anything or use up tries.
  taken.length = 0
  store.seedMembership({ ...membership, id: 'site-employee', userId: 'employee', role: 'employee' })
  await assert.rejects(preview('https://flourhouse.com/', { ...owner, userId: 'employee' }), { status: 403 })
  await assert.rejects(preview('https://flourhouse.com/', { ...owner, userId: 'stranger' }), { status: 403 })
  await assert.rejects(previewWebsiteImport(store, owner, { url: 'https://flourhouse.com/', html: '' }, bakery.id, { DOUGHFORGE_KILL_SWITCH: 'website-import' }), { status: 503 })
  await assert.rejects(previewWebsiteImport(store, owner, { url: 'https://flourhouse.com/', html: '' }, bakery.id, {}), { status: 400 })
  assert.deepEqual([fake.visited.length, taken.length], [visits, 0])
  fake.pages['flourhouse.com/robots.txt'] = answer(404)
  fake.pages['flourhouse.com/'] = () => undefined
  const started = Date.now()
  await assert.rejects(readWebsitePage(fake.network, new URL('https://flourhouse.com/'), 400), unreachable)
  assert.ok(Date.now() - started < 2000)
})

test('the Bakery site parser reads hostile pages quickly', () => {
  for (const part of ['<script', '<style>', '<', '<>', '<meta ', '<meta property="og:title" ', '<meta name="description" content="', '<h2>', '<h2', '<h2></h2>', '<img ', '<img src="https:', '<title>', '<h1>', '&amp;', 'in Salem', 'Monday ', ' ']) {
    for (const end of ['', '>', '"']) {
      const started = Date.now()
      parseWebsiteHtml(part.repeat(Math.floor(511_000 / part.length)) + end)
      assert.ok(Date.now() - started < 3000, `${part} took ${Date.now() - started} ms`)
    }
  }
  assert.throws(() => parseWebsiteHtml('x'.repeat(512_001)), { status: 400 })
})

test('the fetcher has no test switch, and nothing outside the signed-in route can reach it', () => {
  const file = (name: string) => readFileSync(path.join(__dirname, '..', name), 'utf8')
  for (const name of ['publicFetch', 'publicUrl', 'website', 'robots', 'html', 'importProfile', 'sitePage', 'server']) assert.doesNotMatch(file(`lib/business-settings/${name}.ts`), /process\.env|NODE_ENV/)
  const route = file('app/api/workspace/settings/import/route.ts')
  assert.ok(route.indexOf('await requireWorkspaceActor()') < route.indexOf('readSettingsRequest(request)'))
  assert.match(route, /network: publicNetwork/)
  assert.match(file('lib/business-settings/server.ts'), /sitePageReader\(importLimits, publicNetwork\)/)
  for (const name of ['import', 'import/apply']) assert.match(file(`app/api/workspace/site/${name}/route.ts`), /await requireWorkspaceActor\(\)[\s\S]*process\.env, readSitePage\)/)
  assert.doesNotMatch(file('lib/workspace/websiteImport.ts'), /\bfetch\(/)
  for (const name of ['sample', 'demo', 'editor', 'panel', 'review']) assert.doesNotMatch(file(`public/business-settings/${name}.js`), /fetch\(|\/api\/|innerHTML|insertAdjacentHTML/)
})
