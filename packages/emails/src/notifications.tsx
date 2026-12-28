/** @jsxRuntime automatic @jsxImportSource react */
// Notification emails (P2-B12): one design per kind. Each lists what happened and why, never the
// post's content or anything secret, and links to the page that fixes it. index.ts adds subjects.
import { Section, Text } from '@react-email/components';

import { Action, EmailLayout, Heading, Paragraph } from './layout';

const muted = '#656d76';
const border = '#e4e7eb';
const danger = '#b42318';

const SETTINGS = 'You can choose which emails you get in your notification settings on Socioboard.';

/** One row of a list: a bold name, a small line under it. */
export function Row({
  name,
  detail,
  detailColor,
}: {
  name: string;
  detail: string;
  detailColor?: string;
}) {
  return (
    <Section style={{ borderTop: `1px solid ${border}`, padding: '12px 0' }}>
      <Text style={{ fontSize: '15px', fontWeight: 600, margin: 0, color: '#1f2328' }}>{name}</Text>
      <Text
        style={{
          fontSize: '14px',
          lineHeight: '20px',
          margin: '2px 0 0',
          color: detailColor ?? muted,
        }}
      >
        {detail}
      </Text>
    </Section>
  );
}

export interface PublishFailedProps {
  workspace: string;
  /** Each delivery of the post that failed for good: where, and the network's reason. */
  failures: { account: string; network: string; reason: string }[];
  /** The post's page. */
  url: string;
}

export function PublishFailed({ workspace, failures, url }: PublishFailedProps) {
  const one = failures.length === 1 ? failures[0] : undefined;
  return (
    <EmailLayout
      preview={
        one ? `${one.network}: ${one.reason}` : `${String(failures.length)} accounts didn't get it`
      }
      footer={`You're receiving this because you wrote this post or manage ${workspace}. ${SETTINGS}`}
    >
      <Heading>A post couldn't be published</Heading>
      <Paragraph>
        {one
          ? `In ${workspace}, ${one.account} on ${one.network} didn't get it. Here's what ${one.network} said:`
          : `In ${workspace}, ${String(failures.length)} accounts didn't get it. Here's what each network said:`}
      </Paragraph>
      {failures.map((f, i) => (
        <Row key={i} name={`${f.account} on ${f.network}`} detail={f.reason} detailColor={danger} />
      ))}
      <Paragraph>
        Open the post to fix it and try again. Accounts that did get it aren't affected.
      </Paragraph>
      <Action href={url} label="Open the post" />
    </EmailLayout>
  );
}

export interface AccountsNeedReconnectingProps {
  workspace: string;
  accounts: { name: string; network: string; reason: string }[];
  /** The accounts page. */
  url: string;
}

export function AccountsNeedReconnecting({
  workspace,
  accounts,
  url,
}: AccountsNeedReconnectingProps) {
  const one = accounts.length === 1 ? accounts[0] : undefined;
  return (
    <EmailLayout
      preview={
        one ? one.reason : `${String(accounts.length)} accounts in ${workspace} stopped posting`
      }
      footer={`You're receiving this because you manage ${workspace}. ${SETTINGS}`}
    >
      <Heading>
        {one
          ? `${one.name} needs reconnecting`
          : `${String(accounts.length)} accounts need reconnecting`}
      </Heading>
      <Paragraph>
        {`Socioboard can't post to ${one ? 'this account' : 'these accounts'} in ${workspace} until someone reconnects ${one ? 'it' : 'them'}. Scheduled posts to ${one ? 'it' : 'them'} will fail at their time.`}
      </Paragraph>
      {accounts.map((a, i) => (
        <Row key={i} name={`${a.name} on ${a.network}`} detail={a.reason} />
      ))}
      <Paragraph>
        Reconnecting takes a minute: sign in to the network again from Accounts.
      </Paragraph>
      <Action href={url} label={one ? 'Reconnect the account' : 'Reconnect accounts'} />
    </EmailLayout>
  );
}

const plural = (n: number, one: string, many: string) => `${String(n)} ${n === 1 ? one : many}`;

