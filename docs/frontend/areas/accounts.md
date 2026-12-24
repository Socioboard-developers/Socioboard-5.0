# Area: accounts

**Phase:** 1 (Meta), 3 (other networks, groups, queue slots) · **Folder:** `features/accounts` · **Backend:** [social-accounts](../../backend/modules/social-accounts.md), [scheduling](../../backend/modules/scheduling.md) (queue slots), [shortlinks](../../backend/modules/shortlinks.md)

## Screens
| Route | Screen | Permission |
| --- | --- | --- |
| `/w/:slug/accounts` | Connected accounts grouped by network, then by **login** (e.g. Facebook → "Priya" → her 3 Pages; Facebook → "Brand Admin" → 2 Pages): avatar, name, status (active / needs reconnect), connected by, date. Each network section has **"+ Connect another <network> account"** | `posts:read` |
| `/w/:slug/accounts` → "Connect" | Network chooser: enabled networks only, with a note on what each supports | `accounts:connect` |
| `/w/:slug/accounts/connect/:provider` | **Asset picker** after OAuth: shows which login was used ("Signed in as Priya"), lists that login's Pages / orgs / channels / boards, marks ones already connected | `accounts:connect` |
| (drawer) | Account details: health, which login it comes through, reconnect, disconnect, queue slots editor | `accounts:manage` |
| (drawer) | Login details: its accounts, "Add more Pages from this login", reconnect, remove login (and all its accounts) | `accounts:manage` |
| (tab) | Account groups: create, name, pick accounts | `accounts:manage` |
| (tab) | Link shortener: connect Bitly, auto-shorten toggle | `accounts:connect` |

## 6.1: Account feed
| Route | Screen | Permission |
| --- | --- | --- |
| `/w/:slug/accounts/:accountId/feed` | Recent posts on the account (including ones not made in Socioboard) with likes/comments counts; expand to read comments; items made in Socioboard link to their post | `posts:read` + account access |

API: `GET /accounts/:aid/feed`, `GET …/feed/:itemId/comments`, `POST …/feed/refresh` ([feeds](../../backend/modules/feeds.md)). Networks without feed support show a short explanation.

## Flow: connect an account (first or additional login)
1. User picks a network (or "+ Connect another Facebook account"); where a network has more than one login (Instagram: "Continue with Facebook" for accounts linked to a Page, or "Continue with Instagram"), they pick one → `POST /accounts/connect/:provider` → browser goes to the network's consent screen.
   - Adding another login: we ask the network to show its account picker where supported. Where it isn't, a tip appears first: "You'll be signed in as whoever is logged in to Facebook in this browser. To add a different account, sign out of Facebook first or use a private window."
2. Network redirects to `/api/oauth/:provider/callback` → server creates or updates the login → redirects to `/w/:slug/accounts/connect/:provider?connection=…&result=…` (or `?error=…`, shown as a readable message with a "Try again").
3. If that login was already connected, the page says so ("Priya is already connected") with the switch-account tip, and still offers any of her assets not yet added.
4. Asset picker loads `GET /connections/:cid/assets` → user ticks assets → `POST /connections/:cid/assets` → accounts appear under that login.

The composer's account picker lists every account across all logins (grouped by network, showing the login on hover), so posting to Pages from different Facebook users in one post just works.

