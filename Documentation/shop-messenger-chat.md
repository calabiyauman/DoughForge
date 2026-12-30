# Messenger chat button on shops and sites

Added December 30, 2026. A round chat button in the corner of a bakery's public shop (`/shop/<slug>`) and site (`/site/<slug>`) opens a small panel with the bakery's name and **Chat on Messenger**. The conversation happens in Messenger, and messages arrive in the same [DoughForge inbox](facebook-posts-and-inbox.md).

## Why a link

Meta retired its embedded Messenger chat plugin on May 9, 2024. On December 30, 2026 the old plugin page redirected to Meta's discovery overview, which lists no embedded chat and recommends `m.me` links for websites. So the button uses plain links and loads no Meta script. Nothing reaches Meta until the visitor chooses a link.

- `https://m.me/<Page ID>`
- `https://ig.me/m/<username>` as **Chat on Instagram**, when an Instagram account is linked with messaging allowed. Meta says ig.me links don't work on Instagram Web, so this option shows only on touch screens.

## When it shows

All of these must be true:

- The bakery has an active Facebook Page connection that isn't due for reconnecting.
- Messaging is on for that Page.
- Connections aren't paused by the kill switch.
- The shop or site is open.
- The owner hasn't turned the button off.

The server reads the Page from the connection. The browser gets only the links.

## Setting

Orders → Shop settings (`/workspace/shop/settings#chat`), **Messenger chat button**. It's on by default. Only the owner can change it, because only the owner connects the Page and answers messages. Managers see whether it's on. The card is hidden when Facebook connections aren't set up.

The choice is saved as `bakeries.chatButton`. It's in the backup, comes back on restore, and goes with the bakery. Disconnecting Facebook hides the button.

## Behavior

- Works with a keyboard. Opening moves focus into the panel. Escape or the close button closes it and returns focus. Clicking or tabbing outside closes it.
- The button stays off the order form. On a wide screen it moves to the other corner. On a narrow screen it hides while the form is there, and **Chat with us** under the form opens the same panel.
- The footer gets extra space so the button doesn't cover its links.

## Demo

The sample shop and site show the button, and **Chat on Messenger** opens the demo inbox at `/demo#inbox`.

## Limits

- A conversation reaches the inbox when the customer sends a message. Just opening Messenger doesn't add one.
- The button disappears when the 60-day Facebook connection lapses, until the owner reconnects.
- The Instagram username is the one saved when the Page was connected.

### Legal pages (not edited)

The privacy page says the Page ID and linked Instagram username are stored for the inbox and order history. Add that DoughForge also uses them to show a chat link on the bakery's public pages, and that choosing it opens Messenger or Instagram under Meta's policy.

## Code and tests

- `lib/social/chat.ts`, `lib/social/chatLinks.ts`, `PATCH /api/workspace/chat-button`.
- `components/shop/ChatBubble.tsx`, `components/workspace/ChatButtonSetting.tsx`.
- `tests/stores/shop-chat.test.ts`, `tests/stores/payments.test.ts`.
