import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import test from 'node:test'

const root = path.join(__dirname, '..')

function read(relativePath: string): string {
  return readFileSync(path.join(root, relativePath), 'utf8')
}

test('public bakery demo, trends hash, and cookie cutter routes stay available', () => {
  const home = read('app/page.tsx')
  const studio = read('public/studio.html')
  const cutter = read('app/cutter/page.tsx')
  const trends = read('app/api/trends/route.ts')
  const topics = read('lib/trends/topics.ts')
  const discovery = read('app/api/bakery-discovery/route.js')

  assert.match(home, /href="\/studio.html"/)
  assert.match(home, /href="\/shop"/)
  assert.match(home, /href="\/cutter"/)
  assert.match(home, /studio.html#trends/)
  assert.match(studio, /doughforge-pilot/)
  assert.match(studio, /#trends/)
  assert.match(studio, /Customer reading/)
  assert.match(studio, /Bakery posting/)
  assert.match(cutter, /CookieCutterProvider/)
  assert.match(trends, /collectTrends/)
  assert.match(topics, /Cinnamon rolls/)
  assert.match(discovery, /export/)
})
