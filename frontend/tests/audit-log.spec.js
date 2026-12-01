import { test, expect } from '@playwright/test';
import { mockEmptyArchiveBrowse } from './test-helpers.js';

async function mockAuditApplication(page, role = 'arhivar') {
  await mockEmptyArchiveBrowse(page);
  await page.route('**/api/user', (route) => route.fulfill({ json: { id: role === 'admin' ? 1 : 2, username: role, role } }));
  await page.route('**/api/audit-events**', (route) => {
    const url = new URL(route.request().url());
    const category = url.searchParams.get('category');
    const events = category === 'destruction' ? [] : [{
      event: 'share_link_viewed', category: 'sharing', occurred_at: '2026-11-30T10:18:00+02:00',
      actor_id: null, actor_label: 'Vizitator extern',
      action: 'Un vizitator extern a inițiat vizualizarea PDF-ului printr-un link de partajare.',
      detail: 'Evenimentul confirmă inițierea accesului autorizat, nu citirea documentului.',
      reference: 'Contract de vânzare-cumpărare nr. 184/2024',
    }, {
      event: 'metadata_updated', category: 'publish', occurred_at: '2026-11-30T09:18:00+02:00',
      actor_id: 2, actor_label: 'Arhivar',
      action: 'Arhivar a modificat datele documentului.', detail: 'Data actului: 2026-01-02 → 2026-01-03',
      reference: 'Contract nr. 88 · Dosar 29/2026',
    }];
    return route.fulfill({ json: {
      data: events,
      meta: { current_page: Number(url.searchParams.get('page') || 1), last_page: 1, per_page: 10, total: events.length },
      filters: { users: [], categories: ['access', 'history', 'publish', 'sharing', 'admin', 'destruction', 'processing'] },
    } });
  });
  await page.route('**/api/share-links', (route) => route.fulfill({ json: { data: [{
    id: 'link-id', document_version_id: 'version-id', variant: 'redacted',
    document_reference: 'Contract de vânzare-cumpărare nr. 184/2024 · Dosar D-2024-018',
    document_version_number: 2, expires_at: '2026-12-12T18:00:00+02:00', password_protected: true,
    url: 'https://example.test/share/opaque-token',
  }] } }));
  await page.route('**/api/share-links/link-id', (route) => route.fulfill({ status: 204 }));
  await page.route('**/sanctum/csrf-cookie', (route) => route.fulfill({ status: 204 }));
}

test('DS-008 shows persisted history and both approved tabs for staff roles', async ({ page }, testInfo) => {
  await mockAuditApplication(page);
  await page.goto('/activity');

  await expect(page.getByRole('heading', { name: 'Activitate' })).toBeVisible();
  await expect(page.getByRole('tab', { name: 'Istoric' })).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByRole('row', { name: /Vizitator extern/ })).toContainText('Contract de vânzare-cumpărare nr. 184/2024');
  await expect(page.getByRole('row', { name: /Arhivar/ })).toContainText('Arhivar a modificat datele documentului.');
  const screenName = testInfo.project.name;
  await page.screenshot({ path: `/app/screens/DS-008.${screenName}.png`, fullPage: true });

  await page.getByLabel('Acțiune').selectOption('destruction');
  await expect(page.getByText('Nu există evenimente pentru filtrele selectate.')).toBeVisible();
  await expect(page.getByText(/a confirmat ștergerea digitală/)).toHaveCount(0);

  await page.getByRole('tab', { name: 'Linkuri active' }).click();
  await expect(page.getByRole('tab', { name: 'Linkuri active' })).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByText('Contract de vânzare-cumpărare nr. 184/2024 · Dosar D-2024-018')).toBeVisible();
  await expect(page.getByText('Versiunea 2')).toBeVisible();
  await expect(page.getByText('opaque-token')).toHaveCount(0);
  await page.screenshot({ path: `/app/screens/DS-008.links.${screenName}.png`, fullPage: true });
});

test('DS-008 route redirects a Cititor to the permitted archive Screen', async ({ page }) => {
  await mockAuditApplication(page, 'cititor');
  await page.goto('/activity');

  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByRole('heading', { name: 'Arhiva este goală' })).toBeVisible();
});
