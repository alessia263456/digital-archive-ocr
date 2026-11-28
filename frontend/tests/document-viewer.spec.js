import { expect, test } from '@playwright/test';

const currentVersion = { id: 'version-3', version_number: 3, created_at: '2026-11-28T10:00:00Z', current: true };
const versions = [currentVersion,
  { id: 'version-2', version_number: 2, created_at: '2026-11-27T10:00:00Z', current: false },
  { id: 'version-1', version_number: 1, created_at: '2026-11-25T10:00:00Z', current: false },
];

async function openArchive(page, role) {
  await page.route('**/api/user', (route) => route.fulfill({ json: { id: 1, username: `viewer-${role}`, role } }));
  await page.route('**/api/archive/browse', (route) => route.fulfill({ json: {
    document_types: [], physical_dossiers: [], years: [], recent: [{
      document_id: 'doc-1', version_id: currentVersion.id, version_number: 3, document_type: 'Contract',
      act_date: '2026-11-27', act_number: '184', physical_dossier_number: '29/2026',
      approved_at: currentVersion.created_at, tags: [],
    }],
  } }));
  await page.route('**/api/documents/doc-1/viewer', (route) => route.fulfill({ json: { document: {
    id: 'doc-1', title: 'romania_contract_scan.pdf', document_type: 'Contract', act_date: '2026-11-27',
    version_id: currentVersion.id, version_number: 3, created_at: currentVersion.created_at,
  } } }));
  await page.route('**/api/documents/doc-1/versions?*', (route) => route.fulfill({ json: { data: versions } }));
  await page.route('**/api/documents/doc-1/versions/*/pdf?*', (route) => route.fulfill({
    status: 200, contentType: 'application/pdf', headers: { 'Cache-Control': 'private, no-store, max-age=0' },
    body: '%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n2 0 obj<</Type/Pages/Count 1/Kids[]>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF',
  }));
  await page.goto('/');
  await page.getByRole('button', { name: 'Deschide', exact: true }).click();
  await expect(page.getByTestId('document-viewer')).toBeVisible();
}

test('staff can switch versions in the viewer and return to the current version', async ({ page }, testInfo) => {
  await openArchive(page, 'arhivar');
  await expect(page.getByRole('heading', { name: 'romania_contract_scan.pdf' })).toBeVisible();
  await expect(page.getByRole('tab', { name: 'Pagini' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Original' })).toHaveAttribute('aria-pressed', 'true');
  const olderVersion = page.getByRole('button', { name: /Versiunea 2/ });
  await expect(olderVersion).toBeVisible();
  await olderVersion.click();
  await expect(olderVersion).toHaveAttribute('aria-current', 'true');
  await page.screenshot({ path: `screens/DS-002.viewer.versions.${testInfo.project.name}.png`, fullPage: true, scale: 'css' });
  await expect(page.getByRole('button', { name: /Revino la versiunea actuală/ })).toBeVisible();
  await page.getByRole('button', { name: /Revino la versiunea actuală/ }).click();
  await expect(page.getByRole('button', { name: /Versiunea 3/ })).toHaveAttribute('aria-current', 'true');
});

test('Cititor sees only the current redacted PDF and has no version-history tab', async ({ page }) => {
  await openArchive(page, 'cititor');
  await expect(page.getByRole('tab', { name: 'Pagini' })).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByRole('tab', { name: 'Versiuni' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Original' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Anonimizat' })).toHaveCount(0);
});
