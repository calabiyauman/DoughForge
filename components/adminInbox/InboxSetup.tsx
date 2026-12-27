import type { AdminInboxConfig } from '@/lib/adminInbox/config'

export function InboxSetup({ config }: { config: Exclude<AdminInboxConfig, { state: 'ready' }> }) {
  if (config.state === 'off') {
    return (
      <div className="card">
        <h2>The inbox is switched off</h2>
        <p>Remove <code>admin-inbox</code> (or <code>all</code>) from <code>DOUGHFORGE_KILL_SWITCH</code> and redeploy to turn it back on. Email still arrives in Resend while it’s off.</p>
      </div>
    )
  }
  return (
    <div className="card">
      <h2>Not set up yet</h2>
      <p>You can send and receive email here once a free Resend account is connected.</p>
      <ol className="list-decimal space-y-2 pl-6">
        <li>Create an account at resend.com and add doughforge.com.</li>
        <li>Copy the DNS records Resend shows into GoDaddy, including the one for receiving. Leave the existing records alone.</li>
        <li>When Resend says the domain is verified, create an inbox, such as hello@doughforge.com.</li>
        <li>Create a full-access API key.</li>
        <li>Add the two settings below in Vercel, then redeploy.</li>
      </ol>
      <p>Still missing or not valid: {config.settings.map((name, index) => <span key={name}>{index ? ' and ' : ''}<code>{name}</code></span>)}</p>
      <p>The full steps are in <code>Documentation/admin-inbox.md</code>. Never paste a key into a chat or an email.</p>
    </div>
  )
}
