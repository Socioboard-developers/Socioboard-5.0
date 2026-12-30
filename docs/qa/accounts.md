# QA: accounts

Area doc: [accounts](../frontend/areas/accounts.md) · Checks for every screen: [README](README.md#every-screen)

Networks available now: **Facebook Pages, Instagram, X, Threads, LinkedIn profiles, Pinterest, Tumblr, YouTube** (each only where its keys are set: LinkedIn, Pinterest and YouTube aren't on staging yet). The others arrive in phase 3, one by one; each adds its own section here.

## The accounts page
- [ ] **ACC-01** Accounts: a section per network with its count and "Connect another <network> account"; under it each login (name, "Facebook login" / "X login") and its accounts.
- [ ] **ACC-02** An account row: picture with the network's mark, name, handle (or who connected it and when); a badge only when it isn't working (paused amber, the rest red).
- [ ] **ACC-03** No accounts yet → an empty state with **Connect account**.
- [ ] **ACC-04** As editor, contributor or viewer: everything is visible, but no connect, reconnect or manage controls.

## Connecting (real network)
- [ ] **ACC-10** Connect account → the network chooser lists only the networks this server has, with what each can post.
- [ ] **ACC-11** **Facebook:** pick Facebook → Facebook's page → approve → back in the app: "Signed in to Facebook as <name>", the Pages and their linked Instagram accounts, new ones ticked → "Add N accounts" → they're on the Accounts page.
- [ ] **ACC-12** **Instagram:** pick Instagram → choose "Continue with Facebook" (accounts linked to a Page) or "Continue with Instagram" (professional accounts without a Page) → each works.
- [ ] **ACC-13** **X:** pick X → X's page → sign in and approve → back with the account (name, @handle) → add it.
- [ ] **ACC-20T** **Threads:** pick Threads → Threads' page → sign in and allow → back with the profile (name, @username) → add it. While the Meta app is in development mode the Threads profile must be a Threads tester.
- [ ] **ACC-13L** **LinkedIn:** pick LinkedIn → LinkedIn's page → sign in and **Allow** → back with your profile (name and picture, no handle) → add it. It shows under LinkedIn with its login. Company pages aren't offered yet.
- [ ] **ACC-13P** **Pinterest:** pick Pinterest → Pinterest's page → sign in and approve → back with the account (its business name, or its username) → add it. It shows under Pinterest with its login. While Socioboard's Pinterest app has Trial access (the server runs with `PINTEREST_SANDBOX=true`), the account connects the same way, but only boards made in Pinterest's sandbox are offered when posting.
- [ ] **ACC-13U** **Tumblr** (once its keys are on staging): pick Tumblr → Tumblr's page → sign in and **Allow** → back with your blogs → choose which to add (one, some or all) → each shows under Tumblr with its blog name and picture. Renaming a blog on Tumblr later keeps it the same account here (no duplicate on reconnecting).
- [ ] **ACC-13Y** **YouTube** (once its keys are on staging): pick YouTube → Google's page → choose the Google account → allow → back with its channel (name and picture) → add it. It shows under YouTube with its login. While Socioboard's Google project isn't verified, only the project's test users can connect, and Google warns that the app isn't verified (**Continue** goes on).
- [ ] **ACC-13Z** Connect a second YouTube channel: Google asks which Google account to use, so no "sign out first" tip is needed; both channels show under YouTube, each with its own login.
- [ ] **ACC-13X** Connect YouTube with a Google account that has no YouTube channel: back in Socioboard, "YouTube didn't connect" says the account has no channel yet and to create one on youtube.com; nothing is added.
- [ ] **ACC-14** In the asset picker: an account already added shows "Added"; one held by another login says whose (adding moves it); one that can't post says why (not a professional Instagram account, permission not granted).
- [ ] **ACC-15** Cancel on the network's page → back in the app with a readable message and **Try again**.
- [ ] **ACC-16** Connect the same login again → "<name> is already connected", with the switch-account tip; anything not yet added is still offered.
- [ ] **ACC-17** Connect a second Facebook, X, LinkedIn or Pinterest account: the app first shows the tip "sign out of <network> first, or use a private window", then Continue (they have no account picker). Instagram shows its own account picker.
- [ ] **ACC-18** "Not now" in the asset picker → back to Accounts, nothing added.
- [ ] **ACC-19** Connecting from onboarding step 2 returns to onboarding step 3, not to the Accounts page.

## Account and login details
- [ ] **ACC-20** Click an account → its drawer: health (the network's reason if something's wrong), network, login, who connected it, when, last checked.
- [ ] **ACC-21** **Disconnect** → the confirmation says how many scheduled posts will be cancelled → confirm → it's gone, and those posts show as cancelled.
- [ ] **ACC-22** Click a login's **Manage** → its accounts, "Add more from this login" (back to the asset picker), Reconnect, **Remove login** (says how many accounts go with it).
- [ ] **ACC-23** An account that needs reconnecting → red "Needs reconnecting" and **Reconnect** → the network's page → back and working again.

## Posting times (queue slots)
- [ ] **ACC-30** Account drawer (or the Queue page) → **Posting times**: the week from Monday, each day's times as chips, **Add** a time, remove a chip.
- [ ] **ACC-31** **Start from**: weekdays at 09:00 and 15:00, every day at 10:00, or clear all.
- [ ] **ACC-32** A day's menu → copy its times to the weekdays or to every day.
- [ ] **ACC-33** Time zone picker in the dialog: searchable, **scrolls with the mouse wheel**, defaults to the workspace's zone.
- [ ] **ACC-34** The same time twice in a day isn't possible; times stay sorted; it says how many times a week there are.
- [ ] **ACC-35** **Save posting times** → the Queue page, the composer's "Add to queue" and the calendar's free slots all show them.
- [ ] **ACC-36** As editor or below: no Posting times button.

## Account groups
- [ ] **ACC-40** Accounts → **Groups** tab: a line on what groups are for; none yet → an empty state with **New group** (admins only).
- [ ] **ACC-41** **New group** → name and accounts → **Create group** → its card: name, how many accounts, their pictures with each network's mark. Leaving out the name or the accounts says what's missing and sends nothing.
- [ ] **ACC-42** A name another group already has (any capitals) → "There's already a group called …" on the name field.
- [ ] **ACC-43** The pencil → the same dialog with the group as saved → change the name and accounts → **Save changes** → the card shows both.
- [ ] **ACC-44** The bin → "Delete “<name>”?" says its accounts and posts stay → **Delete group** → the card is gone; the accounts are still on the Accounts tab.
- [ ] **ACC-45** A group with an account that needs reconnecting or is paused: its card says how many can't post right now.
- [ ] **ACC-46** As editor, contributor or viewer: the groups are listed, with no New group, pencil or bin.

## Link shortener
- [ ] **ACC-50** As owner or admin: Accounts → **Link shortener** tab. As editor, contributor or viewer: no such tab.
- [ ] **ACC-51** On a server without Bitly's keys: the tab says link shortening isn't set up, with no Connect button.
- [ ] **ACC-52** **Connect Bitly** → Bitly's sign-in → allow → back on the tab with "Connected <account>": the account, "Short links on bit.ly" (or the account's own domain), who connected it and when.
- [ ] **ACC-53** Cancel on Bitly's sign-in page → back on the tab with "The sign-in was cancelled", nothing connected.
- [ ] **ACC-54** **Shorten links when posts go out** on → publish a post with a link → the post on the network has a short link; off → the link goes out as written.
- [ ] **ACC-55** **Reconnect** → Bitly's sign-in → back with "Reconnected <account>".
- [ ] **ACC-56** **Disconnect** → it asks, saying short links already in posts keep working → the tab offers Connect Bitly again, and no "Connected <account>" notice is left above it; a short link in a published post still opens its page.
- [ ] **ACC-57** On a server with a wrong Bitly client ID or secret: **Connect Bitly** → an error message says Bitly didn't accept the server's keys, and you stay on the tab (no Bitly error page).

## Not built yet
LinkedIn company pages (waiting for LinkedIn's approval), TikTok, Snapchat (phase 3, one at a time), the account feed (6.1), plan limits (phase 5).
