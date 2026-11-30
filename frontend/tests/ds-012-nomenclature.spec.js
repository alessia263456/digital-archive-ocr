import { test, expect } from '@playwright/test';

const rules = Array.from({ length: 49 }, (_, index) => ({
  id: index + 1,
  document_type: index < 6 ? 'Cereri / Proiecte' : 'Administrativ / Financiar',
  subtype: index === 0 ? 'Dosare individuale de personal' : `Subtip ${index + 1}`,
  storage_context: 'Dosar administrativ',
  archival_indicator: index < 3 ? 'IA 17' : `IB ${index + 1}`,
  retention_term: index % 2 ? '10 ani' : '10 ani C.S.',
  retention_years: 10,
  cs_flag: index % 2 === 0,
  retention_computation_base: 'De la 1 ianuarie al anului următor întocmirii actului',
  source_rule: `Regula completă ${index + 1}`,
}));

async function openScreen(page, role = 'admin') {
  await page.route('**/api/user', (route) => route.fulfill({ json: { id: 1, username: 'elena', role } }));
  await page.route('**/api/nomenclature', (route) => route.fulfill({ json: { nomenclature_entries: rules } }));
  await page.route('**/api/archive/browse', (route) => route.fulfill({ json: { groups: [], recent_documents: [] } }));
  await page.route('**/api/documents**', (route) => route.fulfill({ json: { documents: [], total: 0 } }));
  await page.goto('/nomenclature');
}

test('staff can browse the read-only nomenclature with client-side search, filters and pagination', async ({ page }) => {
  await openScreen(page);
  await expect(page.getByRole('heading', { name: 'Nomenclator arhivistic' })).toBeVisible();
  await expect(page.locator('tbody tr')).toHaveCount(10);
  await expect(page.getByText('1–10 din 49 de rezultate')).toBeVisible();
  await expect(page.getByRole('button', { name: /import|șterge|editează|revizie/i })).toHaveCount(0);
  const mobile = page.viewportSize().width <= 639;
  if (mobile) {
    const nextButton = await page.getByRole('button', { name: 'Pagina următoare' }).boundingBox();
    expect(nextButton.x + nextButton.width).toBeLessThanOrEqual(page.viewportSize().width);
    expect(nextButton.height).toBeGreaterThanOrEqual(44);
  }
  const theme = test.info().project.name.endsWith('dark') ? 'dark' : 'light';
  const originalViewport = page.viewportSize();
  await page.setViewportSize({ width: originalViewport.width, height: mobile ? 4600 : 1683 });
  await page.screenshot({ path: `/app/screens/DS-012${mobile ? `.mobile-${theme}` : `.${theme}`}.png`, scale: 'css' });
  await page.setViewportSize(originalViewport);

  await page.getByRole('button', { name: 'Pagina 3' }).click();
  await expect(page.getByText('21–30 din 49 de rezultate')).toBeVisible();
  await page.getByRole('searchbox', { name: 'Caută în nomenclator' }).fill('Dosare individuale de personal');
  await expect(page.locator('tbody tr')).toHaveCount(1);
  await expect(page.getByText('1–1 din 1 rezultat')).toBeVisible();
  await expect(page.locator('#nomenclature-pagination')).toBeHidden();
  await page.getByRole('button', { name: 'Resetează filtrele' }).click();
  await page.getByRole('button', { name: 'Pagina următoare' }).click();
  await expect(page.getByText('11–20 din 49 de rezultate')).toBeVisible();
  await expect(page.getByText('Regula completă 11')).toBeHidden();
  await page.locator('details').first().locator('summary').click();
  await expect(page.locator('details').first()).toContainText('Regula completă 11');

  await page.getByRole('button', { name: 'Pagina 3' }).click();
  await page.getByLabel('Categorie principală').selectOption('Cereri / Proiecte');
  await expect(page.getByText('1–6 din 6 rezultate')).toBeVisible();
  await expect(page.locator('#nomenclature-pagination')).toBeHidden();
  await page.getByRole('button', { name: 'Resetează filtrele' }).click();
  await page.getByRole('button', { name: 'Pagina 5' }).click();
  await expect(page.getByText('41–49 din 49 de rezultate')).toBeVisible();
  await expect(page.locator('tbody tr')).toHaveCount(9);
  await expect(page.getByRole('button', { name: 'Pagina următoare' })).toBeDisabled();
  await page.getByRole('button', { name: 'Pagina anterioară' }).click();
  await expect(page.getByText('31–40 din 49 de rezultate')).toBeVisible();
  await page.getByRole('button', { name: 'Resetează filtrele' }).click();
  if (page.viewportSize().width <= 639) {
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(await page.evaluate(() => innerWidth));
    const filter = await page.getByLabel('Categorie principală').boundingBox();
    expect(filter.height).toBeGreaterThanOrEqual(44);
  }
});

test('arhivar has the same read-only screen and cititor is redirected away', async ({ page }) => {
  await openScreen(page, 'arhivar');
  await expect(page.getByRole('heading', { name: 'Nomenclator arhivistic' })).toBeVisible();
  await expect(page.locator('tbody tr')).toHaveCount(10);
  await expect(page.getByRole('button', { name: /import|șterge|editează|revizie/i })).toHaveCount(0);
  await openScreen(page, 'cititor');
  await expect(page).toHaveURL('/');
  await expect(page.getByRole('heading', { name: 'Nomenclator arhivistic' })).toHaveCount(0);
});

test('shows an empty source and retries a failed load', async ({ page }) => {
  let attempts = 0;
  await page.route('**/api/user', (route) => route.fulfill({ json: { id: 1, username: 'elena', role: 'admin' } }));
  await page.route('**/api/nomenclature', (route) => {
    attempts += 1;
    if (attempts === 1) return route.fulfill({ status: 503, json: { eroare: 'Serviciul nu este disponibil.' } });
    return route.fulfill({ json: { nomenclature_entries: [] } });
  });
  await page.goto('/nomenclature');
  await expect(page.getByRole('heading', { name: 'Nomenclatorul nu a putut fi încărcat' })).toBeVisible();
  await page.getByRole('button', { name: 'Reîncearcă' }).click();
  await expect(page.getByRole('heading', { name: 'Nicio clasificare de afișat' })).toBeVisible();
});
