import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { isLegalReady, LEGAL, legalMetadata } from '../lib/legal'

const complete = { businessName: 'Example Bakery Tools', contactEmail: 'privacy@example.test', effectiveDate: '2027-02-01' }

test('legal pages stay drafts, hidden from search, until every detail is valid', () => {
  assert.equal(isLegalReady(complete), true)
  for (const change of [{ businessName: ' ' }, { contactEmail: '' }, { contactEmail: 'not an email' }, { effectiveDate: '' }, { effectiveDate: '2027-02-31' }]) {
    const details = { ...complete, ...change }
    assert.equal(isLegalReady(details), false, JSON.stringify(change))
    assert.deepEqual(legalMetadata('Privacy', 'Text', details).robots, { index: false, follow: false })
  }
  assert.equal(legalMetadata('Privacy', 'Text', complete).robots, undefined)
})

test('no legal name, address or email has been invented', () => {
  assert.equal(LEGAL.effectiveDate, '')
  for (const page of ['privacy', 'terms']) {
    const source = readFileSync(`app/${page}/page.tsx`, 'utf8')
    assert.doesNotMatch(source, /\b(?:LLC|Inc\.|Ltd|SOC ?2|GDPR|HIPAA|PCI|certified|compliant)\b|@[a-z]+\.[a-z]/i)
  }
})

test('every page with the shared footer links to privacy and terms', () => {
  const footer = readFileSync('components/brand/SiteFooter.tsx', 'utf8')
  assert.match(footer, /href="\/privacy"/)
  assert.match(footer, /href="\/terms"/)
})
