import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { isLegalReady, LEGAL, legalEmail, legalMetadata, missingLegalDetails } from '../lib/legal'

const complete = { businessName: 'Example Bakery Tools', businessNameApproved: true, contactEmail: 'privacy@example.test', effectiveDate: '2027-02-01', reviewed: true }

test('legal pages stay drafts, hidden from search, until every detail is valid', () => {
  assert.equal(isLegalReady(complete), true)
  for (const change of [{ businessName: ' ' }, { businessNameApproved: false }, { reviewed: false }, { contactEmail: '' }, { contactEmail: 'not an email' }, { effectiveDate: '' }, { effectiveDate: '2027-02-31' }]) {
    const details = { ...complete, ...change }
    assert.equal(isLegalReady(details), false, JSON.stringify(change))
    assert.deepEqual(legalMetadata('Privacy', 'Text', details).robots, { index: false, follow: false })
  }
  assert.equal(legalMetadata('Privacy', 'Text', complete).robots, undefined)
})

test('missing legal details are listed, and the email shows without waiting for the rest', () => {
  assert.deepEqual(missingLegalDetails(), ['a confirmed business name', 'an effective date', 'a lawyer’s review'])
  assert.deepEqual(missingLegalDetails({ ...complete, contactEmail: '' }), ['a contact email'])
  assert.equal(isLegalReady(), false)
  assert.equal(legalEmail(), 'hello@doughforge.com')
  assert.equal(legalEmail({ ...complete, contactEmail: 'nope' }), null)
})

test('no legal name, address or email has been invented', () => {
  assert.equal(LEGAL.effectiveDate, '')
  assert.equal(LEGAL.businessNameApproved, false)
  assert.equal(LEGAL.reviewed, false)
  for (const page of ['privacy', 'terms', 'data-deletion']) {
    const source = readFileSync(`app/${page}/page.tsx`, 'utf8')
    assert.doesNotMatch(source, /\b(?:LLC|Inc\.|Ltd|SOC ?2|GDPR|HIPAA|PCI|certified|compliant)\b|@[a-z]+\.[a-z]/i)
  }
})

test('privacy and terms read as finished pages for visitors', () => {
  for (const page of ['privacy', 'terms']) {
    const source = readFileSync(`app/${page}/page.tsx`, 'utf8')
    assert.doesNotMatch(source, /Draft, not in effect|To be completed with a lawyer|lawyer’s review|We will update this section|today\. We plan to|when checkout is available|if billing is used|Square connections are available/)
  }
  const legalPage = readFileSync('components/legal/LegalPage.tsx', 'utf8')
  assert.doesNotMatch(legalPage, /Draft, not in effect|Draft notice/)
})

test('every page with the shared footer links to privacy and terms', () => {
  const footer = readFileSync('components/brand/SiteFooter.tsx', 'utf8')
  assert.match(footer, /href="\/privacy"/)
  assert.match(footer, /href="\/terms"/)
})

test('privacy and data deletion cover Facebook Page and message data', () => {
  const privacy = readFileSync('app/privacy/page.tsx', 'utf8')
  assert.match(privacy, /Facebook Page information/)
  assert.match(privacy, /Messenger and Instagram messages/)
  assert.match(privacy, /Facebook Login/)
  assert.match(privacy, /Facebook user ID/)
  assert.match(privacy, /href="\/data-deletion"/)
  const deletion = readFileSync('app/data-deletion/page.tsx', 'utf8')
  assert.match(deletion, /Settings → Connected Accounts/)
  assert.match(deletion, /Instagram/)
  assert.match(deletion, /does not delete your DoughForge account/)
})
