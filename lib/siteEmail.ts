import type { Db } from 'mongodb'
import { EARLY_ACCESS_CONTACT } from '@/lib/earlyAccess/contact'
import { DAY, turnCounter } from '@/lib/earlyAccess/limits'
import { isEmailSender } from '@/lib/orderEmail/config'
import { resendProvider, type EmailMessage, type EmailProvider } from '@/lib/orderEmail/resend'
import { escapeHtml } from '@/lib/orderEmail/template'
import { siteOrigin } from '@/lib/passwordReset/config'
import { isKillSwitchSurfaceDisabled } from '@/lib/workspace/killSwitch'

// Emails from DoughForge itself about early access and demos.

type Env = Record<string, string | undefined>
export type SiteSender = (apiKey: string) => EmailProvider

// Someone is waiting for the page while these are sent.
const SEND_TIMEOUT = 6_000
export const siteSender: SiteSender = apiKey => resendProvider(apiKey, fetch, SEND_TIMEOUT)

// Off unless every part is set and valid. `fixedFrom` replaces AUTH_EMAIL_FROM for one kind of email.
export function siteEmailConfig(env: Env = process.env, fixedFrom?: string) {
  const apiKey = env.RESEND_API_KEY?.trim()
  const from = fixedFrom ?? env.AUTH_EMAIL_FROM?.trim()
  const origin = siteOrigin(env.BETTER_AUTH_URL)
  if (isKillSwitchSurfaceDisabled('email', env) || !apiKey || /\s/.test(apiKey) || !from || !isEmailSender(from) || !origin) return null
  return { apiKey, from, origin }
}

type Paragraph = string | { label: string; href: string }

function paragraphHtml(paragraph: Paragraph): string {
  const link = (href: string, label: string) => `<p><a href="${escapeHtml(href)}">${escapeHtml(label)}</a></p>`
  if (typeof paragraph !== 'string') return link(paragraph.href, paragraph.label)
  return /^https:\/\/\S+$|^http:\/\/localhost\S+$/.test(paragraph) ? link(paragraph, paragraph) : `<p>${escapeHtml(paragraph).replace(/\n/g, '<br>')}</p>`
}

export function composeSiteEmail(from: string, to: string, subject: string, paragraphs: Paragraph[], idempotencyKey: string): EmailMessage {
  return {
    from, to, replyTo: EARLY_ACCESS_CONTACT.contactEmail, subject, idempotencyKey,
    text: paragraphs.map(paragraph => typeof paragraph === 'string' ? paragraph : `${paragraph.label}:\n${paragraph.href}`).join('\n\n'),
    html: `<div style="font-family:Arial,sans-serif;font-size:16px;line-height:1.5;color:#202435">${paragraphs.map(paragraphHtml).join('')}</div>`,
  }
}

// Everything sent with RESEND_API_KEY shares that account's daily allowance, so it's all counted
// together. Resolves to today's total, including this one.
export const countEmail = (db: Db, now?: () => Date): Promise<number> => turnCounter(db, now)('all-email', DAY)

// Counting never stops or delays an email that matters more than the count.
export function counted(db: Db, provider: EmailProvider): EmailProvider {
  return {
    async send(message) {
      const [result] = await Promise.all([provider.send(message), countEmail(db).catch(() => undefined)])
      return result
    },
  }
}
