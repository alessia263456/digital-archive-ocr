import { expect, test } from '@playwright/test';
import { testPdf } from './pdf-fixture.js';

const currentVersion = { id: 'share-version-3', version_number: 3, created_at: '2026-11-28T10:00:00Z', current: true };
const previousVersion = { id: 'share-version-2', version_number: 2, created_at: '2026-11-27T10:00:00Z', current: false };

async function routePdf(route) {
  const body = testPdf();
  const range = route.request().headers().range;
  if (range) {
    const [, startText, endText] = range.match(/bytes=(\d+)-(\d+)?/) || [];
    const start = Number(startText || 0);
    const end = Math.min(Number(endText || body.length - 1), body.length - 1);
    await route.fulfill({ status: 206, contentType: 'application/pdf', headers: {
      'Content-Range': `bytes ${start}-${end}/${body.length}`,
      'Content-Length': String(end - start + 1),
      'Accept-Ranges': 'bytes',
      'Cache-Control': 'private, no-store, max-age=0',
    }, body: body.subarray(start, end + 1) });
    return;
  }
  await route.fulfill({ status: 200, contentType: 'application/pdf', headers: {
    'Content-Length': String(body.length),
    'Accept-Ranges': 'bytes',
    'Cache-Control': 'private, no-store, max-age=0',
  }, body });
}

async function mockViewer(page, role = 'arhivar') {
  await page.route('**/sanctum/csrf-cookie', (route) => route.fulfill({ status: 204 }));
  await page.route('**/api/user', (route) => route.fulfill({ json: { id: 7, username: role, role } }));
  await page.route('**/api/documents/share-doc/viewer', (route) => route.fulfill({ json: { document: {
    id: 'share-doc', title: 'Titlu intern', document_type: 'Contract', act_date: '2026-11-27', act_number: '184',
    version_id: currentVersion.id, version_number: 3, created_at: currentVersion.created_at,
  } } }));
  await page.route('**/api/documents/share-doc/versions?*', (route) => route.fulfill({ json: { data: [currentVersion, previousVersion] } }));
  await page.route('**/api/documents/share-doc/versions/*/pdf?*', routePdf);
  await page.goto('/viewer/share-doc');
  await expect(page.getByTestId('document-viewer')).toBeVisible();
}

test('staff can create and copy a link for the selected version and variant', async ({ page, context }, testInfo) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: {
      writeText: async (value) => { window.__copiedShareUrl = value; },
    } });
  });
  await mockViewer(page);
  await page.getByRole('tab', { name: 'Versiuni' }).click();
  await page.getByRole('button', { name: /Versiunea 2/ }).click();
  await page.getByRole('button', { name: 'Anonimizat' }).click();

  let submitted;
  await page.route('**/api/share-links', async (route) => {
    if (route.request().method() !== 'POST') return route.fulfill({ json: { data: [] } });
    submitted = route.request().postDataJSON();
    return route.fulfill({ status: 201, json: {
      id: 'share-link-1', url: `${new URL(page.url()).origin}/share/synthetic-share-token`,
      document_version_id: previousVersion.id, variant: 'redacted',
      expires_at: '2026-12-05T10:00:00Z', password_protected: true,
    } });
  });

  await page.getByRole('button', { name: 'Partajare link' }).click();
  const dialog = page.getByRole('dialog', { name: 'Creează link de partajare' });
  await expect(dialog).toContainText('Versiunea 2');
  await expect(dialog).toContainText('Anonimizat');
  await dialog.getByLabel('Expiră în').selectOption('7d');
  await dialog.getByLabel('Parolă (opțional)').fill('parola-externa');
  await dialog.getByRole('button', { name: 'Creează linkul' }).click();
  await expect(dialog.getByLabel('Link public de partajare')).toHaveValue(/\/share\/synthetic-share-token$/);
  await page.screenshot({ path: `/app/screens/DS-002.share.${testInfo.project.name}.png`, fullPage: true });
  expect(submitted).toMatchObject({ document_version_id: previousVersion.id, variant: 'redacted', expiry: '7d', password: 'parola-externa' });
  await dialog.getByRole('button', { name: 'Copiază linkul' }).click();
  await expect.poll(() => page.evaluate(() => window.__copiedShareUrl)).toContain('/share/synthetic-share-token');
  await expect.poll(() => dialog.getByRole('status').textContent()).toContain('copiat');
});

