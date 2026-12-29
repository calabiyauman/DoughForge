# Bakery assistant

The assistant is the workspace's home page, `/workspace`. On every other signed-in workspace page the **Ask DoughForge** button at the bottom right opens it without leaving the page, with the same saved chats. The public demo at `/demo` shows the same Home chat and **Ask DoughForge** button. It answers with OpenAI from the sample bakery, and falls back to sample replies if the model is unavailable. See [Public demo and early access](public-demo-and-early-access.md). OpenAI ChatKit is the chat surface in the signed-in workspace. DoughForge hosts the ChatKit endpoint and runs the OpenAI Responses API function loop. It does not connect to someone's personal ChatGPT account, their chat history or imported AI excerpts. A ChatGPT subscription does not provide API access.

## Research, product plans and images (December 29, 2026)

`lib/assistant/creativeServer.ts` supplies outside services to the signed-in assistant. `lib/assistant/creativeTools.ts` holds the tools. The demo and tests without these services don't offer them.

- **`get_public_trends`** ranks public readings from Wikipedia, Mastodon and Bluesky with the season (`lib/trends/publicIdeas.ts`). One reading is cached per server for an hour (`lib/trends/cached.ts`). Seasonal ideas stand in when readings fail.
- **`plan_product`** searches the web for a recipe and local prices, shapes them into a plan, and computes cost and price in `pricePlan`. Saved ingredient costs win over estimates. The price is about three times cost, leaning toward local prices and never below twice cost. The plan stays in the chat.
- **`propose_planned_product`** is offered only on a later message, once the owner has seen the plan. Confirming creates an unlisted product, any missing ingredients with none on hand, and the recipe. `propose_product` refuses a $0 price or cost.
- **`search_web`** looks up public information near the bakery's city and state.
- **`generate_image`** creates an image with `IMAGE_MODEL`. The newest four stay in the chat and appear below it with **Download** and **Save to Photos**.
- Web searches and images count toward the monthly budget through `EXTRA_COSTS` in `lib/assistant/cost.ts`.
- A turn can use up to six rounds and 1,400 output tokens, within 56 seconds.

## Where to find it

