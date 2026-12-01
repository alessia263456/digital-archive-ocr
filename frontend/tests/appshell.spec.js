import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { test, expect } from '@playwright/test';
import { mockEmptyArchiveBrowse } from './test-helpers.js';

const screenshotDir = join(process.cwd(), 'test-results', 'design');
mkdirSync(screenshotDir, { recursive: true });
const p22ScreenshotDir = join(process.cwd(), 'test-results', 'p22-48');
mkdirSync(p22ScreenshotDir, { recursive: true });

async function authenticatedPage(page, role = 'admin', notifications = { data: [], unread_count: 0 }) {
  await mockEmptyArchiveBrowse(page);
  await page.route('**/api/user', (route) => route.fulfill({
    status: 200,
    contentType: 'application/json',
    body: JSON.stringify({ id: 21, username: 'staff-test', role }),
  }));
  await page.route('**/api/drafts/queue', (route) => route.fulfill({
    status: 200,
    contentType: 'application/json',
    body: JSON.stringify({ review: [], quarantine: [] }),
  }));
  await page.route('**/api/notifications', (route) => route.fulfill({ json: notifications }));
  await page.route('**/sanctum/csrf-cookie', (route) => route.fulfill({ status: 204 }));
  await page.goto('/');
  await expect(page.getByRole('application', { name: 'Arhivă digitală' })).toBeVisible();
}

test('matches DS-013 shell across viewport and theme projects', async ({ page, colorScheme }, testInfo) => {
  await authenticatedPage(page);
  await expect(page.locator('.app-notification-count')).toBeHidden();
  const isMobile = testInfo.project.name.startsWith('mobile');
  const viewport = isMobile ? { width: 320, height: 740 } : { width: 1600, height: 900 };
  await page.setViewportSize(viewport);
  if (isMobile) await page.getByRole('button', { name: 'Deschide meniul' }).click();
  await expect(page.getByRole('banner')).toHaveCSS('background-color', colorScheme === 'dark' ? 'rgb(7, 45, 92)' : 'rgb(4, 87, 68)');
  const navButtons = page.locator('nav[aria-label="Navigare principală"] button');
  await expect(navButtons).toHaveCount(8);
  await expect(navButtons).toHaveText([
    'Căutare în arhivă', 'Încărcare documente', 'Documente în lucru', 'Termene de păstrare',
    'Nomenclator arhivistic', 'Statistici', 'Activitate', 'Administrare',
  ]);
  await expect(navButtons.nth(0).locator('.app-nav-icon circle')).toHaveAttribute('r', '6.5');
  await expect(navButtons.nth(3).locator('.app-nav-icon svg path')).toHaveCount(2);
  await expect(page.locator('.archive-button-secondary')).toHaveText('Documente în lucru');
  if (isMobile) await page.locator('#app-sidebar').getByRole('button', { name: 'Închide meniul' }).click();
  const fits = await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth);
  expect(fits).toBe(true);
  await page.screenshot({ path: join(screenshotDir, `DS-013.integrated.${testInfo.project.name}.png`), fullPage: true });
});

