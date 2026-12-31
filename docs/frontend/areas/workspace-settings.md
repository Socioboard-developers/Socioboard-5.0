# Area: workspace-settings

**Phase:** 0 (general, members, invitations), 4 (account access, review setting), 5 (audit view) · **Folder:** `features/settings`, `features/profile` · **Backend:** [workspaces](../../backend/modules/workspaces.md), [auth](../../backend/modules/auth.md), [audit](../../backend/modules/audit.md)

## Screens
| Route | Screen | Permission |
| --- | --- | --- |
| `/w/:slug/settings/general` | Name, URL, logo, timezone, "require review for every post" (phase 4); danger zone (transfer ownership, delete workspace) | `workspace:update` (danger zone: owner) |
| `/w/:slug/settings/members` | Members table (name, email, role with the accounts they can use, joined); invite dialog; account access dialog; pending invitations | view: member · change: `members:manage` |
| `/w/:slug/settings/audit` | Activity log with filters | `workspace:update` |
| `/me/profile` | Name, avatar, timezone | self |
| `/me/security` | Password, 2FA setup (QR + backup codes), active sessions | self |

## API calls
`GET/PATCH/DELETE /workspaces/:wid`, `GET/PATCH/DELETE /members`, `POST/GET/DELETE /invitations`, `POST /transfer-ownership`, `GET /audit`, `PATCH /api/v1/me`, `GET/DELETE /me/sessions`, Better Auth 2FA endpoints.

## Behavior
- Role picker explains each role in one line (from the permissions table).
- Deleting a workspace needs typing its name; shows how many scheduled posts will be cancelled.
- Plan limits (cloud): inviting past the member limit shows an upgrade prompt instead of an error.

**Built in P0-F6** (`features/settings`, `features/profile`):
- `/w/:slug/settings` opens General for roles with `workspace:update`, else Members (everyone can see who is in the workspace). The tabs are links, so each page has its own URL.
- General: name, URL (slug) and time zone save only the fields that changed; a new URL moves the page to it. Logo: pick an image (JPEG, PNG or WebP under 2 MB, checked before upload), upload it with the presigned URL, then save the key. Danger zone (owner only): transfer ownership to an admin; delete by typing the workspace name. After deleting or leaving, the app opens another workspace (or setup) before refreshing, so the old page never flashes "not found". The count of scheduled posts to be cancelled joins the delete dialog once posts exist (phase 2).
- Members: people with `members:manage` change roles inline and remove members, except the owner and themselves; everyone else sees the list only. Anyone but the owner can leave. The invite dialog's role picker explains each role in one line; pending invitations can be revoked or their link copied (to send another way). Account access is a dialog from the members table rather than a page per member (decided 2026-10-08: one choice, so a page added a click and a route for nothing).

**Built in P4-F5** (account access): under each member's role, a line says "All accounts", "N accounts" or "No accounts" (a line, not a column: the settings page is at most 768 px wide, and a fifth column squeezed names and emails). For people with `members:manage`, an editor's, contributor's or viewer's line is a button opening the access dialog: "All accounts" (including ones connected later) or "Only some accounts" with the account picker; picking none warns that they'll see no account. Owners and admins always show "All accounts", as text. Saving updates the row at once. **Review** (General): "Review every post before it goes out" sets `requireReviewForAll` at once (P4-F5, with approvals): every post then needs someone else's approval; off, only contributors' posts do.
- `/me/profile` and `/me/security` render in the app shell on the active workspace (people without a workspace set one up first). Profile: name, photo, time zone (email changes come later).
- Security: change password (signs out other devices by default). People who sign in with Google, Microsoft or an email link have no password; "Set a password" emails the reset link, which creates one. Two-factor: password → QR code (drawn as SVG, dark on white for scanners) and the key in groups of four → a code from the app turns it on → backup codes to copy or download; turning it off and making new codes ask for the password. Sessions: device from the user agent ("Chrome on Windows"), IP (Better Auth keeps only the /64 network of IPv6 addresses), sign out one, or everywhere else.

**Built in P5-F3** (activity log, `features/settings/components/audit-log.tsx`, `features/settings/audit.ts`): `/w/:slug/settings/audit`, a tab for those with `workspace:update` (others are sent to Members). It reads `GET …/audit` 25 entries at a time, newest first, and loads more on its own as the end scrolls into view (the button shows only to keyboard users), under day headings on the workspace's clock (Today, Yesterday, then the date); each line says who did what in words, with its time in the workspace's time zone (the full date on hover). Actions without their own words (newer than this version) read "… made a change"; a second line gives what the log kept that people can read (an invitation's email and role, a role change, a task's, label's or group's name), never ids. An entry about a post, or a delivery of one, opens the post; a task opens it on the Tasks page. Filters: person (`actorId`), kind of activity (each kind is a set of the log's entities, e.g. accounts = `account`, `connection`, `account_group`, `queue_slots`, `shortener`), and From/To days on the workspace's calendar, both included; they live in the URL (`?who=&kind=&from=&to=`) so a filtered log can be shared. It sits under the workspace's `audit` query key, so the live updates that refresh Home's recent activity refresh it too (every minute without the socket). QA SET-50–56.
