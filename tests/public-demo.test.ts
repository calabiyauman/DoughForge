import assert from 'node:assert/strict'
import nodeCrypto from 'node:crypto'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'
import test from 'node:test'
import nodeUtil from 'node:util'
import ts from 'typescript'
import { sectionFromHash, SECTIONS, TOUR } from '../components/demo/sections'
import { createDemoAssistant, EXAMPLES } from '../lib/demo/assistant'
import { createDemoWorld, demoRequest, readDemo, type DemoWorld } from '../lib/demo/backend'
import { createHash, randomUUID } from '../lib/demo/browser/crypto'
import { isDeepStrictEqual } from '../lib/demo/browser/util'

const root = path.join(__dirname, '..')
const read = (file: string) => readFileSync(path.join(root, file), 'utf8')

async function withoutNetwork<T>(run: () => Promise<T>): Promise<T> {
  const real = globalThis.fetch
  const calls: unknown[] = []
  globalThis.fetch = (async (input: unknown) => {
    calls.push(input)
    throw new Error('The demo tried to use the network.')
  }) as typeof fetch
  try {
    const result = await run()
    assert.deepEqual(calls, [])
    return result
  } finally {
    globalThis.fetch = real
  }
}

async function send(world: DemoWorld, method: string, url: string, body?: object) {
  const response = await demoRequest(world, url, { method, ...(body && { body: JSON.stringify(body) }) })
  return { status: response.status, body: await response.json() }
}

test('demo visitors can confirm, email, mark ready, waste, reprice and import without the network', () => withoutNetwork(async () => {
  const world = await createDemoWorld()
  const before = await readDemo(world)
  const order = before.snapshot.requests.find(({ status }) => status === 'requested')!
  const ready = before.snapshot.requests.find(({ status }) => status === 'confirmed')!

  const preview = await send(world, 'GET', `/api/workspace/requests/${order.id}/email?kind=confirmed`)
  assert.equal(preview.status, 200)
  assert.match(preview.body.preview.to, /@example\.com$/)
  const confirmed = await send(world, 'PATCH', `/api/workspace/requests/${order.id}`, { status: 'confirmed', emailFingerprint: preview.body.preview.fingerprint })
  assert.equal(confirmed.body.request.status, 'confirmed')
  assert.equal((await send(world, 'PATCH', `/api/workspace/requests/${ready.id}`, { status: 'ready' })).body.request.status, 'ready')

  const flour = before.snapshot.ingredients.find(({ name }) => name === 'Bread flour')!
  const waste = await send(world, 'POST', '/api/workspace/inventory/waste', { ingredientId: flour.id, quantity: 2, occurredOn: world.today, note: '' })
  assert.equal(waste.status, 200)

  const loaf = before.snapshot.catalog.find(({ name }) => name === 'Sourdough loaf')!
  const priced = await send(world, 'PATCH', `/api/workspace/catalog/${loaf.id}`, { ...loaf, priceCents: 950, expectedUpdatedAt: loaf.updatedAt })
  assert.equal(priced.body.item?.priceCents, 950, JSON.stringify(priced.body))

  const after = await readDemo(world)
  assert.equal(after.emailResults[`${order.id}:confirmed`].message, 'Demo only. No real email was sent.')
  assert.equal(after.snapshot.ingredients.find(({ id }) => id === flour.id)?.onHandQuantity, flour.onHandQuantity - 2)

  const checked = await send(world, 'POST', '/api/workspace/sales/preview', { csv: world.sampleCsv })
  assert.equal(checked.status, 200, JSON.stringify(checked.body))
  assert.ok(checked.body.preview)

  // A new world starts from the beginning again.
  const fresh = await readDemo(await createDemoWorld())
  assert.equal(fresh.snapshot.requests.find(({ id }) => id === order.id)?.status, 'requested')
  assert.equal(fresh.snapshot.catalog.find(({ name }) => name === 'Sourdough loaf')?.priceCents, 900)
}))

