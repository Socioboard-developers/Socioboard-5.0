# Module: notifications

**Phase:** 2 (in-app + email for publishing), 4 (approvals, tasks, AI) · **Path:** `packages/core/src/modules/notifications` · **Depends on:** platform (mailer, realtime, events, queue), workspaces

## Purpose
Tells people what happened: in-app notification feed with live updates over WebSocket, plus email for important events. Listens to events from other modules; other modules never send emails themselves.

## Data
| Table | Key fields | Notes |
| --- | --- | --- |
| `Notification` | id, userId, workspaceId?, type, title, body, link?, params JSON, readAt?, createdAt | Kept 90 days. `type` is a string (new types need no migration). Read through the user; listed as workspace-scoped only so writes for a workspace are stamped. Deleting a workspace deletes its notifications |
| `NotificationPreference` | userId, type, inApp (bool), email (bool) | Unique per user and type; types with no row use their defaults |

## API
| Method | Path | Permission | Description |
| --- | --- | --- | --- |
| GET | `/api/v1/notifications?unread=&type=` | signed in | My notifications, newest first, with `unreadCount` (across all pages) |
| POST | `/api/v1/notifications/read-all` | signed in | Mark all read; returns `{ unreadCount }` |
| POST | `/api/v1/notifications/:id/read` | signed in | Mark one read (again is fine); returns `{ unreadCount }` |
| GET | `/api/v1/me/notification-preferences` | signed in | Every type with its in-app and email setting (defaults filled in) |
| PUT | `/api/v1/me/notification-preferences` | signed in | Set the listed types' channels; others keep theirs |

Shapes are in `packages/contracts/src/notifications.ts`. Notifications are a user's own, across workspaces: each names its workspace (`id`, `slug`, `name`) or none. The UI words a notification from `type` and `params` (i18n); `title` and `body` are the English fallback, also used in emails. `link` is a path inside the app, never a full URL (`//host` is refused too), so a notification can't send anyone off-site. A channel a type doesn't offer is `null` in preferences (the digest is email only) and can't be turned on (`NOTIFICATION_CHANNEL_NOT_OFFERED`, 422). Another user's notification id answers `NOTIFICATION_NOT_FOUND` (404).

