# QA: notifications

Area doc: [notifications](../frontend/areas/notifications.md) · Checks for every screen: [README](README.md#every-screen)

Notifications are made by things that happen: a post going out, a post failing, an account needing reconnecting (real network).

## The bell
- [ ] **NOTIF-01** The bell beside search shows the unread count (up to 9, then "9+"); it rings once when the count goes up.
- [ ] **NOTIF-02** Open it → the latest 20, unread first (bold with a dot), each with a coloured mark (failed red, published green, reconnect amber), the wording, the workspace and how long ago.
- [ ] **NOTIF-03** Click one → it's marked read and its page opens (a failed post → that post's page).
- [ ] **NOTIF-04** **Mark all read** → the count goes to zero; **See all notifications** → the notifications page.
- [ ] **NOTIF-05** Nothing there → "You're all caught up".
- [ ] **NOTIF-06** The browser tab says "(3) Socioboard" while there are unread ones.
- [ ] **NOTIF-07** Phone: the Menu tab carries the count; the Menu sheet has Notifications.

## Live
- [ ] **NOTIF-10** A post fails or an account needs reconnecting while the app is open → a toast with **Open** (once per event), and the bell updates at once.
- [ ] **NOTIF-11** Read a notification in one tab → the other tab's count updates (two tabs).
- [ ] **NOTIF-12** On reopening the app, old notifications don't pop up as toasts again.

## Notifications page
- [ ] **NOTIF-20** User menu → Notifications: all of them, newest first, 25 at a time with **Load more**.
- [ ] **NOTIF-21** **All / Unread (n)** and a kind filter, kept in the address.
- [ ] **NOTIF-22** **What you hear about:** a row per kind with in-app and email switches; a switch applies at once; a channel a kind doesn't have shows "–" (the weekly summary is email only).
- [ ] **NOTIF-23** Turn email off for a kind → that kind's emails stop; turn in-app off → it no longer appears in the bell.

## Emails
- [ ] **NOTIF-30** A failed post and an account needing reconnecting send an email (when on), with a link that opens the right page.

- [ ] **NOTIF-31** **What you hear about** lists the review and comment kinds: a post to review, approved, changes asked for and mentions (in the app and by email), new comments (in the app only); and the task kinds: tasks given to you and due soon (both), tasks done (in the app only).

- [ ] **NOTIF-32** Send a post for review → each approver gets "<name> sent a post for review in <workspace>"; **Review the post** opens it in Approvals. An approved post sent again after an edit says it needs another look. Two posts sent within 2 minutes come as one email ("2 posts are waiting for your review"), listing each sender, with **Open the review queue**.
- [ ] **NOTIF-33** Approve a post → its author gets "<name> approved your post in <workspace>"; **Open the post** opens it. The review note isn't in the email.
- [ ] **NOTIF-34** Ask for changes → its author gets "<name> asked for changes to your post in <workspace>"; **Fix the post** opens it in the composer with the note at the top. The note isn't in the email.
- [ ] **NOTIF-35** Give someone a task → they get "<name> gave you a task in <workspace>", saying whether it has a due date; **Open the task** opens it on Tasks. The task's title isn't in the email.

Review and comment notifications themselves: [approvals](approvals.md) APR-40–44; tasks: [posts](posts.md) POST-61–63.

## Sign-in expiry reminders
A LinkedIn sign-in lasts 60 days and can't be renewed. To try these without waiting, ask a developer to set a connected LinkedIn login to expire in 6 days (then in 20 hours); reminders go out at 20 past each hour.
- [ ] **NOTIF-40** 6 days before → owners and admins get "Your LinkedIn sign-in for … expires within a week" in the bell (amber key mark), saying how many accounts stop posting; editors, contributors and viewers get nothing.
- [ ] **NOTIF-41** Click it → the Accounts page opens on that login, with **Reconnect**.
- [ ] **NOTIF-42** It comes once: an hour later there's no second one. Under a day left → one more, "… expires within a day".
- [ ] **NOTIF-43** By email (when on): "Your LinkedIn sign-in for … expires soon", with when it expires (in UTC) and **Reconnect the sign-in**, which opens that login.
- [ ] **NOTIF-44** Reconnect it → no more reminders until the new sign-in is a week from expiring. **What you hear about** lists "A sign-in expires soon" (in the app and by email).

## Not built yet
AI notifications (phase 4).
