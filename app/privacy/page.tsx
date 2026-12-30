import { FirstPartyAnalyticsBeacon } from '@/components/analytics/FirstPartyAnalyticsBeacon'
import { LegalContact, LegalPage } from '@/components/legal/LegalPage'
import { AUDIT_MONTHS } from '@/lib/admin/audit'
import { CHAT_RETENTION_MONTHS } from '@/lib/assistant/chats'
import { ASSISTANT_RETENTION_MONTHS } from '@/lib/assistant/state'
import { DEMO_RETENTION_MONTHS } from '@/lib/demoBooking/types'
import { RETENTION_MONTHS } from '@/lib/earlyAccess/types'
import { legalMetadata } from '@/lib/legal'
import { ANALYTICS_RETENTION_DAYS } from '@/lib/workspace/analytics'

export const metadata = legalMetadata('Privacy', 'What DoughForge stores, who processes it, how long it is kept and how to delete it.')

// Every statement here describes what the code does. Update this page in the same
// change as any new stored data, outside service or retention period.
export default function PrivacyPage() {
  return (
    <LegalPage
      title="Privacy"
      intro="DoughForge helps bakeries plan specials, write drafts and manage orders. This page explains what it stores, who else handles that information and how to have it deleted."
    >
      <FirstPartyAnalyticsBeacon path="/privacy" surface="doughforge" />
      <h2>If you run or work at a bakery</h2>
      <p>We store what you and your team add to your bakery workspace:</p>
      <ul>
        <li>Your account: name, email, a protected form of your password, and sign-in sessions, which can include an IP address and browser details.</li>
        <li>Your bakery: profile, business contact details, locations, products, photos and who added them, a picture or logo, campaigns and the days you plan them for, saved ideas, recipes, stock records and team roles.</li>
        <li>Your sales: item name, quantity, amount and date from files you import. Columns recognized as customer, staff or payment details can’t be imported.</li>
        <li>Details from your bakery’s public website, or from a connected Square, Facebook or Instagram account, when you ask us to import them. We show you what we found and save it only after you choose to. We don’t keep a copy of the web pages.</li>
        <li>Notes you choose to import from another AI tool, including excerpts of those conversations.</li>
        <li>Your chats with the assistant, including the product plans and the newest images it made in each chat, so you can come back to them. They’re private to you: your bakery’s owner, your team and DoughForge’s admin pages can’t open them. You can delete one or all of them at any time, and they aren’t included in the bakery’s backup file.</li>
        <li>A history of the assistant’s proposed changes and what you decided. It has no chat text or customer details.</li>
        <li>Plan, credit balance, spending limit, pack checkouts and payment event IDs when a bakery pays for a plan or credit pack. Card details stay with Stripe.</li>
      </ul>

      <p>If you use “Forgot password?”, we count requests for each email address and connection for up to an hour, to limit abuse. We store scrambled codes made from the addresses, not the addresses themselves.</p>
      <p>DoughForge’s owner can see account names, emails, bakery roles and activity dates, along with each bakery’s totals, connected services and AI use. The owner may suspend an account or a bakery. We keep internal notes about bakeries, invite records and a log of admin actions.</p>

      <h2>If you order from a bakery</h2>
      <p>When you send an order request, we store your name, email, phone number, items, pickup or delivery choice, date and notes for that bakery. Its team can see them. DoughForge doesn’t take card payments, so we don’t receive card details from your order.</p>
      <p>The bakery decides how it uses your order. Ask the bakery first if you want to see, correct or delete it.</p>

      <h2>If you ask for early access or a demo</h2>
      <p>We store your email, and your name and bakery name if you add them. We use them to confirm you’re on the list, contact you about early access, and fill in your sign-up form when you open your invitation. We keep a record of when we sent the confirmation and whether it went through.</p>
      <p>We send early access news, product updates and other marketing only if you ticked that box. We save which wording you agreed to and when. You can stop at any time with the unsubscribe link in any marketing email, or by emailing us. We then keep a scrambled code made from your email address, so we don’t send you marketing again.</p>
      <p>If you book or ask for a demo, we also store the time, your time zone, your phone number if the demo is a phone call, and our own notes about it. We email you about that demo.</p>
      <p>To limit spam, we count requests from each connection and email address for up to a day. We store scrambled codes made from the addresses, not the addresses themselves.</p>
      <p>If we invite you without a request, we store the name, email and bakery name we enter for you.</p>

      <h2>If you only visit</h2>
      <ul>
        <li>When you view a page, we save the page, the time, the name of the website you came from, campaign tags in the link, and whether you used a phone, tablet or computer. If the page belongs to a bakery, we save which one. We read your browser’s details to work out the device and filter out bots, but don’t save them.</li>
        <li>We also record a few actions, such as an order being started, with the page and time.</li>
        <li>We don’t save your name, IP address or a visitor ID with page views or these actions.</li>
        <li>The demo keeps your changes, and any photos you add, in your browser only until you close or reload the page.</li>
        <li>Signing in uses cookies that keep you signed in.</li>
        <li>On DoughForge’s own landing page, you can choose whether to allow Meta Pixel for advertising measurement. If you allow it, Meta receives page views, clicks on early access buttons, accepted early access requests, and browser information such as the page address, device, IP address and cookies. We do not send your form fields (email, name or bakery name) to Meta. Your choice is stored in your browser and is separate from permission to receive marketing emails. You can change it using Ad measurement preferences on the <a href="/#ad-measurement">home page</a>. Read <a href="https://www.facebook.com/privacy/policy/">Meta’s privacy policy</a> for how Meta handles this information.</li>
        <li>A bakery’s public pages can use Meta or Google ad measurement if that bakery set it up. It stays off unless you allow it, and you can change your choice on the page.</li>
        <li>The cookie-cutter designer uses your IP address to limit requests. It sends OpenAI your description and a scrambled identifier made from that address.</li>
        <li>Some pages load photos or video thumbnails from other websites, such as YouTube. Those sites can see that your browser asked for them.</li>
      </ul>

      <h2>Services that process information for us</h2>
      <table>
        <thead><tr><th scope="col">Service</th><th scope="col">What it handles</th></tr></thead>
        <tbody>
          <tr><th scope="row">Vercel</th><td>Hosts the website and handles the requests your browser sends.</td></tr>
          <tr><th scope="row">MongoDB</th><td>Stores accounts, bakery records, credit balances, early access requests, demo bookings, invites, page views and our admin records.</td></tr>
          <tr><th scope="row">Stripe</th><td>Takes plan and credit-pack payments when a bakery owner checks out. It receives the bakery owner’s email and payment details. We store payment IDs, not card numbers.</td></tr>
          <tr><th scope="row">OpenAI</th><td>Answers assistant messages, creates images, and creates recipe and shape drafts. It receives what you type, the last few messages of that chat, any image you attach to a recipe draft, and the bakery records needed to answer, which can include customer names on orders. When the assistant researches a product or a question, OpenAI can search the web with that topic and your bakery’s city and state. We don’t send it customer emails, phone numbers, addresses or order notes from your records. We ask OpenAI not to store these requests for later retrieval.</td></tr>
          <tr><th scope="row">Resend</th><td>Delivers order emails, only when they are turned on and a staff member chooses to send one. It receives the customer’s email address and the message. It also delivers password reset emails, and receives your account’s email address and the reset link. For early access, it delivers our confirmation, which has a link for booking a demo. For demos, it delivers our emails to you and to us, which hold the time and the details you gave.</td></tr>
          <tr><th scope="row">Meta</th><td>Optional advertising measurement on the DoughForge landing page, only after you allow it. If a bakery owner connects Facebook or Instagram, Meta shares the business details the owner chooses to import.</td></tr>
          <tr><th scope="row">Google Maps</th><td>Suggests street addresses and shows a bakery’s Google Maps listing. It receives the address or bakery search you type and the ID of a listing you choose.</td></tr>
          <tr><th scope="row">Square</th><td>If a bakery owner connects an account, Square shares the sales and business details the owner chooses to import.</td></tr>
        </tbody>
      </table>
      <p>If you enter a ZIP code in the planner, we send it, or the area it covers, to weather and event services to find local results.</p>

      <h2>Connected accounts</h2>
      <p>A bakery owner can connect an outside account. Before connecting, we show what we would read and store.</p>
      <ul>
        <li>We store the account’s ID and name, the permissions granted, who connected it, and access keys. The keys are encrypted and are never shown to anyone or sent to the assistant.</li>
        <li>For Square, we ask for read-only access to orders and business details. We save the item, quantity, amount and date of each sale, and any business details you choose to import. Square can send customer and payment details along with an order. We discard them.</li>
        <li>For Facebook, we ask for read-only access to the Pages you manage and their business details, such as the name, description, contact details, address and hours. For Instagram, we ask for read-only access to your professional profile’s name, username, bio and website. When you connect, we save a copy of these details and use them to fill in empty fields in your Business details. We don’t read your posts or messages, and we can’t post for you. These connections need to be renewed every 60 days.</li>
        <li>Disconnecting deletes our copy of the keys and asks the other service to cancel our access. If that request fails, or the service doesn’t offer it, we tell you so you can remove access there. Sales and business details you already imported stay in your workspace.</li>
        <li>If you remove DoughForge in your Facebook or Instagram settings, we delete that connection, its access keys and the copy of your details saved with it.</li>
      </ul>

      <h2 id="google">Google user data</h2>
      <p>DoughForge does not connect to Google accounts.</p>
      <p>DoughForge includes Google Maps features and content. When you type a street address or search for your bakery’s listing, we send what you typed to Google. If you pick a suggested address, we save that address as your bakery’s. If you link a listing, we keep only its ID and load the rest from Google each time you view it. We count these lookups for up to a day to limit misuse. Google’s use of this information is covered by the <a href="https://policies.google.com/privacy">Google Privacy Policy</a>.</p>

      <h2>How long we keep information</h2>
      <table>
        <thead><tr><th scope="col">Information</th><th scope="col">Kept for</th></tr></thead>
        <tbody>
          <tr><th scope="row">Bakery records, orders, sales and photos</th><td>Until they are removed or the bakery is deleted</td></tr>
          <tr><th scope="row">Assistant chats</th><td>{CHAT_RETENTION_MONTHS} months after you last use one, or until you delete it. Deleting the bakery or restoring it from a backup deletes them too.</td></tr>
          <tr><th scope="row">Assistant change history and usage totals</th><td>{ASSISTANT_RETENTION_MONTHS} months</td></tr>
          <tr><th scope="row">Page views and actions</th><td>{ANALYTICS_RETENTION_DAYS} days</td></tr>
          <tr><th scope="row">Record that an order email was sent</th><td>Until the bakery is deleted. It has no address or message.</td></tr>
          <tr><th scope="row">Access keys for a connected account, and the copy of Facebook or Instagram details saved with it</th><td>Until it is disconnected or the bakery is deleted</td></tr>
          <tr><th scope="row">Early access requests</th><td>{RETENTION_MONTHS} months, or until you ask us to delete them</td></tr>
          <tr><th scope="row">Demo bookings and requests</th><td>{DEMO_RETENTION_MONTHS} months after the demo or request, or until you ask us to delete them</td></tr>
          <tr><th scope="row">Record that you unsubscribed</th><td>With no end date, so we don’t email you again. It’s a scrambled code with no name or address.</td></tr>
          <tr><th scope="row">Invite records</th><td>About {RETENTION_MONTHS} months, or until you ask us to delete them</td></tr>
          <tr><th scope="row">Internal notes about a bakery</th><td>Until we remove them or the bakery is deleted</td></tr>
          <tr><th scope="row">Log of admin actions</th><td>{AUDIT_MONTHS} months</td></tr>
          <tr><th scope="row">Your sign-in account</th><td>Until you ask us to delete it</td></tr>
        </tbody>
      </table>
      <p>The services listed above may keep their own logs or backups for longer.</p>

      <h2 id="delete">Deleting your data</h2>
      <ul>
        <li><strong>A bakery:</strong> its owner can download a copy and delete the bakery from <a href="/workspace/settings/backup">Backup and deletion</a> in its settings. This removes its records, team roles and everyone’s assistant chats, and asks any connected service to cancel our access.</li>
        <li><strong>A Facebook or Instagram connection:</strong> disconnect it on the Connections page, or remove DoughForge in your Facebook or Instagram settings. To delete business details you imported, clear them in Business details or email us.</li>
        <li><strong>Your assistant chats:</strong> delete one, or all of them, from Your chats in the workspace. If you leave a bakery, you can no longer open the chats you had there. Email us to have them deleted sooner.</li>
        <li><strong>Your sign-in account:</strong> deleting a bakery doesn’t delete it. Email us to have it removed.</li>
        <li><strong>An early access request, demo or invite:</strong> email us from the address we have for you and we will delete it.</li>
        <li><strong>An order you placed:</strong> ask the bakery. If you can’t reach them, email us.</li>
        <li><strong>Anything you made in our old Studio demo:</strong> it’s saved only in your browser. Clear this site’s data there to remove it.</li>
      </ul>

      <h2>Contact</h2>
      <p>Questions or requests about your information: <LegalContact />.</p>
    </LegalPage>
  )
}
