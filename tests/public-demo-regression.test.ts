import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import test from 'node:test'

const root = path.join(__dirname, '..')

function read(relativePath: string): string {
  return readFileSync(path.join(root, relativePath), 'utf8')
}

test('the demo, its trends and the cookie cutter stay open to visitors', () => {
  const home = read('app/page.tsx')
  const cutter = read('components/cutter/CutterTool.tsx')
  const trends = read('app/api/trends/route.ts')
  const topics = read('lib/trends/topics.ts')
  const discovery = read('app/api/bakery-discovery/route.js')

  assert.match(home, /href="\/demo"/)
  assert.match(home, /href="\/shop"/)
  assert.match(home, /href="\/cutter"/)
  assert.match(home, /\/demo#popular/)
  assert.match(read('app/cutter/page.tsx'), /CutterTool/)
  assert.match(cutter, /CookieCutterProvider/)
  assert.match(trends, /collectTrends/)
  assert.match(topics, /Cinnamon rolls/)
  assert.match(discovery, /export/)
})
