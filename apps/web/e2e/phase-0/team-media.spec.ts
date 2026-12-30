// P0-Q1: phase 0's "done when" (docs/stages/phase-0.md). A new user signs up, verifies their
// email, creates a workspace, uploads an image and invites a teammate, who signs up from the
// invitation, verifies, joins with the role they were given, and sees the same image. Along the
// way the owner skips onboarding's steps 2–3 (Home then lists them), opens Accounts and the composer (phase 1, nothing connected yet), saves a draft
// and finds it under Posts, and every screen
// is checked for the right cursors (support/cursors.ts).
import { fileURLToPath } from 'node:url';

import { expect, test } from '@playwright/test';

import { expectRightCursors } from '../support/cursors';
import { linkIn, waitForEmail } from '../support/mailpit';
import { browserFor, person, signUp, verifyByEmail } from '../support/people';

const IMAGE = fileURLToPath(new URL('../fixtures/socioboard-logo.png', import.meta.url));

test('a team forms around a workspace and shares its media', async ({ browser }) => {
  const owner = person('owner');
  const teammate = person('teammate');
  const workspaceName = `E2E ${owner.name.split(' ')[1] ?? ''}`;

  // --- The owner signs up, verifies, and creates a workspace. ---
  const ownerContext = await browserFor(browser);
  const ownerPage = await ownerContext.newPage();
  await ownerPage.goto('/signup');
  await expect(ownerPage.getByRole('button', { name: 'Create account' })).toBeVisible();
  await expectRightCursors(ownerPage, 'sign-up');
  await signUp(ownerPage, owner);
  await verifyByEmail(ownerPage, owner);

  await expect(ownerPage).toHaveURL(/\/onboarding$/);
  await expectRightCursors(ownerPage, 'onboarding');
  await ownerPage.getByLabel('Workspace name').fill(workspaceName);
  await ownerPage.getByRole('button', { name: 'Create workspace' }).click();
  // Steps 2–3 (connect an account, first post) can be skipped; Home keeps a checklist.
  await expect(ownerPage).toHaveURL(/\/w\/[a-z0-9-]+\/welcome$/);
  const slug = new URL(ownerPage.url()).pathname.split('/')[2] ?? '';
  await expect(
    ownerPage.getByRole('heading', { name: 'Connect your first account' }),
  ).toBeVisible();
  await expectRightCursors(ownerPage, 'onboarding step 2');
  await ownerPage.getByRole('link', { name: 'Skip for now' }).click();
  await expect(ownerPage.getByRole('heading', { name: 'Write your first post' })).toBeVisible();
  await expectRightCursors(ownerPage, 'onboarding step 3');
  await ownerPage.getByRole('link', { name: 'Skip for now' }).click();
  await expect(ownerPage).toHaveURL(new RegExp(`/w/${slug}/home$`));
  // Live updates: the app's socket reaches the API (through the dev proxy, with the session).
  await expect(ownerPage.locator('html')).toHaveAttribute('data-live', 'live');
  await expect(ownerPage.getByRole('region', { name: 'Get started' })).toContainText('1 of 3 done');
  await expectRightCursors(ownerPage, 'home with getting started');

  // --- The owner uploads an image, and it finishes processing. ---
  await ownerPage.getByRole('link', { name: 'Media' }).first().click();
  await ownerPage.getByTestId('media-file-input').setInputFiles(IMAGE);
  const tile = ownerPage.getByRole('button', { name: /^socioboard-logo\.png/ });
  // Dimensions appear once the worker has made the thumbnail.
  await expect(tile).toContainText('520 × 126', { timeout: 30_000 });
  await expectRightCursors(ownerPage, 'media');

  // --- Accounts and the composer (phase 1) open, with nothing connected yet. ---
  await ownerPage.getByRole('link', { name: 'Accounts' }).first().click();
  await expect(ownerPage.getByText('No accounts yet')).toBeVisible();
  await expectRightCursors(ownerPage, 'accounts');
  await ownerPage.getByRole('button', { name: 'Connect account' }).first().click();
  await expect(ownerPage.getByRole('dialog', { name: 'Connect an account' })).toBeVisible();
  await expectRightCursors(ownerPage, 'network chooser');
  await ownerPage.keyboard.press('Escape');
  await ownerPage.goto(`/w/${slug}/compose`);
  await expect(ownerPage.getByRole('textbox', { name: 'Text' })).toBeVisible();
  await expectRightCursors(ownerPage, 'composer');
  // A saved draft shows up under Posts, and opens to its details.
  await ownerPage.getByRole('textbox', { name: 'Text' }).fill('Autumn menu draft');
  await ownerPage.getByRole('button', { name: 'Save draft' }).click();
  await expect(ownerPage.getByText(/^Saved at/)).toBeVisible();
  await ownerPage.getByRole('link', { name: 'Posts' }).first().click();
  await ownerPage.getByRole('link', { name: 'Drafts' }).click();
  const draftRow = ownerPage.getByRole('row', { name: /Autumn menu draft/ });
  await expect(draftRow).toContainText('Draft');
  await expectRightCursors(ownerPage, 'posts');
  // Labels (P1-F8): add one to the workspace, then put it on the draft.
  await ownerPage.getByRole('button', { name: 'Manage labels' }).click();
  const labelsDialog = ownerPage.getByRole('dialog', { name: 'Labels' });
  await labelsDialog.getByRole('textbox', { name: 'New label name' }).fill('Autumn campaign');
  await labelsDialog.getByRole('button', { name: 'Add' }).click();
  await expect(
    labelsDialog.getByRole('textbox', { name: 'Name of Autumn campaign' }),
  ).toBeVisible();
  await expectRightCursors(ownerPage, 'manage labels');
  await ownerPage.keyboard.press('Escape');
  await draftRow.click();
  await expect(ownerPage.getByRole('heading', { name: 'Post', exact: true })).toBeVisible();
  await expect(ownerPage.getByText('No accounts chosen yet.', { exact: false })).toBeVisible();
  await expectRightCursors(ownerPage, 'post details');
  await ownerPage.getByRole('button', { name: 'Label', exact: true }).click();
  await ownerPage.getByRole('checkbox', { name: 'Autumn campaign' }).check();
  await expectRightCursors(ownerPage, 'label picker');
  await ownerPage.keyboard.press('Escape');
  await expect(
    ownerPage.getByRole('button', { name: 'Remove label Autumn campaign' }),
  ).toBeVisible();

  // --- The owner invites a teammate as an editor. ---
  await ownerPage.getByRole('link', { name: 'Settings' }).first().click();
  await ownerPage.getByRole('link', { name: 'Members' }).click();
  await expectRightCursors(ownerPage, 'members');
  // The member column keeps room for a name and address on a desktop screen (the table sits in
  // the settings' right-hand column; it once sized itself by the whole page and squeezed it out).
  const ownerEmail = ownerPage.getByRole('row').getByText(owner.email, { exact: true });
  await expect(ownerEmail).toBeVisible();
  expect((await ownerEmail.boundingBox())?.width ?? 0).toBeGreaterThan(150);
  await ownerPage.getByRole('button', { name: 'Invite people' }).click();
  const invite = ownerPage.getByRole('dialog');
  await expectRightCursors(ownerPage, 'invite dialog');
  await invite.getByRole('textbox', { name: 'Email', exact: true }).fill(teammate.email);
  await invite.getByRole('radio', { name: 'Editor' }).check();
  await invite.getByRole('button', { name: 'Send invitation' }).click();
  // Exact: the "Invitation sent" toast also mentions the address.
  await expect(ownerPage.getByText(teammate.email, { exact: true })).toBeVisible();

  // --- The teammate opens the invitation, signs up from it and verifies. ---
  const invitation = await waitForEmail(teammate.email, 'invited you');
  const teammateContext = await browserFor(browser);
  const page = await teammateContext.newPage();
  await page.goto(linkIn(invitation, '/invite/'));
  await expect(page.getByRole('heading', { name: `Join ${workspaceName}` })).toBeVisible();
  await expectRightCursors(page, 'invitation');
  await page.getByRole('link', { name: 'Create an account' }).click();
  await signUp(page, teammate);
  await verifyByEmail(page, teammate);

  // The verification link carried the invitation along, so it opens again to be accepted.
  await expect(page.getByRole('heading', { name: `Join ${workspaceName}` })).toBeVisible();
  await page.getByRole('button', { name: 'Accept invitation' }).click();
  await expect(page).toHaveURL(new RegExp(`/w/${slug}/home$`));

  // --- The teammate sees the owner's image and their own role. ---
  await page.getByRole('link', { name: 'Media' }).first().click();
  await expect(page.getByRole('button', { name: /^socioboard-logo\.png/ })).toContainText(
    '520 × 126',
  );

  await page.getByRole('link', { name: 'Settings' }).first().click();
  await expect(page).toHaveURL(new RegExp(`/w/${slug}/settings/members$`));
  const row = page.getByRole('row').filter({ hasText: teammate.email });
  await expect(row).toContainText('Editor');

  // --- And the owner's member list shows them too. ---
  await ownerPage.reload();
  await expect(ownerPage.getByRole('row').filter({ hasText: teammate.email })).toContainText(
    'Editor',
  );

  // --- The owner can limit the editor to some accounts (P4-F5); none are connected yet. ---
  await ownerPage
    .getByRole('button', { name: `Accounts ${teammate.name} can use: All accounts` })
    .click();
  const access = ownerPage.getByRole('dialog');
  await access.getByRole('radio', { name: 'Only some accounts' }).check();
  await expect(access.getByText('No accounts are connected yet.')).toBeVisible();
  await expectRightCursors(ownerPage, 'account access dialog');
  await access.getByRole('button', { name: 'Cancel' }).click();

  // --- The review queue (P4-F2) opens from the sidebar, empty for now. ---
  await ownerPage.getByRole('link', { name: 'Approvals' }).first().click();
  await expect(ownerPage.getByText('Nothing waiting for review')).toBeVisible();
  await expectRightCursors(ownerPage, 'approvals');

  await ownerContext.close();
  await teammateContext.close();
});