test('demo requests keep the real rules and refuse everything else', () => withoutNetwork(async () => {
  const world = await createDemoWorld()
  const done = (await readDemo(world)).snapshot.requests.find(({ status }) => status === 'completed')!
  assert.equal((await send(world, 'PATCH', `/api/workspace/requests/${done.id}`, { status: 'requested' })).status, 400)
  for (const [method, url] of [
    ['POST', '/api/workspace/delete'], ['GET', '/api/workspace/export'], ['POST', '/api/workspace/connections/square'],
    ['POST', '/api/workspace/assistant'], ['POST', '/api/auth/sign-in/email'], ['POST', '/api/early-access'], ['GET', 'https://example.com/'],
  ]) assert.equal((await send(world, method, url, method === 'POST' ? {} : undefined)).status, 404, `${method} ${url}`)
}))

test('every assistant example works, and a proposal changes nothing until it is confirmed once', () => withoutNetwork(async () => {
  for (const { id } of EXAMPLES) {
    const world = await createDemoWorld()
    let saved = 0
    const assistant = createDemoAssistant(world, async () => { saved++ })
    const reply = await assistant.ask(id)
    assert.doesNotMatch(reply, /couldn’t|already changed/i, id)
    const { actions } = await assistant.session.actions({ type: 'list', threadId: 'demo' })
    assert.equal(actions.length, id === 'bake' ? 0 : 1, id)
    const unchanged = JSON.stringify((await readDemo(world)).snapshot)
    assert.equal(saved, 0)
    if (!actions.length) continue
    await assistant.session.actions({ type: 'confirm', threadId: 'demo', id: actions[0].id })
    assert.equal(saved, 1)
    assert.notEqual(JSON.stringify((await readDemo(world)).snapshot), unchanged)
    await assert.rejects(assistant.session.actions({ type: 'confirm', threadId: 'demo', id: actions[0].id }), /expired/)
  }
}))

test('sample data is fictional', async () => {
  const text = JSON.stringify((await readDemo(await createDemoWorld())).snapshot)
  assert.doesNotMatch(text, /kay|rose\b|dougs/i)
  for (const [email] of text.matchAll(/[\w.+-]+@[\w.-]+/g)) assert.match(email, /@example\.com$/)
  for (const [, phone] of text.matchAll(/"phone":"([^"]*)"/g)) assert.match(phone, /^(555-01\d\d)?$/)
})

test('the browser stand-ins match Node', () => {
  for (const length of [0, 1, 54, 55, 56, 63, 64, 65, 119, 120, 1000]) {
    const text = 'é✓a'.repeat(length).slice(0, length)
    assert.equal(createHash('sha256').update(text).digest('hex'), nodeCrypto.createHash('sha256').update(text).digest('hex'), String(length))
  }
  assert.match(randomUUID(), /^[\da-f]{8}-[\da-f]{4}-4[\da-f]{3}-[89ab][\da-f]{3}-[\da-f]{12}$/)
  const values = [null, undefined, 0, '', [], {}, [1], { a: 1 }, { a: undefined }, { b: undefined }, { a: [1, { b: 2 }] }, { a: [1, { b: 3 }] }, NaN]
  for (const a of values) for (const b of values) {
    assert.equal(isDeepStrictEqual(a, structuredClone(b)), nodeUtil.isDeepStrictEqual(a, structuredClone(b)), `${JSON.stringify(a)} ${JSON.stringify(b)}`)
  }
})