test('cititor does not receive staff sharing controls', async ({ page }) => {
  await mockViewer(page, 'cititor');
  await expect(page.getByRole('button', { name: 'Partajare link' })).toHaveCount(0);
});

test('public recipient flow handles password errors, views and downloads without the AppShell', async ({ page }, testInfo) => {
  const authCalls = [];
  let deliveryCalls = 0;
  let deliveryRequestUrl;
  let deliveryCookie;
  await page.route('**/api/user', () => { throw new Error('DS-009 must not check an internal session'); });
  await page.route('**/sanctum/csrf-cookie', (route) => route.fulfill({ status: 204 }));
  await page.route('**/api/share-links/authorize', async (route) => {
    const body = route.request().postDataJSON();
    authCalls.push(body);
    if (!body.password) return route.fulfill({ status: 403, json: { eroare: 'Este necesară parola.', cod: 'password_required' } });
    if (body.password === 'greșită') return route.fulfill({ status: 403, json: { eroare: 'Parola nu este validă.', cod: 'password_invalid' } });
    const disposition = body.action === 'download' ? '&disposition=attachment' : '';
    return route.fulfill({ status: 200, headers: { 'Set-Cookie': 'share_auth_link1=grant; Path=/; HttpOnly; SameSite=Lax' }, json: {
      operation_id: `00000000-0000-4000-8000-00000000000${authCalls.length}`,
      delivery_url: `/api/documents/deliver/signed-pdf-token?expires=1796500000&signature=synthetic${disposition}`,
    } });
  });
  await page.route('**/api/documents/deliver/*', async (route) => {
    deliveryCalls += 1;
    deliveryRequestUrl = route.request().url();
    deliveryCookie = route.request().headers().cookie || '';
    await routePdf(route);
  });

  await page.goto('/share/synthetic-share-token');
  await expect(page.getByRole('heading', { name: 'Document partajat' })).toBeVisible();
  await expect(page.getByRole('navigation', { name: 'Navigare principală' })).toHaveCount(0);
  await expect(page.getByText('Act nr. 184')).toHaveCount(0);
  const password = page.getByLabel('Parolă');
  await expect(password).toBeVisible();
  await password.fill('greșită');
  await page.getByRole('button', { name: 'Deschide documentul' }).click();
  await expect(page.getByRole('alert')).toContainText('Parola nu este corectă');
  await password.fill('corectă');
  await page.getByRole('button', { name: 'Deschide documentul' }).click();
  await expect(page.locator('.pdf-document-page canvas').first()).toBeVisible({ timeout: 15000 });
  await expect(page.locator('body')).not.toContainText('/api/documents/deliver/');
  await page.screenshot({ path: `/app/screens/DS-009.${testInfo.project.name}.png`, fullPage: true });

  await page.getByRole('button', { name: 'Descarcă PDF' }).click();
  await expect.poll(() => authCalls.filter((call) => call.action === 'download')).toHaveLength(1);
  await expect.poll(() => deliveryCalls).toBeGreaterThan(0);
  expect(new URL(deliveryRequestUrl).origin).toBe(new URL(page.url()).origin);
  expect(deliveryCookie).toContain('share_auth_link1=grant');
});

test('expired or revoked public links show an unavailable state without requesting delivery', async ({ page }) => {
  let deliveryCalls = 0;
  await page.route('**/api/user', () => { throw new Error('DS-009 must not check an internal session'); });
  await page.route('**/sanctum/csrf-cookie', (route) => route.fulfill({ status: 204 }));
  await page.route('**/api/share-links/authorize', (route) => route.fulfill({
    status: 403, json: { eroare: 'Linkul nu este disponibil.', cod: 'link_unavailable' },
  }));
  await page.route('**/api/documents/deliver/*', async (route) => { deliveryCalls += 1; await route.fulfill({ status: 403 }); });

  await page.goto('/share/unavailable-token');
  await expect(page.getByRole('heading', { name: 'Link indisponibil' })).toBeVisible();
  expect(deliveryCalls).toBe(0);
  await expect(page.getByRole('navigation', { name: 'Navigare principală' })).toHaveCount(0);
});
