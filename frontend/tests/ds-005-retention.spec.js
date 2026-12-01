import { test, expect } from '@playwright/test';
import { mockEmptyArchiveBrowse } from './test-helpers.js';

const today = '2026-11-30';
const doc = (id, group, index, options = {}) => ({
  document_id: `${group}-${index}`,
  act_number: `${group}-${index}`,
  act_date: '2026-01-12',
  physical_dossier_number: `${String(index).padStart(3, '0')}/2013`,
  document_type: options.category || 'Contract',
  retention_status: 'calculated',
  cs_flag: index % 2 === 0,
  first_eligible_date: options.date || (group === 'expired' ? '2026-11-01' : group === 'upcoming' ? '2026-12-10' : '2027-05-01'),
  retention_extension_date: null,
  effective_first_eligible_date: options.date || (group === 'expired' ? '2026-11-01' : group === 'upcoming' ? '2026-12-10' : '2027-05-01'),
  eligible: group === 'expired',
});

function groupRecords(group, count, options = {}) {
  return Array.from({ length: count }, (_, index) => doc(`${group}-${index + 1}`, group, index + 1, options));
}

async function mockApplication(page, role = 'admin') {
  await mockEmptyArchiveBrowse(page);
  await page.route('**/api/user', (route) => route.fulfill({ json: { id: 9, username: role, role } }));
  await page.route('**/sanctum/csrf-cookie', (route) => route.fulfill({ status: 204 }));
  await page.route('**/api/documents/*/retention-extension', (route) => route.fulfill({ json: {
    document_id: 'expired-1', first_eligible_date: '2026-11-01', retention_extension_date: '2027-05-01',
    effective_first_eligible_date: '2027-05-01', changed: true,
  } }));

  const requests = [];
  const records = {
    expired: groupRecords('expired', 7),
    upcoming: groupRecords('upcoming', 2),
    in_term: groupRecords('in_term', 12).map((row, index) => index === 0 ? { ...row, document_type: 'Procură' } : row),
  };
  const destructionRequests = [];
  const destructionFailures = new Map();
  await page.route('**/api/documents/*/destruction', async (route) => {
    const request = route.request();
    const id = decodeURIComponent(new URL(request.url()).pathname.split('/').at(-2));
    destructionRequests.push({ id, body: request.postDataJSON() });
    if (destructionFailures.has(id)) {
      const failure = destructionFailures.get(id);
      destructionFailures.delete(id);
      return route.fulfill({ status: failure.status, json: { eroare: failure.message, cod: failure.code } });
    }
    for (const key of Object.keys(records)) records[key] = records[key].filter((row) => row.document_id !== id);
    return route.fulfill({ json: { status: 'completed', operation_id: `operation-${id}` } });
  });
  await page.route('**/api/retention/documents**', (route) => {
    const url = new URL(route.request().url());
    requests.push(url);
    const filtered = Object.fromEntries(Object.entries(records).map(([key, rows]) => [key, rows.filter((row) => {
      const q = (url.searchParams.get('q') || '').toLocaleLowerCase('ro');
      const category = url.searchParams.get('category');
      return (!q || `${row.act_number} ${row.physical_dossier_number} ${row.document_type}`.toLocaleLowerCase('ro').includes(q))
        && (!category || row.document_type === category);
    })]));
    const group = url.searchParams.get('group');
    if (!group) {
      return route.fulfill({ json: {
        filters: { q: url.searchParams.get('q') || '', category: url.searchParams.get('category') || null },
        groups: Object.fromEntries(Object.entries(filtered).map(([key, rows]) => [key, { total: rows.length, items: rows.slice(0, 3) }])),
        aggregates: { eligible: filtered.expired.length, upcoming: filtered.upcoming.length, pending: 0, permanent: 0, by_cs_flag: { true: 0, false: 0 } },
      } });
    }
    const pageNumber = Number(url.searchParams.get('page') || 1);
    const rows = filtered[group] || [];
    const start = (pageNumber - 1) * 5;
    const items = rows.slice(start, start + 5);
    return route.fulfill({ json: {
      filters: { q: url.searchParams.get('q') || '', category: url.searchParams.get('category') || null },
      group: {
        key: group, total: rows.length, items,
        pagination: { current_page: Math.min(pageNumber, Math.max(1, Math.ceil(rows.length / 5))), per_page: 5, last_page: Math.max(1, Math.ceil(rows.length / 5)), from: items.length ? start + 1 : null, to: items.length ? start + items.length : null },
      },
    } });
  });
  return {
    requests,
    records,
    destructionRequests,
    failNextDestruction(id, failure = { status: 503, message: 'Casarea este în curs de reluare.', code: 'destruction_incomplete' }) {
      destructionFailures.set(id, failure);
    },
  };
}

