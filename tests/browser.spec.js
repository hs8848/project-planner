import { test, expect } from '@playwright/test';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const samples = name => resolve('inputs', 'sample_inputs', name);
const sprint = (page, id) => page.locator(`[data-sprint="${id}"]`);
const task = (page, id) => page.locator(`[data-feature="${id}"]`);

test.beforeEach(async ({ page }) => {
  await page.coverage.startJSCoverage();
  await page.goto('/');
});

test.afterEach(async ({ page }) => {
  const scripts = await page.coverage.stopJSCoverage();
  const result = scripts.filter(script => /\/(app|model|views|workspace)\.js$/.test(script.url)).map(script => ({
    ...script, url: pathToFileURL(resolve('web', new URL(script.url).pathname.slice(1))).href,
  }));
  const folder = resolve('test-results', 'coverage');
  await mkdir(folder, { recursive: true });
  await writeFile(resolve(folder, `coverage-browser-${randomUUID()}.json`), JSON.stringify({ result }));
});

async function signIn(page, badPassword = false) {
  await page.getByLabel('Username').fill('user');
  await page.getByLabel('Password').fill(badPassword ? 'wrong' : 'password');
  await page.getByRole('button', { name: 'Sign in' }).click();
}

async function create(page, name) {
  await page.getByLabel('New project name').fill(name);
  await page.getByRole('button', { name: 'Create project' }).click();
  await expect(page.getByRole('heading', { name, exact: true })).toBeVisible();
}

async function upload(page, tab, file) {
  await page.getByRole('button', { name: tab, exact: true }).click();
  await page.locator('#content input[type=file]').setInputFiles(file);
}

test('plan with sample CSVs, scroll a drag to the last sprint, and round-trip snapshots', async ({ page }) => {
  await signIn(page, true);
  await expect(page.getByRole('status')).toHaveText('Invalid username or password.');
  await signIn(page);
  await expect(page.locator('body')).toHaveCSS('background-color', 'rgb(244, 241, 238)');
  await page.getByRole('button', { name: 'Dark mode' }).click();
  await expect(page.locator('html')).toHaveClass('dark');
  await expect(page.locator('body')).toHaveCSS('background-color', 'rgb(32, 33, 36)');
  await page.getByRole('button', { name: 'Light mode' }).click();
  await create(page, 'Roadmap');
  await page.getByRole('button', { name: 'Capacity', exact: true }).click();
  await expect(page.getByText('No capacity uploaded.')).toBeVisible();
  await upload(page, 'Capacity', samples('Capacity.csv'));
  await expect(page.getByRole('status')).toHaveText('Imported.');
  await expect(page.getByText('S-026', { exact: true })).toBeVisible();
  await expect(page.getByRole('row').filter({ hasText: 'S-026' }).getByRole('cell', { name: '31-Dec-27' })).toBeVisible();
  await upload(page, 'Estimates', samples('Feature_Estimates.csv'));
  await expect(page.getByRole('status')).toHaveText('Imported.');
  await page.getByRole('button', { name: 'Plan', exact: true }).click();
  await expect(sprint(page, 'S-001').getByRole('heading')).toHaveText('S-001 · 04-Jan-27 to 15-Jan-27');
  const card = task(page, '10005');
  const pane = page.locator('.plan-scroll');
  const dataTransfer = await page.evaluateHandle(() => new DataTransfer());
  await card.dispatchEvent('dragstart', { dataTransfer });
  const bounds = await pane.boundingBox();
  await pane.dispatchEvent('dragover', { clientY: bounds.y + bounds.height - 4, dataTransfer });
  await expect.poll(() => sprint(page, 'S-026').evaluate(node => {
    const parent = node.parentElement.getBoundingClientRect();
    return node.getBoundingClientRect().top < parent.bottom;
  }), { timeout: 12000 }).toBe(true);
  await sprint(page, 'S-026').locator('[data-role=ba]').dispatchEvent('drop', { dataTransfer });
  const deficit = sprint(page, 'S-026').locator('.deficit');
  const surplus = sprint(page, 'S-026').locator('.surplus').first();
  await expect(deficit).toHaveText('-2');
  for (const theme of ['Dark mode', 'Light mode']) {
    await expect(deficit).toHaveCSS('color', 'rgb(255, 255, 255)');
    await expect(deficit).toHaveCSS('background-color', 'rgb(165, 36, 54)');
    await expect(surplus).toHaveCSS('color', 'rgb(255, 255, 255)');
    await expect(surplus).toHaveCSS('background-color', 'rgb(12, 103, 69)');
    await page.getByRole('button', { name: theme, exact: true }).click();
  }
  await expect(sprint(page, 'S-026').locator('tbody').getByRole('cell', { name: '20-Dec-27' })).toBeVisible();
  await expect(page.getByRole('status')).toBeEmpty();
  await expect(card).toContainText('BA 0');
  await sprint(page, 'S-026').getByRole('button', { name: 'Remove' }).click();
  await expect(card).toContainText('BA 5');
  await card.getByLabel(/^Sprint for/).selectOption('S-026');
  await card.getByRole('button', { name: 'Allocate' }).click();
  await expect(sprint(page, 'S-026')).toContainText('Analysis');
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.getByRole('status')).toHaveText('Project saved.');
  await expect(page.locator('#version option')).toHaveText(/^\d{2}-[A-Z][a-z]{2}-\d{2} \d{2}:\d{2}:\d{2}\.\d{6} UTC$/);
  const downloadPromise = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Download JSON' }).click();
  const exported = JSON.parse(await readFile(await (await downloadPromise).path(), 'utf8'));
  expect(exported.assignments).toEqual([{ stream: 'Equities', id: '10005', role: 'ba', sprint: 'S-026' }]);
  await page.locator('#snapshot-file').setInputFiles({ name: 'saved.json', mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify({ ...exported, name: 'Imported copy' })) });
  await expect(page.getByRole('heading', { name: 'Imported copy' })).toBeVisible();
  await expect(sprint(page, 'S-026')).toContainText('Analysis');
  await page.getByRole('button', { name: 'Save & Logout', exact: true }).click();
  await expect(page.getByRole('status')).toHaveText('Signed out.');
  await signIn(page);
  await page.getByRole('combobox', { name: 'Project', exact: true }).selectOption({ label: 'Imported copy' });
  await expect(sprint(page, 'S-026')).toContainText('Analysis');
  await page.getByRole('button', { name: 'Open version' }).click();
  await expect(page.getByRole('status')).toHaveText('Version opened. Save to make it the latest version.');
});