test('notification panel displays existing messages read-only and keeps the unread badge unchanged', async ({ page }, testInfo) => {
  const calls = [];
  const notifications = {
    unread_count: 2,
    data: [
      { id: 'notice-new', title: 'Document mutat în Carantină', body: 'Procesarea OCR a eșuat după patru încercări.', created_at: '2026-11-30T08:15:00Z', read_at: null },
      { id: 'notice-old', title: 'Document mutat în Carantină', body: 'Procesarea OCR a eșuat după patru încercări.', created_at: '2026-11-29T13:40:00Z', read_at: null },
    ],
  };
  page.on('request', (request) => { if (request.url().includes('/api/notifications')) calls.push(request.method()); });
  await authenticatedPage(page, 'arhivar', notifications);
  const toggle = page.getByRole('button', { name: 'Notificări, 2 necitite' });
  await toggle.click();
  const panel = page.getByRole('region', { name: 'Notificări' });
  await expect(panel).toBeVisible();
  await expect(panel.locator('.app-notification-item h3')).toHaveText(['Document mutat în Carantină', 'Document mutat în Carantină']);
  await expect(panel.locator('.app-notification-item p').first()).toHaveText('Procesarea OCR a eșuat după patru încercări.');
  await expect(panel.locator('time').first()).toHaveAttribute('datetime', '2026-11-30T08:15:00Z');
  await expect(panel.locator('a, button')).toHaveCount(0);
  await expect(toggle).toHaveAccessibleName('Notificări, 2 necitite');
  const viewport = testInfo.project.name.startsWith('mobile') ? 'mobile' : 'desktop';
  const theme = testInfo.project.name.endsWith('dark') ? 'dark' : 'light';
  await page.screenshot({ path: join(p22ScreenshotDir, `DS-013.notifications.${viewport}-${theme}.png`), fullPage: true });
  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-expanded', 'false');
  expect(calls).toEqual(['GET']);
  const isMobile = testInfo.project.name.startsWith('mobile');
  if (isMobile) expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
});

test('keeps sidebar state while navigating and shows only implemented destinations for the role', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name.startsWith('mobile'), 'The minimize control is a desktop interaction.');
  await authenticatedPage(page, 'arhivar');
  const shell = page.getByRole('application', { name: 'Arhivă digitală' });
  const nav = page.getByRole('navigation', { name: 'Navigare principală' });
  const toggle = page.getByRole('button', { name: 'Minimizează meniul' });
  await expect(toggle).toHaveAttribute('aria-expanded', 'true');
  await expect(toggle.locator('svg path')).toHaveAttribute('d', 'm11 6-6 6 6 6m8-12-6 6 6 6');
  await toggle.click();
  await expect(shell).toHaveAttribute('data-sidebar', 'minimized');
  const expandToggle = page.getByRole('button', { name: 'Extinde meniul' });
  await expect(expandToggle).toHaveAttribute('aria-expanded', 'false');
  await expect(expandToggle.locator('svg path')).toHaveAttribute('d', 'm5 6 6 6-6 6m8-12 6 6-6 6');
  await page.screenshot({ path: join(p22ScreenshotDir, `DS-013.minimized.${testInfo.project.name}.png`), fullPage: true });
  await nav.getByRole('button', { name: 'Documente în lucru' }).click();
  await expect(page.getByRole('heading', { name: 'Documente în lucru' })).toBeVisible();
  await expect(shell).toHaveAttribute('data-sidebar', 'minimized');
  await expect(nav.getByRole('button', { name: 'Documente în lucru' })).toHaveAttribute('aria-current', 'page');
  await expect(nav.getByRole('button', { name: 'Termene de păstrare' })).toBeVisible();
  await expect(nav.getByRole('button', { name: 'Administrare' })).toHaveCount(0);
});

test('keeps the header and sidebar fixed while workspace content scrolls', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name.startsWith('mobile'), 'The mobile sidebar is a fixed overlay.');
  await authenticatedPage(page);
  const workspace = page.locator('.app-workspace');
  await workspace.evaluate((element) => {
    const tallContent = document.createElement('div');
    tallContent.style.blockSize = '1600px';
    element.append(tallContent);
  });
  const header = page.locator('.app-header');
  const sidebar = page.locator('.app-sidebar');
  const headerTop = await header.evaluate((element) => element.getBoundingClientRect().top);
  const sidebarTop = await sidebar.evaluate((element) => element.getBoundingClientRect().top);
  await workspace.evaluate((element) => { element.scrollTop = 500; });
  await expect.poll(() => workspace.evaluate((element) => element.scrollTop)).toBe(500);
  await expect.poll(() => header.evaluate((element) => element.getBoundingClientRect().top)).toBe(headerTop);
  await expect.poll(() => sidebar.evaluate((element) => element.getBoundingClientRect().top)).toBe(sidebarTop);
});