export interface SignInsExpiringProps {
  workspace: string;
  /** Each sign-in about to expire: its name, network, when (ISO) and how many accounts stop. */
  logins: { name: string; network: string; expiresAt: string; accounts: number }[];
  /** The accounts page, on the first login. */
  url: string;
}

/** "3 Jan 2027, 14:00 UTC": an email can't know the reader's timezone. */
const utcTime = (iso: string) => {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  const day = d.toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  });
  const time = d.toLocaleTimeString('en-GB', {
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'UTC',
  });
  return `${day}, ${time} UTC`;
};

export function SignInsExpiring({ workspace, logins, url }: SignInsExpiringProps) {
  const one = logins.length === 1 ? logins[0] : undefined;
  return (
    <EmailLayout
      preview={
        one
          ? `Reconnect it before ${utcTime(one.expiresAt)} to keep posting`
          : `${String(logins.length)} sign-ins in ${workspace} expire soon`
      }
      footer={`You're receiving this because you manage ${workspace}. ${SETTINGS}`}
    >
      <Heading>
        {one
          ? `Your ${one.network} sign-in for ${one.name} expires soon`
          : `${String(logins.length)} sign-ins expire soon`}
      </Heading>
      <Paragraph>
        {`${one ? `${one.network} doesn't let Socioboard renew this sign-in` : "These networks don't let Socioboard renew their sign-ins"}, so someone in ${workspace} has to sign in again before ${one ? 'it expires' : 'they expire'}. After that, posts to ${one ? 'its accounts' : 'their accounts'} fail until it's done.`}
      </Paragraph>
      {logins.map((l, i) => (
        <Row
          key={i}
          name={`${l.name} on ${l.network}`}
          detail={`Expires ${utcTime(l.expiresAt)} · ${plural(l.accounts, 'account stops', 'accounts stop')} posting`}
        />
      ))}
      <Paragraph>
        Reconnecting takes a minute and keeps everything as it is: scheduled posts stay scheduled.
      </Paragraph>
      <Action href={url} label={one ? 'Reconnect the sign-in' : 'Reconnect sign-ins'} />
    </EmailLayout>
  );
}

export interface DigestWorkspace {
  name: string;
  /** Last 7 days. */
  published: number;
  failed: number;
  /** Next 7 days. */
  scheduled: number;
  needsReconnecting: number;
  /** The workspace's calendar. */
  url: string;
}

export interface WeeklyDigestProps {
  name: string;
  workspaces: DigestWorkspace[];
}

export function WeeklyDigest({ name, workspaces }: WeeklyDigestProps) {
  return (
    <EmailLayout
      preview="What went out last week and what's coming up"
      footer={`You're receiving this weekly summary because you turned it on. ${SETTINGS}`}
    >
      <Heading>Your week on Socioboard</Heading>
      <Paragraph>Hi {name}, here's what went out in the last 7 days and what's next.</Paragraph>
      {workspaces.map((w, i) => (
        <Section key={i} style={{ borderTop: `1px solid ${border}`, padding: '12px 0' }}>
          <Text style={{ fontSize: '16px', fontWeight: 600, margin: '0 0 4px', color: '#1f2328' }}>
            {w.name}
          </Text>
          <Text style={{ fontSize: '14px', lineHeight: '22px', margin: 0, color: '#1f2328' }}>
            {`${plural(w.published, 'post', 'posts')} published, ${plural(w.scheduled, 'post', 'posts')} scheduled for the next 7 days.`}
          </Text>
          {w.failed > 0 ? (
            <Text style={{ fontSize: '14px', lineHeight: '22px', margin: 0, color: danger }}>
              {`${plural(w.failed, 'post', 'posts')} couldn't be published.`}
            </Text>
          ) : null}
          {w.needsReconnecting > 0 ? (
            <Text style={{ fontSize: '14px', lineHeight: '22px', margin: 0, color: danger }}>
              {`${plural(w.needsReconnecting, 'account needs', 'accounts need')} reconnecting.`}
            </Text>
          ) : null}
          <Text style={{ fontSize: '14px', margin: '6px 0 0' }}>
            <a href={w.url} style={{ color: '#1d4ed8' }}>
              Open the calendar
            </a>
          </Text>
        </Section>
      ))}
    </EmailLayout>
  );
}

// Review and tasks (P4-B11). Like the others, they say who did what and where, never the post's
// text, a reviewer's note or a task's title: those stay in the app, behind the button.

export interface ReviewRequestedProps {
  workspace: string;
  /** Each post sent for review in the window: who sent it, and whether it was approved, then edited. */
  requests: { actor: string; afterEdit: boolean }[];
  /** The post in the review queue (one), or the queue (several). */
  url: string;
}

export function ReviewRequested({ workspace, requests, url }: ReviewRequestedProps) {
  const one = requests.length === 1 ? requests[0] : undefined;
  return (
    <EmailLayout
      preview={
        one
          ? `${one.actor} sent a post for review in ${workspace}`
          : `${String(requests.length)} posts are waiting for your review in ${workspace}`
      }
      footer={`You're receiving this because you can approve posts in ${workspace}. ${SETTINGS}`}
    >
      <Heading>
        {one
          ? 'A post is waiting for your review'
          : `${String(requests.length)} posts are waiting for your review`}
      </Heading>
      {one ? (
        <Paragraph>
          {`${one.actor} sent a post for review in ${workspace}.`}
          {one.afterEdit ? ' It was approved before, then edited, so it needs another look.' : ''}
        </Paragraph>
      ) : (
        <>
          <Paragraph>{`These were sent for review in ${workspace}:`}</Paragraph>
          {requests.map((r, i) => (
            <Row
              key={i}
              name={`From ${r.actor}`}
              detail={r.afterEdit ? 'Approved before, then edited: needs another look' : 'New'}
            />
          ))}
        </>
      )}
      <Paragraph>
        {one
          ? 'Open it to approve it, approve and schedule it, or ask for changes.'
          : 'Open the review queue to approve each one or ask for changes.'}
      </Paragraph>
      <Action href={url} label={one ? 'Review the post' : 'Open the review queue'} />
    </EmailLayout>
  );
}

export interface ReviewDecisionProps {
  workspace: string;
  /** Who reviewed the post. */
  actor: string;
  /** The post (approved), or the post in the composer (changes requested). */
  url: string;
}

export function PostApproved({ workspace, actor, url }: ReviewDecisionProps) {
  return (
    <EmailLayout
      preview={`${actor} approved your post in ${workspace}`}
      footer={`You're receiving this because you wrote this post in ${workspace}. ${SETTINGS}`}
    >
      <Heading>Your post was approved</Heading>
      <Paragraph>
        {`${actor} approved your post in ${workspace}. It can be scheduled or published now.`}
      </Paragraph>
      <Action href={url} label="Open the post" />
    </EmailLayout>
  );
}

export function ChangesRequested({ workspace, actor, url }: ReviewDecisionProps) {
  return (
    <EmailLayout
      preview={`${actor} asked for changes to your post in ${workspace}`}
      footer={`You're receiving this because you wrote this post in ${workspace}. ${SETTINGS}`}
    >
      <Heading>Changes requested on your post</Heading>
      <Paragraph>
        {`${actor} reviewed your post in ${workspace} and asked for changes. Their note is at the top of the post when you open it.`}
      </Paragraph>
      <Paragraph>Make the changes, then send it for review again.</Paragraph>
      <Action href={url} label="Fix the post" />
    </EmailLayout>
  );
}

export interface TaskAssignedProps {
  workspace: string;
  /** Who gave the task. */
  actor: string;
  hasDueDate: boolean;
  /** The task on the Tasks page. */
  url: string;
}

export function TaskAssigned({ workspace, actor, hasDueDate, url }: TaskAssignedProps) {
  return (
    <EmailLayout
      preview={`${actor} gave you a task in ${workspace}`}
      footer={`You're receiving this because you were given a task in ${workspace}. ${SETTINGS}`}
    >
      <Heading>You have a new task</Heading>
      <Paragraph>{`${actor} gave you a task in ${workspace}.`}</Paragraph>
      <Paragraph>
        {hasDueDate
          ? 'It has a due date. Open it to see what to do and when it’s due.'
          : 'Open it to see what to do.'}
      </Paragraph>
      <Action href={url} label="Open the task" />
    </EmailLayout>
  );
}
