# Facebook posts and inbox

Added December 29, 2026. A bakery owner connects one Facebook Page, publishes or schedules posts they approve, sees engagement, and answers Messenger and Instagram messages from an inbox.

**Status: built and tested against an invented Meta. Production webhook verification currently succeeds. Live streaming still needs this branch deployed.**

## Permissions

Facebook Login asks for these eight:

| Permission | Used for |
| --- | --- |
| `pages_show_list` | Listing the Pages the owner manages |
| `pages_read_engagement` | Page details, follower counts, engagement on posts DoughForge published, and reading Page conversations |
| `pages_manage_posts` | Publishing, scheduling, editing and deleting approved posts |
| `pages_messaging` | Reading earlier Messenger conversations, and receiving and replying to Messenger messages |
| `pages_manage_metadata` | Subscribing the Page to message webhooks |
| `instagram_basic` | Finding the Instagram professional account linked to the Page |
| `instagram_manage_messages` | Reading earlier Instagram conversations, and receiving and replying to Instagram messages |
| `business_management` | Required by Meta alongside the messaging permissions |

The first three are required. If the owner leaves out the messaging ones, posting still works and the inbox stays off. Instagram messages go through the Facebook Page, so this uses the Facebook Login path.

## Connecting

Settings → Connected Accounts (`/workspace/connections`) has **Connect Facebook & Instagram**. After Facebook authorization, DoughForge lists up to 25 Pages where the owner can create content. A bakery connects the one Page the owner picks. The picker is labelled **Choose the bakery Page**. DoughForge checks with Facebook again that they still manage it. A Page can be connected to only one bakery. The selected Page access key is encrypted and tied to that connection and Page. Connecting that Page also brings in the Instagram professional account linked to it, when Instagram messaging permissions were granted.

If the owner allowed messages, confirming the Page also asks Facebook to send that Page’s `messages` and `message_echoes` to the webhook, using the Page access key. The inbox turns on only after Facebook agrees. If Facebook refuses, posting still works, the inbox stays off, and Connected Accounts says messages aren’t arriving. After the inbox is on, DoughForge copies the first 25 Messenger conversations for that Page, and the first 25 linked Instagram conversations when Instagram messaging is available. Each conversation starts with its latest 25 messages. If Meta has more, DoughForge stores the Graph `after` cursor and leaves history unfinished. Scrolling to the end of the conversation list loads the next 25 conversations. Scrolling up in a thread loads the previous 25 messages. Bakery owners stay in DoughForge for this step. The inbox stores incoming messages, attachments, unsends and replies sent through Facebook.

The Meta app uses one webhook, `https://www.doughforge.com/api/webhooks/meta`. `https://doughforge.com/api/webhooks/meta` redirects there, and Meta should use the `www` address so a POST is not turned into a redirect. Messenger events are routed by Facebook Page ID to the bakery that connected that Page. Instagram message events are routed by the Instagram account ID stored on that same Page connection, including when Meta delivers them on the Page webhook. Standby deliveries and numeric IDs are accepted. A Page ID does not deliver messages into another bakery. If inbox storage is paused, the webhook answers 503 so Meta can try again.

## Posts

Marketing → Facebook posts (`/workspace/facebook`) starts from a campaign or a product. The owner edits the text, attaches a JPEG or PNG photo, and chooses now or a time between 10 minutes and 30 days away. A review screen shows the exact post and Page. Only **Publish** or **Schedule** sends it. The server requires that approval, the Page the owner saw, and a one-time key so a double click posts once.

Published posts show reactions, comments and shares, and can be edited or deleted. Home shows the Page's followers, likes and the latest posts' engagement. Engagement is read only for the chosen Page and posts DoughForge published.

## Inbox

Orders → Inbox (`/workspace/inbox`) shows Messenger and Instagram conversations for the connected Page, including conversations from before connecting. The screen is two panes on a wide window: conversations on the left, the open thread on the right. On a narrow screen the list comes first, then the thread, with **Back**. Customer messages sit on the left and bakery messages on the right. The reply box stays at the bottom of the thread. Each conversation row shows the name, last message, time and an unread mark.

The signed-in inbox opens a stream at `/api/workspace/inbox/stream`. Webhook events bump a per-bakery pulse. The stream tells the open inbox to refresh, and a short poll covers a dropped stream. New inbound messages, Page echoes and unsends update the conversation preview, unread mark and the open thread without a manual refresh. Older messages already loaded stay in place. If the owner is reading the latest messages, the thread stays pinned to the newest. If they have scrolled up, the view does not jump.