test('cititor sees only archive navigation and the login screen remains outside the shell', async ({ page }) => {
  await authenticatedPage(page, 'cititor');
  if (await page.getByRole('button', { name: 'Deschide meniul' }).isVisible()) {
    await page.getByRole('button', { name: 'Deschide meniul' }).click();
  }
  const nav = page.getByRole('navigation', { name: 'Navigare principală' });
  await expect(nav.getByRole('button')).toHaveCount(1);
  await expect(nav.getByRole('button', { name: 'Căutare în arhivă' })).toHaveAttribute('aria-current', 'page');
  await expect(nav.getByRole('button', { name: 'Încărcare documente' })).toHaveCount(0);
});

test('opens and dismisses the mobile navigation drawer', async ({ page }) => {
  await authenticatedPage(page);
  await page.setViewportSize({ width: 320, height: 740 });
  const nav = page.getByRole('navigation', { name: 'Navigare principală' });
  await expect(nav).toBeHidden();
  await page.getByRole('button', { name: 'Deschide meniul' }).click();
  await expect(nav).toBeVisible();
  await page.locator('#app-sidebar').getByRole('button', { name: 'Închide meniul' }).click();
  await expect(nav).toBeHidden();
  await expect(page.locator('body')).toHaveJSProperty('scrollWidth', 320);
});

test('mobile document scrolling survives menu close, navigation, and browser Back', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name.startsWith('desktop'), 'This regression covers native mobile document scrolling.');
  await authenticatedPage(page);

  for (const width of [320, 375, 390]) {
    await page.setViewportSize({ width, height: 740 });
    const workspace = page.locator('.app-workspace');
    await workspace.evaluate((element) => {
      element.querySelectorAll('[data-scroll-regression]').forEach((node) => node.remove());
      [...element.children].forEach((child) => { child.dataset.scrollOriginal = ''; child.style.display = 'none'; });
      const shortContent = document.createElement('div');
      shortContent.dataset.scrollRegression = '';
      shortContent.textContent = 'Conținut scurt';
      element.append(shortContent);
    });
    await page.evaluate(() => window.scrollTo(0, 200));
    expect(await page.evaluate(() => window.scrollY)).toBeLessThan(20);
    await workspace.evaluate((element) => {
      element.querySelectorAll('[data-scroll-regression]').forEach((node) => node.remove());
      const tallContent = document.createElement('div');
      tallContent.dataset.scrollRegression = '';
      tallContent.style.blockSize = '1600px';
      element.append(tallContent);
    });

    await page.evaluate(() => window.scrollTo(0, 500));
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(0);

    await page.evaluate(() => window.scrollTo(0, 0));
    await page.getByRole('button', { name: 'Deschide meniul' }).click();
    await page.locator('#app-sidebar').getByRole('button', { name: 'Închide meniul' }).click();
    await page.evaluate(() => window.scrollTo(0, 500));
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(0);

    await page.getByRole('button', { name: 'Deschide meniul' }).click();
    await page.getByRole('navigation', { name: 'Navigare principală' }).getByRole('button', { name: 'Încărcare documente' }).click();
    await expect(page).toHaveURL(/\/upload$/);
    await page.goBack();
    await expect(page).toHaveURL(/\/$/);
    await page.getByRole('button', { name: 'Deschide meniul' }).click();
    await expect(page.getByRole('navigation', { name: 'Navigare principală' })
      .getByRole('button', { name: 'Căutare în arhivă' })).toHaveAttribute('aria-current', 'page');
    await page.locator('#app-sidebar').getByRole('button', { name: 'Închide meniul' }).click();
    await expect(page.getByRole('heading', { name: 'Arhiva este goală' })).toBeVisible();
    await workspace.evaluate((element) => {
      const tallContent = document.createElement('div');
      tallContent.dataset.scrollRegression = '';
      tallContent.style.blockSize = '1600px';
      element.append(tallContent);
    });
    await page.evaluate(() => window.scrollTo(0, 500));
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(0);

    await page.evaluate(() => window.scrollTo(0, 0));
    await expect(page.locator('html')).not.toHaveCSS('overflow-y', 'hidden');
    await expect(page.locator('body')).not.toHaveCSS('overflow-y', 'hidden');
  }
});
