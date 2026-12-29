# Hybrid billing handoff

This is the issue 13 commercial model. Implementation notes for the workspace credit wallet, pack checkout, and webhooks are in `Documentation/bakery-billing.md`. The source handoff from draft PR #12 remains in `docs/doughforge-hybrid-billing.md`.

## Approved plans

| Plan | Monthly | Annual | Monthly included AI credits |
| --- | ---: | ---: | ---: |
| Cottage | $79 | $790 | 200 |
| Professional | $179 | $1,790 | 600 |
| Multi-Location | $299 | $2,990 | 1,200 |

Prepaid extra credits: 100 AI credits for $20, one-time. Default extra spending limit: $0.

Do not change the three base plans for launch. Do not enable automatic overages, automatic top-ups, or planned add-on purchases.

Launch work starts from the sandbox catalog on `codex/doughforge-sandbox-billing` and stays off production until the release gates in the PR #12 handoff pass.
