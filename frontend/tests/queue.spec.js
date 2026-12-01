import { test, expect } from '@playwright/test';
import { mockEmptyArchiveBrowse, navigateTo } from './test-helpers.js';

const longName = 'Dosar_sintetic_documente_justificative_documente_justificative_exemplu.pdf';
const reviewDraft = { id: 'review-1', name: longName, status: 'review_ready', source_format: 'pdf' };
const quarantineDraft = { id: 'quarantine-1', name: 'Scanare_deteriorată.pdf', status: 'quarantined', source_format: 'pdf' };

async function openQueue(page, response = { review: [reviewDraft], quarantine: [quarantineDraft] }) {
  const queueState = structuredClone(response);
  await mockEmptyArchiveBrowse(page);
  await page.route('**/api/user', (route) => route.fulfill({
    status: 200,
    contentType: 'application/json',
    body: JSON.stringify({ id: 1, username: 'arhivar', role: 'arhivar' }),
  }));
  await page.route('**/api/drafts/queue', (route) => route.fulfill({
    status: 200,
    contentType: 'application/json',
    body: JSON.stringify(queueState),
  }));
  await page.route('**/sanctum/csrf-cookie', (route) => route.fulfill({ status: 204 }));
  await page.goto('/');
  await navigateTo(page, 'Documente în lucru', 'last');
  await expect(page.getByRole('heading', { name: 'Documente în lucru' })).toBeVisible();
  return queueState;
}

test('shows counted review and quarantine tabs and hands off to DS-011 Editor', async ({ page, colorScheme }, testInfo) => {
  await openQueue(page);
  await page.route('**/api/drafts/review-1/editor', (route) => route.fulfill({
    status: 200, contentType: 'application/json', body: JSON.stringify({ id: 'review-1', status: 'review_ready', ocr_revision: 1, detection_status: 'ready', detection_revision: 1, pages: [], candidates: [] }),
  }));
  await page.route('**/api/drafts/review-1/metadata', (route) => route.fulfill({ json: {
    id: 'review-1', suggestions: {}, metadata: {}, metadata_confirmed: false, metadata_revision: 1, ocr_revision: 1,
    classification: null, selected_dossier: null, retention: null, classification_options: [],
  } }));
  await page.route('**/api/physical-dossiers**', (route) => route.fulfill({ json: { dossiers: [] } }));
  await page.route('**/api/drafts/review-1/preview', (route) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ pages: [] }) }));
  await expect(page.getByRole('tab', { name: 'Gata de revizuit (1)' })).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByText(longName)).toBeVisible();
  const isDesktop = testInfo.project.name.startsWith('desktop');
  const viewport = isDesktop ? '1600x900' : '320x740';
  await page.setViewportSize(isDesktop ? { width: 1600, height: 900 } : { width: 320, height: 740 });
  await page.screenshot({ path: `test-results/DS-004.${viewport}.${colorScheme}.png`, fullPage: true });
  await page.getByRole('tab', { name: /Fișiere respinse/ }).click();
  await page.screenshot({ path: `test-results/DS-004.carantina.${viewport}.${colorScheme}.png`, fullPage: true });
  await page.getByRole('tab', { name: /Gata de revizuit/ }).click();
  await page.getByRole('button', { name: 'Verifică' }).click();
  await expect(page.getByRole('heading', { name: longName })).toBeVisible();
});