test('cancel or confirm destructive imports and keep all drafts when logout fails', async ({ page }) => {
  await signIn(page);
  await create(page, 'Draft one');
  await upload(page, 'Estimates', samples('Feature_Estimates.csv'));
  await expect(page.getByRole('status')).toHaveText('Imported.');
  await page.getByRole('button', { name: 'Plan', exact: true }).click();
  await task(page, '10001').dragTo(sprint(page, 'S-001').locator('[data-role=ba]'));
  await expect(sprint(page, 'S-001')).toContainText('Analysis');
  const replacement = { name: 'replacement.csv', mimeType: 'text/csv', buffer: Buffer.from(
    'Stream,Feature ID,Feature,BA SP,Dev SP,QA SP,Total Effort Estimate\nFX,2,New Feature,3,,,3\n,3,Invalid,,,,\n') };
  page.once('dialog', dialog => dialog.dismiss());
  await upload(page, 'Estimates', replacement);
  await expect(page.getByRole('status')).toHaveText('Import canceled. No changes made.');
  await expect(page.getByText('10001', { exact: true })).toBeVisible();
  page.once('dialog', dialog => dialog.accept());
  await upload(page, 'Estimates', replacement);
  await expect(page.getByRole('status')).toHaveText('Imported. Skipped 1 incomplete rows.');
  await page.getByRole('button', { name: 'Plan', exact: true }).click();
  await expect(sprint(page, 'S-001')).not.toContainText('Analysis');
  await create(page, 'Draft two');
  await page.route('**/api/logout', route => route.fulfill({ json: { detail: 'Storage unavailable. Retry.' }, status: 500 }), { times: 1 });
  await page.getByRole('button', { name: 'Save & Logout', exact: true }).click();
  await expect(page.getByRole('status')).toHaveText('Storage unavailable. Retry.');
  await page.getByRole('combobox', { name: 'Project', exact: true }).selectOption({ label: 'Draft one • unsaved' });
  await expect(task(page, '2')).toContainText('New Feature');
  await page.getByRole('button', { name: 'Save & Logout', exact: true }).click();
  await expect(page.getByRole('status')).toHaveText('Signed out.');
  await signIn(page);
  await expect(page.getByRole('option', { name: 'Draft one', exact: true })).toHaveCount(1);
  await expect(page.getByRole('option', { name: 'Draft two', exact: true })).toHaveCount(1);
});