test('DS-005 staff roles see retention groups, filtered previews, and independent server pages', async ({ page }) => {
  const { requests } = await mockApplication(page);
  await page.goto('/retention');
  await expect(page.getByText('Act nr. expired-1')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Termene de păstrare' })).toBeVisible();
  await expect(page.getByRole('table', { name: 'Termene de păstrare' })).toBeVisible();
  await expect(page.getByText('Expirarea termenului de păstrare nu autorizează automat casarea.')).toBeVisible();
  const expired = page.getByRole('region', { name: /Termen expirat/ });
  const upcoming = page.getByRole('region', { name: /Termen apropiat/ });
  const inTerm = page.getByRole('region', { name: /În termen/ });
  const viewAll = expired.getByRole('button', { name: 'Vezi toate' });
  await viewAll.focus();
  await expect(viewAll).toHaveCSS('outline-style', 'solid');
  await expect(expired.getByText('(7)')).toBeVisible();
  await expect(expired.locator('.retention-row')).toHaveCount(3);
  await expect(inTerm.getByText('3 din 12 documente')).toBeVisible();
  await expect(expired.getByRole('button', { name: /Termen expirat/ })).toHaveAttribute('aria-expanded', 'true');
  await upcoming.getByRole('button', { name: /Termen apropiat/ }).click();
  await expect(upcoming.locator('.retention-rows')).toHaveCount(0);
  await upcoming.getByRole('button', { name: /Termen apropiat/ }).click();
  await expect(upcoming.locator('.retention-row')).toHaveCount(2);

  const firstSelection = expired.getByRole('checkbox', { name: /Selectează pentru casare/ }).first();
  await firstSelection.check();
  await expect(expired.getByText('1 document selectat în această secțiune.')).toBeVisible();
  await expect(expired.getByRole('button', { name: 'Confirmă casarea' })).toBeEnabled();
  await expired.getByRole('button', { name: 'Confirmă casarea' }).click();
  const destructionDialog = page.getByRole('dialog', { name: 'Confirmare casare' });
  await expect(destructionDialog.getByRole('checkbox', { name: /Confirm că procedurile aplicabile/ })).not.toBeChecked();
  await expect(destructionDialog.getByRole('button', { name: 'Confirmă casarea' })).toBeDisabled();
  await destructionDialog.getByRole('button', { name: 'Anulează' }).click();

  await expired.getByRole('button', { name: 'Vezi toate' }).click();
  await expect(expired.getByText('Documentele 1–5 din 7')).toBeVisible();
  await expect(expired.locator('.retention-row')).toHaveCount(5);
  await expect(expired.getByRole('checkbox', { name: /Selectează pentru casare/ }).first()).toBeChecked();
  await expired.getByRole('button', { name: 'Pagina următoare' }).click();
  await expect(expired.getByText('Documentele 6–7 din 7')).toBeVisible();
  await expect(expired.locator('.retention-row')).toHaveCount(2);
  await expect(expired.getByText('1 document selectat în această secțiune.')).toBeVisible();

  await inTerm.getByRole('button', { name: 'Vezi toate' }).click();
  await expect(inTerm.getByText('Documentele 1–5 din 12')).toBeVisible();
  await expect(inTerm.locator('.retention-row')).toHaveCount(5);
  await expect(upcoming.locator('.retention-row')).toHaveCount(2);
  expect(requests.some((url) => url.searchParams.get('group') === 'expired' && url.searchParams.get('page') === '2')).toBe(true);
  expect(requests.some((url) => url.searchParams.get('group') === 'in_term' && url.searchParams.get('page') === '1')).toBe(true);

  await page.getByLabel('Caută document').fill('expired-4');
  await expect(expired.getByText('(1)')).toBeVisible();
  await expect(expired.getByText('Documentele 1–1 din 1')).toBeVisible();
  expect(requests.at(-1).searchParams.get('q')).toBe('expired-4');
  expect(requests.at(-1).searchParams.get('page')).toBe('1');
  await page.getByLabel('Caută document').fill('');
  await page.getByLabel('Categorie').selectOption('Procură');
  await expect(inTerm.getByText('(1)')).toBeVisible();
  expect(requests.some((url) => url.searchParams.get('category') === 'Procură')).toBe(true);
});

test('closing the mobile retention dialog leaves document scrolling available', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name.startsWith('desktop'), 'This regression covers mobile scroll cleanup.');
  await mockApplication(page);
  await page.setViewportSize({ width: 375, height: 740 });
  await page.goto('/retention');
  await expect(page.getByRole('heading', { name: 'Termene de păstrare' })).toBeVisible();
  await page.locator('.app-workspace').evaluate((element) => {
    const tallContent = document.createElement('div');
    tallContent.style.blockSize = '1600px';
    element.append(tallContent);
  });

  await page.getByRole('button', { name: 'Prelungește termenul' }).first().click();
  const dialog = page.getByRole('dialog', { name: 'Prelungire termen' });
  await expect(dialog).toBeVisible();
  await dialog.getByRole('button', { name: 'Anulează' }).click();
  await expect(dialog).toBeHidden();

  await page.evaluate(() => window.scrollTo(0, 500));
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(0);
  await expect(page.locator('html')).not.toHaveCSS('overflow-y', 'hidden');
  await expect(page.locator('body')).not.toHaveCSS('overflow-y', 'hidden');
});

