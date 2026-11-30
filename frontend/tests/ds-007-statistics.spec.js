import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { test, expect } from '@playwright/test';

const screenshotDir = join(process.cwd(), 'test-results', 'p22-48');
mkdirSync(screenshotDir, { recursive: true });

const statistics = {
  total_approved_documents: 2,
  period_documents: 1,
  document_types: [{ document_type: 'Procură', count: 1 }, { document_type: 'Contract', count: 1 }],
  retention: { overdue_count: 1, next_30_days_count: 1 },
  recent_documents: [{ document_id: '00000000-0000-4000-8000-000000000001', document_type: 'Procură', act_number: '184', physical_dossier_number: '184/2026', approved_at: '2026-11-30T08:15:00Z' }],
};

async function signInAs(page, role = 'admin') {
  await page.route('**/api/user', (route) => route.fulfill({ json: { id: 48, username: 'statistics-test', role } }));
  await page.route('**/api/archive/browse', (route) => route.fulfill({ json: { document_types: [], physical_dossiers: [], years: [], recent: [] } }));
  await page.route('**/api/drafts/queue', (route) => route.fulfill({ json: { review: [], quarantine: [] } }));
  await page.route('**/api/notifications', (route) => route.fulfill({ json: { data: [], unread_count: 0 } }));
  await page.route('**/api/statistics*', (route) => {
    const parameters = new URL(route.request().url()).searchParams;
    route.fulfill({ json: { ...statistics, period: parameters.get('period') || 'this-month' } });
  });
  await page.route('**/sanctum/csrf-cookie', (route) => route.fulfill({ status: 204 }));
}

test('renders the approved five statistics sections identically for admin and arhivar', async ({ page }, info) => {
  const viewport = info.project.name.startsWith('mobile') ? { width: 320, height: 740 } : { width: 1600, height: 900 };
  await page.setViewportSize(viewport);
  await signInAs(page, 'admin');
  await page.goto('/statistics');
  const main = page.locator('main.statistics-wrap');
  await expect(page.getByRole('heading', { level: 1, name: 'Statistici' })).toBeVisible();
  await expect(main.locator('.statistics-section')).toHaveCount(5);
  await expect(main.locator('.statistics-section h2')).toHaveText([
    'Documente în arhivă', 'Documente după data actului', 'Termene de păstrare',
    'Documente digitalizate recent', 'Documente pe tipuri',
  ]);
  await expect(main.locator('.statistics-period-summary')).toContainText('1 document din perioada selectată');
  await expect(main.locator('.statistics-section[aria-labelledby="statistics-period-title"] a')).toHaveCount(0);
  const adminContent = await main.innerText();
  if (info.project.name === 'desktop-light') await page.screenshot({ path: join(screenshotDir, `DS-007.${info.project.name}.png`), fullPage: true });
  if (info.project.name === 'desktop-dark') await page.screenshot({ path: join(screenshotDir, `DS-007.${info.project.name}.png`), fullPage: true });
  if (info.project.name.startsWith('mobile')) await page.screenshot({ path: join(screenshotDir, `DS-007.${info.project.name}.png`), fullPage: true });
  if (info.project.name.startsWith('mobile')) await page.getByRole('button', { name: 'Deschide meniul' }).click();
  await expect(page.getByRole('navigation', { name: 'Navigare principală' }).getByRole('button', { name: 'Statistici' })).toHaveAttribute('aria-current', 'page');

  await page.unroute('**/api/user');
  await page.route('**/api/user', (route) => route.fulfill({ json: { id: 49, username: 'statistics-test', role: 'arhivar' } }));
  await page.reload();
  await expect(main).toBeVisible();
  expect(await main.innerText()).toBe(adminContent);
  if (info.project.name.startsWith('mobile')) await page.getByRole('button', { name: 'Deschide meniul' }).click();
  await expect(page.getByRole('navigation', { name: 'Navigare principală' }).getByRole('button', { name: 'Statistici' })).toHaveAttribute('aria-current', 'page');
});

test('uses the selected period and inclusive custom Act Date bounds in the statistics request', async ({ page }) => {
  const statisticsRequests = [];
  page.on('request', (request) => { if (request.url().includes('/api/statistics')) statisticsRequests.push(request.url()); });
  await signInAs(page);
  await page.goto('/statistics');
  const period = page.getByLabel('Perioadă');
  await period.selectOption('last-7-days');
  await expect.poll(() => statisticsRequests.some((url) => new URL(url).searchParams.get('period') === 'last-7-days')).toBe(true);
  await period.selectOption('custom');
  const from = page.getByLabel('De la');
  const to = page.getByLabel('Până la');
  await from.fill('2026-11-01');
  await to.fill('2026-11-24');
  await expect.poll(() => statisticsRequests.some((url) => {
    const parameters = new URL(url).searchParams;
    return parameters.get('period') === 'custom' && parameters.get('act_date_from') === '2026-11-01' && parameters.get('act_date_to') === '2026-11-24';
  })).toBe(true);
});

test('type links use the existing archive document_type filter; period remains informational', async ({ page }) => {
  const archiveQueries = [];
  await signInAs(page);
  await page.route('**/api/documents*', (route) => {
    archiveQueries.push(new URL(route.request().url()).searchParams.toString());
    return route.fulfill({ json: { data: [], meta: { total: 0, current_page: 1, last_page: 1 } } });
  });
  await page.goto('/statistics');
  const typeLink = page.locator('.statistics-types').getByRole('link', { name: 'Procură', exact: true });
  await expect(typeLink).toHaveAttribute('href', '/?document_type=Procur%C4%83');
  await typeLink.click();
  await expect(page.getByRole('heading', { name: 'Procură' })).toBeVisible();
  await expect.poll(() => archiveQueries.some((query) => query.includes('document_type=Procur%C4%83'))).toBe(true);
  await page.goto('/statistics');
  await page.getByRole('link', { name: 'Vezi toate documentele' }).first().click();
  await expect(page.getByRole('heading', { name: 'Toate documentele' })).toBeVisible();
});

test('cititor cannot open DS-007 and does not receive its navigation item', async ({ page }) => {
  await signInAs(page, 'cititor');
  await page.goto('/statistics');
  await expect(page).toHaveURL('/');
  await expect(page.getByRole('navigation', { name: 'Navigare principală' }).getByRole('button', { name: 'Statistici' })).toHaveCount(0);
});
