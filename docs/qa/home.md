# QA: home

Area doc: [home](../frontend/areas/home.md) · Checks for every screen: [README](README.md#every-screen)

## Opening it
- [ ] **HOME-01** Opening a workspace (signing in, the switcher, `/w/<slug>`) lands on **Home**; Home is first in the sidebar, above Calendar, and highlighted. The page greets you by first name as its heading, with a sunrise, sun or sunset icon ("Good morning" until noon, "afternoon" until 18:00, then "evening", on the workspace's clock), today's date, and a green "Next post in …" pill when something is scheduled for today or tomorrow.
- [ ] **HOME-04** On a laptop the page has four count cards in a row, then two columns (Needs attention and Up next on the left; Get started, quick actions, tasks and activity on the right); on a phone or a narrow window the cards stack two or one to a row and the columns become one, with nothing cut off.
- [ ] **HOME-05** The count cards: **Going out today** (with the next time), **Awaiting review** (how long the oldest has waited), **Needs fixing** (the networks), **Open tasks** (how many are overdue). Each opens its page: the calendar, Approvals, Posts → Failed (or Accounts) and Tasks. As viewer: only Going out today and Open tasks; as contributor: no Awaiting review.
- [ ] **HOME-02** ⌘K → type "home" → "Home" opens it.
- [ ] **HOME-03** While it loads, each section shows grey placeholder rows, never a blank page; a section that fails says so with **Try again**, and the others still show.

## Needs attention
- [ ] **HOME-09** The heading shows how many rows there are in a red badge; each row has a coloured round icon, two lines and a button on the right.
- [ ] **HOME-10** A post that couldn't go out shows as "<network> post failed" (or "A post didn't go out" when several networks failed) with its text in quotes; **Retry** opens the post's page, where each account has its own retry (real network: break a connection, then publish).
- [ ] **HOME-11** An account that needs signing in again shows "<account> needs signing in again · <network> · posting paused" with **Reconnect**, which opens Accounts. As editor: not shown.
- [ ] **HOME-12** Posts others sent for review show as one row, "2 posts awaiting review · From <name> · <how long ago>" (the oldest); **Review** opens the review panel at the oldest. A post you sent yourself isn't counted. As contributor: no review row.
- [ ] **HOME-13** An unread @mention in a comment in this workspace shows "<name> mentioned you" and when; **Reply** opens the comment and marks it read. Mentions from your other workspaces don't show here.
- [ ] **HOME-14** With nothing to deal with, the section shows a green tick: "You're all caught up. Nothing needs you right now."

## Up next
- [ ] **HOME-20** Posts scheduled for today and tomorrow show under **Today** and **Tomorrow** on a timeline (an orange dot per post), in the workspace's time zone (set a workspace time zone different from your computer's and check the times), with the time, the post's first picture with the network's mark on its corner (just the mark when it has no picture), the account and the text; ones already sent don't show. Clicking one opens the post. **View calendar ↗** opens the calendar.
- [ ] **HOME-21** An account with posting times and a free one in the coming week shows "Nothing queued for <account> on <day, time>" with **Write**, which opens the composer with that account and time filled in. As viewer: no Write.
- [ ] **HOME-22** With nothing scheduled and no free posting times, the section says "Nothing scheduled for today or tomorrow" with **Schedule a post** (opens the composer). As viewer: no button.

## Get started, quick actions, tasks
- [ ] **HOME-30** A new workspace shows the **Get started** card here (not on the calendar any more); see AUTH-54 and AUTH-55.
- [ ] **HOME-31** Quick actions are three tiles, an icon over a name: **Upload media** opens Media, **Add to queue** the Queue page, **Connect account** Accounts (New post is in the sidebar). As editor: no Connect account. As viewer: no quick actions.
- [ ] **HOME-32** **My tasks** lists tasks assigned to you that aren't done, soonest due first; overdue ones say "Overdue · <when>" in red; clicking a title opens it on the Tasks page.
- [ ] **HOME-33** Tick a task's box → "“<title>” is done" and it leaves the list (and shows under Tasks → Done).
- [ ] **HOME-34** As owner, admin or editor: **+ Add a task** at the bottom opens the Tasks page with New task open; closing it leaves the Tasks page. With no tasks, the section says "Nothing assigned to you". As contributor or viewer with no tasks: no My tasks section.

## Recent activity
- [ ] **HOME-40** As owner or admin: approve a post, schedule one, connect an account → each shows within a minute with the person's picture as "<name> approved a post" and so on ("You …" for your own), newest first, with how long ago. A post that went out shows "A post went out on <network>". Clicking an entry about a post opens it. Delete several posts in a row → one line, "<name> deleted a post · 3 times".
- [ ] **HOME-41** As editor, contributor or viewer: no Recent activity section.
- [ ] **HOME-42** Publish a post in another tab → Home's Up next and Recent activity update without a reload (two tabs).

## Not built yet
Performance (reach, engagement, the best post of the last 7 days) comes with analytics in 6.1. The full activity log with filters is in workspace settings in phase 5.