test('retry reports success, permanent failure requires confirmation, and stale items leave the list', async ({ page }) => {
  const retryQueue = await openQueue(page);
  await page.getByRole('tab', { name: /Fișiere respinse/ }).click();
  await expect(page.getByText('4 încercări de OCR eșuate')).toBeVisible();
  let retryAttempts = 0;
  await page.route('**/api/drafts/quarantine-1/retry', (route) => {
    retryAttempts += 1;
    if (retryAttempts === 1) return route.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ eroare: 'Nu am putut trimite documentul la procesare. Încearcă din nou.' }) });
    retryQueue.quarantine = [];
    return route.fulfill({
      status: 200, contentType: 'application/json', body: JSON.stringify({ status: 'queued' }),
    });
  });
  await page.getByRole('button', { name: 'Reîncearcă procesarea' }).click();
  await expect(page.getByRole('alert')).toHaveText('Nu am putut trimite documentul la procesare. Încearcă din nou.');
  await page.getByRole('button', { name: 'Reîncearcă procesarea' }).click();
  await expect(page.getByRole('status')).toContainText('Documentul a fost trimis din nou la procesare.');

  const permanentQueue = await openQueue(page);
  await page.getByRole('tab', { name: /Fișiere respinse/ }).click();
  await page.route('**/api/drafts/quarantine-1/permanent-failure', (route) => {
    permanentQueue.quarantine = [];
    return route.fulfill({
      status: 200, contentType: 'application/json', body: JSON.stringify({ status: 'failed_permanently' }),
    });
  });
  await page.getByRole('button', { name: 'Marchează ca eșuat definitiv' }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await page.getByRole('button', { name: 'Marchează ca eșuat definitiv' }).click();
  await dialog.getByRole('button', { name: 'Confirmă schimbarea stării' }).click();
  await expect(page.getByRole('status')).toContainText('Eșuat definitiv');
  await expect(page.getByText('Scanare_deteriorată.pdf')).toHaveCount(0);
});

test('review-ready deletion confirms, reports pending cleanup, and retries idempotently', async ({ page }) => {
  const deletionQueue = await openQueue(page, { review: [reviewDraft], quarantine: [] });
  let attempts = 0;
  await page.route('**/api/drafts/review-1', (route) => {
    expect(route.request().method()).toBe('DELETE');
    attempts += 1;
    if (attempts === 1) deletionQueue.review = [];
    return route.fulfill(attempts === 1
      ? { status: 503, contentType: 'application/json', body: JSON.stringify({ cod: 'draft_deletion_pending', status: 'deleting' }) }
      : { status: 204, body: '' });
  });
  await expect(page.getByRole('button', { name: 'Verifică' })).toBeVisible();
  await page.getByRole('button', { name: 'Șterge documentul' }).first().click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByRole('heading', { name: 'Ștergi documentul?' })).toBeVisible();
  await dialog.getByRole('button', { name: 'Șterge documentul' }).click();
  await expect(dialog.getByRole('alert')).toContainText('Curățarea fișierelor va fi reluată automat');
  await expect(page.getByRole('button', { name: 'Verifică' })).toHaveCount(0);
  await dialog.getByRole('button', { name: 'Șterge documentul' }).click();
  await expect(dialog).toBeHidden();
  expect(attempts).toBe(2);
});

test('polls active OCR on the five-second schedule across tabs and stops when the queue clears', async ({ page }) => {
  await page.clock.install();
  let loads = 0;
  let clearNextResponse = false;
  await mockEmptyArchiveBrowse(page);
  await page.route('**/api/user', (route) => route.fulfill({ json: { id: 1, username: 'admin', role: 'admin' } }));
  await page.route('**/api/drafts/queue', (route) => {
    loads += 1;
    const shouldClear = clearNextResponse;
    clearNextResponse = false;
    return route.fulfill({ json: shouldClear
      ? { processing: [], review: [{ ...reviewDraft }], quarantine: [] }
      : { processing: [{ id: 'queued-1', name: 'Queued.pdf', status: 'processing' }], review: [], quarantine: [] } });
  });
  await page.goto('/');
  await navigateTo(page, 'Documente în lucru', 'last');
  await expect(page.getByRole('tab', { name: /Fișiere respinse/ })).toBeVisible();
  await expect.poll(() => loads).toBe(1);
  await page.getByRole('tab', { name: /Fișiere respinse/ }).click();
  const baseline = loads;
  clearNextResponse = true;
  await page.clock.runFor(5000);
  await expect.poll(() => loads).toBeGreaterThan(baseline);
  await expect(page.getByRole('tab', { name: 'Gata de revizuit (1)' })).toBeVisible();
  const completedLoads = loads;
  await page.clock.runFor(10_000);
  expect(loads).toBe(completedLoads);
});

test('refreshes on focus without overlapping an active poll request', async ({ page }) => {
  await page.clock.install();
  let loads = 0;
  await mockEmptyArchiveBrowse(page);
  await page.route('**/api/user', (route) => route.fulfill({ json: { id: 1, username: 'admin', role: 'admin' } }));
  await page.route('**/api/drafts/queue', (route) => {
    loads += 1;
    return route.fulfill({ json: { processing: [], review: [], quarantine: [] } });
  });
  await page.goto('/');
  await navigateTo(page, 'Documente în lucru', 'last');
  await expect.poll(() => loads).toBe(1);
  await page.evaluate(() => window.dispatchEvent(new Event('focus')));
  await expect.poll(() => loads).toBe(2);
});

