import { randomUUID } from 'node:crypto'
import { LEGAL } from '@/lib/legal'
import type { EmailMessage } from '@/lib/orderEmail/resend'
import { escapeHtml } from '@/lib/orderEmail/template'
import { RESET_MINUTES } from './resetLink'

// Leaves out the account's name. Whoever signed up typed it, and it may not be the person
// who owns this address.
export function composeResetEmail({ from, to, link }: { from: string; to: string; link: string }): EmailMessage {
  const before = ['Hello,', 'Someone asked to reset the password for the DoughForge account that uses this email address. To choose a new password, open this link:']
  const after = [
    `The link works once and expires in ${RESET_MINUTES} minutes.`,
    'If you didn’t ask for this, ignore this email. Your password stays the same.',
    `Questions? Write to ${LEGAL.contactEmail}.`,
  ]
  const paragraph = (text: string) => `<p>${escapeHtml(text)}</p>`
  return {
    from,
    to,
    replyTo: LEGAL.contactEmail,
    subject: 'Reset your DoughForge password',
    text: [...before, link, ...after].join('\n\n'),
    html: `<div style="font-family:Arial,sans-serif;font-size:16px;line-height:1.5;color:#202435">${
      before.map(paragraph).join('')}<p><a href="${escapeHtml(link)}">${escapeHtml(link)}</a></p>${after.map(paragraph).join('')}</div>`,
    idempotencyKey: `password-reset/${randomUUID()}`,
  }
}
