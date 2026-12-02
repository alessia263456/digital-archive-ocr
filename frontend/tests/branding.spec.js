import { expect, test } from '@playwright/test';
import { mockEmptyArchiveBrowse, openMobileNavigation } from './test-helpers.js';

test('browser branding stays fixed across login, navigation, refresh, and public sharing', async ({ page }) => {
  const session = { authenticated: false };
  await mockEmptyArchiveBrowse(page);
  await page.route('**/api/user', (route) => session.authenticated
    ? route.fulfill({ json: { id: 1, username: 'arhivar', role: 'arhivar' } })
    : route.fulfill({ status: 401, json: { eroare: 'Autentificarea este necesară.' } }));
  await page.route('**/api/login', (route) => {
    session.authenticated = true;
    return route.fulfill({ json: { user: { id: 1, username: 'arhivar', role: 'arhivar' } } });
  });
  await page.route('**/api/drafts/recent', (route) => route.fulfill({ json: { drafts: [] } }));
  await page.route('**/api/drafts/queue', (route) => route.fulfill({ json: { review: [], quarantine: [] } }));
  await page.route('**/api/notifications', (route) => route.fulfill({ json: { notifications: [], unread_count: 0 } }));
  await page.route('**/sanctum/csrf-cookie', (route) => route.fulfill({ status: 204 }));

  await page.goto('/login');
  await expect(page).toHaveTitle('Arhiva digitala');
  await expect(page.locator('link[rel="icon"]')).toHaveAttribute('href', '/favicon.svg');
  const favicon = await page.request.get('/favicon.svg');
  expect(favicon.ok()).toBeTruthy();
  expect(favicon.headers()['content-type']).toContain('image/svg+xml');
  const svg = await favicon.text();
  expect(svg).toContain('#045744');
  expect(svg).toContain('fill="#fff"');

  await page.getByLabel('Nume de utilizator').fill('arhivar');
  await page.getByLabel('Parolă').fill('parolă-test');
  await page.getByRole('button', { name: 'Autentificare' }).click();
  await expect(page).toHaveURL(/\/$/);
  await expect(page).toHaveTitle('Arhiva digitala');
  await openMobileNavigation(page);
  await page.getByRole('navigation', { name: 'Navigare principală' }).getByRole('button', { name: 'Încărcare documente' }).click();
  await expect(page).toHaveURL(/\/upload$/);
  await expect(page).toHaveTitle('Arhiva digitala');
  await page.reload();
  await expect(page).toHaveTitle('Arhiva digitala');

  await page.route('**/api/share-links/authorize', (route) => route.fulfill({
    status: 403, json: { eroare: 'Linkul nu este disponibil.', cod: 'link_unavailable' },
  }));
  await page.goto('/share/synthetic-share-token');
  await expect(page).toHaveTitle('Arhiva digitala');
  await page.reload();
  await expect(page).toHaveTitle('Arhiva digitala');
});
