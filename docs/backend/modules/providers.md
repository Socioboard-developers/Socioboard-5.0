# Module: providers

**Phase:** 1 (Meta: Facebook Pages + Instagram), 3 (LinkedIn, X, YouTube, Pinterest, TikTok, Snapchat, Tumblr, Bitly) · **Path:** `packages/providers` · **Depends on:** platform (config, http client, logger) only

## Purpose
The only code that talks to social network APIs. Other modules ask the registry for an adapter and never call a network directly.

## Logins and networks
Signing in and posting are separate, because one login can reach several networks: a Facebook login reaches the person's Pages **and** the Instagram accounts linked to those Pages.

- A **login provider** (`LoginProvider`: `facebook`, `instagram`, `linkedin`, `x`, `youtube`, `pinterest`, `tiktok`, `snapchat`, `tumblr`) is one OAuth app, with one callback URL `/api/oauth/<provider>/callback` ([developer apps](../../developer-apps.md)). It signs in, identifies the person and lists what they can post to.
- A **network** (`NetworkId`: `facebook_page`, `instagram`, `linkedin_person`, `linkedin_org`, `x`, `youtube`, `pinterest`, `tiktok`, `snapchat`, `tumblr`) is a kind of postable asset. It has the content rules, the preview spec, validation and publishing.

Each network lists the logins that reach it (`Network.logins` in the contracts): Instagram accounts connect through `facebook` (accounts linked to a Page) or `instagram` (Instagram Login, no Page needed). Most networks have exactly one login provider.

## Interface
```ts
interface LoginAdapter {
  id: LoginProvider;
  networks: NetworkId[];               // what its assets can be: facebook → facebook_page, instagram
  supportsAccountSelection: boolean;   // can the network show an account picker?
  getAuthUrl(input: { state: string; redirectUri: string; pkce?: Pkce; forceAccountSelection?: boolean }): string;
  exchangeCode(input: { code: string; redirectUri: string; pkce?: Pkce }): Promise<TokenSet>;
  refresh?(tokens: TokenSet): Promise<TokenSet>;                   // or re-exchange for long-lived tokens
  getIdentity(tokens: TokenSet): Promise<LoginIdentity>;           // externalUserId + name + avatar of the login
  listAssets(tokens: TokenSet): Promise<ConnectableAsset[]>;       // Pages, IG accounts, orgs, channels, boards… with per-asset tokens where the network issues them
}

interface NetworkAdapter {
  id: NetworkId;
  displayName: string;
  capabilities: NetworkCapabilities;   // postTypes (text, link, image, carousel, video, reel, story), firstComment, altText
  rules: ContentRules;                 // maxChars, hashtags/mentions, media count/kinds/sizes, aspect ratios, video length, link handling
  preview: PreviewSpec;                // layout hints for the frontend live preview (text cut: truncateAt characters, truncateLines lines; caption position; media layout; crop; link card)
  rateLimits: RateLimits;              // perAccount / perApp moving windows ({ max, perSec }), enforced by the publish worker
  validate(input: PublishInput): ValidationIssue[];                          // pure, used by composer + API
  publish(input: PublishInput, account: AccountCredentials): Promise<PublishResult>;   // externalId, permalink
  deletePost?(externalId: string, account: AccountCredentials): Promise<void>;
  optionChoices?(account: AccountCredentials): Promise<AccountOptionChoices>;   // P3-C1: boards, TikTok creator info, YouTube privacy levels
  fetchAccountMetrics?(account: AccountCredentials, range: DateRange): Promise<AccountMetrics>;   // 6.1
  fetchPostMetrics?(externalIds: string[], account: AccountCredentials): Promise<PostMetrics[]>;   // 6.1
  fetchFeed?(account: AccountCredentials, cursor?: string): Promise<FeedPage>;                    // 6.1 (feeds module)
}
```
`AccountCredentials` is the asset's external id plus the token to use (the asset token where the network issues one, else the login's).

**Post options** (P3-C1, `packages/contracts/src/network-options.ts`): each network's settings live under its key in `override.options` (`TargetOptions`; `OPTIONS_NETWORKS` says which networks a key applies to). The contract only bounds stored values; the network's own rules (required board, title length, TikTok's branded-content-can't-be-private) are the adapter's `validate`, reported as issues with `field: 'options'`. A network whose options need something from the account (`AccountOptionChoices`: Pinterest, TikTok, YouTube) implements `optionChoices`; the API refuses to answer for one that doesn't.

