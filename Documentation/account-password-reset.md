# Account password reset

Someone who forgot their password can get an emailed link and choose a new one. Off until the settings below are filled in. No real email has been sent, and it hasn't run against a real MongoDB server.

## For a user

1. On `/sign-in`, choose **Forgot password?** Sign-up also points there when it says an email is already registered. While sign-up is invite-only, it says that only to someone with a working invite link.
2. Enter the account's email on `/forgot-password`. The answer is always the same, whether or not the account exists.
3. Open the link in the email. It works once and expires in 60 minutes.
4. Choose a new password, at least 8 characters like sign-up. Every device is signed out, and any other reset links stop working.
5. Sign in with the new password.

An expired, used or incomplete link says so and offers a new one. An expired or used link is only noticed after the new password is sent.

## Turning it on

| Variable | Meaning | Example |
| --- | --- | --- |
| `AUTH_EMAIL_FROM` | Sender. Its domain must be verified in Resend | `DoughForge <accounts@doughforge.com>` |
| `RESEND_API_KEY` | Resend key. Sending access is enough. Shared with order emails | `re_...` |
| `BETTER_AUTH_URL` | The site's own address, used in the link. `https`, or `http://localhost` | `https://www.doughforge.com` (with `www`, because the bare domain redirects there) |

- Redeploy after changing them on Vercel. Restart the local server after changing them locally.
- If one is missing or invalid, `/forgot-password` says reset isn't available and gives the contact email from `lib/legal.ts`. The API answers 503 and nothing is sent.
- `DOUGHFORGE_KILL_SWITCH=password-reset` (or `all`) turns it off, including links already sent. `email` doesn't, because that covers order emails.
- Keep click tracking off for the sending domain in Resend. It would pass the link, with its token, through a tracking address.

## How it works

Better Auth makes, stores, checks and uses up the tokens. `lib/passwordReset/plugin.ts` is a Better Auth plugin that adds the email, limits and off switch, so calling the API directly doesn't get around them.

- **Link:** built from `BETTER_AUTH_URL`, never from the request. The token comes after the `#`, so browsers don't send it in addresses, logs or referrers. The page removes it from the address bar when it opens.
- **Better Auth's own link** (`GET /api/auth/reset-password/<token>`) has the token in the address. We don't use it, and it answers 404.
- **Storage:** only a hash of the token is saved, in the `verification` collection.
- **One use:** Better Auth removes the token and changes the password in one MongoDB transaction. If a link is used twice at once, MongoDB refuses the second removal, the driver tries again, finds no token, and the answer is `INVALID_TOKEN`. Transactions need a replica set, which Atlas always is.
- **Pages:** both are `noindex` and `no-referrer`, and neither counts page views. The page-view code on other pages saves the path and three `utm_` tags, never the rest of the address.
- **Suspended accounts:** the password can change, but sign-in is still refused. The reset itself never signs anyone in.
- **Email:** leaves out the account's name, because anyone could have typed it at sign-up.

## Same answer, similar time

Every answer waits at least 2 seconds, so a normal send isn't visible. If Resend takes longer than that, up to its 10-second limit, a slower answer could hint that the account exists.

The email is sent before the answer. Next.js 14 has no supported way to finish work afterwards, and Vercel can stop a function once it has answered. Next.js 15 has `after()`, which would remove the wait.

If Resend refuses or doesn't answer, the user still sees the usual message, because a different one would show the account exists. The server log says `A password reset email was not sent` with a reason (`settings`, `busy` or `rejected`) or `may not have been sent`. It has no address or link.

## Limits

Counted per clock hour in `passwordResetLimits`, shared by all server instances.

| What | Limit |
| --- | --- |
| Requests for one email, with or without an account | 3 |
| Requests from one connection | 10 |
| New passwords sent from one connection | 20 |

Emails and IP addresses are stored only as keyed hashes, and are removed after the hour. If the database can't count, nothing is sent. Better Auth's own limit of 3 requests a minute also applies in production, per server instance.

Someone could use up another person's 3 requests. That person would still get 3 working links.

## Tests

`npx tsx --test tests/stores/password-reset.test.ts` uses the real Better Auth with in-memory storage and a pretend Resend. Better Auth's own in-memory storage doesn't notice two transactions changing the same row, so a link used twice at once could work twice in the test. `tests/helpers/conflictingMemoryAdapter.ts` makes it start again, as MongoDB does.

## Not included

- An email saying the password was changed.
- Changing a password while signed in.
- Email verification at sign-up. Better Auth supports it. It needs a second email, a "check your email" step with a resend button, a page for the link, limits, and a decision about accounts that already exist.
