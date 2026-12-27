# Site owner's email inbox

Read, answer and write email for one address, such as `hello@doughforge.com`, at `/admin/inbox`. It uses [Resend Inboxes](https://resend.com). Off until it's set up. Tested only against a pretend Resend server: no real email has been sent or received.

## What you can do

- Read conversations in Inbox, Sent, Archive, Spam and Trash, with unread marks, search, paging and refresh.
- Reply, or write a new email to one person. Plain text only, with no attachments.
- Archive, mark as spam, delete to Trash and restore. Resend deletes email in Trash for good after 30 days.
- See the names and sizes of attachments. To download one, open the conversation in the Resend dashboard. Resend's Inboxes API doesn't document a download for them.

The page checks for new email when you open it, when you choose **Refresh**, and about once a minute while it's on screen.

## Setup

Never paste a key into a chat, an email or a screenshot, including a chat with an AI assistant.

### 1. Create the Resend account

1. Sign up for the free plan at [resend.com](https://resend.com) and turn on two-step sign-in if it's offered.
2. Open **Domains**, add `doughforge.com`, and turn on both sending and receiving.

### 2. Add the DNS records in GoDaddy

1. In GoDaddy, open `doughforge.com` and then **DNS**. Take a screenshot of the current records first.
2. Add each record Resend shows. Copy the type, name, value and priority exactly. Use Resend's values, not ones from a guide.
3. GoDaddy adds `.doughforge.com` to names by itself. If Resend shows `something.doughforge.com`, enter only `something`. For `doughforge.com` itself, enter `@`.
4. Go back to Resend and ask it to verify. DNS changes can take from minutes to a day or more.

**Don't change or delete:**

- The `www` record. It points to Vercel and runs the website.
- The nameservers.
- The existing `_dmarc` record. A domain may have only one, so if Resend suggests another, skip it. The current one tells other providers to treat mail that fails its checks as suspicious (`p=quarantine`). Email from Resend should pass once Resend's records are verified.

**The receiving record (MX at `@`)** sends all email for `@doughforge.com` to Resend. There was no MX record at the root when this was checked on December 27, 2026, so nothing should be replaced. If you find one, stop: someone's email may be using it.

Later, if you move email to Google, Microsoft or another provider, you replace this MX record with theirs. Don't keep both, or email will be split or lost. This inbox then stops receiving.

### 3. Create the inbox

When Resend shows the domain as verified, open **Inboxes** and create `hello@doughforge.com`. Set the sender name people should see, such as `DoughForge`.

### 4. Create the keys

Under **API Keys**, create:

1. A **full access** key, for this inbox only. Resend's inbox features need it. Anyone holding it controls the whole Resend account.
2. A **sending access** key, for order emails, if you use them. That one goes in `RESEND_API_KEY`. Don't put the full-access key there.

### 5. Add the settings

| Variable | Value |
| --- | --- |
| `ADMIN_INBOX_API_KEY` | The full-access key |
| `ADMIN_INBOX_ADDRESS` | The address exactly as created in Resend, with no name or brackets |

- **On your computer:** add both to `.env`, then restart the app.
- **On Vercel:** open the project's **Settings**, then **Environment Variables**. Add both for Production, mark the key as sensitive, and redeploy.

The page also needs the database settings and your user ID in `DOUGHFORGE_OWNER_USER_IDS`. See `Documentation/site-admin.md`.

### 6. Test it

1. From a personal account, email the address. It should appear in **Inbox**.
2. Reply from `/admin/inbox`, and check that it arrives and isn't in spam.
3. Write a new email to yourself and check **Sent**.

The early access form and the draft privacy page already show `hello@doughforge.com`. Finish this test before you open early access.

## Limits

- **Resend's free plan:** 3 inboxes, 3 domains, 3,000 emails a month and 100 a day. Sent and received email both count, and so do order emails from the same account. Check Resend's current pricing before relying on this.
- **DoughForge's own limit:** 20 emails an hour and 50 a UTC day from this page, shared by every server. It keeps a mistake or a stolen session from using up the plan.

## Messages you may see

| Message | What to do |
| --- | --- |
| Not set up yet | Add the settings it lists |
| Resend refused the key | Create a new full-access key and update the setting |
| Address not found | Make `ADMIN_INBOX_ADDRESS` match the inbox in Resend |
| Daily or monthly limit reached | Wait, or change the Resend plan |
| Resend isn't responding | Try again in a few minutes |
| Not sent | Nothing went out. Your text is still there, so you can send again |
| We can't tell whether this was sent | Check **Sent** first. Send again only if it isn't there |

"Sent" means Resend accepted the email. It doesn't prove delivery.

Unsent text stays only while the page is open.

## Turning it off

Set `DOUGHFORGE_KILL_SWITCH=admin-inbox` (or `all`) and redeploy. Email still arrives in Resend. If a key may have leaked, delete it in Resend first. That works at once.

## Security

- Every page and request checks for a site owner on the server. Everyone else gets a plain 404. A bakery role never counts.
- The key stays on the server. Every call to Resend is limited to the one address in the settings.
- Email is shown as plain text. If an email has only HTML, the server turns it into text. Images, tracking pixels, scripts, styles and forms never load.
- Links always show the real address they open. The page warns when replies would go to a different address from the sender's.
- Recipients, subjects and IDs are checked, so an email can't add hidden recipients or headers.
- Emails are never given to the AI assistant, and email text and addresses are never written to our logs.

## What we store

Email stays in Resend. Our database keeps two small sets of records with no addresses, subjects or text:

- `adminInboxSends`: a random ID, the result and times for each send, kept 7 days. It stops a double click from sending twice.
- `adminInboxLimits`: how many emails were sent in each hour and day.

A new email is saved in Resend as a draft and then sent. A reply uses Resend's reply call. Both carry an idempotency key, which Resend remembers for 24 hours, so a retry in that time can't send a second copy.

## Code

- `lib/adminInbox/`: settings, Resend calls, HTML to text, links, send records and request handling
- `app/api/admin/inbox/`: list, conversation, move and send
- `app/admin/inbox/` and `components/adminInbox/`: the page
- `tests/stores/admin-inbox.test.ts`, with the pretend server in `tests/helpers/FakeResend.ts`

## Not verified

- Anything against the real Resend service, including delivery and how its dashboard words these steps.
- The names Resend uses for its daily and monthly limit errors. An unfamiliar one shows a general "busy" message that mentions the daily limit.
- The send limits against a real MongoDB server.

## Not included

Sending attachments, formatted email, several recipients, saved drafts, notifications of new email, and more than one address.
