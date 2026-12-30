# Facebook and Instagram connections

Added December 29, 2026. A bakery owner can connect Facebook and Instagram on `/workspace/connections` and import business details in Business details.

**Status: built and tested against an invented Meta. Not tried against Meta yet.** Both stay hidden behind the existing “Not available yet” cards until their settings are filled in.

## What each connection does

| | Facebook | Instagram |
| --- | --- | --- |
| Sign-in | Facebook Login for Business | Business Login for Instagram, so no Facebook Page is needed |
| Permissions | `pages_show_list`, `pages_read_engagement`, `pages_manage_posts`, plus the optional messaging permissions | `instagram_business_basic` |
| Imports | Name, description, business type, phone, email, address, hours, products, website, Facebook link and the linked Instagram username | Name, bio, website and Instagram link |
| Access lasts | 60 days, then the owner reconnects | 60 days, then the owner reconnects |
| Disconnecting | DoughForge asks Facebook to remove its access | Instagram has no way for an app to remove itself, so the owner is told where to do it |

The Facebook connection also publishes approved posts and runs the Messenger and Instagram inbox. See [Facebook posts and inbox](facebook-posts-and-inbox.md). Connected Accounts labels that path **Connect Facebook & Instagram**. A bakery still connects the one Page the owner picks. After that pick, DoughForge subscribes that Page to message webhooks. The Meta app webhook URL and field list are set once. The separate Instagram connection is read-only and only imports the profile. The account needs to manage a Facebook Page, or be an Instagram business or creator account.

The same rules as [Square](bakery-connections.md) apply: owners connect, owners and managers import, the owner agrees first and confirms the account afterwards, access keys are encrypted, and one outside account serves one bakery.

## Saved details

When the owner confirms a connection, DoughForge reads the details and saves a cleaned copy with the connection. It also fills in empty fields in Business details. Existing entries stay as they are, and the address and any unclear values wait for the owner to import them. For Facebook, only the Page the owner picked is read.

If reading the details fails, the connection stays and the owner is told to try importing later. Importing from Business details refreshes the saved copy and shows what was found before anything is saved. The chosen Page's access key is stored encrypted with the connection.

The saved copy stays after access expires and can still be used in Business details. Disconnecting, deleting the bakery or a removal request from Meta deletes it. The bakery backup includes it.

## Reconnecting every 60 days

Both connections are due 60 days after connecting, or sooner if Meta ends access first. The connection card shows a small calendar icon with that date.

From a week before, the owner sees a reminder at the top of the workspace and a small icon beside Settings and Connected Accounts. Once access has expired, the reminder and icon turn red. The owner can hide the reminder for the current browser session.

## Setup

Create a Business app in the Meta for Developers dashboard. Add Facebook Login for Business and the Instagram API with Instagram Login.

| Name | Value |
| --- | --- |
| `FACEBOOK_APP_ID`, `FACEBOOK_APP_SECRET` | App ID and App secret from App settings > Basic |
| `FACEBOOK_LOGIN_CONFIG_ID` | Optional but recommended. A Facebook Login for Business configuration that issues a **user access token** and includes every permission listed in [Facebook posts and inbox](facebook-posts-and-inbox.md) |
| `INSTAGRAM_APP_ID`, `INSTAGRAM_APP_SECRET` | The Instagram app ID and secret shown in the Instagram API setup. These differ from the Facebook ones |
| `BETTER_AUTH_URL` | The site address. Return addresses are built from it |
| `CONNECTIONS_ENCRYPTION_KEY` | The same key Square uses |
| `CRON_SECRET` | Needed for renewals |

Facebook Login for signing in to DoughForge is described in [Facebook Login](facebook-login.md). It uses the same app ID and secret, and asks for Page permissions in the same dialog.

Register these addresses in Meta, each after `BETTER_AUTH_URL`:

| Where in Meta | Address |
| --- | --- |
| Facebook Login, Valid OAuth Redirect URIs | `/api/auth/callback/facebook` |
| Facebook Login for Business, Valid OAuth Redirect URIs | `/api/workspace/connections/facebook/callback` |
| Instagram business login, OAuth redirect URIs | `/api/workspace/connections/instagram/callback` |
| Facebook deauthorize callback and data deletion request URL | `/api/workspace/connections/facebook/remove` |
| Instagram deauthorize callback and data deletion request URL | `/api/workspace/connections/instagram/remove` |
| Privacy policy URL | `/privacy` |

Meta expects HTTPS return addresses, so test on a preview deployment with a fixed address. If you turn on Require App Secret, Facebook calls already include `appsecret_proof`.

## Approval

Until Meta approves Advanced Access through App Review, only people with a role on the Meta app can connect. That is enough to test with your own accounts. To serve other bakeries, complete business verification and submit each permission, plus `public_profile`, for Advanced Access.

## Removal requests from Meta

When someone removes DoughForge in their Facebook or Instagram settings, Meta sends a request signed with the app secret. DoughForge checks the signature, tries to unsubscribe a connected Facebook Page, deletes that account's connection and keys, and clears the account ID from the connection history. The reply links to `/connection-removed` with a confirmation code. Business details the owner chose to save stay in the bakery until they clear them or ask for deletion.

## Limits

- Page connecting from Settings happens after a bakery exists. Facebook Login can ask for Page permissions earlier, then wait until the bakery exists before showing the Page picker. The first setup screen still offers pasting from Facebook.
- If Instagram refuses the bio and website fields, the import falls back to the name and username.
- The linked Instagram username on a Facebook Page is optional. If Meta refuses it, the rest of the Page still imports.

## Testing with your own accounts

1. Connect Facebook, cancel once, then connect and confirm the Page name.
2. Import from Facebook in Business details and compare the details and hours with the Page.
3. Do the same with an Instagram business or creator account, and check the bio and website come through.
4. Disconnect Facebook and check DoughForge is gone from Apps and websites in Facebook settings.
5. Connect again, then remove DoughForge from Facebook's settings. Connected Accounts should show it as not connected.

## Code and tests

- `lib/connections/meta.ts`: settings and Meta calls, Graph API v27.0.
- `lib/connections/metaRoutes.ts` and `app/api/workspace/connections/{facebook,instagram}/`.
- `components/workspace/MetaConnection.tsx`, `components/workspace/BusinessSettingsForm.tsx`.
- `lib/business-settings/importProfile.ts`, `metaDetails.ts` and `providerListings.ts`.
- `lib/connections/reconnect.ts` and `components/workspace/ReconnectNotices.tsx`.
- `tests/stores/meta-connections.test.ts`.