**Built in P1-F1** (`features/accounts`):
- Page: a section per network (enabled networks first, in the server's order), each with its count and "Connect another <network> account"; under it each login (avatar, name, "Facebook login", a red "Needs reconnecting" with Reconnect when its token stopped working, Manage for admins), with a thread down to that login's accounts. Account rows show the avatar with its network tile, the handle (or who connected it and when) and a badge unless it's working (paused is amber, the rest red). Admins also see logins nothing was added from yet ("Nothing added from this login yet", with "Add accounts" to the asset picker), under the first network they reach. Viewers see everything but no connect, reconnect or manage controls, and the page doesn't ask for logins (an admin-only list).
- Network chooser (dialog): enabled networks with what each posts; Instagram then offers "Continue with Facebook" (Page-linked accounts) or "Continue with Instagram" when the server has both logins. Connecting a login the workspace already has sends `forceAccountSelection`, and where the network has no account picker (Facebook) the switch-account tip comes first, with "Continue to Facebook". Leaving for the network is always the user's click, and only ever to an `https:` address.
- Asset picker (`/w/:slug/accounts/connect/:provider`, admins only; others go back to the accounts page): who signed in ("Signed in to Facebook as Priya", "Priya is already connected…" with the tip, or "Reconnected…"), then the login's assets by network. New ones start ticked; ones already here show "Added"; one held by another login shows whose and isn't ticked (adding moves it); one that can't post says why (not a professional Instagram account, access not granted). "Add N accounts" or "Not now", then back to the Accounts page, or to onboarding step 3 when the connect started there ([auth-onboarding](auth-onboarding.md)). Listing fails readably: Facebook refusing the login offers Reconnect, a network timeout offers Try again. The list is asked for once per visit (not again when the tab regains focus), and a failed refresh keeps what's on screen and the ticks. `?error=` shows the code as a sentence with Try again.
- Details drawers (in the URL, `?account=` / `?login=`): an account's health (the network's reason when it needs attention), network, login, who connected it, when, last checked; Reconnect and Disconnect (the confirmation says how many scheduled posts are cancelled). A login's accounts (each opens its drawer), "Add more from this login" (the asset picker for that login), Reconnect and Remove login (says how many accounts go with it).
- `/?connectError=<code>` goes to the accounts page of the workspace the person would land in, with the message as a banner. Codes from the URL are only ever looked up, never shown: anything unknown reads as the network failing.
- The plan-limit prompt joins with its phase (P5).

**Built in P3-F4** (link shortener, `components/shortener-tab.tsx`): a **Link shortener** tab (`?tab=shortener`) for people who can connect accounts; others don't see it. No Bitly keys on the server: says so, with nothing to press. Not connected: **Connect Bitly**, which leaves for Bitly's sign-in. Connected: the Bitly account, the domain short links are made on, who connected it and when; the **Shorten links when posts go out** switch (`autoShorten`); **Reconnect**, and **Disconnect** (confirmed: short links already in posts keep working). Bitly's sign-in comes back to `/w/:slug/accounts/shortener?result=` or `?error=`, which hands both to the tab: a note for connected or reconnected, or the error as a sentence (codes from the URL are only looked up, never shown).

**Built in P3-F3** (account groups): the page has **Accounts** and **Groups** tabs (`?tab=groups`). Groups shows each group as a card (name, how many accounts and how many can't post right now, their avatars with network marks, +N past six); account managers get **New group**, edit (pencil) and delete (bin, confirmed: the accounts and posts stay). The editor is a dialog with the name and the account picker, saved together; a taken name shows on the name field. Everyone else sees the groups read-only. In the composer, groups show as chips above the account picker (`GroupChips`): a chip adds the group's accounts that can post, shows a tick once all of them are chosen, and takes them off on a second click; a group none of whose accounts can post is disabled with the reason on hover.

## Behavior
- A connect that comes back with an unknown or used sign-in link lands on `/?connectError=<code>`: the app shows the same readable message as the asset picker would.
- "Needs reconnect" accounts show a red status and a Reconnect button that re-runs the flow.
- Disconnect confirms and states how many scheduled posts will be cancelled.
- Network-specific notes on connect: TikTok/YouTube posts are private until our app passes review; LinkedIn company pages need admin rights.
- Plan limit reached (cloud) → upgrade prompt in the network chooser.

**Built in P2-F3** (posting times; `features/accounts/posting-times.ts`, `PostingTimesDialog`):
- **Posting times** (`accounts:manage`, not for a disconnected account) opens from the account's details and from the queue page: a week, Monday first, each day's times as removable chips with **Add** (a time field) and a menu to copy that day's times to the weekdays or every day; **Start from** a preset (weekdays at 09:00 and 15:00, every day at 10:00, or clear all); the slots' time zone (the workspace's until changed). It says how many times a week there are, and refuses more than the server takes (140). **Save posting times** replaces them all (`PUT /accounts/:id/queue-slots`); a refusal for a disconnected account is explained. Saving refreshes the queue, the composer's "Add to queue" and the calendar's free slots.
- Times are kept sorted and never twice on one day, so what is saved is what the server keeps.
