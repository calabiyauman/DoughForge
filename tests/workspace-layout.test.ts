import assert from 'node:assert/strict'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import test from 'node:test'
import { filterChats, labelFor, sortChats, titleFrom, cleanTitle, type ChatSummary } from '../lib/assistant/chats'
import { AREA_STYLE, areaOfPage, AREAS } from '../lib/workspace/areas'
import { currentGroup, movedSection, workspaceNavigation } from '../lib/workspace/navigation'
import { MEMBERSHIP_ROLES } from '../lib/workspace/types'

const read = (file: string) => readFileSync(file, 'utf8')

test('the menu has seven main items, and every link opens a real page once', () => {
  const groups = workspaceNavigation('owner')
  assert.deepEqual(groups.map(({ label }) => label), ['Home', 'Orders', 'Kitchen', 'Products', 'Marketing', 'Sales and reports', 'Settings'])
  const pages = groups.flatMap(group => group.pages.map(({ href }) => href))
  assert.equal(new Set(pages).size, pages.length)
  for (const href of pages) {
    assert.ok(existsSync(`app${href}/page.tsx`), href)
    assert.equal(currentGroup(groups, href)?.pages.some(page => page.href === href), true)
  }
  // Nothing is left out of the menu, apart from the old assistant address, which goes to Home.
  const all = (readdirSync('app/workspace', { recursive: true }) as string[]).map(file => file.replace(/\\/g, '/')).filter(file => file.endsWith('page.tsx'))
    .map(file => `/workspace/${file}`.replace(/\/page\.tsx$/, ''))
  assert.deepEqual(all.filter(path => !pages.includes(path)), ['/workspace/assistant'])
  assert.match(read('app/workspace/assistant/page.tsx'), /redirect\('\/workspace'\)/)
})

test('the menu leaves out settings a role can’t use, and the admin area is never part of it', () => {
  const settings = (role: (typeof MEMBERSHIP_ROLES)[number]) => workspaceNavigation(role).find(({ id }) => id === 'settings')?.pages.map(({ href }) => href) ?? []
  assert.ok(settings('owner').includes('/workspace/settings/backup'))
  for (const href of ['/workspace/onboarding', '/workspace/settings', '/workspace/settings/backup']) assert.ok(!settings('employee').includes(href), href)
  assert.ok(settings('employee').includes('/workspace/support'))
  for (const role of MEMBERSHIP_ROLES) assert.doesNotMatch(JSON.stringify(workspaceNavigation(role)), /admin/i)
})

test('only the server decides who gets the admin link, and no browser code mentions it', () => {
  assert.match(read('app/workspace/layout.tsx'), /admin=\{isSiteOwner\(actor\.userId\) \? <AdminLink \/> : null\}/)
  assert.doesNotMatch(read('components/workspace/shell/AdminLink.tsx'), /use client/)
  for (const file of ['SignedInShell.tsx', 'WorkspaceShell.tsx']) assert.doesNotMatch(read(`components/workspace/shell/${file}`), /AdminLink|\/admin/)
})

test('links to sections of the old one-page overview go to the page they moved to', () => {
  const pages = workspaceNavigation('owner').flatMap(group => group.pages.map(({ href }) => href))
  for (const hash of ['#catalog', '#campaigns', '#saved-drafts', '#manual-draft', '#requests', '#sales-import']) {
    const target = movedSection(hash)
    assert.ok(target && pages.includes(target.split('#')[0]), hash)
  }
  for (const hash of ['', '#ask', '#constructor', '#toString']) assert.equal(movedSection(hash), null)
  // Our own pages link straight to the new address.
  const sources = ['app', 'components', 'lib', 'public'].flatMap(root => (readdirSync(root, { recursive: true }) as string[])
    .filter(file => /\.(tsx?|js|html)$/.test(file)).map(file => `${root}/${file}`))
  for (const file of sources) {
    if (!file.endsWith('MovedSections.tsx')) assert.doesNotMatch(read(file), /\/workspace#/, file)
  }
})

function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map(at => parseInt(hex.slice(at, at + 2), 16) / 255).map(value => value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4)
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}
function contrast(a: string, b: string): number {
  const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x)
  return (light + 0.05) / (dark + 0.05)
}

test('area colors are readable on their own tint and on white, and always come with an icon and a name', () => {
  assert.equal(new Set(AREAS.map(area => AREA_STYLE[area].label)).size, AREAS.length)
  for (const area of AREAS) {
    const { color, soft } = AREA_STYLE[area]
    assert.ok(contrast(color, soft) >= 4.5, `${area} on its tint`)
    assert.ok(contrast(color, '#ffffff') >= 4.5, `${area} on white`)
  }
  assert.match(read('components/workspace/Area.tsx'), /<AreaIcon[^>]*\/>\{?.*label/)
})

test('a chat’s label comes from the page it began on, then from what the assistant used', () => {
  assert.equal(areaOfPage('/workspace/kitchen/recipes'), 'kitchen')
  assert.equal(areaOfPage('/workspace/settings'), 'general')
  assert.equal(areaOfPage('/somewhere/else'), 'general')
  assert.equal(labelFor('kitchen', []), 'kitchen')
  assert.equal(labelFor('kitchen', ['get_bakery_profile']), 'kitchen')
  assert.equal(labelFor('general', ['list_catalog', 'propose_campaign_draft']), 'marketing')
})

test('titles come from the first message, and the list pins, searches and filters', () => {
  assert.equal(titleFrom('  What do\nwe bake?  '), 'What do we bake?')
  assert.ok(titleFrom('word '.repeat(40)).length <= 61)
  assert.equal(cleanTitle('  Holiday plan '), 'Holiday plan')
  for (const bad of ['', '   ', 'x'.repeat(81), 'two\nlines', 5, null]) assert.equal(cleanTitle(bad), null)

  const chat = (id: string, changes: Partial<ChatSummary>): ChatSummary =>
    ({ id, title: id, area: 'general', areaChosen: false, pinned: false, lastUsedAt: '2027-01-01T00:00:00.000Z', ...changes })
  const chats = [
    chat('old pinned', { pinned: true, lastUsedAt: '2026-01-01T00:00:00.000Z' }), chat('Easter BUNS', { area: 'marketing' }),
    chat('newest', { lastUsedAt: '2027-02-01T00:00:00.000Z' }),
  ]
  assert.deepEqual(sortChats(chats).map(({ id }) => id), ['old pinned', 'newest', 'Easter BUNS'])
  assert.deepEqual(filterChats(chats, 'buns', '').map(({ id }) => id), ['Easter BUNS'])
  assert.deepEqual(filterChats(chats, '', 'marketing').map(({ id }) => id), ['Easter BUNS'])
  assert.deepEqual(filterChats(chats, 'newest', 'marketing'), [])
})