test('does not overlap a queue request when focus returns while the screen is loading', async ({ page }) => {
  let releaseFirst;
  let requests = 0;
  let concurrent = 0;
  let maximumConcurrent = 0;
  await mockEmptyArchiveBrowse(page);
  await page.route('**/api/user', (route) => route.fulfill({ json: { id: 1, username: 'admin', role: 'admin' } }));
  await page.route('**/api/drafts/queue', async (route) => {
    requests += 1;
    concurrent += 1;
    maximumConcurrent = Math.max(maximumConcurrent, concurrent);
    if (requests === 1) await new Promise((resolve) => { releaseFirst = resolve; });
    await route.fulfill({ json: { processing: [], review: [], quarantine: [] } });
    concurrent -= 1;
  });
  await page.goto('/');
  await navigateTo(page, 'Documente în lucru', 'last');
  await expect.poll(() => requests).toBe(1);
  await page.evaluate(() => window.dispatchEvent(new Event('focus')));
  await expect.poll(() => requests).toBe(1);
  releaseFirst();
  await expect(page.getByText('Nu sunt documente pentru revizuire.')).toBeVisible();
  expect(maximumConcurrent).toBe(1);
});

test('pauses OCR polling while hidden and refreshes immediately when visible again', async ({ page }) => {
  await page.clock.install();
  let loads = 0;
  await mockEmptyArchiveBrowse(page);
  await page.route('**/api/user', (route) => route.fulfill({ json: { id: 1, username: 'admin', role: 'admin' } }));
  await page.route('**/api/drafts/queue', (route) => {
    loads += 1;
    return route.fulfill({ json: { processing: [{ id: 'queued-1', name: 'Queued.pdf', status: 'processing' }], review: [], quarantine: [] } });
  });
  await page.goto('/');
  await navigateTo(page, 'Documente în lucru', 'last');
  await expect(page.getByRole('tab', { name: /Gata de revizuit/ })).toBeVisible();
  await expect.poll(() => loads).toBe(1);
  const baseline = loads;
  await page.evaluate(() => {
    window.__testVisibility = 'hidden';
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => window.__testVisibility });
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await page.clock.runFor(10_000);
  expect(loads).toBe(baseline);
  await page.evaluate(() => {
    window.__testVisibility = 'visible';
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await expect.poll(() => loads).toBe(baseline + 1);
  await page.clock.runFor(5000);
  await expect.poll(() => loads).toBe(baseline + 2);
});

test('recovers from a queue loading error', async ({ page }) => {
  let loads = 0;
  await mockEmptyArchiveBrowse(page);
  await page.route('**/api/user', (route) => route.fulfill({
    status: 200, contentType: 'application/json', body: JSON.stringify({ id: 1, username: 'admin', role: 'admin' }),
  }));
  await page.route('**/api/drafts/queue', (route) => {
    loads += 1;
    return route.fulfill(loads === 1
      ? { status: 500, contentType: 'application/json', body: JSON.stringify({ eroare: 'Nu am putut încărca documentele.' }) }
      : { status: 200, contentType: 'application/json', body: JSON.stringify({ review: [], quarantine: [] }) });
  });
  await page.goto('/');
  await navigateTo(page, 'Documente în lucru', 'last');
  await expect(page.getByRole('alert')).toHaveText('Nu am putut încărca documentele.');
  await page.getByRole('button', { name: 'Încearcă din nou' }).click();
  await expect(page.getByText('Nu sunt documente pentru revizuire.')).toBeVisible();
});

test('supports keyboard tab selection, empty state, and narrow screens', async ({ page }) => {
  await openQueue(page, { review: [], quarantine: [] });
  await expect(page.getByText('Nu sunt documente pentru revizuire.')).toBeVisible();
  const reviewTab = page.getByRole('tab', { name: /Gata de revizuit/ });
  await reviewTab.focus();
  await page.keyboard.press('ArrowRight');
  await expect(page.getByRole('tab', { name: /Fișiere respinse/ })).toBeFocused();
  await page.setViewportSize({ width: 320, height: 720 });
  await expect(page.locator('body')).toHaveJSProperty('scrollWidth', 320);
});
