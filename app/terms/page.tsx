import { FirstPartyAnalyticsBeacon } from '@/components/analytics/FirstPartyAnalyticsBeacon'
import { LegalContact, LegalPage } from '@/components/legal/LegalPage'
import { legalMetadata } from '@/lib/legal'

export const metadata = legalMetadata('Terms', 'The terms for using DoughForge.')

export default function TermsPage() {
  return (
    <LegalPage title="Terms" intro="These terms cover using DoughForge, including the demo, bakery workspaces and public bakery pages.">
      <FirstPartyAnalyticsBeacon path="/terms" surface="doughforge" />
      <h2>Your account</h2>
      <p>Give accurate details and keep your password private. If you sign in with Facebook, keep that Facebook account secure. A bakery’s owner is responsible for its workspace and for what its team does there.</p>

      <h2>Your content</h2>
      <p>Your bakery’s information stays yours. You let us store and process it to run the features you use, as described in our <a href="/privacy">privacy page</a>. Only add photos, recipes and customer details you have the right to use.</p>

      <h2>Orders</h2>
      <p>An order request goes to the bakery, which decides whether to accept it. The sale is between the customer and the bakery. DoughForge doesn’t take payment for orders. Bakeries are responsible for their products, prices, allergen information, taxes and refunds.</p>

      <h2>Drafts, trends and estimates</h2>
      <p>AI drafts can be wrong. Check recipes, allergens, prices and posts before you use them. Trends, forecasts and suggestions are planning aids, not promises of sales.</p>

      <h2>Connected services</h2>
      <p>If you connect an outside account, you confirm you are allowed to do so. That company’s own terms also apply. You can disconnect at any time.</p>

      <h2>Google Maps</h2>
      <p>DoughForge includes Google Maps features and content. Use of Google Maps features and content is subject to the then-current versions of the <a href="https://maps.google.com/help/terms_maps/">Google Maps/Google Earth Additional Terms of Service</a> and <a href="https://policies.google.com/privacy">Google Privacy Policy</a>.</p>

      <h2>Acceptable use</h2>
      <p>Don’t break the law, send spam, try to reach another bakery’s data, or interfere with the service.</p>

      <h2>Changes and ending use</h2>
      <p>Features can change or stop. An owner can download a copy of the bakery’s records and delete the bakery at any time. We may suspend an account that breaks these terms.</p>

      <h2>Contact</h2>
      <p>Questions about these terms: <LegalContact />.</p>
    </LegalPage>
  )
}