**No network SDKs.** Adapters call each network's HTTP API directly through the shared client, not vendor SDKs (e.g. not `facebook-nodejs-business-sdk`, which targets the Marketing API and doesn't cover Instagram Login on graph.instagram.com). Reasons: a phase uses a handful of endpoints per network; the shared client gives every network the same timeouts, token-free logs, error classification and replayable tests; and the API version is one setting (`META_GRAPH_VERSION`) instead of an SDK upgrade. Revisit only for something an SDK does that we can't do simply (e.g. ads management, not in scope).

The shared HTTP client keeps integers too large for a JS number (Instagram's 17-digit ids, which some endpoints send as JSON numbers) as exact strings.

Errors thrown by adapters are always `ProviderError { kind: 'retryable' | 'auth' | 'content' | 'rate_limited', retryAfter?, networkCode, message, limitScope }`. `limitScope` says whose limit a `rate_limited` hit: `account` (default) or `app` (the whole OAuth app; Meta code 4), so the worker holds back the right posts. A login whose sign-in worked but that has nothing to post to (a Google account with no YouTube channel) throws `NothingToConnectError`, an `auth` `ProviderError` that connecting reports as `NOTHING_TO_CONNECT`.

## Layout
```
packages/providers/src/
├─ types.ts, errors.ts, registry.ts, http.ts (shared fetch with timeouts + logging)
├─ meta/        facebook-login.ts, instagram-login.ts, facebook-page.ts, instagram.ts, graph-client.ts
├─ linkedin/    login.ts, person.ts, posts.ts (shared with pages), errors.ts; organization.ts to come
├─ pinterest/   login.ts, pins.ts, media.ts (video upload), errors.ts
├─ x/  youtube/  tiktok/  snapchat/  tumblr/
├─ utilities/   bitly.ts (shortener, not a SocialProvider)
└─ __fixtures__/ recorded HTTP responses per network
```

## API
None of its own. Rules and preview specs are exposed through `social-accounts` and `posts`:
- `GET /api/v1/networks`: enabled networks with capabilities, rules and preview spec (used by the composer).

## Multiple accounts per network
Every adapter must support any number of logins per workspace and any number of assets per login (see [social-accounts](social-accounts.md)). `getIdentity` lets us detect when a user connects the same login twice. Where the network has an account-picker or force-login parameter, `getAuthUrl` adds it when `forceAccountSelection` is set (Google/YouTube: `prompt=select_account`; others verified per adapter in phase 1/3).

## Registry
- `registry.login(provider)` and `registry.network(networkId)` return the adapter or throw `NETWORK_NOT_ENABLED`.
- A login registers only when its env keys are set (`META_APP_ID` + `META_APP_SECRET` for `facebook`, `INSTAGRAM_APP_ID` + `INSTAGRAM_APP_SECRET` for `instagram`, `THREADS_APP_ID` + `THREADS_APP_SECRET` for `threads`, `<PROVIDER>_CLIENT_ID` + `_CLIENT_SECRET` for the OAuth 2 networks: `X`, `LINKEDIN`, `YOUTUBE`, `PINTEREST`, `TIKTOK`, `SNAPCHAT`, `TUMBLR`); a network is enabled when at least one of its logins is. Self-hosters see only what they configured.

## Per-network notes (build details)
| Network | Auth | Publish path | Notes |
| --- | --- | --- | --- |
| Facebook Page | Facebook Login for Business | `/{page}/feed` (text, link, several photos via `attached_media`), `/photos` (photos uploaded as `source` bytes), graph-video `/videos` (chunked upload: start → transfer → finish; an answer that doesn't move the offset forward stops the upload as `retryable`) | Page tokens from `listAssets` (don't expire); first comment needs `pages_manage_engagement` and `pages_read_user_content` (#200 without the second); videos need only `pages_manage_posts` (the old `publish_video` isn't offered to use-case apps) |
| Instagram | FB Login (linked to a Page; graph.facebook.com, Page token) or Instagram Login (graph.instagram.com, login token) | container create → poll `status_code` until FINISHED (up to 10 min, then retried) → `media_publish` | Images fetched from the public media address (JPEG; no upload exists); videos of Page-linked accounts uploaded to `rupload.facebook.com` (Facebook Login only), Instagram Login videos fetched; single videos are reels; carousel = up to 10 child containers; stories drop caption and comment; 100 API posts per account per 24 h |
| LinkedIn person | OAuth 2.0 authorization code (`www.linkedin.com/oauth/v2`), a confidential client without PKCE. Scopes `openid profile w_member_social` ("Sign In with LinkedIn using OpenID Connect" + "Share on LinkedIn", both self-serve); who signed in from OpenID Connect `GET /v2/userinfo` (`sub` is the member id). Tokens last 60 days; refresh tokens are for LinkedIn's partner programs only, so there's no `refresh` and the login needs reconnecting when it expires ([social-accounts](social-accounts.md#jobs)). Scopes come back space- or comma-separated; an answer without them granted all asked for. No account picker | `POST /rest/posts` as `urn:li:person:<id>`, public, main feed; the post's URN comes back in the `x-restli-id` header. Every `/rest` call sends `LinkedIn-Version: 202609` and `X-Restli-Protocol-Version: 2.0.0`. Photos: Images API `initializeUpload` → `PUT` the bytes to `uploadUrl` **with** the token → one photo as `content.media`, 2–20 as `content.multiImage`, alt text when written. Video: Videos API `initializeUpload` (size) → `PUT` each 4 MB part, read from storage by byte range, **without** the token, keeping its `etag` → `finalizeUpload` with the ETags in order → `GET /rest/videos/<urn>` until `AVAILABLE`: at most 10 checks, 10 s apart growing to 60 s (each is one of the member's 150 daily calls; a try that gives up is retried, upload included); if that check answers 403 we wait 10 s + 1 s per MB (at most 2 minutes) and post, and a post refused because the media isn't ready is retried in 2 minutes → `content.media`. Delete: `DELETE /rest/posts/<urn>` (404 counts as deleted) | `packages/providers/src/linkedin` (P3-B1). Text is escaped for LinkedIn's "little" format (`| { } @ [ ] ( ) < > # \ * _ ~` get a backslash; `#hashtags` stay, also after punctuation like `(#launch`; `_` ends a hashtag since LinkedIn doesn't document it inside one): unescaped brackets can cut a post short. The API builds no link card (it needs our title and thumbnail), so the link goes after the text. Up to 20 photos (JPEG/PNG, fitted to 4,096 px wide and 10 MB) or one video alone (3 s–30 min, 500 MB; MOV accepted, LinkedIn documents MP4). 3,000 characters. Errors: 401 → reconnect; 429 → wait (`Retry-After`, else the worker's backoff); 426 (retired version) and "share limit … for unverified members" → fail at once with what to do. Limits: 50 posts a day per profile, 30,000 per app (LinkedIn allows 150 calls per member and 100,000 per app a day; media posts take several). Checked against LinkedIn's docs 2026-10-08 |
| LinkedIn org | Same login, with the Community Management API (`w_organization_social`, `rw_organization_admin`) | Same `posts.ts`, author `urn:li:organization:<id>` (`meta.orgUrn`) | Not built: waits for Community Management access ([developer apps](../../developer-apps.md#linkedin-personal-profiles--company-pages)), part 2 of P3-B1 |
| X | OAuth 2.0 with PKCE (`x.com/i/oauth2/authorize`, S256; a confidential client, so the token endpoint gets HTTP Basic with the client id and secret). Scopes `tweet.read tweet.write users.read media.write offline.access`. Access tokens last 2 hours and every refresh hands out a new refresh token (the old one stops working): renewed before publishing under a row lock ([social-accounts](social-accounts.md#jobs)). No account picker: a second account means signing out of X first | `POST /2/tweets` (`text`, `media.media_ids`). Photos: `POST /2/media/upload` (multipart, `tweet_image`, 5 MB, fitted by `imagePrep`). Videos and GIFs: `initialize` (JSON) → `append` in 4 MB chunks read from storage by byte range → `finalize` → `STATUS` until `succeeded` (10 minutes, then retried). Delete: `DELETE /2/tweets/:id` | `packages/providers/src/x` (P3-B2). Up to 4 photos, or one GIF or video. Length is X's weighted count (`xTextLength`: links 23, CJK and emoji 2) of what's sent: the post's link is added after the text unless it's in it. A link post warns `X_LINK_COST`; each attempt records its cost in `PublishAttempt.costUnits` (US dollars: 0.015, or 0.20 with a link; X's price list, checked 2026-10-06). 402 (credits used up) holds back every account on the app for an hour; 429 waits until `x-rate-limit-reset`; a duplicate post (403) is a content error. Limits: 100 posts per 15 minutes and 2,400 a day per account |
| YouTube | Google OAuth 2.0 with offline access, PKCE, and `prompt=select_account` | Resumable `videos.insert`: 8 MB chunks read from storage by byte range; after an unanswered chunk PUT, query the session and retry at most three times without progress | Private-only until audit passes. The default Google project quota permits about six uploads a day across the whole app, so request an extension weeks before launch. When Socioboard's app-wide bucket is used up, publish-now stays at "Sending to YouTube" until a slot opens; a scheduled post fails instead if waiting would make it over an hour late and tells the customer to pick a new time. An unexpected YouTube `quotaExceeded` response is shown as a rate-limit failure with YouTube's message. |
| Pinterest | OAuth 2.0 authorization code (`www.pinterest.com/oauth/`), a confidential client without PKCE: the token endpoint (`/v5/oauth/token`) gets HTTP Basic with the app id and secret. Scopes `user_accounts:read boards:read boards:write pins:read pins:write`: each is required by a call we make (creating a pin needs `boards:write` too); no `*_secret` scopes, so secret boards aren't offered. Who signed in from `GET /v5/user_account` (business name, else username). Access tokens last 30 days; refresh tokens 60 days and Pinterest hands out a new one on every refresh. One login is one account; boards are chosen per post. No account picker | `POST /v5/pins` with `board_id` (from `options.pinterest.boardId`, chosen per account), `title`, `description` (the post's text), `link` (the pin's destination, not added to the text). Photos as base64: one as `image_base64` (with its alt text), 2–5 as `multiple_image_base64`. Video: `POST /v5/media` → the file streamed from storage to a temporary local copy (`http.withFile`) → multipart POST of the signed `upload_parameters` and `file` (`fs.openAsBlob`) to `upload_url` (no token) → `GET /v5/media/<id>` until `succeeded` (5 s, growing to 30 s, at most 15 checks, then retried; `failed` fails the post) → `video_id` with `cover_image_key_frame_time: 1` (the frame at 1 s as cover, like our thumbnails: the first frame is often black; no public media address needed). Boards (`optionChoices`): `GET /v5/boards`, 100 a page following `bookmark`, at most 10 pages, secret ones left out. Delete: `DELETE /v5/pins/<id>` (404 counts as deleted) | `packages/providers/src/pinterest` (P3-B4). A pin needs media: one photo, 2–5 photos, or one video alone (4 s–5 min, Pinterest's organic spec; MP4/MOV/M4V; 100 MB, ours: Node's fetch holds the whole form in memory while sending it, and the worker runs 10 publishes at once; a streamed upload outside fetch would lift it). Photos fitted to JPEG/PNG, 10 MB (base64 adds a third). 800 characters; title 100, alt text 500 (`PINTEREST_*` issue codes; no board is an error). Errors are `{ code, message }`: 401 → reconnect; 429 → wait (`Retry-After`, else the worker's backoff); other 4xx → fail with Pinterest's words; Pinterest's storage refusing the upload fails it too (400, 403, 413 would repeat), only its 5xx and timeouts are retried. Limits: 30 pins a minute per account (Standard allows 100 writes a minute per user; Trial 300 a day per app). **Trial access** creates pins only in the sandbox: `PINTEREST_SANDBOX=true` sends every call (tokens included) to `api-sandbox.pinterest.com`, whose boards are separate from the real ones; turning it off means everyone reconnects Pinterest, and production refuses it ([developer apps](../../developer-apps.md#pinterest)). Checked against Pinterest's OpenAPI spec v5.28.0 and docs 2026-10-09 |
| TikTok | OAuth 2 (Login Kit) | Content Posting API, Direct Post | Must query creator info first; privacy level chosen by user |
| Snapchat | Snap OAuth | Public Profile API | Partner-gated; ships only if approved |
| Tumblr | OAuth 2.0 (`www.tumblr.com/oauth2/authorize`, `api.tumblr.com/v2/oauth2/token`). Scopes: `basic write offline_access`. User identity and blogs come from `GET /v2/user/info`; the primary blog's stable `uuid` identifies the login and every blog asset uses its `uuid`, while the renameable blog name stays as the username. The shared connect asset picker lets the user choose which returned blogs to add. | `POST /v2/blog/{uuid}/posts` with Neue Post Format (NPF): text, image, video, and link blocks; `#hashtags` in the text are deduplicated into the NPF `tags` field. Images and videos stream from storage to temporary files through `http.withFile` before the one multipart publish request. | `packages/providers/src/tumblr` (P3-B7). The adapter creates one text block, so its 4,096-code-point NPF block limit applies. Our conservative caps are 10 images at 10 MB each and one video at 100 MB because Node's fetch materializes the multipart body while the worker can run 10 publishes concurrently; Tumblr allows videos up to 10 minutes / 500 MB. A publish timeout is not retried because Tumblr may already have accepted the POST; the user is told to check the blog. Tumblr's daily limits are per user, not blog: 250 posts, 250 images, and 20 videos / 60 minutes; the shared limiter has no per-login bucket, so these are not pre-enforced and Tumblr's 429 response governs. Checked 2026-10-12 against Tumblr's [API reference](https://github.com/tumblr/docs/blob/master/api.md), [NPF limits](https://github.com/tumblr/docs/blob/master/npf-spec.md#post-content-limits), [video limits](https://help.tumblr.com/knowledge-base/posting-video/), and [image limits](https://help.tumblr.com/knowledge-base/image-gif-troubleshooting/). |
| Threads | Threads login at threads.net (a Threads use case on the same Meta app, `THREADS_APP_ID`/`THREADS_APP_SECRET`; 60-day tokens, refreshed) | graph.threads.net/v1.0: `{user}/threads` container (TEXT with `link_attachment`, IMAGE, VIDEO, or CAROUSEL of 2–20) → poll `status` → `{user}/threads_publish`; `permalink` read back | 500 characters with emoji counted as UTF-8 bytes (`threadsTextLength`); `reply_control` from the post's options; the first comment is a reply (`reply_to_id`, `threads_manage_replies`); with media a link goes at the end of the text. Task P3-B10 |

## Testing
- **Contract tests** (`src/testing/contract.ts`): every login adapter and network adapter runs the same suites, whatever the network. Logins: a sign-in URL carrying state and callback, an identity, complete assets of their own networks, a refused token → `auth`. Networks: valid capabilities/rules/preview, pure validation, a publish returning an external id and link, and each recorded failure (auth, rate limit, content, server) mapped to its `ProviderError` kind. Meta's run in `src/meta/__tests__/contract.test.ts` (P1-B9); phase 3 adapters add theirs the same way.
- **Coverage is enforced** (P3-Q2), three ways, so a network can't land with a case missing:
  1. A network suite won't compile without recorded `auth`, `rate_limited` and `content` failures (`REQUIRED_FAILURES`); a temporary `retryable` failure is optional, since the shared HTTP client handles most of those for every network. The success case is the suite's publish.
  2. Each provider's contract test ends with `describeContractCoverage(provider, factory(...))`, built with every option configured: it fails if any login or network that factory creates has no suite.
  3. `src/__tests__/contract-coverage.test.ts` fails if a provider folder (`src/<provider>/`) has no `__tests__/contract.test.ts` ending in that check.
- **Coverage today:**

| Adapter | Kind | Success | Auth | Rate limit | Content | Temporary |
| --- | --- | --- | --- | --- | --- | --- |
| Facebook Login | login | identity, assets | refused token | — | — | — |
| Instagram Login | login | identity, asset | refused token | — | — | — |
| X login | login | identity, assets | refused token | — | — | — |
| YouTube Login | login | identity, assets | refused token | — | — | — |
| Facebook Page | network | publish | expired token | Page limit | refused post | server error |
| Instagram | network | publish (container, poll, publish) | expired token | 24-hour publishing limit | refused post | server error |
| X | network | publish | expired token | 429 | duplicate post | server error |
| LinkedIn login | login | identity, asset | refused token | — | — | — |
| LinkedIn profile | network | publish | expired token | 429 | duplicate post | server error |
| Tumblr login | login | identity, assets | refused token | — | — | — |
| Tumblr | network | publish (NPF, tags, UUID blog) | expired token | 429 | invalid NPF / bad request; ambiguous publish timeout stops | server error |
| Pinterest login | login | identity, asset | refused token | — | — | — |
| Pinterest | network | publish (photo) | expired token | 429 | board not found | server error |
| YouTube | network | publish (resumable upload) | expired token | 403 quotaExceeded | video rejected (content error) | server error |
- **Fixtures** (`__fixtures__/<network>/`): reads are recorded from the dev apps and sanitized (`recorded/`) when credentials are available; publishing calls and errors that can't be caused on demand follow the network's documented shapes. Each network's fixtures README states the current provenance and any read recordings still needed on staging.
- Per-adapter tests cover the rest (uploads, carousels, polling, validation rules).
- Nightly smoke test against sandbox/test accounts (not blocking CI).
