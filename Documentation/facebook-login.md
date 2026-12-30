# Facebook Login

Added December 29, 2026. Bakery owners can sign in with Facebook, and the same Facebook dialog asks to connect a Page they manage.

**Status: built and tested against an invented Meta. Not tried against Meta yet.** Facebook Login stays hidden until `FACEBOOK_APP_ID` and `FACEBOOK_APP_SECRET` are set.

## What it does

- `/sign-in` keeps email and password. When Facebook Login is on, **Continue with Facebook** sits under the **Sign in** button, with the official Facebook logo on Facebook blue.
- `/sign-up` shows the same button under **Create account** when sign-up is allowed. While accounts are invite-only, the button appears only with a working invite link.
- A new Facebook user without an invite does not get a bakery account.
- If Facebook returns the same confirmed email as an existing account, Facebook Login attaches to that account and signs the person in. A second bakery account is not created.
- A mismatched Facebook email, or a Facebook email marked unverified, does not take over an existing account.
- `/account` can still connect Facebook Login after an email-and-password sign-in. The Facebook email must match the signed-in account.
- The Facebook dialog asks for `public_profile` and `email`, plus the Page permissions in [Facebook posts and inbox](facebook-posts-and-inbox.md).
- After Facebook Login, if the person manages Pages, DoughForge holds the grant and opens the existing Page picker. Nothing is connected until they pick a Page.
- If the bakery does not exist yet, the Page is not connected. After the bakery is created, DoughForge asks them to choose the Page.
- If they decline Page permissions, they are still signed in and the Page stays disconnected.
- User access tokens are encrypted. Page tokens stay in the existing connection vault. One Facebook account still maps to one bakery.
- Disconnecting the Page does not delete the DoughForge account. If the account has no password, `/account` keeps Facebook Login linked and does not offer Unlink.

## Customer-facing copy

Sign-in, sign-up, account settings, and the Page picker use short labels only, such as **Continue with Facebook**, **Choose the bakery Page**, and **Connect this Page**. Those screens do not explain sharing, invite rules, token handling, or when a Page is connected. Failed or cancelled sign-in still shows a short error. The implementation rules stay in this file, the code, and the tests. Privacy, terms, and data deletion stay factual for Meta App Review.

## App Review

A Meta reviewer must still be able to sign in with the dedicated test account email and password, then connect a Page from Settings → Connected Accounts. Facebook Login is an extra path, not a replacement for that test account.

Register this extra return address in Facebook Login, after `BETTER_AUTH_URL`:

| Where in Meta | Address |
| --- | --- |
| Facebook Login, Valid OAuth Redirect URIs | `/api/auth/callback/facebook` |

The existing Page connection still returns to `/api/workspace/connections/facebook/callback`.

If `FACEBOOK_LOGIN_CONFIG_ID` is set, that Facebook Login for Business configuration must include `public_profile`, `email`, and every Page permission.

Until Advanced Access is approved, only people with a role on the Meta app can use Facebook Login.

## Setup

Uses the same Facebook app settings as Page connections:

| Name | Needed for |
| --- | --- |
| `FACEBOOK_APP_ID`, `FACEBOOK_APP_SECRET` | Facebook Login and Page connections |
| `FACEBOOK_LOGIN_CONFIG_ID` | Optional. Include login and Page permissions in that configuration |
| `BETTER_AUTH_URL` | Builds the Facebook return address |
| `CONNECTIONS_ENCRYPTION_KEY` | Encrypts Page tokens and any Facebook grant held until the bakery exists |

`FACEBOOK_MOCK_ORIGIN` is only for a local invented Meta on localhost. Leave it unset. When it is set on localhost, DoughForge sends the browser to that invented Facebook dialog instead of facebook.com, and Graph calls go there too.

## Code and tests

- `lib/facebookLogin/`, `lib/auth.ts`, `app/facebook/continue`, `components/auth/`
- `lib/connections/service.ts` `holdPendingFacebook`
- `tests/facebook-login.test.ts`, `tests/stores/facebook-login.test.ts`