test('DS-005 destroys one eligible document after explicit confirmation', async ({ page }) => {
  const { destructionRequests } = await mockApplication(page);
  await page.goto('/retention');
  const row = page.getByRole('region', { name: /Termen expirat/ }).locator('.retention-row').first();
  await row.getByRole('button', { name: 'Casează' }).click();
  const dialog = page.getByRole('dialog', { name: 'Confirmare casare' });
  await expect(dialog.getByText('Act nr. expired-1')).toBeVisible();
  await dialog.getByRole('checkbox', { name: /Confirm că procedurile aplicabile/ }).check();
  await dialog.getByRole('button', { name: 'Confirmă casarea' }).click();
  await expect(page.getByRole('status')).toContainText('Casarea digitală a fost confirmată.');
  await expect(page.getByText('Act nr. expired-1')).toHaveCount(0);
  expect(destructionRequests).toEqual([{ id: 'expired-1', body: { confirmation: true } }]);
});

test('DS-005 retries an incomplete batch operation and keeps failed documents selected', async ({ page }) => {
  const { destructionRequests, failNextDestruction } = await mockApplication(page);
  failNextDestruction('expired-1');
  await page.goto('/retention');
  const expired = page.getByRole('region', { name: /Termen expirat/ });
  const checkboxes = expired.getByRole('checkbox', { name: /Selectează pentru casare/ });
  await checkboxes.nth(0).check();
  await checkboxes.nth(1).check();
  await expired.getByRole('button', { name: 'Confirmă casarea' }).click();
  const dialog = page.getByRole('dialog', { name: 'Confirmare casare' });
  await dialog.getByRole('checkbox', { name: /Confirm că procedurile aplicabile/ }).check();
  await dialog.getByRole('button', { name: 'Confirmă casarea' }).click();
  await expect(dialog.getByRole('alert')).toContainText('Casarea este în curs de reluare.');
  await expect(dialog.getByRole('button', { name: 'Reîncearcă' })).toBeEnabled();
  await dialog.getByRole('button', { name: 'Reîncearcă' }).click();
  await expect(page.getByRole('status')).toContainText('Casarea digitală a fost confirmată.');
  await expect(page.getByText('Act nr. expired-1')).toHaveCount(0);
  await expect(page.getByText('Act nr. expired-2')).toHaveCount(0);
  expect(destructionRequests.map(({ id, body }) => [id, body.confirmation])).toEqual([
    ['expired-1', true], ['expired-2', true], ['expired-1', true],
  ]);
});

test('DS-005 preserves extension date presets and hides Admin actions from Arhivar', async ({ page }, testInfo) => {
  await mockApplication(page, 'admin');
  await page.goto('/retention');
  await expect(page.getByText('Act nr. expired-1')).toBeVisible();
  const expired = page.getByRole('region', { name: /Termen expirat/ });
  const row = expired.locator('.retention-row').first();
  await expect(row.getByRole('button', { name: 'Prelungește termenul' })).toBeVisible();
  await expect(row.getByRole('button', { name: 'Casează' })).toBeVisible();
  await row.getByRole('button', { name: 'Prelungește termenul' }).click();
  const dialog = page.getByRole('dialog', { name: 'Prelungire termen' });
  await expect(dialog.getByRole('radio', { name: '1 lună' })).toBeChecked();
  await dialog.getByRole('radio', { name: '6 luni' }).check();
  await expect(dialog.getByText('Noul termen de păstrare: 01.05.2027')).toBeVisible();
  await dialog.getByRole('radio', { name: '1 an' }).check();
  await expect(dialog.getByText('Noul termen de păstrare: 01.11.2027')).toBeVisible();
  await dialog.getByRole('radio', { name: 'Alege o dată' }).check();
  const datePicker = dialog.getByLabel('Noul termen de păstrare');
  await expect(datePicker).toBeVisible();
  await datePicker.fill('2026-12-01');
  await expect(dialog.getByText('Noul termen de păstrare: 01.12.2026')).toBeVisible();
  await dialog.getByRole('radio', { name: '1 lună' }).check();
  await expect(datePicker).toBeHidden();
  await expect(dialog.getByText('Noul termen de păstrare: 01.12.2026')).toBeVisible();
  await dialog.getByRole('button', { name: 'Anulează' }).click();

  await mockApplication(page, 'arhivar');
  await page.goto('/retention');
  await expect(page.getByText('Acces doar pentru citire')).toBeVisible();
  await expect(page.getByRole('columnheader', { name: 'Acțiuni' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Prelungește termenul' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Casează' })).toHaveCount(0);
  await expect(page.locator('[aria-label^="Selectează pentru casare"]')).toHaveCount(0);
  const isMobile = testInfo.project.name.startsWith('mobile');
  const theme = testInfo.project.name.endsWith('dark') ? 'dark' : 'light';
  await page.screenshot({ path: `/app/screens/DS-005.arhivar.${isMobile ? 'mobile-' : ''}${theme}.png`, fullPage: true });
});

