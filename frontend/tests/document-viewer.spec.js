import { expect, test } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { testMultiPagePdf, testPdf } from './pdf-fixture.js';

const currentVersion = { id: 'version-3', version_number: 3, created_at: '2026-11-28T10:00:00Z', current: true };
const versions = [currentVersion,
  { id: 'version-2', version_number: 2, created_at: '2026-11-27T10:00:00Z', current: false },
  { id: 'version-1', version_number: 1, created_at: '2026-11-25T10:00:00Z', current: false },
];

async function openArchive(page, role, pdfFactory = testPdf) {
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
    act_number: role === 'cititor' ? null : '184',
    version_id: currentVersion.id, version_number: 3, created_at: currentVersion.created_at,
  } } }));
  await page.route('**/api/documents/doc-1/versions?*', (route) => route.fulfill({ json: { data: versions } }));
  await page.context().route('**/api/documents/doc-1/versions/*/pdf?*', async (route) => {
    const body = pdfFactory();
    const disposition = new URL(route.request().url()).searchParams.get('disposition');
    const deliveryHeaders = {
      'Cache-Control': 'private, no-store, max-age=0', 'Accept-Ranges': 'bytes',
      'Content-Disposition': `${disposition}; filename="document.pdf"`,
    };
    const range = route.request().headers().range;
    if (range) {
      const [, startText, endText] = range.match(/bytes=(\d+)-(\d+)?/) || [];
      const start = Number(startText || 0);
      const end = Math.min(Number(endText || body.length - 1), body.length - 1);
      await route.fulfill({ status: 206, contentType: 'application/pdf', headers: {
        ...deliveryHeaders,
        'Content-Range': `bytes ${start}-${end}/${body.length}`, 'Content-Length': String(end - start + 1),
      }, body: body.subarray(start, end + 1) });
      return;
    }
    await route.fulfill({ status: 200, contentType: 'application/pdf', headers: { ...deliveryHeaders, 'Content-Length': String(body.length) }, body });
  });
  await page.goto('/');
  await page.getByRole('button', { name: 'Deschide', exact: true }).click();
  await expect(page.getByTestId('document-viewer')).toBeVisible();
}

test('lazy page rendering preserves the dimensions reserved for every page', async ({ page }) => {
  await openArchive(page, 'arhivar', testMultiPagePdf);
  const sequence = page.locator('.document-viewer-canvas .pdf-document-pages');
  const pages = page.locator('.document-viewer-canvas .pdf-document-page');
  const toolbar = page.getByRole('navigation', { name: 'Controale vizualizator document' });
  await expect(toolbar).toContainText('Pagina 1 / 6', { timeout: 15000 });
  await expect(pages).toHaveCount(6, { timeout: 15000 });
  await expect(page.locator('.pdf-document-page canvas').first()).toBeVisible({ timeout: 15000 });
  const renderedHeights = Array(6);
  const pageRatio = async (pageNumber) => page.locator(`.document-viewer-canvas article[data-page="${pageNumber}"] .pdf-page-canvas`).evaluate((node) => {
    const { width, height } = node.getBoundingClientRect();
    return width / height;
  });
  renderedHeights[0] = await pages.nth(0).evaluate((node) => node.getBoundingClientRect().height);
  expect(await pageRatio(1)).toBeCloseTo(612 / 792, 2);

  for (let pageNumber = 2; pageNumber <= 6; pageNumber += 1) {
    await sequence.evaluate((element, number) => {
      const target = element.querySelector(`[data-page="${number}"]`);
      const targetTop = target.getBoundingClientRect().top - element.getBoundingClientRect().top + element.scrollTop;
      element.scrollTop = targetTop - (element.clientHeight - target.offsetHeight) / 2;
    }, pageNumber);
    await expect(page.locator(`.document-viewer-canvas .pdf-document-page[data-page="${pageNumber}"] canvas`)).toBeVisible({ timeout: 15000 });
    renderedHeights[pageNumber - 1] = await pages.nth(pageNumber - 1).evaluate((node) => node.getBoundingClientRect().height);
    expect(await pageRatio(pageNumber)).toBeCloseTo(pageNumber % 2 === 1 ? 612 / 792 : 792 / 612, 2);
  }
  const settledHeights = await pages.evaluateAll((nodes) => nodes.map((node) => node.getBoundingClientRect().height));
  expect(settledHeights).toEqual(renderedHeights);
});

