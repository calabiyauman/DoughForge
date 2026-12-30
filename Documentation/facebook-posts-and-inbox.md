# Facebook posts and inbox

Added December 29, 2026. A bakery owner connects one Facebook Page, publishes or schedules posts they approve, sees engagement, and answers Messenger and Instagram messages from an inbox.

**Status: built and tested against an invented Meta. Not tried against Meta yet.**

## Permissions

Facebook Login asks for these eight:

| Permission | Used for |
| --- | --- |
| `pages_show_list` | Listing the Pages the owner manages |
| `pages_read_engagement` | Page details, follower counts and engagement on posts DoughForge published |
| `pages_manage_posts` | Publishing, scheduling, editing and deleting approved posts |
| `pages_messaging` | Receiving and replying to Messenger messages |
| `pages_manage_metadata` | Subscribing the Page to message webhooks |
| `instagram_basic` | Finding the Instagram professional account linked to the Page |
| `instagram_manage_messages` | Receiving and replying to Instagram messages |
| `business_management` | Required by Meta alongside the messaging permissions |

The first three are required. If the owner leaves out the messaging ones, posting still works and the inbox stays off. Instagram messages go through the Facebook Page, so this uses the Facebook Login path.

## Connecting

Settings → Connected Accounts (`/workspace/connections`) has **Connect Facebook Page**. After Facebook Login, DoughForge lists up to 25 Pages where the owner can create content. Nothing is connected until the owner picks one, and DoughForge checks with Facebook again that they still manage it. A Page can be connected to only one bakery. The Page access key is encrypted and tied to that connection and Page.

## Posts

Marketing → Facebook posts (`/workspace/facebook`) starts from a campaign or a product. The owner edits the text, attaches a JPEG or PNG photo, and chooses now or a time between 10 minutes and 30 days away. A review screen shows the exact post and Page. Only **Publish** or **Schedule** sends it. The server requires that approval, the Page the owner saw, and a one-time key so a double click posts once.

Published posts show reactions, comments and shares, and can be edited or deleted. Home shows the Page's followers, likes and the latest posts' engagement. Engagement is read only for the chosen Page and posts DoughForge published.

## Inbox

Orders → Inbox (`/workspace/inbox`) shows new Messenger and Instagram messages received after connecting. Earlier conversations aren't imported.

- **Suggest a reply** asks OpenAI for a draft using the recent messages, menu, prices, lead times and remaining capacity. It uses the bakery's assistant budget. Nothing is sent.
- **Take over manually** turns suggestions off for that conversation.
- The owner can add their own deposit or payment link to the reply. DoughForge doesn't process customer payments.
- **Approve and send** sends the exact reviewed text as a response, only within 24 hours of the customer's last message.
- **Create order** adds a request to Requests and pickups. Email is optional for these orders.
- Attachments are noted in the thread and viewed in Messenger or Instagram. A message the customer unsends is removed.

Only the bakery owner can post or use the inbox.

## Disconnecting

Disconnecting unsubscribes the Page from webhooks, ends Facebook access, and deletes the keys, the saved Page, the DoughForge post history and the inbox messages. A removal request from Meta deletes the same data. Posts already on Facebook and orders created from conversations stay.

## Setup

1. Finish the setup in [Facebook and Instagram connections](facebook-instagram-connections.md).
2. Add the Pages, Messenger and Instagram messaging use cases to the Meta app, with the eight permissions above.
3. If `FACEBOOK_LOGIN_CONFIG_ID` is set, include all eight permissions in that configuration.
4. Set `META_WEBHOOK_VERIFY_TOKEN` to a long random value.
5. In Meta webhooks, set the callback URL to `https://www.doughforge.com/api/webhooks/meta` with that verify token. Subscribe the `page` object to `messages` and `message_echoes`, and the `instagram` object to `messages`.
6. In the Instagram app, allow connected tools to access messages.
7. Use `https://doughforge.com/privacy` and `https://doughforge.com/data-deletion` in App settings → Basic. `/login` forwards to `/sign-in`.

## Before App Review

- Confirm Carbon City's exact legal name in `lib/legal.ts`.
- Meta's permissions reference lists `pages_read_user_content` as a dependency of `instagram_basic`. If App Review requires it, add it to `MESSAGING_SCOPES` in `lib/connections/meta.ts`. Comment counts may also need it; without it, comments show as a dash.
- The reviewer instructions should point to Marketing → Facebook posts and Orders → Inbox.
- A reviewer must still be able to sign in with the dedicated test account email and password, then connect a Page from Settings → Connected Accounts. Facebook Login does not replace that path. See [Facebook Login](facebook-login.md).
- Meta's guidance for `pages_manage_posts` asks the video to show creating, editing and deleting a post.

## Code and tests

- `lib/connections/meta.ts`, `lib/connections/service.ts`: Page selection and Page access.
- `lib/social/`: posts, inbox, drafts, webhooks and storage.
- `app/api/workspace/facebook`, `app/api/workspace/inbox`, `app/api/webhooks/meta`.
- `components/workspace/social/`.
- `tests/stores/facebook-social.test.ts`.