The list starts with 25 conversations and loads the next 25 as the owner scrolls. Opening a conversation shows the latest 25 messages and loads the previous 25 as the owner scrolls up. The owner opens a conversation and uses **Create order** only for the ones that are new orders. DoughForge does not create orders for every imported conversation.

- **Suggest a reply** asks OpenAI for a draft using the recent messages, menu, prices, lead times and remaining capacity. It uses the bakery's assistant budget. The suggestion appears above the reply box. Tap it to fill the box. Nothing is sent.
- **Take over** turns suggestions off for that conversation.
- The owner can add their own deposit or payment link to the reply. If the bakery saved [Venmo or Cash App](venmo-cash-app-payments.md), **Add payment link** inserts that link with an optional amount. DoughForge doesn't process customer payments.
- The owner types a reply or taps a suggestion, then **Send**. That sends the reply as a response, only within 24 hours of the customer's last message. Nothing is sent until the owner presses Send.
- **Create order** adds a request to Requests and pickups. Email is optional for these orders. Importing a conversation does not create an order.
- Attachments are noted in the thread and viewed in Messenger or Instagram. A message the customer unsends is removed.

Only the bakery owner can post or use the inbox.

While messaging is on, the public shop and site show a [chat button](shop-messenger-chat.md) that opens Messenger with this Page.

The public demo at `/demo` has Orders → Inbox with made-up conversations. Suggested replies there are sample text and appear above the reply box. Sending a reply stays in the visitor's tab and appears in the sample thread. The demo does not pretend a real Facebook message arrived. See [Public demo and early access](public-demo-and-early-access.md).

## Disconnecting

Disconnecting unsubscribes the Page from webhooks, ends Facebook access, and deletes the keys, the saved Page, the DoughForge post history and the inbox messages. A removal request from Meta also tries to unsubscribe the Page, then deletes the same data. Posts already on Facebook and orders created from conversations stay.

## Setup

1. Finish the setup in [Facebook and Instagram connections](facebook-instagram-connections.md).
2. Add the Pages, Messenger and Instagram messaging use cases to the Meta app, with the eight permissions above.
3. If `FACEBOOK_LOGIN_CONFIG_ID` is set, include all eight permissions in that configuration.
4. Set `META_WEBHOOK_VERIFY_TOKEN` to a long random value.
5. Once in Meta, set the app webhook callback URL to `https://www.doughforge.com/api/webhooks/meta` with that verify token. Enable the `page` fields `messages` and `message_echoes`, and the `instagram` field `messages`. After that, DoughForge subscribes the Page the owner confirms. Bakery owners authorize Facebook and pick that Page in DoughForge. They do not add Pages in the Meta dashboard.
6. Complete business verification and App Review for the permissions above. Reading Instagram conversations also needs a verified business that owns the Meta app.
7. In the Instagram app, allow connected tools to access messages.
8. Use `https://doughforge.com/privacy` and `https://doughforge.com/data-deletion` in App settings → Basic. `/login` forwards to `/sign-in`.

## Before App Review

- Confirm Carbon City's exact legal name in `lib/legal.ts`.
- Meta's permissions reference lists `pages_read_user_content` as a dependency of `instagram_basic`. If App Review requires it, add it to `MESSAGING_SCOPES` in `lib/connections/meta.ts`. Comment counts may also need it; without it, comments show as a dash.
- The reviewer instructions should point to Marketing → Facebook posts and Orders → Inbox.
- A reviewer must still be able to sign in with the dedicated test account email and password, then connect a Page from Settings → Connected Accounts. Facebook Login does not replace that path. See [Facebook Login](facebook-login.md).
- Meta's guidance for `pages_manage_posts` asks the video to show creating, editing and deleting a post.

## Code and tests

- `lib/connections/meta.ts`, `lib/connections/service.ts`: Page selection and Page access.
- `lib/social/`: posts, inbox, conversation import, drafts, webhooks and storage.
- `app/api/workspace/facebook`, `app/api/workspace/inbox`, `app/api/workspace/inbox/stream`, `app/api/webhooks/meta`.
- `components/workspace/social/`.
- `tests/stores/facebook-social.test.ts`.
