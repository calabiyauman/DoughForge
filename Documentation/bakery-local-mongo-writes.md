# Bakery local Mongo writes

Experimental local storage fix for DoughForge workspace writes. This does not change Kay & Rose production systems, print environment values, or deploy.

## Problem

A local Mongo replica can complete a write and still return write-concern error 79 when the client asks for an unknown mode named `major`. The document is stored (`ok: 1`, `n: 1`), but the driver throws. Analytics inserts already treated that successful local write as complete. Other workspace writes could still fail the same way.

## What changed

- `normalizeMongoUri` rewrites the invalid write-concern mode `major` to `majority` in memory before the Mongo client connects. The URI is never logged.
- Workspace store writes treat a successful local write-concern quirk as complete, matching analytics inserts.
- Better Auth uses the same Mongo client, so sign-up and session writes get the rewritten URI too.

If `MONGODB_URI` already uses `majority`, `1`, or no write-concern mode, it stays unchanged.

## Tests

```bash
npm test
npm run typecheck
```

`tests/workspace-mongo-write-concern.test.ts` covers URI rewriting and the successful write-concern quirk. Isolation coverage for support and restore stays in `tests/workspace-isolation-review.test.ts`.

## Out of scope

Changing `.env` values, Atlas provisioning, production deploy, and live Kay & Rose data.
