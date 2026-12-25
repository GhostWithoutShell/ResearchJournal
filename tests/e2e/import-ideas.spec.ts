import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';

const original = JSON.parse(readFileSync(
  new URL('../../src/data/ideas.json', import.meta.url), 'utf8',
))[0];

function backup(contents: unknown) {
  return { name: 'ideas.json', mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(contents)) };
}

test('previews a backup, skips a local collision and persists the imported idea', async ({ page }) => {
  const local = { ...original, id: 'local-idea', title: 'Existing local idea' };
  const fresh = { ...original, id: 'imported-idea', title: 'Imported from backup' };
  await page.addInitScript((idea) => {
    if (!localStorage.getItem('research-journal-drafts')) {
      localStorage.setItem('research-journal-drafts', JSON.stringify([idea]));
    }
  }, local);
  await page.goto('/');
  await page.getByLabel('import JSON', { exact: true }).setInputFiles(backup([
    fresh, { ...local, title: 'Conflicting idea' },
  ]));
  await expect(page.getByRole('region', { name: 'Import preview' })).toContainText(
    '1 new, 0 sample edits, 1 skipped',
  );
  await expect(page.getByText(fresh.title, { exact: true })).toHaveCount(0);
  await page.getByRole('button', { name: 'confirm import' }).click();
  await expect(page.getByRole('status')).toContainText('1 new');
  await page.reload();
  await expect(page.getByText(fresh.title, { exact: true })).toBeVisible();
  await expect(page.getByText(local.title, { exact: true })).toBeVisible();
  await expect(page.getByText('Conflicting idea', { exact: true })).toHaveCount(0);
});

test('rejects a malformed backup before making changes', async ({ page }) => {
  await page.goto('/');
  await page.getByLabel('import JSON', { exact: true }).setInputFiles(backup([
    { ...original, id: 'valid-first-record', title: 'Must not be imported' },
    { id: 'broken-record' },
  ]));
  await expect(page.getByRole('alert')).toContainText('Idea 2 has an invalid format');
  await expect(page.getByText('Must not be imported', { exact: true })).toHaveCount(0);
  expect(await page.evaluate(() => localStorage.getItem('research-journal-drafts'))).toBeNull();
});
