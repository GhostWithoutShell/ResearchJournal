import { expect, test } from '@playwright/test';
import { readFileSync } from 'node:fs';

const ideas = JSON.parse(
  readFileSync(new URL('../../src/data/ideas.json', import.meta.url), 'utf8'),
);

test('edits a library idea and preserves its embedding on metadata changes', async ({ page }) => {
  const original = ideas[0];
  await page.goto(`/idea/${original.id}`);
  await page.getByRole('link', { name: 'edit idea', exact: true }).click();
  await expect(page.locator('#title')).toHaveValue(original.title);
  await page.locator('#results').fill('Verified in the editor');
  await page.getByRole('button', { name: '> save changes' }).click();
  await expect(page.getByText('Verified in the editor')).toBeVisible();
  await page.reload();
  await expect(page.getByText('Verified in the editor')).toBeVisible();
  const local = await page.evaluate(() => JSON.parse(localStorage.getItem('research-journal-drafts')!));
  expect(local.filter((idea: { id: string }) => idea.id === original.id)).toHaveLength(1);
  expect(local[0].embedding).toEqual(original.embedding);
});

test('creates an idea and opens the saved record again', async ({ page }) => {
  await page.route(/^https:\/\//, (route) => route.abort());
  await page.goto('/add');
  await page.locator('#title').fill('A new local idea');
  await page.locator('#description').fill('A small test idea kept in the journal.');
  await page.getByRole('button', { name: '> save draft' }).click();
  await expect(page.getByRole('heading', { name: 'A new local idea' })).toBeVisible({ timeout: 20_000 });
  await page.reload();
  await expect(page.getByRole('heading', { name: 'A new local idea' })).toBeVisible();
});