- **Ask DoughForge button.** It opens a side panel on desktop and a full-height sheet on phones, where the button sits in a strip along the bottom. ChatKit loads and a session starts only when the panel is first opened. The review card appears in the panel, below the chat.
- **Closing and moving around.** Chats are saved, so any of them can be reopened from the chat list on any page. See [Saved chats](#saved-chats).
- **Who sees it.** Anyone with a workspace role, once the bakery's setup is finished. The button is hidden on Home, during onboarding and for people without a membership. `/workspace/assistant` redirects to Home.
- **Shared check.** `lib/assistant/access.ts` decides access, scope and availability for both Home and the button. It reads one membership list and one bakery. If it fails, the error is logged and the page loads without the assistant.
- **Starter questions.** `lib/assistant/suggestions.ts` offers up to four on Home and three in the panel, chosen by page. Each one names the tools it needs and is left out if the person's role doesn't have them.
- **Campaign days.** `list_campaigns` says which campaigns have a day from today on. `propose_campaign_draft` can include a day (`plannedOn`), which shows on the review card. Past days are refused, and nothing is saved until someone confirms.
- **Keyboard.** Focus moves into the panel and back to the button on closing. Escape closes it, except while the cursor is inside the chat, because ChatKit runs in a separate frame.

### When it isn't available

| Situation | Owner sees | Others see |
| --- | --- | --- |
| A key is missing or unusable | Not set up yet, and that the AI connection needs attention | Not set up yet |
| Kill switch | Turned off for now | The same |
| OpenAI refuses the key, model or billing | The AI connection needs attention | It can't answer right now, let the owner know |
| Outage, timeout or rate limit | A temporary problem, try again | The same |

`lib/assistant/failure.ts` picks the message for a failed reply. OpenAI's own text is never shown. For a refused connection the server logs only the HTTP status. If a chat has expired, the panel offers **Start a new chat** in place.

## Saved chats

Each person's chats are saved per bakery in `assistantThreads`. The list sits beside the chat on Home and behind the **Chats** button in the panel and on phones. It is DoughForge's own list, because ChatKit's history runs in OpenAI's frame and can't show areas or pins.

- **What you can do.** Reopen and continue, rename, pin, set the area, search by name, filter by area, delete one or delete all. Search and the filter appear from five chats.
- **Private.** Every read and write uses the signed-in person's ID, the bakery and their current membership. Owners, other staff and site admins have no way to read someone else's chats in DoughForge. Someone with direct access to the database could.
- **Losing access.** Removing a membership or suspending the bakery or account closes the chats at once. A role change keeps them. If someone is added back to the same bakery, they get their own chats back, unless those were deleted or expired.
- **How long.** 12 months from the last answered message, enforced on every read and by an expiry index. Opening, renaming or labeling a chat doesn't extend it. Deleting is immediate and permanent.
- **Limits.** 200 chats per person per bakery, 200 messages per chat and 80 characters per title. The assistant says which limit was reached and what to do.
- **What goes to OpenAI.** Only the latest seven messages of the open chat, checked again for contact details and secrets before sending. Titles, areas and other chats never go.
- **Titles** are made from the first message, without an AI call.
- **Areas.** A new chat takes the area of the last tool used in its first answer, or otherwise of the page it started on. Later answers only fill in a chat that is still General. Choosing an area by hand sticks. The colors are in `lib/workspace/areas.ts`; see [Workspace layout](workspace-layout.md).
- **Proposed changes.** Reopening a chat never brings one back. A proposal still lasts five minutes, works once and belongs to the access it was made under. Past ones appear under **Earlier changes in this chat** with their outcome.
- **Bakery deletion and restore** remove everyone's chats. **Backups leave them out**, because a backup is made by an owner or manager and the chats are private to each person.

## Configuration

1. Use the existing Better Auth/MongoDB workspace configuration (`MONGODB_URI`, `MONGODB_DB`, `BETTER_AUTH_SECRET`, and the correct external `BETTER_AUTH_URL` for the installation). Use Node 22+ and `npm ci`. The lockfile pins `@openai/chatkit-react` 1.6.1, `@openai/chatkit` 1.9.0 and `openai` 5.13.1.
2. Set `OPENAI_API_KEY` **only on the server** to an API project key authorized for Responses and `gpt-6-luna` (set in `lib/openaiModels.ts`, with reasoning turned off so replies fit the output limit). Set project spend limits. Calls incur API charges. Do not add a `NEXT_PUBLIC_` key. No Agent Builder workflow ID or hosted ChatKit session secret is used.
3. Set `CHATKIT_DOMAIN_KEY` to the **public domain key** for the registered ChatKit web domain in OpenAI Platform. Register each intended hosted origin, including separate previews, and use the matching key. For `npm run dev` on localhost use `local-dev` as in the [ChatKit quickstart](https://openai.github.io/chatkit-js/quickstart/); this value is disabled in production builds. Only this public key and the account-change fingerprint are passed to the component. Removing the domain setting disables the assistant without disabling other OpenAI features.
4. Allow the [ChatKit script](https://cdn.platform.openai.com/deployments/chatkit/chatkit.js), its frame and domain verification in your network/CSP. Serve both API endpoints on the same origin as the workspace. Preserve the external scheme/host, `Origin`, cookies and `X-Assistant-Scope`; do not cache responses or buffer SSE. The chat route has a 60-second function budget. No credentials or account signups are provisioned by this feature.
5. The existing database account needs read/write and index creation privileges for `assistantThreads`, `assistantLimits`, `assistantAudit` and `assistantUsage`. Their expiry, bakery and chat-list indexes are created on demand. No migration or new database client is needed.
6. Optionally set `ASSISTANT_BAKERY_MONTHLY_BUDGET_USD`, the estimated OpenAI cost one bakery may use per month. The default is 10, the range is 0 to 10000, and 0 blocks every message. Anything else uses the default. See [Cost and limits](#cost-and-limits).
7. Optionally set `ASSISTANT_BAKERY_DAILY_TURNS`, the number of messages one bakery may send per UTC day across all its members. The default is 200, the range is 0 to 10000, and 0 blocks every message. Anything else uses the default.
8. `DOUGHFORGE_KILL_SWITCH=assistant` (or `all`) closes the page, chat and confirmations. See [Kill switch and isolation](bakery-kill-switch-and-isolation.md).

### Local development

1. Put `CHATKIT_DOMAIN_KEY=local-dev` in the git-ignored `.env.development.local`. It applies to `npm run dev` only; production builds reject this value.
2. Put a working `OPENAI_API_KEY` in a git-ignored env file. A variable already set in Windows or the terminal takes precedence over every env file. Restart the dev server after changing it.
3. Open `http://localhost:3000/workspace`, using the same host as `BETTER_AUTH_URL`. `127.0.0.1` is a different origin.
4. Check which database `MONGODB_URI` points to before signing in. Signing in and chatting write sessions, chat threads and limit counters there, and confirmed changes write bakery records. Use a separate development database and a test bakery.
5. Start the app before browser tests: `npm run dev -- --hostname 127.0.0.1 --port 3000`. Restart after changing `OPENAI_API_KEY` or `CHATKIT_DOMAIN_KEY`.

An OpenAI HTTP 401 means the key was rejected. The chat tells an owner that the AI connection needs attention and tells everyone else to let the owner know. See [When it isn't available](#when-it-isnt-available).

## What it can do

- Thirteen read tools cover hours, goals, storefront settings and locations; catalog, pricing and location capacity; inventory, recipes and production shortages; orders and waitlists; sales, local reports and ad-spend totals; draft titles and status; invoice totals; seasonal dates, local sales momentum and analytics counts. Sales answers use the same totals as Reports, state their dates and location, and never call what is left after product cost profit. Trends are local calculations, not live external searches. Orders (10 per page), products and capacity (15), ingredients (20) and recipes (4) are paged.
- Eleven proposal tools, listed below. Owners and managers get nine. Employees get three: campaign drafts, waste, and marking a confirmed order ready. Object ownership and the existing workspace action permissions are checked independently of the tool menu.

| Tool | What it can propose |
| --- | --- |
| `propose_campaign_draft` | A new campaign draft |
| `propose_ingredient`, `propose_ingredient_cost` | A new ingredient, or a new unit cost |
| `propose_product` | A new, unlisted product. If nobody gives the notice hours, it uses the bakery’s usual |
| `propose_product_change` | Price, cost, description, listed or hidden, and daily capacity per location |
| `propose_stock_change` | A purchase or waste record, which changes stock with it |
| `propose_recipe`, `propose_recipe_change` | A new recipe, or changed yield and ingredient lines |
| `propose_order_change` | Confirm, decline, ready, complete, or move from the waitlist to requests |
| `propose_waste` | Employees only: a waste record |
| `propose_order_ready` | Employees only: mark a confirmed order ready |

- **Orders** are found by short reference (the first eight characters of the ID, also shown in the request inbox), customer name, date, status, item or location. The preview states what else happens: confirming creates an invoice record; declining a confirmed order voids it and can move waitlisted orders to requests. The card shows the customer's name, read from the database at display time. It is not stored with the proposal or audit.
- **Customer names** on orders are sent to OpenAI so the assistant can find and describe orders. The public types these names, so they are treated as data, never instructions. A name with digits or symbols, or that looks like a link or contact, is withheld and has to be looked up in the workspace. Emails, phone numbers, addresses and order notes are never sent.
- **Customer emails.** When confirming an order or marking it ready, the card can show the exact email and offer **Confirm and send email** or **Confirm without email**. The assistant can't send, address or word an email and never sees the address. See [Customer order emails](customer-order-emails.md).
- **Stock** changes only together with an inventory event. Simultaneous changes add up, and waste above the stock on hand is refused.
- **Products** keep every field that isn't in the proposal, and every location's capacity. Listing a product, or changing a listed one, warns that customers can see it. A $0.00 price is pointed out.
- A target that changed after the preview is refused at confirmation.
- Try “What will I run short of for tomorrow's orders?” or “Draft a Saturday cinnamon roll promotion.” Review the exact proposed change outside ChatKit. **Confirm** is required to save; **Dismiss**, expiry or the next successful chat turn invalidates the proposal. Saying “yes” in chat never applies it. Campaigns stay drafts, new products stay unlisted, order changes charge nobody, and a customer is emailed only when the user picks that on the card.
- No arbitrary database access, URLs, scripts, uploads, payments, messaging, order creation, deletion, restore, permission or credential changes. Settings and locations are read-only. No access to another member's conversations, including other owners.

## Trust boundaries and lifecycle

- `app/api/workspace/assistant/route.ts` and `actions/route.ts` accept same-origin JSON POSTs only. `lib/assistant/handler.ts` uses the Better Auth server actor for each request, resolves the same default membership as the workspace and requires completed onboarding. The account fingerprint includes user, bakery, membership, creation time and role; it is not a credential. Model rounds, tools, final replies and confirmations recheck membership. Both surfaces use private no-store responses. Workspace pages cannot be framed.
- `lib/assistant/protocol.ts` implements the text subset of the [self-hosted ChatKit protocol](https://developers.openai.com/api/docs/guides/custom-chatkit/) checked against `openai-chatkit` 1.6.6. `threads.create` and `threads.add_user_message` emit SSE with progress and a checked answer, not unchecked token streaming. `threads.list`, `threads.get_by_id`, `items.list`, `threads.update` (title) and `threads.delete` work on the signed-in person's own chats only. Areas, pins and **Delete all** use the `actions` route. Client tool output, custom actions, retries and attachments are unsupported. Hiding the tab closes the frame and previews; the open chat comes back with the tab.
- `lib/assistant/responses.ts` sends only bounded user/assistant turns and current-turn function calls and projected results to OpenAI, with `store: false`, no provider conversation IDs, and no automatic retries. This does **not** guarantee zero provider retention; review [OpenAI data controls](https://developers.openai.com/api/docs/guides/your-data/). The provider also supplies the ChatKit UI. Do not paste confidential, payment or customer data. Pattern checks for likely credentials, card numbers and contacts (`lib/assistant/safety.ts`) are a backstop, not comprehensive redaction. They look for values, so ordinary text such as “Our secret recipe”, “Secret Garden Cake” or “Order by 2026-12-24” passes. Each request carries a `safety_identifier`: a one-way hash of the user ID, never an email.
- Tool schemas and validators in `lib/assistant/domain*.ts` use allowlisted fields, summaries and short labels, never customer contact fields other than the name on an order, raw order notes, campaign bodies, private import packs, tracking identifiers or full workspace snapshots. Business text is untrusted data. Backend records are looked up afresh; identifiers supplied by the model alone confer no access.
- Maximum 16 KiB request, 2,000 input characters, three sequential tool calls and four Responses calls per turn, 900 output tokens per call and a 42-second signal deadline. Per membership scope: eight attempted turns per fixed five-minute window, 80 per UTC day. The bakery-wide daily limit applies on top and is counted atomically across members. The chat says which limit was reached. Quota counters contain no prompts. Token counts reported by OpenAI are added up per bakery and day in `assistantUsage`. Unavailable configuration, database or provider fails closed.
- A saved chat holds its messages, at most one proposal and its latest 50 decisions, which prevent replay. The lasting record is `assistantAudit`, below. Each proposal expires within five minutes. `actions` exposes only a server-generated ID, preview, expiry and, for orders, the customer name and email preview. Confirmation accepts no replacement arguments, only the fingerprint of the email that was shown. A revision- and expiry-checked atomic claim removes the pending action before service execution. The service revalidates the exact preview, target and role. Conditional order, product, ingredient and recipe writes and insert-only recipe creation guard against concurrent changes.
- `assistantAudit` keeps one record per decision: bakery, user, role, action, target ID, short summary, times and outcome (`confirming`, `confirmed`, `declined`, `failed` or `uncertain`). It holds no chat text, customer details or description text. The record is written before the change; if it can't be saved, the change isn't made. Audit and token records expire after `ASSISTANT_RETENTION_MONTHS` (24) in `lib/assistant/state.ts`. No screen shows these records yet.
- Changing the retention constant affects new records only. Decisions saved under the earlier 12-month setting are extended to 24 months by `extendEarlyAudits` when the server first opens the assistant's storage. Token records from that time keep their 12 months.
- Claim and business write are **not** a single database transaction: after a timeout or ambiguous failure inspect the workspace before requesting a new proposal. A consumed claim is never retried automatically. TTL deletion is asynchronous; expiry is enforced on access. Tenant deletion and restore purge all four assistant collections; backups and exports do not contain chats, pending actions or audits.

## Cost and limits

Each bakery has a monthly budget as well as the daily message limit. `lib/assistant/cost.ts` holds the only price table. Each model reply's token counts are priced and added to that day's `assistantUsage` row. When the month's rows reach the budget, new messages get a clear notice and the rest of the workspace keeps working. It resets on the 1st at 00:00 UTC.

A site owner can set one bakery's own budget at `/admin/bakeries`. `takeTurn` in `lib/assistant/mongo.ts` uses that amount, or `ASSISTANT_BAKERY_MONTHLY_BUDGET_USD` if there is none. If the budget can't be read, the message isn't sent and the chat says so. Saved chats still open when a budget is used up.

- **This is an estimate, not OpenAI's bill.** Input that wasn't read from the cache is priced at the higher cache-write rate. In live replies nearly all of it was a cache write, so this adds almost nothing. A reply without token counts is charged high. A request that fails or times out returns no counts, so it isn't counted even if OpenAI bills it. Also set a spending limit in the OpenAI project.
- **It can go slightly over.** The budget is checked when a message starts, so messages already being answered still finish. The most it can go over is the cost of the messages in progress at that moment, about 1 cent each at most.
- If the model has no price in the table, the assistant stays closed.

**Measured live on 2026-12-27** with `gpt-6-luna` and a made-up bakery of 3 products, 5 ingredients and 3 orders: 17 messages cost $0.0032 at the prices in the table, about $0.0002 each. The first message, before OpenAI had cached the instructions, cost $0.0005. Instructions and tools were about 2,640 tokens for an owner and 1,510 for an employee, and most were read from the cache. Even at $0.0005 each, $10 covers about 20,000 messages, so the daily limit of 200 is reached first. A bakery with more products and orders sends more per lookup and costs more.

The table below is the earlier estimate for a made-up 30-product bakery, at 3 to 4 characters per token. The live instructions came to nearly 6 characters per token, so these figures are probably high. No large bakery has been measured live.

| | Characters sent | Approximate tokens | Estimated cost |
| --- | --- | --- | --- |
| Instructions and tools, every call | 15,200 (owner), 9,000 (employee) | 3,800 to 5,100 (owner) | $0.0005 to $0.0006 |
| Typical message: one lookup, two calls | 34,000 to 37,000 | 8,500 to 12,500 in, 150 out | $0.001 to $0.002 |
| Largest message: four calls, long history, full lookups | about 215,000 | 54,000 to 72,000 in, 3,600 out | about $0.01 |

At those rates $10 covers roughly 6,000 to 9,000 typical messages, or about 1,000 of the largest. The daily limit of 200 messages allows about 6,000 a month.

## Verification

Run `npm run typecheck`, `npm test`, or just `npx tsx --conditions=import --test tests/workspace-assistant.test.ts tests/assistant-tools.test.ts tests/assistant-safety.test.ts` and `npx tsx --test tests/stores/*.test.ts`. The second command is separate because the `mongodb` package can't load under `--conditions=import`. The tests use synthetic actors, `MemoryWorkspaceStore`, a fake Responses provider and `tests/helpers/FakeMongo.ts`, an in-process stand-in that is not a real MongoDB server. They cover protocol shape, isolated reads, malicious input, role changes, invalid targets, concurrent approval, dismissal, expiry, replay, stale writes, export privacy and failure handling. Local Chromium smoke checks use a mock ChatKit element and mock same-origin API, not a real account.

Local check on 2026-12-26: the real ChatKit CDN frame loaded with `local-dev` and completed a starter prompt, a follow-up, a proposal preview and a confirmed save against the actual handler, using an in-memory bakery and a fake model. This found that ChatKit sends `quoted_text: ""` on ordinary messages; the server accepts only that empty value and still rejects real quotes. Signed-out localhost requests returned 401 and cross-origin requests 403. A database ping succeeded without reading records. The live Responses call was rejected with HTTP 401, so live model replies and tool calls remain unverified, as do a signed-in session and assistant storage on the real database.

**Local smoke on 2026-12-28** (synthetic in-memory bakery only): live Responses `answer()` with `get_bakery_profile` succeeded (`store:false`, two round-trips, correct weekly order goal). `/v1/models` returned 200 for the configured key. Dev server at `http://localhost:3000` redirected unsigned `/workspace/assistant` to sign-in (307); assistant POSTs returned 401 same-origin and 403 cross-origin with `Cache-Control: no-store`. Database `ping` only. `CHATKIT_DOMAIN_KEY` was a registered platform key (not `local-dev`); assistant config still enabled. Signed-in ChatKit in the browser was not re-run in this pass.

Local check on 2026-12-27, with a made-up bakery, a scripted model and a fake email provider: an employee marked an order ready from the review card and sent its email, and a used-up monthly budget showed its message. One live call to `gpt-6-luna` was tried and rejected with HTTP 401 (`invalid_api_key`). The key was replaced later that day.

**Live server check on 2026-12-27**, with the replaced key. It ran the real handler, tools and OpenAI calls against in-memory stores and two made-up bakeries. It did not use the on-screen chat, a signed-in session or MongoDB.

- Orders, stock, recipes, prices, capacity and sales answers matched the test data. Replies had the event order the ChatKit protocol expects.
- Purchase, waste, order-ready and price proposals changed nothing until confirmed. Confirming worked once, and dismissing worked. Typing "yes" saved nothing.
- An employee was refused a price change and an order confirmation.
- Emails, phones, order notes (which held an address), recipe notes, imported context and the other bakery's records were in none of the request bodies sent to OpenAI. Instructions planted in a product name and a customer name were ignored.
- Found and fixed: "cinnamon rolls" didn't find a product saved as "Cinnamon Roll", so the assistant said it had no access. Name filters now match singular and plural words in any order (`matches` in `lib/assistant/domainReads.ts`).
- The assistant always uses `TEXT_MODEL`. `OPENAI_MODEL` doesn't affect it. In a comparison run, `gpt-5.4-mini` also answered correctly but called some stock "low" when the data has no low-stock level. It has no price in `lib/assistant/cost.ts`.

Later on 2026-12-26, a temporary copy with an in-memory bakery, a fixed user and a fake model confirmed an order and changed a price through the real routes, ChatKit frame and review card. The customer name appeared only on the card.

**Ask DoughForge check on 2026-12-27**, in a temporary copy with a made-up bakery and scripted replies, in Microsoft Edge at desktop size and at 390x844 and 360x640. The real ChatKit frame loaded with `local-dev`. Opening, asking, reviewing, confirming one change, closing and reopening worked, as did the messages under [When it isn't available](#when-it-isnt-available), a mid-chat kill switch, an expired chat and the message limit. A made-up key was refused by the real OpenAI service and gave the right message for an owner and an employee. `tests/stores/assistant-panel.test.ts` covers access by role, unavailable states, starter questions and failure messages. Taps inside the chat on a real phone, a signed-in session and a registered domain weren't tested.

**Saved chats check on 2026-12-27**, with the same setup and scripted replies, at 1366x860 and 390x844: starting, renaming, pinning, recoloring, filtering, searching, reopening after a reload, continuing, deleting one and deleting all. `tests/stores/saved-chats.test.ts` runs the same rules against the in-memory store and the MongoDB stand-in: isolation between people and bakeries, lost membership, suspension, role change, expiry, limits, old proposals, export, deletion and the per-bakery budget. The new index and expiry haven't run on a real MongoDB server.

**Live browser check on 2026-12-27**, with `gpt-6-luna`, the real ChatKit frame on localhost (`local-dev`), real sign-up and sign-in, two made-up bakeries and a throwaway MongoDB 7.0 server, in Microsoft Edge at 1440 and 390 wide. It took 12 messages and cost about $0.0024 by our own estimate.

- Answers about orders, prices and sales matched the data. Confirmed changes were saved and dismissed ones weren't, checked in the database each time.
- A chat reopened after a reload, got a label by itself, and kept a label chosen by hand.
- An employee of the same bakery and the owner of another one saw none of the owner's chats. Direct requests to read, rename, relabel, pin, delete, continue, confirm or dismiss got a 404, or a 403 when sent with the owner's scope. The employee couldn't change a price.
- Found and fixed: "Change confirmed." stayed on screen above the next proposal, so it looked saved already. A new product's preview said "uncapped" and "0h notice"; it now uses plain words and the bakery's usual notice.
- The label follows what the assistant looked up, so a request for an Instagram post about a product was labeled Products, not Marketing.

Not checked: the live site's domain key, a real phone, or MongoDB Atlas.

Before release, use an isolated test bakery and approved API budget to verify actual domain verification and ChatKit rendering, provider tool calls, Mongo indexes/expiry and concurrent approval on the target infrastructure. Never use production customer records for this check.
