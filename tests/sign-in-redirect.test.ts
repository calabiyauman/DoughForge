import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'
import test from 'node:test'
import { betterAuth } from 'better-auth'
import { memoryAdapter } from 'better-auth/adapters/memory'
import { safeNextPath } from '../lib/safeNextPath'

const root = path.join(__dirname, '..')
const read = (file: string) => readFileSync(path.join(root, file), 'utf8')

const SAFE = [
  '/', '/workspace', '/workspace/shop', '/workspace/shop#requests', '/workspace/connections?square=connected', '/admin/early-access',
  '/recipe-lab?topic=caf%C3%A9+%26+cake&video=abc', '/workspace?back=%2Fshop%2F&note=a%5Cb%0A#saved-drafts', '/shop?link=https://example.com//x',
  '/site/caf%C3%A9', '/site/a%20b', '/site/v1.2..3',
]
const UNSAFE: Record<string, string[]> = {
  absolute: ['https://evil.example', 'http://evil.example/workspace', 'HTTPS://evil.example', 'https:evil.example', 'ftp://evil.example'],
  'other site without a scheme': ['//evil.example', '///evil.example', '//evil.example/workspace', '/workspace//evil.example'],
  backslashes: ['/\\evil.example', '\\\\evil.example', '\\/evil.example', '/workspace\\..\\x', '/workspace?x=\\'],
  encoded: ['/%2Fevil.example', '/%2f%2fevil.example', '/%5Cevil.example', '/%5c%5cevil.example', '%2F%2Fevil.example', '/%252Fevil.example', '/%25255Cevil.example'],
  'dot segments': ['/.//evil.example', '/x/..//evil.example', '/..', '/%2e%2e/%2fevil.example', '/x/%2E%2E'],
  'control characters': ['/\t/evil.example', '/\n/evil.example', '/\r\nx', '/\u0000', '/\u007f', '/\u0085', '/%09/evil.example', '/%0d%0aLocation:x', '\t//evil.example', '/x?\n'],
  scripts: ['javascript:alert(1)', 'JavaScript:alert(1)', ' javascript:alert(1)', 'java\nscript:alert(1)', 'data:text/html,x', 'vbscript:x'],
  'not a path': ['', ' ', 'workspace', ' /workspace', '?x', '#x', '.', '@evil.example'],
  malformed: ['/%', '/%zz', '/%ff'],
}

test('sign-in keeps ordinary paths, with their query and hash', () => {
  for (const value of SAFE) {
    assert.equal(safeNextPath(value), value)
    assert.equal(new URL(value, 'https://doughforge.example').origin, 'https://doughforge.example')
  }
})

for (const [kind, values] of Object.entries(UNSAFE)) {
  test(`sign-in refuses: ${kind}`, () => {
    for (const value of values) {
      assert.equal(safeNextPath(value), '/workspace', JSON.stringify(value))
      // As it arrives in a link, after the browser decodes the query once.
      const linked = new URLSearchParams(`next=${encodeURIComponent(value)}`).get('next')
      assert.equal(safeNextPath(linked), '/workspace', JSON.stringify(value))
    }
  })
}

test('a missing or repeated next has a safe answer', () => {
  for (const value of [null, undefined, ['/workspace/shop', '//evil.example'], {}, 1]) assert.equal(safeNextPath(value), '/workspace')
  assert.equal(safeNextPath('//evil.example', '/workspace/onboarding'), '/workspace/onboarding')
})

test('every page that reads next uses the shared check', () => {
  function sources(folder: string): string[] {
    return readdirSync(path.join(root, folder), { withFileTypes: true }).flatMap((entry) => {
      const file = `${folder}/${entry.name}`
      return entry.isDirectory() ? sources(file) : /\.tsx?$/.test(entry.name) ? [file] : []
    })
  }
  for (const file of ['app', 'components', 'lib'].flatMap(sources)) {
    const text = read(file)
    const reads = text.match(/get\(['"]next['"]\)|searchParams\.next\b/g)?.length ?? 0
    const checked = text.match(/safeNextPath\([^;\n]*(get\(['"]next['"]\)|searchParams\.next\b)/g)?.length ?? 0
    assert.equal(checked, reads, file)
  }
  assert.match(read('app/sign-in/SignInForm.tsx'), /router\.push\(safeNextPath\(searchParams\.get\('next'\)\)\)/)
})

// Better Auth has its own redirect option, callbackURL. Our pages don't send one, but its API accepts it.
test('Better Auth refuses a callbackURL on another site', async () => {
  const auth = betterAuth({
    secret: 'made-up-secret-for-tests-only-0000000', baseURL: 'https://doughforge.example', emailAndPassword: { enabled: true },
    database: memoryAdapter({ user: [], session: [], account: [], verification: [] }), logger: { disabled: true }, rateLimit: { enabled: false },
  })
  const post = (route: string, body: object) => auth.handler(new Request(`https://doughforge.example/api/auth${route}`, {
    method: 'POST', headers: { 'content-type': 'application/json', origin: 'https://doughforge.example' }, body: JSON.stringify(body),
  }))
  const person = { email: 'alex@example.com', password: 'made-up-password' }
  assert.equal((await post('/sign-up/email', { ...person, name: 'Alex' })).status, 200)
  assert.equal((await post('/sign-in/email', { ...person, callbackURL: '/workspace?a=b#c' })).status, 200)
  for (const callbackURL of ['https://evil.example', '//evil.example', '/\\evil.example', '/%5Cevil.example', '/%2F%2Fevil.example', 'javascript:alert(1)']) {
    assert.equal((await post('/sign-in/email', { ...person, callbackURL })).status, 403, callbackURL)
    assert.equal((await post('/sign-up/email', { ...person, name: 'Alex', callbackURL })).status, 403, callbackURL)
  }
  // These settings would loosen that check.
  assert.doesNotMatch(read('lib/auth.ts'), /trustedOrigins|disableOriginCheck|disableCSRFCheck/)
})
