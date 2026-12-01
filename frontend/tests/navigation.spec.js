import { test, expect } from '@playwright/test';
import { mockEmptyArchiveBrowse, openMobileNavigation } from './test-helpers.js';

const draftId = 'navigation-draft';
const editorState = {
  id: draftId, status: 'review_ready', ocr_revision: 1, detection_status: 'ready', detection_revision: 1,
  pages: [{ page: 1, width: 100, height: 200, source_text: 'Text inițial', corrected_text: 'Text inițial', words: [] }],
  manual_marks: [], candidates: [],
};

function deferred() {
  let resolve;
  const promise = new Promise((done) => { resolve = done; });
  return { promise, resolve };
}

async function mockApplication(page, role = 'arhivar', session = { authenticated: true }) {
  await mockEmptyArchiveBrowse(page);
  await page.route('**/api/user', (route) => session.authenticated
    ? route.fulfill({ json: { id: 1, username: role, role } })
    : route.fulfill({ status: 401, json: { eroare: 'Autentificarea este necesară.' } }));
  await page.route('**/api/logout', (route) => { session.authenticated = false; return route.fulfill({ status: 204 }); });
  await page.route('**/api/drafts/recent', (route) => route.fulfill({ json: { drafts: [] } }));
  await page.route('**/api/drafts/queue', (route) => route.fulfill({ json: { review: [], quarantine: [] } }));
  await page.route(`**/api/drafts/${draftId}/editor`, (route) => route.fulfill({ json: structuredClone(editorState) }));
  await page.route(`**/api/drafts/${draftId}/metadata`, (route) => route.fulfill({ json: {
    id: draftId, suggestions: {}, metadata: {}, metadata_confirmed: false, metadata_revision: 1, ocr_revision: 1,
    classification: null, selected_dossier: null, retention: null, classification_options: [],
  } }));
  await page.route('**/api/physical-dossiers**', (route) => route.fulfill({ json: { dossiers: [] } }));
  await page.route(`**/api/drafts/${draftId}/editor/pages/*/image`, (route) => route.fulfill({ contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="100" height="200"><rect width="100" height="200" fill="white"/></svg>' }));
  await page.route(`**/api/drafts/${draftId}/ocr`, (route) => route.fulfill({ json: { pages: [{ page: 1, width: 100, height: 200, text: 'Text inițial', words: [] }] } }));
  await page.route(`**/api/drafts/${draftId}/preview`, (route) => route.fulfill({ json: { pages: [] } }));
  await page.route('**/sanctum/csrf-cookie', (route) => route.fulfill({ status: 204 }));
}

async function openNavItem(page, name) {
  await openMobileNavigation(page);
  await page.getByRole('navigation', { name: 'Navigare principală' }).getByRole('button', { name }).click();
}

test('browser Back and Forward follow in-app Screen navigation', async ({ page }) => {
  await mockApplication(page);
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Arhiva este goală' })).toBeVisible();

  await openNavItem(page, 'Încărcare documente');
  await expect(page).toHaveURL(/\/upload$/);
  await openNavItem(page, 'Documente în lucru');
  await expect(page).toHaveURL(/\/queue$/);

  await page.goBack();
  await expect(page).toHaveURL(/\/upload$/);
  await expect(page.getByRole('heading', { name: 'Încărcare documente' })).toBeVisible();
  await page.goBack();
  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByRole('heading', { name: 'Arhiva este goală' })).toBeVisible();
  await page.goForward();
  await expect(page).toHaveURL(/\/upload$/);
});

test('direct URLs load each implemented Screen and survive refresh', async ({ page }) => {
  await mockApplication(page);
  const routes = [
    ['/', 'Arhiva este goală'],
    ['/upload', 'Încărcare documente'],
    ['/queue', 'Documente în lucru'],
    [`/review/${draftId}`, 'Rezultate OCR'],
    [`/editor/${draftId}`, 'Ciornă privată'],
  ];

  for (const [path, heading] of routes) {
    await page.goto(path);
    await expect(page.getByRole('heading', { name: heading })).toBeVisible();
    await page.reload();
    await expect(page).toHaveURL(new RegExp(`${path.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`));
    await expect(page.getByRole('heading', { name: heading })).toBeVisible();
  }
});

test('refreshing a protected Screen does not show the login form while checking the session', async ({ page }, testInfo) => {
  await mockApplication(page);
  await page.unroute('**/api/user');

  const sessionCheck = deferred();
  const sessionStarted = deferred();
  let calls = 0;
  await page.route('**/api/user', async (route) => {
    calls += 1;
    if (calls > 1) {
      sessionStarted.resolve();
      await sessionCheck.promise;
    }
    await route.fulfill({ json: { id: 1, username: 'arhivar', role: 'arhivar' } });
  });

  await page.goto(`/editor/${draftId}`);
  await expect(page.getByRole('heading', { name: 'Ciornă privată' })).toBeVisible();
  await page.reload();
  await sessionStarted.promise;
  await expect(page).toHaveURL(new RegExp(`/editor/${draftId}$`));
  await expect(page.getByLabel('Nume de utilizator')).toHaveCount(0);
  await expect(page.locator('.login-form')).toHaveCount(0);
  await expect(page.getByRole('status').filter({ hasText: 'Se verifică sesiunea' })).toBeVisible();
  const theme = testInfo.project.name.endsWith('dark') ? 'dark' : 'light';
  if (testInfo.project.name.startsWith('desktop')) {
    await page.setViewportSize({ width: 1600, height: 900 });
    await page.screenshot({ path: `screens/DS-010.session-check.1600x900.${theme}.png`, fullPage: true, scale: 'css' });
  } else {
    await page.setViewportSize({ width: 320, height: 740 });
    await page.screenshot({ path: `screens/DS-010.session-check.320x740.${theme}.png`, fullPage: true, scale: 'css' });
  }

  sessionCheck.resolve();
  await expect(page.getByRole('heading', { name: 'Ciornă privată' })).toBeVisible();
});

test('successful login replaces the login history entry and Back returns to the authenticated Screen', async ({ page }) => {
  const session = { authenticated: false };
  await mockApplication(page, 'arhivar', session);
  await page.route('**/api/login', (route) => {
    session.authenticated = true;
    return route.fulfill({ json: { user: { id: 1, username: 'arhivar', role: 'arhivar' } } });
  });

  await page.goto('/login');
  await expect(page.getByRole('heading', { name: 'Autentificare' })).toBeVisible();
  const historyLengthBeforeLogin = await page.evaluate(() => window.history.length);
  await page.getByLabel('Nume de utilizator').fill('arhivar');
  await page.getByLabel('Parolă').fill('parolă-test');
  await page.getByRole('button', { name: 'Autentificare' }).click();
  await expect(page.getByRole('heading', { name: 'Arhiva este goală' })).toBeVisible();
  await expect.poll(() => page.evaluate(() => window.history.length)).toBe(historyLengthBeforeLogin);

  await page.getByRole('button', { name: 'Încarcă documente' }).first().click();
  await expect(page).toHaveURL(/\/upload$/);
  await page.goBack();
  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByRole('heading', { name: 'Arhiva este goală' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Autentificare' })).toHaveCount(0);
});

test('returning from Editor requests current Queue data again', async ({ page }) => {
  await mockApplication(page);
  let queueCalls = 0;
  await page.unroute('**/api/drafts/queue');
  await page.route('**/api/drafts/queue', (route) => {
    queueCalls += 1;
    return route.fulfill({ json: queueCalls === 1
      ? { review: [{ id: draftId, name: 'Contract_sintetic.pdf', status: 'review_ready' }], quarantine: [] }
      : { review: [], quarantine: [] } });
  });

  await page.goto('/');
  await openNavItem(page, 'Documente în lucru');
  await expect(page.getByText('Contract_sintetic.pdf')).toBeVisible();
  await page.getByRole('button', { name: 'Verifică' }).click();
  await expect(page.getByRole('heading', { name: 'Contract_sintetic.pdf' })).toBeVisible();
  await page.goBack();
  await expect(page.getByRole('heading', { name: 'Documente în lucru' })).toBeVisible();
  await expect(page.getByText('Nu sunt documente pentru revizuire.')).toBeVisible();
  expect(queueCalls).toBe(2);
});

test('unsaved Editor changes require confirmation before leaving', async ({ page }) => {
  await mockApplication(page);
  await page.goto(`/editor/${draftId}`);
  await expect(page.getByRole('heading', { name: 'Ciornă privată' })).toBeVisible();
  await openNavItem(page, 'Documente în lucru');
  await expect(page.getByRole('heading', { name: 'Documente în lucru' })).toBeVisible();
  await page.goBack();
  await expect(page.getByRole('heading', { name: 'Ciornă privată' })).toBeVisible();
  await page.getByRole('tab', { name: /Corectare OCR/ }).click();
  await expect(page.getByRole('tab', { name: /Text extras/ })).toBeVisible();
  await page.getByLabel('Corectare OCR · Pagina 1').fill('Text modificat nesalvat');

  const backDialogPromise = page.waitForEvent('dialog');
  await page.evaluate(() => window.history.back());
  const backDialog = await backDialogPromise;
  expect(['confirm', 'beforeunload']).toContain(backDialog.type());
  await backDialog.dismiss();
  await expect(page).toHaveURL(new RegExp(`/editor/${draftId}$`));

  const reloadDialogPromise = page.waitForEvent('dialog');
  await page.evaluate(() => window.setTimeout(() => window.location.reload(), 0));
  const reloadDialog = await reloadDialogPromise;
  expect(reloadDialog.type()).toBe('beforeunload');
  await reloadDialog.dismiss();
  await expect(page.getByLabel('Corectare OCR · Pagina 1')).toHaveValue('Text modificat nesalvat');

  const dialogPromise = page.waitForEvent('dialog');
  await page.getByRole('button', { name: 'Înapoi la cozi' }).click();
  const dialog = await dialogPromise;
  expect(dialog.type()).toBe('confirm');
  await dialog.dismiss();
  await expect(page).toHaveURL(new RegExp(`/editor/${draftId}$`));
  await expect(page.getByRole('heading', { name: 'Ciornă privată' })).toBeVisible();

  const leavePromise = page.waitForEvent('dialog');
  await page.getByRole('button', { name: 'Înapoi la cozi' }).click();
  await (await leavePromise).accept();
  await expect(page).toHaveURL(/\/queue$/);
  await expect(page.getByRole('heading', { name: 'Documente în lucru' })).toBeVisible();
});

test('protected direct URLs and browser history never render for a role without access', async ({ page }) => {
  await mockApplication(page, 'cititor');
  await page.goto('/upload');
  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByRole('heading', { name: 'Arhiva este goală' })).toBeVisible();
  await page.goto(`/editor/${draftId}`);
  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByRole('heading', { name: 'Ciornă privată' })).toHaveCount(0);
});

test('browser history cannot restore protected Screens after logout', async ({ page }) => {
  const session = { authenticated: true };
  await mockApplication(page, 'arhivar', session);
  await page.goto('/');
  await openNavItem(page, 'Încărcare documente');
  await expect(page.getByRole('heading', { name: 'Încărcare documente' })).toBeVisible();
  await page.getByRole('button', { name: 'Deconectare' }).click();
  await expect(page).toHaveURL(/\/login$/);
  await expect(page.getByRole('heading', { name: 'Autentificare' })).toBeVisible();

  await page.goBack();
  await expect(page).toHaveURL(/\/login$/);
  await expect(page.getByRole('application', { name: 'Arhivă digitală' })).toHaveCount(0);
  await expect(page.getByRole('heading', { name: 'Încărcare documente' })).toHaveCount(0);
  expect(session.authenticated).toBe(false);
});

test('an unauthenticated direct route redirects to login without rendering protected content', async ({ page }) => {
  await mockApplication(page, 'admin', { authenticated: false });
  await page.goto(`/editor/${draftId}`);
  await expect(page).toHaveURL(/\/login$/);
  await expect(page.getByRole('heading', { name: 'Autentificare' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Ciornă privată' })).toHaveCount(0);
});