test('DS-005 recovers from a load error and shows the filtered empty state', async ({ page }) => {
  await mockApplication(page);
  let requests = 0;
  await page.route('**/api/retention/documents**', (route) => {
    requests += 1;
    if (requests === 1) return route.fulfill({ status: 503, json: { eroare: 'Termene indisponibile.' } });
    return route.fulfill({ json: {
      filters: { q: '', category: null },
      groups: { expired: { total: 0, items: [] }, upcoming: { total: 0, items: [] }, in_term: { total: 0, items: [] } },
      aggregates: { eligible: 0, upcoming: 0, pending: 0, permanent: 0, by_cs_flag: { true: 0, false: 0 } },
    } });
  });
  await page.goto('/retention');
  await expect(page.getByRole('alert')).toContainText('Termene indisponibile.');
  await expect(page.getByText('Nu există documente cu termene de păstrare de afișat.')).toHaveCount(0);
  await page.getByRole('button', { name: 'Încearcă din nou' }).click();
  await expect(page.getByText('Nu există documente cu termene de păstrare de afișat.')).toBeVisible();

  await mockApplication(page);
  await page.goto('/retention');
  await page.getByLabel('Caută document').fill('absent-record');
  await expect(page.getByText('Nu există documente care să corespundă căutării și filtrelor.')).toBeVisible();
  await page.getByRole('button', { name: 'Șterge filtrele' }).click();
  await expect(page.getByText('Act nr. expired-1')).toBeVisible();
});

test('DS-005 is readable at supported viewport sizes in both themes', async ({ page }, testInfo) => {
  await mockApplication(page);
  await page.goto('/retention');
  const isMobile = testInfo.project.name.startsWith('mobile');
  await page.setViewportSize(isMobile ? { width: 320, height: 740 } : { width: 1600, height: 900 });
  await expect(page.getByRole('heading', { name: 'Termene de păstrare' })).toBeVisible();
  await expect(page.getByText('Act nr. expired-1')).toBeVisible();
  const groups = ['expired', 'upcoming', 'in_term'];
  for (const key of groups) await expect(page.locator(`.retention-group.${key} .retention-group-toggle`)).toHaveAttribute('aria-expanded', 'true');
  const expected = testInfo.project.name.endsWith('dark')
    ? { expired: ['rgb(59, 39, 43)', 'rgb(252, 165, 165)'], upcoming: ['rgb(59, 51, 37)', 'rgb(245, 196, 119)'], in_term: ['rgb(41, 59, 50)', 'rgb(168, 213, 181)'] }
    : { expired: ['rgb(255, 245, 245)', 'rgb(197, 48, 48)'], upcoming: ['rgb(251, 241, 226)', 'rgb(128, 80, 13)'], in_term: ['rgb(234, 242, 235)', 'rgb(49, 92, 60)'] };
  for (const key of groups) {
    const heading = page.locator(`.retention-group.${key} .retention-group-toggle`);
    await expect(heading).toHaveCSS('background-color', expected[key][0]);
    await expect(heading).toHaveCSS('color', expected[key][1]);
  }
  if (!isMobile) {
    const textLeft = async (locator) => locator.evaluate((element) => {
      const range = document.createRange();
      range.selectNodeContents(element);
      return range.getBoundingClientRect().left;
    });
    expect(Math.abs(await textLeft(page.locator('.retention-column-head > span').first()) - await textLeft(page.locator('.retention-row .retention-document-title').first()))).toBeLessThan(1);
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(await page.evaluate(() => innerWidth));
  if (!isMobile) await page.setViewportSize({ width: 1600, height: 1400 });
  const theme = testInfo.project.name.endsWith('dark') ? 'dark' : 'light';
  await page.screenshot({ path: `/app/screens/DS-005.${isMobile ? 'mobile-' : ''}${theme}.png`, fullPage: true });
});
