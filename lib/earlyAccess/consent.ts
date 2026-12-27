// Safe for the browser: no server imports here.

// Every wording people have agreed to, by version. Never edit or delete an entry: saved records
// point to it as proof of what was agreed. To change the wording, add a version and make it current.
const WORDINGS = {
  '2026-12-27': 'Yes, email me early access news, product updates and marketing from DoughForge. I can unsubscribe at any time.',
} as const
export type ConsentVersion = keyof typeof WORDINGS

export const CONSENT_VERSION: ConsentVersion = '2026-12-27'
export const CONSENT_TEXT = WORDINGS[CONSENT_VERSION]

export function isConsentVersion(value: unknown): value is ConsentVersion {
  return typeof value === 'string' && Object.keys(WORDINGS).includes(value)
}