test('mobile page thumbnails scroll vertically without horizontal scrolling', async ({ page }, testInfo) => {
  test.skip(!testInfo.project.name.startsWith('mobile-'), 'mobile thumbnail layout');
  await page.setViewportSize({ width: 390, height: 844 });
  await openArchive(page, 'arhivar', testMultiPagePdf);

  const thumbnails = page.locator('.pdf-page-thumbnails');
  await expect(page.getByRole('button', { name: 'Pagina 6', exact: true })).toBeVisible();
  for (const width of [320, 375, 390]) {
    await page.setViewportSize({ width, height: 844 });
    await expect(thumbnails).toHaveCSS('flex-direction', 'column');
    await expect(thumbnails).toHaveCSS('overflow-x', 'hidden');
    const sizes = await thumbnails.evaluate((element) => ({
      clientHeight: element.clientHeight,
      scrollHeight: element.scrollHeight,
    }));
    expect(sizes.scrollHeight, `thumbnail content height at ${width}px`).toBeGreaterThan(sizes.clientHeight);
    await page.screenshot({ path: testInfo.outputPath(`DS-002.mobile-thumbnails.${width}.png`) });
    await thumbnails.evaluate((element) => { element.scrollTop = element.scrollHeight; });
    expect(await thumbnails.evaluate((element) => element.scrollTop), `thumbnail scroll position at ${width}px`).toBeGreaterThan(0);
  }
});

test('a last-page metadata failure does not block earlier pages from opening', async ({ page }) => {
  await openArchive(page, 'arhivar', () => testMultiPagePdf(6, { missingLastPage: true }));
  const toolbar = page.getByRole('navigation', { name: 'Controale vizualizator document' });
  await expect(toolbar).toContainText('Pagina 1 / 6', { timeout: 15000 });
  await expect(page.locator('.document-viewer-canvas article[data-page="1"] canvas')).toBeVisible({ timeout: 15000 });
  for (let pageNumber = 2; pageNumber <= 6; pageNumber += 1) {
    await page.getByRole('button', { name: 'Pagina următoare', exact: true }).click({ force: true });
    await expect(toolbar).toContainText(`Pagina ${pageNumber} / 6`);
  }
  await expect(toolbar).toContainText('Pagina 6 / 6');
  await expect(page.locator('.document-viewer-canvas article[data-page="6"] canvas')).toHaveCount(0);
  await expect(page.locator('.document-viewer-canvas article[data-page="6"] [role="alert"]')).toContainText('Pagina 6 nu a putut fi încărcată.');
  await expect(page.locator('.pdf-document-error')).toHaveCount(0);
});

test('manual scrolling synchronizes the page counter without repositioning the viewport', async ({ page }) => {
  await openArchive(page, 'arhivar', testMultiPagePdf);
  const sequence = page.locator('.document-viewer-canvas .pdf-document-pages');
  const toolbar = page.getByRole('navigation', { name: 'Controale vizualizator document' });
  await expect(toolbar).toContainText('Pagina 1 / 6', { timeout: 15000 });
  await expect(page.locator('.document-viewer-canvas .pdf-document-page canvas').first()).toBeVisible({ timeout: 15000 });
  for (let pageNumber = 2; pageNumber <= 6; pageNumber += 1) {
    await sequence.evaluate((element, number) => {
      const target = element.querySelector(`[data-page="${number}"]`);
      const targetTop = target.getBoundingClientRect().top - element.getBoundingClientRect().top + element.scrollTop;
      element.scrollTop = targetTop - (element.clientHeight - target.offsetHeight) / 2;
    }, pageNumber);
    await expect(page.locator(`.document-viewer-canvas .pdf-document-page[data-page="${pageNumber}"] canvas`)).toBeVisible({ timeout: 15000 });
  }
  const before = await sequence.evaluate((element) => {
    const target = element.querySelector('[data-page="3"]');
    const targetTop = target.getBoundingClientRect().top - element.getBoundingClientRect().top + element.scrollTop;
    element.scrollTop = targetTop - (element.clientHeight - target.offsetHeight) / 2;
    const top = target.getBoundingClientRect().top;
    element.dispatchEvent(new Event('scroll'));
    return top;
  });
  await expect(toolbar).toContainText('Pagina 3 / 6');
  const after = await sequence.locator('article[data-page="3"]').evaluate((element) => element.getBoundingClientRect().top);
  expect(Math.abs(after - before)).toBeLessThan(2);

  await page.getByRole('button', { name: 'Mărire zoom' }).click({ force: true });
  await expect(toolbar).toContainText('Pagina 3 / 6');
  await page.getByRole('button', { name: 'Pagina 5', exact: true }).click({ force: true });
  await expect(toolbar).toContainText('Pagina 5 / 6');
  await expect(page.getByRole('button', { name: 'Pagina 5', exact: true })).toHaveAttribute('aria-current', 'page');

  await page.getByRole('tab', { name: 'Versiuni' }).click({ force: true });
  await page.getByRole('button', { name: /Versiunea 2/ }).click({ force: true });
  await expect(page.getByRole('navigation', { name: 'Controale vizualizator document' })).toContainText('Pagina 1 / 6');
  await expect(sequence).toHaveJSProperty('scrollTop', 0);
  await page.getByRole('button', { name: 'Anonimizat' }).click({ force: true });
  await expect(page.getByRole('navigation', { name: 'Controale vizualizator document' })).toContainText('Pagina 1 / 6');
});