// Follows imports the way the bundler does, leaving out type-only ones.
function runtimeImports(entry: string) {
  const files = new Set<string>()
  const packages = new Set<string>()
  const queue = [path.join(root, entry)]
  for (let file = queue.pop(); file; file = queue.pop()) {
    if (files.has(file)) continue
    files.add(file)
    if (!/\.tsx?$/.test(file)) continue
    const { outputText } = ts.transpileModule(readFileSync(file, 'utf8'), {
      fileName: file, compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.Preserve },
    })
    for (const { fileName } of ts.preProcessFile(outputText, true, true).importedFiles) {
      if (!fileName.startsWith('.') && !fileName.startsWith('@/')) {
        packages.add(fileName)
        continue
      }
      const base = fileName.startsWith('@/') ? path.join(root, fileName.slice(2)) : path.resolve(path.dirname(file), fileName)
      const found = [base, `${base}.ts`, `${base}.tsx`, path.join(base, 'index.ts')].find((candidate) => /\.\w+$/.test(candidate) && existsSync(candidate))
      assert.ok(found, `${fileName} from ${file}`)
      queue.push(found)
    }
  }
  return { files: [...files].map((file) => path.relative(root, file).split(path.sep).join('/')), packages: [...packages] }
}

test('demo code cannot reach the database, sessions, email, Square or OpenAI', () => {
  const { files, packages } = runtimeImports('components/demo/DemoWorkspace.tsx')
  assert.ok(files.includes('lib/workspace/service.ts'))
  assert.deepEqual(packages.filter((name) => !/^(react|next\/navigation|next\/image|lucide-react|(node:)?(crypto|util)|zlib)$/.test(name)), [])
  assert.deepEqual(files.filter((file) => /mongo|session\.ts$|lib\/auth|resend|connections\/|assistant\/(handler|responses|mongo|chatkit)|app\/api|server\.ts$/i.test(file)
    && file !== 'components/workspace/assistant/session.ts'), [])
  // The form sends early-access requests. The rest is shared code the demo never calls: the default
  // backend it replaces, the signed-in chat session and public trend feeds.
  const network = files.filter((file) => /\.tsx?$/.test(file) && /\bfetch\(|XMLHttpRequest|sendBeacon|WebSocket/.test(read(file)))
  assert.deepEqual(network.sort(), [
    'components/demo-booking/demoRequest.ts', 'components/early-access/EarlyAccess.tsx', 'components/workspace/assistant/session.ts', 'components/workspace/backend.tsx',
    'lib/trends/http.ts',
  ])
  assert.doesNotMatch(files.filter((file) => file.startsWith('lib/demo/') || file.startsWith('components/demo/')).map(read).join('\n'),
    /\bfetch\(|localStorage|sessionStorage|document\.cookie|createAssistantSession/)
})

test('the signed-in workspace still needs an account and knows nothing about the demo', () => {
  function sources(folder: string): string[] {
    return readdirSync(path.join(root, folder), { withFileTypes: true }).flatMap((entry) => {
      const file = `${folder}/${entry.name}`
      return entry.isDirectory() ? sources(file) : /\.tsx?$/.test(entry.name) ? [file] : []
    })
  }
  const all = ['app', 'lib', 'components'].flatMap(sources)
  assert.deepEqual(all.filter((file) => !/^(app\/demo|lib\/demo|components\/demo)\//.test(file) && /(lib|components)\/demo\//.test(read(file))), [])
  assert.match(read('app/workspace/layout.tsx'), /if \(!actor\) \{\s*redirect\('\/sign-in\?next=\/workspace'\)/)
  assert.match(read('middleware.ts'), /\/workspace/)
  // Health reports whether the service is up and holds no bakery data.
  for (const file of all.filter((name) => /^app\/api\/workspace\/(?!health\/).*route\.ts$/.test(name))) {
    assert.match(read(file), /requireWorkspaceActor\(|requireWorkspaceSession\(|getWorkspaceActor\(|assistantRequest\(/, file)
  }
})

test('section links and the tour stay in step', () => {
  for (const { id } of SECTIONS) assert.equal(sectionFromHash(`#${id}`), id)
  assert.equal(sectionFromHash('#manual-draft'), 'campaigns')
  assert.equal(sectionFromHash('#early-access'), null)
  assert.equal(sectionFromHash('#constructor'), null)
  assert.deepEqual(TOUR.map(({ section }) => section), ['overview', 'orders', 'kitchen', 'sales', 'assistant'])
})
