import { expect, test } from '@playwright/test';

const currentVersion = { id: 'version-3', version_number: 3, created_at: '2026-11-28T10:00:00Z', current: true };
const versions = [currentVersion,
  { id: 'version-2', version_number: 2, created_at: '2026-11-27T10:00:00Z', current: false },
  { id: 'version-1', version_number: 1, created_at: '2026-11-25T10:00:00Z', current: false },
];

function testPdf() {
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R 5 0 R] /Count 2 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 4 0 R >> >> /Contents 6 0 R >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 4 0 R >> >> /Contents 7 0 R >>',
  ];
  for (const page of [1, 2]) {
    const stream = `BT /F1 24 Tf 72 720 Td (Page ${page}) Tj ET`;
    objects.push(`<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`);
  }
  let pdf = '%PDF-1.4\n';
  const offsets = [0];
  objects.forEach((object, index) => {
    offsets.push(pdf.length);
    pdf += `${index + 1} 0 obj\n${object}\nendobj\n`;
  });
  const xref = pdf.length;
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  offsets.slice(1).forEach((offset) => { pdf += `${String(offset).padStart(10, '0')} 00000 n \n`; });
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`;
  return Buffer.from(pdf);
}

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
  await page.route('**/api/documents/doc-1/versions/*/pdf?*', async (route) => {
    const body = testPdf();
    const range = route.request().headers().range;
    if (range) {
      const [, startText, endText] = range.match(/bytes=(\d+)-(\d+)?/) || [];
      const start = Number(startText || 0);
      const end = Math.min(Number(endText || body.length - 1), body.length - 1);
      await route.fulfill({ status: 206, contentType: 'application/pdf', headers: {
        'Cache-Control': 'private, no-store, max-age=0', 'Accept-Ranges': 'bytes',
        'Content-Range': `bytes ${start}-${end}/${body.length}`, 'Content-Length': String(end - start + 1),
      }, body: body.subarray(start, end + 1) });
      return;
    }
    await route.fulfill({ status: 200, contentType: 'application/pdf', headers: {
      'Cache-Control': 'private, no-store, max-age=0', 'Accept-Ranges': 'bytes', 'Content-Length': String(body.length),
    }, body });
  });
  await page.goto('/');
  await page.getByRole('button', { name: 'Deschide', exact: true }).click();
  await expect(page.getByTestId('document-viewer')).toBeVisible();
}

test('staff can switch versions in the viewer and return to the current version', async ({ page }, testInfo) => {
  await openArchive(page, 'arhivar');
  await expect(page.getByRole('heading', { name: 'romania_contract_scan.pdf' })).toBeVisible();
  const pagesTab = page.getByRole('tab', { name: /Pagini/ });
  const versionsTab = page.getByRole('tab', { name: 'Versiuni' });
  await expect(pagesTab).toHaveAttribute('aria-selected', 'true');
  await expect(versionsTab).toHaveAttribute('aria-selected', 'false');
  await expect(page.locator('.pdf-document-page canvas').first()).toBeVisible();
  await expect(page.locator('.pdf-page-thumbnail canvas')).toHaveCount(2);
  await expect(page.getByRole('button', { name: 'Caută în document' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Partajare link' })).toBeDisabled();
  await expect(page.getByRole('button', { name: 'Original' })).toHaveAttribute('aria-pressed', 'true');
  await pagesTab.click();
  await expect(pagesTab).toHaveAttribute('aria-selected', 'true');
  await versionsTab.click();
  await expect(versionsTab).toHaveAttribute('aria-selected', 'true');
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
  await expect(page.getByRole('button', { name: 'Partajare link' })).toHaveCount(0);
  await expect(page.locator('.pdf-page-thumbnail canvas')).toHaveCount(2);
});
