import { test, expect } from '@playwright/test';
import { pathToFileURL } from 'node:url';

const mock = pathToFileURL('/docs/design/mocks/DS-012.html').href;

test('shows the paged read-only rules to Admin and Arhivar', async ({ page }, info) => {
  const mobile = info.project.name.startsWith('mobile');
  await page.setViewportSize(mobile ? { width: 320, height: 740 } : { width: 1600, height: 900 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto(mock);
  const previewControls = page.locator('.preview-controls');
  if (mobile) await previewControls.locator('summary').click();
  const dark = info.project.name.endsWith('dark');
  if (dark) await page.getByRole('button', { name: 'Activează tema întunecată' }).click();

  await expect(page.getByRole('heading', { level: 1, name: 'Nomenclator arhivistic' })).toBeVisible();
  await expect(page.locator('tbody tr')).toHaveCount(10);
  await expect(page.locator('#result-count')).toHaveText('1–10 din 49 de rezultate');
  await expect(page.getByText('Doar consultare')).toBeVisible();
  await expect(page.getByRole('button', { name: /import|șterge|editează|revizie/i })).toHaveCount(0);

  const adminContent = await page.locator('#content-region').innerText();
  await page.getByLabel('Rol demonstrat').selectOption('arhivar');
  await expect(page.locator('#account-label')).toHaveText('elena · arhivar');
  expect(await page.locator('#content-region').innerText()).toBe(adminContent);
  await page.getByLabel('Rol demonstrat').selectOption('admin');
  if (mobile) await previewControls.locator('summary').click();

  const search = page.getByRole('searchbox', { name: 'Caută în nomenclator' });
  await search.focus();
  await expect(search).toHaveCSS('outline-style', 'solid');
  await expect(search).toHaveCSS('outline-width', '2px');
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(await page.evaluate(() => innerWidth));

  if (mobile) {
    const firstFilter = await page.getByLabel('Categorie principală').boundingBox();
    expect(firstFilter.height).toBeGreaterThanOrEqual(44);
    await page.getByRole('button', { name: 'Deschide meniul' }).click();
    await expect(page.getByRole('navigation', { name: 'Navigare principală' })).toBeVisible();
    await page.getByRole('button', { name: 'Închide meniul' }).click({ position: { x: 300, y: 700 } });
  }

  if (info.project.name === 'desktop-light') {
    await page.screenshot({ path: '/app/screens/DS-012.light.png', fullPage: true, scale: 'css' });
    await page.getByRole('button', { name: 'Activează tema întunecată' }).click();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
    await page.screenshot({ path: '/app/screens/DS-012.dark.png', fullPage: true, scale: 'css' });
  } else if (mobile) {
    await page.screenshot({ path: `/app/screens/DS-012.mobile-${dark ? 'dark' : 'light'}.png`, fullPage: true, scale: 'css' });
  }
});

test('searches and combines category, indicator, term, and C.S. filters', async ({ page }) => {
  await page.goto(mock);
  await expect(page.locator('tbody tr')).toHaveCount(10);
  const search = page.getByRole('searchbox', { name: 'Caută în nomenclator' });
  await page.getByRole('button', { name: 'Pagina 3' }).click();
  await expect(page.locator('#result-count')).toHaveText('21–30 din 49 de rezultate');
  await search.fill('Dosare individuale de personal');
  await expect(page.locator('tbody tr')).toHaveCount(1);
  await expect(page.locator('#result-count')).toHaveText('1–1 din 1 rezultat');
  await expect(page.locator('#pagination')).toBeHidden();
  await search.fill('');
  await expect(page.locator('#result-count')).toHaveText('1–10 din 49 de rezultate');

  await page.getByRole('button', { name: 'Pagina 3' }).click();
  await page.getByLabel('Categorie principală').selectOption('Cereri / Proiecte');
  await expect(page.locator('tbody tr')).toHaveCount(6);
  await expect(page.locator('#result-count')).toHaveText('1–6 din 6 rezultate');
  await expect(page.locator('#pagination')).toBeHidden();

  await page.getByLabel('Categorie principală').selectOption('');
  await search.fill('IA 17');
  await expect(page.locator('tbody tr')).toHaveCount(3);
  await expect(page.locator('#result-count')).toHaveText('1–3 din 3 rezultate');

  await search.fill('');
  await page.getByLabel('Categorie principală').selectOption('Cereri / Proiecte');
  await expect(page.locator('tbody tr')).toHaveCount(6);
  await page.getByLabel('Marcaj C.S.').selectOption('yes');
  await expect(page.locator('tbody tr')).toHaveCount(3);
  await expect(page.locator('tbody')).toContainText('Cu C.S.');
  await page.getByLabel('Indicativ arhivistic').selectOption('IA 17');
  await expect(page.locator('tbody tr')).toHaveCount(1);
  await page.getByLabel('Termen de păstrare').selectOption('P');
  await expect(page.locator('#result-count')).toHaveText('0 rezultate');
  await expect(page.getByRole('heading', { name: 'Niciun rezultat găsit' })).toBeVisible();

  await page.getByRole('button', { name: 'Resetează filtrele' }).click();
  await expect(page.locator('tbody tr')).toHaveCount(10);
});

test('navigates page numbers and reports the visible range', async ({ page }) => {
  await page.goto(mock);
  await expect(page.locator('#pagination')).toBeVisible();
  await expect(page.getByRole('button', { name: /^Pagina [1-5]$/ })).toHaveCount(5);
  await expect(page.getByRole('button', { name: 'Pagina 1' })).toHaveAttribute('aria-current', 'page');
  await expect(page.getByRole('button', { name: 'Pagina anterioară' })).toBeDisabled();
  if (await page.evaluate(() => innerWidth <= 639)) {
    const pageButton = await page.getByRole('button', { name: 'Pagina 1' }).boundingBox();
    expect(pageButton.width).toBeGreaterThanOrEqual(44);
    expect(pageButton.height).toBeGreaterThanOrEqual(44);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(await page.evaluate(() => innerWidth));
  }

  await page.getByRole('button', { name: 'Pagina următoare' }).click();
  await expect(page.locator('#result-count')).toHaveText('11–20 din 49 de rezultate');
  await page.getByRole('button', { name: 'Pagina 5' }).click();
  await expect(page.locator('#result-count')).toHaveText('41–49 din 49 de rezultate');
  await expect(page.locator('tbody tr')).toHaveCount(9);
  await expect(page.getByRole('button', { name: 'Pagina următoare' })).toBeDisabled();
  await page.getByRole('button', { name: 'Pagina anterioară' }).click();
  await expect(page.locator('#result-count')).toHaveText('31–40 din 49 de rezultate');
});

test('inspects the full source rule and previews loading, empty, and error states', async ({ page }) => {
  await page.goto(mock);
  if (await page.evaluate(() => innerWidth <= 639)) {
    await page.locator('.preview-controls summary').click();
  }
  await page.locator('.details summary').first().click();
  await expect(page.locator('details .rule-copy').first()).toBeVisible();
  await expect(page.locator('details .rule-copy').first()).not.toBeEmpty();

  const state = page.getByLabel('Stare afișată');
  await state.selectOption('loading');
  await expect(page.getByRole('status', { name: 'Se încarcă nomenclatorul' })).toBeVisible();
  await expect(page.locator('#pagination')).toBeHidden();
  await state.selectOption('empty');
  await expect(page.getByRole('heading', { name: 'Nicio clasificare de afișat' })).toBeVisible();
  await expect(page.locator('#pagination')).toBeHidden();
  await state.selectOption('error');
  await expect(page.getByRole('heading', { name: 'Nomenclatorul nu a putut fi încărcat' })).toBeVisible();
  await expect(page.locator('#pagination')).toBeHidden();
  await page.getByRole('button', { name: 'Reîncearcă' }).click();
  await expect(page.locator('tbody tr')).toHaveCount(10);
});