**Types:** phase 2 `publish_failed`, `post_published`, `account_reauth_required`, and `digest` (email only); phase 4 `review_requested`, `post_approved`, `changes_requested`, `post_commented` and `mentioned` (P4-B3, [approvals](approvals.md#notifications-p4-b3)), and `task_assigned`, `task_completed`, `task_due` (P4-B5, [tasks](tasks.md)); phase 3 `signin_expiring` (P3-B11, [social-accounts](social-accounts.md#jobs)); AI types to come.

**WebSocket (Socket.IO)** at `/api/socket.io` (`REALTIME_PATH`), events in `packages/contracts/src/events.ts`. On connect the server checks the session cookie and joins `user:<id>` and `workspace:<id>` for each of the user's workspaces; it leaves a workspace's room when the user is removed from it. The browser only listens. Payloads say what changed, not the whole object, and the web app refetches through the API, where permissions apply:
- `notification.new` (to the user): the notification and the new unread count.
- `notification.read` (to the user): marked read in another tab or device; `ids`, or null for all, and the unread count.
- `post.status_changed` (to the workspace): post id and status, and each target's id, status, `scheduledAt`, `publishedAt`.
- `account.status_changed` (to the workspace): account id and status.
- `post.comments_changed` (to the workspace): a post's comments changed; open threads refetch.
- `task.changed` (to the workspace): a task was made, changed or deleted; task lists refetch.
- `ai.job.updated` joins in phase 4.

**How it's served (P2-B11):** the API attaches the Socket.IO server to its HTTP server. The handshake needs the app's origin (a WebSocket isn't covered by CORS) and a session cookie; the socket joins its user's room and its live workspaces' rooms, and rooms follow membership on every open socket (`workspace.created` and `member.joined` join, `member.removed` leaves, `workspace.deleted` empties the room). `post.status_changed` is sent by posts' `recomputeStatus`, which runs after every target change (publish, schedule, reschedule, unschedule, retry, cancel, recurring copies); `account.status_changed` by social-accounts whenever an account needs reconnecting, comes back, is added or is disconnected. A deleted post sends nothing yet (the page refetches on its own action). A socket outlives a revoked session until it reconnects. In front of the API, a proxy must pass WebSocket upgrades on `/api/socket.io` (Vite's dev proxy does, with `ws`); the web client should connect with `transports: ['websocket']`, so several API instances need no sticky sessions.

## Event → notification map
| Event | Who gets it | Email by default |
| --- | --- | --- |
| `target.failed` (final) | post author + workspace admins | yes |
| `target.published` | post author | no |
| `account.reauth_required` | workspace admins | yes |
| `post.submitted` | members with `posts:approve` who can see the post (`review_requested`) | yes |
| `post.approved` / `post.changes_requested` | author (`post_approved` / `changes_requested`) | yes |
| `post.commented` | author + earlier commenters (`post_commented`); the mentioned (`mentioned`) | no; mentions yes |
| `task.assigned` | assignee (`task_assigned`) | yes |
| `task.completed` | its creator, when someone else finishes it (`task_completed`) | no |
| `task.due` (24 h before, once) | assignee (`task_due`) | yes |
| `connection.expiring` (a week, then a day before, once each) | workspace admins (`signin_expiring`) | yes |
| `ai.job.completed` / `ai.job.failed` | requester | no |
| `member.invited` | invitee (email only) | yes |

## Jobs
- `notifications`: email sending off the request path (5 tries, backing off from 30 s, on SMTP errors).
- `notification-purge` (nightly, 03:45 UTC): deletes notifications older than 90 days.
- `notification-digest` (hourly, `:30`): the **weekly digest** (P2-B12), opt-in (`digest`, email only, off by default). On Monday from 08:00 in the subscriber's own timezone (`User.timezone`, UTC when unset or unknown), once that Monday (`digest-sent:<user>:<local date>` in Valkey): for each of their live workspaces, posts published and failed in the last 7 days, posts scheduled for the next 7, and accounts needing reconnecting, with a link to its calendar. Quiet workspaces are left out, and a quiet week sends nothing. A send that fails is tried again by the next run that Monday.

## How it works (P2-B8)
- `registerNotificationListeners` runs in the API and the worker (events are emitted in both). For each event it finds the live workspace and its people (a deleted workspace notifies nobody; an author who left isn't notified), then `notify()` gives each user one notification through the channels they chose. Defaults (`DEFAULT_CHANNELS`): publish failed in the app and by email, published in the app only, needs reconnecting in the app and by email, digest email only and off.
- In the app: the row is saved and `notification.new` goes to `user:<id>` with the new unread count. Reading one (when it wasn't read yet) or all sends `notification.read` to the same room, so other tabs update. Live events go through `platform/realtime`'s emitter; the API's Socket.IO server that delivers them to browsers is P2-B11, which also starts emitting `post.status_changed` and `account.status_changed`.
- By email: each item joins a Valkey list for its user, group and 2-minute window (`notify-email:<user>:<group>:<window>`), and that window's job (`email-<user>-<group>-<window>`, added once) runs just after the window closes. It sends one email for everything in the list, leaving out types the user turned email off for since, then deletes the list; a failed send leaves the list for the retry. Groups: one post's deliveries (`post:<id>`), one workspace's accounts needing reconnecting (`accounts:<workspaceId>`, so a login's Pages arrive as one email), one workspace's posts sent for review (`review:<workspaceId>`), a post's review decisions, comments and mentions (`post:<id>`), and one task's (`task:<id>`), and one workspace's sign-ins about to expire (`expiring:<workspaceId>`). Each kind has its own email (P2-B12, `packages/emails/src/notifications.tsx`), built from the items' `facts` (account, network and reason as people read them, set by the listener):
  - **Publish failed** ("A post couldn't be published to Facebook", or "… to 3 accounts"): each delivery that failed, as "Halden Coffee on Facebook" with the network's reason, and "Open the post". Never the post's text.
  - **Needs reconnecting** ("Halden Coffee needs reconnecting", or "3 accounts need reconnecting in Acme"): each account with its reason, that scheduled posts to it will fail, and "Reconnect accounts".
  - **Sign-ins expiring** ("Your LinkedIn sign-in for Chethan expires soon", or "2 sign-ins expire soon in Acme"): each sign-in with when it expires (in UTC: an email can't know the reader's timezone) and how many accounts stop posting, and "Reconnect the sign-in" (the accounts page, on that login: `/w/<slug>/accounts?login=<id>`).
  - **Sent for review** (P4-B11; "Ana sent a post for review in Acme", or "2 posts are waiting for your review in Acme"): who sent each, and that one approved, then edited, needs another look; "Review the post" opens it in the queue, or "Open the review queue" for several.
  - **Approved** ("Ben approved your post in Acme", "Open the post") and **changes requested** ("Ben asked for changes to your post in Acme", "Fix the post", opening the composer where the note shows). If one comes twice in a window, the latest holds.
  - **Task given to you** ("Ana gave you a task in Acme"): whether it has a due date, and "Open the task".
  - None of these quote the post, a review note or a task's title (facts: `actor`, `afterEdit`, `due`). Mentions, task done and task due use the plain template.
  - A window mixing kinds (a post's failure with its published copy, for someone who turned those emails on) uses the plain template (`notificationEmail`).
- English text (`title`, `body`) is the fallback; `params` carries what the UI needs to word it (post, target, account ids, network, error kind). Links are app paths: `/w/<slug>/posts/<postId>`, `/w/<slug>/accounts?account=<id>`.

## Rules
- Emails use React Email templates in `packages/emails`, sent via Nodemailer (any SMTP).
- Group bursts: several failures from one post become one email.
- Never include tokens or private data in email bodies; link to the app instead.
- A user sees notifications of the workspaces they still belong to (and ones about themselves alone): once removed from a workspace, its notifications leave their feed and unread count, so nothing about its posts or accounts stays visible.