function contrastRatio(foreground, background) {
  const luminance = (color) => {
    const channels = color.match(/\d+/g).slice(0, 3).map((channel) => Number(channel) / 255)
      .map((channel) => channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2);
    return channels[0] * 0.2126 + channels[1] * 0.7152 + channels[2] * 0.0722;
  };
  const values = [luminance(foreground), luminance(background)].sort((left, right) => right - left);
  return (values[0] + 0.05) / (values[1] + 0.05);
}

test('Original and Anonimizat stay readable in selected, unselected, hover and focus states', async ({ page }) => {
  await openArchive(page, 'arhivar');
  const original = page.getByRole('button', { name: 'Original' });
  const redacted = page.getByRole('button', { name: 'Anonimizat' });
  for (const [selected, unselected] of [[original, redacted], [redacted, original]]) {
    await selected.click();
    const selectedColors = await selected.evaluate((element) => ({
      background: getComputedStyle(element).backgroundColor,
      foreground: getComputedStyle(element).color,
    }));
    expect(selectedColors.background).toBe('rgb(7, 45, 92)');
    expect(selectedColors.foreground).toBe('rgb(255, 255, 255)');
    expect(contrastRatio(selectedColors.foreground, selectedColors.background)).toBeGreaterThanOrEqual(4.5);
    await selected.hover();
    await expect.poll(() => selected.evaluate((element) => getComputedStyle(element).color)).toBe('rgb(255, 255, 255)');
    await selected.evaluate((element) => element.focus({ focusVisible: true }));
    await expect.poll(() => selected.evaluate((element) => getComputedStyle(element).outlineStyle)).toBe('solid');

    const neutralColors = await unselected.evaluate((element) => ({
      background: getComputedStyle(element).backgroundColor,
      foreground: getComputedStyle(element).color,
      surface: getComputedStyle(element.parentElement).backgroundColor,
    }));
    expect(neutralColors.background).toBe('rgba(0, 0, 0, 0)');
    expect(contrastRatio(neutralColors.foreground, neutralColors.surface)).toBeGreaterThanOrEqual(4.5);
    await unselected.hover();
    const hoverColors = await unselected.evaluate((element) => ({
      foreground: getComputedStyle(element).color,
      background: getComputedStyle(element).backgroundColor,
    }));
    expect(contrastRatio(hoverColors.foreground, hoverColors.background)).toBeGreaterThanOrEqual(4.5);
  }
});

