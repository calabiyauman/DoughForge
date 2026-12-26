# Bakery AI account context import

Experimental local import of bakery operations context from ChatGPT, Claude, Gemini, or pasted notes. This is the path DoughForge can offer today for agentic workflows. It does not deploy, send messages, or use live Kay & Rose customer data.

## Why this is an export, not a live account link

Sign in with ChatGPT can identify a person and, for some apps, use a ChatGPT plan for model requests. Official identity scopes do **not** grant access to ChatGPT conversations, memory, files, or other account context. Claude and Gemini likewise do not give third-party bakery apps a live read of chat history.

The supported connection is therefore bakery-owned:

- ChatGPT: Settings → Data controls → Export data, then upload `conversations.json` or the export ZIP
- Claude: Settings → Privacy → Export data, then upload `conversations.json` or the export ZIP
- Gemini: Google Takeout → My Activity → Gemini Apps as JSON
- Other tools: paste notes or conversation text

DoughForge does not scrape ChatGPT, Claude, or Gemini sessions, and it does not store those providers’ passwords or session cookies.

## Where it appears

- Workspace page: `/workspace/context`
- Context pack: `GET /api/workspace/context`
- Preview: `POST /api/workspace/context/import`
- Apply: `POST /api/workspace/context/import/apply`
- Privacy export: `GET /api/workspace/export`

Owners and managers can preview and import. Employees can read the stored context pack. Other bakeries cannot. Logged-out visitors cannot.

## What import does

1. Reads ChatGPT conversation trees from the visible `current_node` branch, Claude `chat_messages`, Gemini Takeout activity, a ZIP that contains those JSON files, or pasted notes.
2. Shows a preview of conversation titles, excerpts, and operational cues such as priced items, hours, locations, and ingredients.
3. On apply, stores that context pack on the bakery, adds missing catalog cues as **unlisted** items, and adds missing ingredient names with zero on-hand quantity.
4. Does not change bakery hours or locations automatically.
5. Does not send the export to ChatGPT, Claude, Gemini, or any other model provider.

Imported catalog cues stay off the public shop until the bakery lists them. Public `/`, `/shop`, `/shop/[slug]`, `/site`, and `/site/[slug]` omit the context pack, conversation excerpts, and bakery IDs.

## Isolation, privacy, and fail-closed behavior

- Context stays on one bakery.
- Forged `bakeryId` values fail closed.
- Privacy export includes the context pack for owners and managers. Restore keeps it on the same bakery ID. Old backups without the field restore empty.
- Bakery deletion removes that bakery’s imported context.
- If `MONGODB_URI`, `MONGODB_DB`, or `BETTER_AUTH_SECRET` is missing, workspace context APIs fail closed. `/` and demo `/shop` keep working.
- `DOUGHFORGE_KILL_SWITCH=ai-context-import` closes preview and apply. Workspace reads of already imported context stay available.

## Tests

```bash
npm test
npm run typecheck
```

`tests/workspace-ai-context-import.test.ts` covers ChatGPT, Claude, Gemini, and ZIP parsing, tenant isolation, employee write denial, public shop omissions, restore, kill switch, and the absence of the importer on public pages.

## Out of scope

Live ChatGPT/Claude/Gemini account linking, unofficial session scraping, sending imported chats to a model provider, Stripe, SMS, custom domains, live Kay & Rose data, and production deploy. Later agentic workflows can read the stored tenant context pack. Website import remains in `Documentation/bakery-branded-sites.md`.
