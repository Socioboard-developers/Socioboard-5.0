# Area: home

**Phase:** 4 · **Folder:** `features/home` · **Backend:** reads what other modules already serve: [audit](../../backend/modules/audit.md) (the activity log), [posts](../../backend/modules/posts.md), [social-accounts](../../backend/modules/social-accounts.md), [scheduling](../../backend/modules/scheduling.md), [approvals](../../backend/modules/approvals.md), [notifications](../../backend/modules/notifications.md), [tasks](../../backend/modules/tasks.md); [analytics](../../backend/modules/analytics.md) in 6.1

Decided 2026-10-06: a workspace opens on its Calendar until phase 4. Before then a Home page would mostly repeat the Calendar; with approvals, comments and tasks (phase 4) and analytics (6.1) people need one place that answers "what needs me today?". From P4-F8, `/w/:slug` opens Home and the Calendar is one click away.

## Screen
| Route | Screen | Permission |
| --- | --- | --- |
| `/w/:slug` (and `/w/:slug/home`) | Home: what needs attention, what goes out next, setup, quick actions | member |

## Sections
In this order; a section with nothing in it doesn't show, and what each person sees follows their role.

| Section | Content | Who sees it |
| --- | --- | --- |
| **Needs attention** | Failed deliveries to retry, accounts to reconnect, posts waiting for **my** approval, comments that mention me. Each item opens where it's fixed (the post, the account, the review panel). Empty: a calm "Nothing needs you" line, not a placeholder card | Everyone, filtered to what they can act on (approvals only for `posts:approve`) |
| **Up next** | Today's and tomorrow's scheduled posts by account, in the workspace's time zone, and empty queue slots ("Instagram has nothing on Thursday") with Add to queue | People who can see posts |
| **Get started** | The setup checklist, moved from the Calendar (connect an account, first post, …) until it's done or dismissed | Owners and admins |
| **Quick actions** | New post, Add to queue, Connect account | By permission |
| **My tasks** | Tasks assigned to me, by due date | Everyone with tasks |
| **Performance** | Last 7 days: reach, engagement, the best post | 6.1, when analytics exists |
| **Recent activity** | Published, approved and changed, from the audit log | `workspace:update` (owners, admins) |

## Rules
- Built from the existing endpoints (posts filtered by status, accounts, the calendar range, approvals, notifications, tasks). A summary endpoint (`GET /workspaces/:wid/home`) only if the page needs more than about five requests to draw.
- Live: the same socket events that refresh posts, accounts and notifications refresh Home.
- Loading shows the sections' shapes (skeletons), never a blank page; each section loads on its own, so one slow source doesn't hold up the rest.
- The sidebar gets a Home link above Calendar; the command palette offers "Go to Home".

## Built (P4-F8, 2026-12-29)
- Layout (the approved design, 2026-12-29): the greeting is the page's heading ("Good morning, Priya" with a sunrise, sun or sunset icon, today's date and the workspace's time zone, and "Next post in 45 minutes" when one is due today or tomorrow); then **Today at a glance**, four counts; then two columns when the page has room (`@4xl`): what to do (Needs attention, Up next) on the left, ways in and what happened (Get started, Quick actions, My tasks, Recent activity) on the right; one column otherwise. Each section is a card. No page header bar: the bell is in the sidebar.
- **Today at a glance** (`TodayStats`): Going out today (the next time; `calendar:read`), Awaiting review (how long the oldest has waited; `posts:approve`), Needs fixing (failed posts and accounts to sign in again, with their networks; `posts:create` or `accounts:connect`), Open tasks (how many overdue). Each opens its page (calendar, approvals, Posts → Failed or Accounts, tasks). Counts come from the same first pages the sections read (no extra requests), "25+" when there are more.
- `/w/:slug/home` is the page; `/w/:slug` redirects to it (as it did to the calendar), so the sidebar's Home link is highlighted there. Home is the first item in the sidebar, the phone tab bar and the palette's "Go to".
- **Needs attention:** the first page of failed and partly published posts (`posts:create`), accounts waiting to be signed in again (`accounts:connect`), posts waiting for review except the reader's own (`posts:approve`, one row: how many, from whom, the oldest's wait), and unread @mentions in this workspace (the reader's notifications, as in the bell). The heading counts the rows. With none, a calm "You're all caught up" line. At most five of each; each row has its button: **Retry** (the post's page, where each delivery has its own retry: the reason decides whether it's a retry or a reconnect), **Reconnect** (Accounts), **Review** (the review panel at the oldest, `/approvals?post=`) or **Reply** (the comment). A role's rows are checked when drawn too: another screen may have the same list cached.
- **Up next:** the calendar for today and tomorrow on the workspace's clock, scheduled only and still to go, by day, as a timeline with each post's first picture and its network's mark; then each account's next free posting time in the coming week (the queue's slots, for the first five active accounts: a request each), with Write for people who can post (the composer with the time and account set). With nothing either, it stays with "Nothing scheduled for today or tomorrow" and Schedule a post (an exception to hiding empty sections: it's where people plan).
- **Get started** is the card the calendar had (`features/onboarding`), unchanged; onboarding's "Skip for now" now ends on Home.
- **Quick actions** (three tiles): Upload media (`media:upload`), Add to queue (the queue page, where free times have Write; `posts:create`) and Connect account (`accounts:connect`). New post isn't repeated: it's in the sidebar.
- **My tasks:** the reader's tasks not done yet, the soonest due first, overdue in red; a box ticks one done here (`PATCH /tasks/:id`), the title opens it on the Tasks page. **Add a task** (`tasks:manage`) opens the Tasks page with New task open (`/tasks?new=true`); with no tasks the section says so for them, and hides for everyone else.
- **Recent activity** names the reader "You".
- **Recent activity** (`workspace:update`): the workspace's activity log about posts, deliveries, accounts and members (the latest 25 read, at most eight lines shown), as a timeline in words; the same person doing the same thing in a row is one line with a count ("Sourav deleted a post · 4 times"), in words ("Marco approved a post", "A post went out on Instagram"); system entries are "Socioboard", platform admins "Socioboard support"; an entry about a post or one of its deliveries opens the post (not a folded one). Actions this version has no words for read "… made a change".
- Requests: about eight on a first visit, plus one per account for free times; each section loads (with its skeleton) and fails (with Try again) on its own. A summary endpoint can replace them if Home gets slow.
- Live: the same events refresh it; `post.status_changed` and `account.status_changed` also refresh recent activity. Without the socket, activity is read again every minute.
