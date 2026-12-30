import { LegalContact, LegalPage } from '@/components/legal/LegalPage'
import { legalMetadata } from '@/lib/legal'

export const metadata = legalMetadata('Data deletion', 'How to disconnect Facebook or Instagram and delete your DoughForge data.')

export default function DataDeletionPage() {
  return (
    <LegalPage
      title="DoughForge Data Deletion Instructions"
      intro="You can delete your DoughForge data, including any Facebook Page and Instagram connection data, at any time."
    >
      <h2>Option 1 — Disconnect your Facebook Page or Instagram (immediate)</h2>
      <ol>
        <li>Sign in to DoughForge at doughforge.com.</li>
        <li>Go to Settings → Connected Accounts.</li>
        <li>Click Disconnect next to your Facebook Page or Instagram account, then confirm.</li>
      </ol>
      <p>Disconnecting immediately revokes DoughForge’s access tokens for your Page. DoughForge will no longer be able to view your Page list, read engagement, publish posts, or receive and reply to Messenger and Instagram messages. The Page data, post history and inbox messages stored in DoughForge, including earlier conversations copied into the inbox, are deleted. Orders you created from a conversation stay in your bakery records until you delete them. Disconnecting the Page does not delete your DoughForge account.</p>
      <p>If you used Facebook Login, DoughForge keeps your Facebook user ID so you can sign in. Unlink Facebook Login from Your account if the account also has a password. If the account has no password, keep Facebook Login to sign in, or request full deletion below.</p>

      <h2>Option 2 — Request full data deletion</h2>
      <p>Email <LegalContact /> from the email address on your DoughForge account with the subject line “Delete my data.”</p>
      <p>We will verify the request, delete your account, bakery business data, stored Messenger and Instagram messages, and any stored Facebook Page IDs, Instagram account IDs and access tokens within 30 days, and confirm by email when deletion is complete. Data we are legally required to retain (for example, payment records) will be kept only as long as required and then deleted.</p>
      <p>If you messaged a bakery that uses DoughForge and want your messages deleted, email <LegalContact /> with the bakery’s name and the name on your Facebook or Instagram account.</p>

      <h2>Removing DoughForge from Facebook</h2>
      <p>You can also remove DoughForge’s access directly in Facebook: Settings &amp; Privacy → Settings → Business Integrations (or Apps and Websites) → DoughForge → Remove. This revokes DoughForge’s access to your Facebook account and Pages. It does not by itself delete your DoughForge sign-in account.</p>

      <h2>Removing DoughForge from Instagram</h2>
      <p>Instagram messages are connected through your Facebook Page, so removing DoughForge in Facebook also ends that access. If you connected an Instagram profile separately, open Instagram and go to Settings → Website permissions → Apps and websites → DoughForge → Remove.</p>

      <p>Questions: <LegalContact /></p>
      <p>Read our <a href="/privacy">Privacy Policy</a>.</p>
    </LegalPage>
  )
}