test('staff can switch versions in the viewer and return to the current version', async ({ page }, testInfo) => {
  await openArchive(page, 'arhivar');
  await expect(page.getByRole('heading', { name: 'Act nr. 184' })).toBeVisible();
  const pagesTab = page.getByRole('tab', { name: /Pagini/ });
  const versionsTab = page.getByRole('tab', { name: 'Versiuni' });
  await expect(pagesTab).toHaveAttribute('aria-selected', 'true');
  await expect(versionsTab).toHaveAttribute('aria-selected', 'false');
  await expect(page.locator('.pdf-document-page canvas').first()).toBeVisible({ timeout: 15000 });
  await expect(page.locator('.pdf-page-thumbnail canvas')).toHaveCount(2);
  await expect(page.getByRole('button', { name: 'Caută în document' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Partajare link' })).toBeEnabled();
  await expect(page.getByRole('button', { name: 'Original' })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByRole('navigation', { name: 'Controale vizualizator document' })).toBeVisible();
  const screenshotDir = process.env.DS_SCREENSHOT_DIR;
  const screenshotPath = screenshotDir
    ? (mkdirSync(screenshotDir, { recursive: true }), join(screenshotDir, `DS-002.viewer.${testInfo.project.name}.png`))
    : testInfo.outputPath(`DS-002.viewer.${testInfo.project.name}.png`);
  await page.evaluate(() => {
    window.scrollTo(0, 0);
    document.querySelectorAll('*').forEach((element) => { element.scrollTop = 0; element.scrollLeft = 0; });
  });
  await page.screenshot({ path: screenshotPath, fullPage: true, scale: 'css' });
  await pagesTab.click();
  await expect(pagesTab).toHaveAttribute('aria-selected', 'true');
  await versionsTab.click();
  await expect(versionsTab).toHaveAttribute('aria-selected', 'true');
  const olderVersion = page.getByRole('button', { name: /Versiunea 2/ });
  await expect(olderVersion).toBeVisible();
  await olderVersion.click();
  await expect(olderVersion).toHaveAttribute('aria-current', 'true');
  await page.screenshot({ path: screenshotPath.replace('.png', '.versions.png'), fullPage: true, scale: 'css' });
  await expect(page.getByRole('button', { name: /Revino la versiunea actuală/ })).toBeVisible();
  await page.getByRole('button', { name: /Revino la versiunea actuală/ }).click();
  await expect(page.getByRole('button', { name: /Versiunea 3/ })).toHaveAttribute('aria-current', 'true');
});

test('Cititor sees only the current redacted PDF and has no version-history tab', async ({ page }) => {
  await openArchive(page, 'cititor');
  await expect(page.getByRole('heading', { name: 'Contract', exact: true })).toBeVisible();
  await expect(page.getByRole('tab', { name: 'Pagini' })).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByRole('tab', { name: 'Versiuni' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Original' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Anonimizat' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Partajare link' })).toHaveCount(0);
  await expect(page.locator('.pdf-page-thumbnail canvas')).toHaveCount(2);
});

test('page navigation and zoom reuse one viewing operation; changing versions starts another', async ({ page }) => {
  const requests = [];
  page.on('request', (request) => {
    if (request.url().includes('/api/documents/doc-1/versions/') && request.url().includes('/pdf?')) requests.push(new URL(request.url()));
  });
  await openArchive(page, 'arhivar');
  await expect(page.locator('.pdf-document-page canvas').first()).toBeVisible({ timeout: 15000 });
  await expect.poll(() => requests.length).toBeGreaterThan(0);
  const firstOperation = requests[0].searchParams.get('operation_id');
  await page.getByRole('button', { name: 'Pagina 2' }).click();
  await page.getByRole('button', { name: 'Mărire zoom' }).click();
  expect(new Set(requests.map((request) => request.searchParams.get('operation_id')))).toEqual(new Set([firstOperation]));
  await page.getByRole('tab', { name: 'Versiuni' }).click();
  await page.getByRole('button', { name: /Versiunea 2/ }).click();
  await expect.poll(() => requests.some((request) => request.searchParams.get('operation_id') !== firstOperation)).toBe(true);
});

test('download icon requests the existing audited attachment endpoint', async ({ page }) => {
  await openArchive(page, 'admin');
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Descarcă PDF' }).click(),
  ]);
  const requestUrl = new URL(download.url());
  expect(requestUrl.pathname).toBe(`/api/documents/doc-1/versions/${currentVersion.id}/pdf`);
  expect(requestUrl.searchParams.get('disposition')).toBe('attachment');
  expect(requestUrl.searchParams.get('operation_id')).toMatch(/^[0-9a-f-]{36}$/i);
});
