import { test, expect } from '@playwright/test';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const mock = pathToFileURL(resolve('../docs/design/mocks/DS-005.html')).href;

test('shows aligned three-row previews, retention dates, and semantic section colours', async ({ page }, info) => {
  await page.goto(mock);
  const main = page.getByRole('main');
  await expect(main.getByRole('heading', { level: 1, name: 'Termene de păstrare' })).toBeVisible();
  await expect(page.getByRole('navigation', { name: 'Navigare principală' }).getByRole('link', { name: 'Retenție' })).toBeVisible();
  await expect(main).toContainText('Expirarea termenului de păstrare nu autorizează automat casarea.');
  await expect(page.locator('.group-container')).toHaveCount(3);

  for (const [key, title, count] of [['expired', 'Termen expirat', 13], ['upcoming', 'Termen apropiat', 13], ['in-term', 'În termen', 22]]) {
    const group = page.locator('.group-container.' + key);
    await expect(group.getByRole('button', { name: new RegExp(title) })).toHaveAttribute('aria-expanded', 'true');
    await expect(group.locator('.count')).toHaveText('(' + count + ')');
    await expect(group.locator('.data-row')).toHaveCount(3);
    await expect(group.getByRole('button', { name: 'Vezi toate' })).toBeVisible();
  }

  const ordinary = page.locator('.data-row').filter({ hasText: 'Procură specială de reprezentare imobiliară' });
  await expect(ordinary.locator('.deadline-value')).toHaveText('30.09.2026');
  await expect(ordinary.locator('.effective-date')).toHaveCSS('color', 'rgb(7, 45, 92)');
  await expect(ordinary.locator('.extension-badge, .original-date')).toHaveCount(0);
  const extended = page.locator('.data-row').filter({ hasText: 'Contract de vânzare-cumpărare' });
  await expect(extended.locator('.effective-date')).toHaveText('14.12.2026');
  await expect(extended.locator('.extension-badge')).toHaveText('Prelungit');
  await expect(extended.locator('.original-date')).toHaveText('Termen inițial: 18.11.2026');
  await expect(main).not.toContainText('Calculat:');
  await expect(main).not.toContainText('Efectiv:');
  await expect(extended.locator('.meta .category')).toHaveText('Contract');
  await expect(extended.locator('.meta .meta-separator')).toHaveText('·');
  await expect(extended.locator('.meta')).toContainText('Dosar nr. 052/2013');
  await expect(extended.locator('.cs-badge')).toHaveText('C.S.');

  await expect(page.locator('.shared-head th')).toHaveText(['Document', 'Termen de păstrare', 'Acțiuni']);
  if (info.project.name.startsWith('mobile')) {
    await expect(page.locator('.shared-head-table')).toBeHidden();
  } else {
    await expect(page.locator('.shared-head th').first()).toHaveCSS('background-color', 'rgb(255, 255, 255)');
    const alignment = await page.evaluate(() => {
      const headers = [...document.querySelectorAll('.shared-head th')];
      const cells = [...document.querySelectorAll('.group-container.expired .data-row:first-of-type td')];
      const headerRange = document.createRange();headerRange.selectNodeContents(headers[0]);
      const titleRange = document.createRange();titleRange.selectNodeContents(document.querySelector('.group-container.expired .doc-name'));
      return { headerTextLeft: headerRange.getBoundingClientRect().left, titleLeft: titleRange.getBoundingClientRect().left,
        headerCells: headers.map(x => [x.getBoundingClientRect().left, x.getBoundingClientRect().width]),
        bodyCells: cells.map(x => [x.getBoundingClientRect().left, x.getBoundingClientRect().width]) };
    });
    expect(Math.abs(alignment.headerTextLeft - alignment.titleLeft)).toBeLessThanOrEqual(1);
    alignment.headerCells.forEach((cell, index) => {
      expect(Math.abs(cell[0] - alignment.bodyCells[index][0])).toBeLessThanOrEqual(1);
      expect(Math.abs(cell[1] - alignment.bodyCells[index][1])).toBeLessThanOrEqual(1);
    });
  }
  await expect(page.locator('.group-container.expired .group-toggle')).toHaveCSS('border-inline-start-color', 'rgb(197, 48, 48)');
  await expect(page.locator('.group-container.upcoming .group-toggle')).toHaveCSS('border-inline-start-color', 'rgb(206, 137, 70)');
  await expect(page.locator('.group-container.in-term .group-toggle')).toHaveCSS('border-inline-start-color', 'rgb(91, 137, 103)');
  const upcomingNames = await page.locator('.group-container.upcoming .doc-name').allTextContents();
  expect(upcomingNames.slice(0, 2)).toEqual(['Contract de locațiune', 'Contract de vânzare-cumpărare']);
  await expect(page.locator('.group-container.upcoming .days').first()).toHaveCSS('color', 'rgb(128, 80, 13)');
  await page.getByLabel('Temă').selectOption('dark');
  if (info.project.name.startsWith('desktop')) await expect(page.locator('.shared-head th').first()).toHaveCSS('background-color', 'rgb(40, 53, 72)');
  await expect(page.locator('.group-container.expired .effective-date').first()).toHaveCSS('color', 'rgb(248, 250, 252)');
  await expect(page.locator('.group-container.expired .group-toggle')).toHaveCSS('color', 'rgb(252, 165, 165)');
  await expect(page.locator('.group-container.upcoming .group-toggle')).toHaveCSS('color', 'rgb(245, 196, 119)');
  await expect(page.locator('.group-container.in-term .group-toggle')).toHaveCSS('color', 'rgb(168, 213, 181)');
});

test('previews and paginates each retention section independently, preserving selections across pages', async ({ page }) => {
  await page.goto(mock);
  const expired = page.locator('.group-container.expired');
  const upcoming = page.locator('.group-container.upcoming');
  const inTerm = page.locator('.group-container.in-term');

  await expired.getByRole('button', { name: 'Vezi toate' }).click();
  await expect(expired.locator('.data-row')).toHaveCount(5);
  await expect(expired.getByText('Documentele 1–5 din 13')).toBeVisible();
  await expect(expired.getByText('Selecțiile pentru casare din această secțiune se păstrează între pagini.')).toBeVisible();
  await expired.locator('.row-select').first().check();
  await expired.getByRole('button', { name: 'Pagina următoare' }).click();
  await expect(expired.locator('.data-row')).toHaveCount(5);
  await expect(expired.getByText('Documentele 6–10 din 13')).toBeVisible();
  await expired.locator('.row-select').first().check();
  await expect(expired.getByText('2 selectate')).toBeVisible();
  await expired.getByRole('button', { name: 'Pagina anterioară' }).click();
  await expect(expired.locator('.data-row')).toHaveCount(5);
  await expect(expired.locator('.row-select:checked')).toHaveCount(1);
  await expired.getByRole('button', { name: 'Confirmă casarea' }).click();
  await expect(page.getByRole('dialog', { name: 'Confirmare casare' })).toBeVisible();
  await expect(page.locator('#batch-list li')).toHaveCount(2);
  await page.getByRole('button', { name: 'Anulează' }).last().click();

  await upcoming.getByRole('button', { name: 'Vezi toate' }).click();
  await upcoming.getByRole('button', { name: 'Pagina următoare' }).click();
  await expect(upcoming.getByText('Documentele 6–10 din 13')).toBeVisible();
  await expect(expired.getByText('Documentele 1–5 din 13')).toBeVisible();
  await expect(inTerm.locator('.data-row')).toHaveCount(3);

  await inTerm.getByRole('button', { name: 'Vezi toate' }).click();
  await expect(inTerm.locator('.data-row')).toHaveCount(5);
  await inTerm.getByRole('button', { name: 'Pagina următoare' }).click();
  await expect(inTerm.getByText('Documentele 6–10 din 22')).toBeVisible();
  await inTerm.getByRole('button', { name: 'Pagina următoare' }).click();
  await expect(inTerm.getByText('Documentele 11–15 din 22')).toBeVisible();
  const greenPageThree = await inTerm.locator('.doc-name').allTextContents();
  expect(greenPageThree.slice(3, 5)).toEqual(['Document în termen 13', 'Testament autentic']);
  await upcoming.getByRole('button', { name: 'Vezi mai puține' }).click();
  await expect(upcoming.locator('.data-row')).toHaveCount(3);
  await expect(inTerm.getByText('Documentele 11–15 din 22')).toBeVisible();
  await inTerm.getByRole('button', { name: 'Pagina următoare' }).click();
  await expect(inTerm.getByText('Documentele 16–20 din 22')).toBeVisible();
  await inTerm.getByRole('button', { name: 'Pagina următoare' }).click();
  await expect(inTerm.getByText('Documentele 21–22 din 22')).toBeVisible();
  await inTerm.getByRole('button', { name: 'Vezi mai puține' }).click();
  await expect(inTerm.locator('.data-row')).toHaveCount(3);
});

test('filters the full collection and preserves role-specific extension and destruction actions', async ({ page }) => {
  await page.goto(mock);
  const inTerm = page.locator('.group-container.in-term');
  await inTerm.getByRole('button', { name: 'Vezi toate' }).click();
  await inTerm.getByRole('button', { name: 'Pagina următoare' }).click();
  await expect(inTerm.getByText('Documentele 6–10 din 22')).toBeVisible();

  await page.getByLabel('Categorie').selectOption('Procură');
  await expect(page.locator('.data-row .category')).not.toHaveCount(0);
  for (const category of await page.locator('.data-row .category').allTextContents()) expect(category).toBe('Procură');
  await expect(inTerm.getByText('Documentele 1–4 din 4')).toBeVisible();
  await page.getByLabel('Categorie').selectOption('all');
  await page.getByLabel('Caută document').fill('Document în termen 20');
  await expect(inTerm.locator('.count')).toHaveText('(1)');
  await expect(inTerm.locator('.doc-name')).toHaveText('Document în termen 20');
  await expect(inTerm.getByRole('button', { name: 'Pagina următoare' })).toHaveCount(0);
  await expect(inTerm.getByRole('button', { name: 'Vezi toate' })).toHaveCount(0);
  await page.getByLabel('Caută document').fill('');
  await expect(inTerm.locator('.count')).toHaveText('(22)');

  const role = page.getByLabel('Rol');
  const adminTitleLeft = await page.locator('.group-container.expired .doc-name').first().evaluate(el => el.getBoundingClientRect().left);
  await role.selectOption('arhivar');
  const archivistTitleLeft = await page.locator('.group-container.expired .doc-name').first().evaluate(el => el.getBoundingClientRect().left);
  expect(Math.abs(adminTitleLeft - archivistTitleLeft)).toBeLessThanOrEqual(1);
  await expect(page.getByText('Acces doar pentru citire')).toBeVisible();
  await expect(page.locator('.row-action.extend, .row-action.destroy, [data-select]')).toHaveCount(0);
  await role.selectOption('admin');
  const eligible = page.locator('.group-container.expired .data-row').filter({ hasText: 'Procură specială de reprezentare imobiliară' });
  const extend = eligible.getByRole('button', { name: 'Prelungește termenul' });
  const destroy = eligible.getByRole('button', { name: 'Casează' });
  await expect(extend).toBeVisible();
  await expect(destroy).toBeVisible();
  await expect(eligible.locator('.row-actions').locator('button')).toHaveText(['Prelungește termenul', 'Casează']);
  await expect(page.locator('.menu-trigger, .menu-list')).toHaveCount(0);
  await extend.focus();
  await page.keyboard.press('Enter');
  const extensionDialog = page.getByRole('dialog', { name: 'Prelungire termen' });
  await expect(extensionDialog).toBeVisible();
  await expect(extensionDialog.getByRole('radio')).toHaveCount(4);
  await expect(extensionDialog.getByLabel('Noul termen de păstrare')).toBeHidden();
  await expect(extensionDialog.getByText('Noul termen de păstrare: 30.10.2026')).toBeVisible();
  await page.getByRole('button', { name: 'Anulează' }).first().click();
});

test('previews calendar-based extension options and only shows the date picker for a custom date', async ({ page }) => {
  await page.goto(mock);
  const row = page.locator('.group-container.expired .data-row').filter({ hasText: 'Procură specială de reprezentare imobiliară' });
  await row.getByRole('button', { name: 'Prelungește termenul' }).click();
  const dialog = page.getByRole('dialog', { name: 'Prelungire termen' });
  const datePicker = dialog.getByLabel('Noul termen de păstrare');
  const preview = dialog.locator('#extension-preview');

  await expect(dialog.getByRole('radio', { name: '1 lună' })).toBeChecked();
  await expect(dialog.getByRole('radio', { name: '6 luni' })).toBeVisible();
  await expect(dialog.getByRole('radio', { name: '1 an' })).toBeVisible();
  await expect(dialog.getByRole('radio', { name: 'Alege o dată' })).toBeVisible();
  await expect(preview).toHaveText('Noul termen de păstrare: 30.10.2026');

  await dialog.getByRole('radio', { name: '6 luni' }).check();
  await expect(preview).toHaveText('Noul termen de păstrare: 30.03.2027');
  await dialog.getByRole('radio', { name: '1 an' }).check();
  await expect(preview).toHaveText('Noul termen de păstrare: 30.09.2027');
  await expect(datePicker).toBeHidden();

  await dialog.getByRole('radio', { name: 'Alege o dată' }).check();
  await expect(datePicker).toBeVisible();
  await expect(preview).toBeHidden();
  await datePicker.fill('2026-12-01');
  await expect(preview).toHaveText('Noul termen de păstrare: 01.12.2026');
  await dialog.getByRole('radio', { name: '6 luni' }).check();
  await expect(datePicker).toBeHidden();
  await expect(preview).toHaveText('Noul termen de păstrare: 30.03.2027');

  expect(await page.evaluate(() => addCalendarMonths('2026-01-31', 1))).toBe('2026-02-28');
  expect(await page.evaluate(() => addCalendarMonths('2028-02-29', 12))).toBe('2029-02-28');
  await dialog.getByRole('button', { name: 'Salvează noul termen' }).click();
  await expect(dialog).toBeHidden();
  await page.getByLabel('Caută document').fill('Procură specială de reprezentare imobiliară');
  const updated = page.locator('.group-container.in-term .data-row').filter({ hasText: 'Procură specială de reprezentare imobiliară' });
  await expect(updated.locator('.effective-date')).toHaveText('30.03.2027');
  await expect(updated.locator('.original-date')).toHaveText('Termen inițial: 30.09.2026');
});

test('keeps collapsible sections, visible focus, and responsive overflow under control', async ({ page }, info) => {
  const mobile = info.project.name.startsWith('mobile');
  await page.setViewportSize(mobile ? { width: 320, height: 800 } : { width: 1440, height: 900 });
  await page.goto(mock);
  if (info.project.name.endsWith('dark')) await page.getByLabel('Temă').selectOption('dark');
  const group = page.locator('.group-container.in-term');
  await expect(group.getByRole('button', { name: /În termen/ })).toHaveAttribute('aria-expanded', 'true');
  await group.getByRole('button', { name: /În termen/ }).click();
  await expect(group.locator('.group-body')).toBeHidden();
  await expect(group.locator('.group-footer')).toBeHidden();
  await group.getByRole('button', { name: /În termen/ }).click();
  await expect(group.locator('.data-row')).toHaveCount(3);
  await page.keyboard.press('Tab');
  await group.getByRole('button', { name: 'Vezi toate' }).focus();
  await expect(group.getByRole('button', { name: 'Vezi toate' })).toBeFocused();
  await expect(group.getByRole('button', { name: 'Vezi toate' })).toHaveCSS('outline-style', 'solid');
  await group.getByRole('button', { name: 'Vezi toate' }).click();
  await group.getByRole('button', { name: 'Pagina următoare' }).click();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(await page.evaluate(() => innerWidth));
  await page.getByRole('button', { name: 'Vezi mai puține' }).click();
});

test('shows a useful empty state when no document matches', async ({ page }) => {
  await page.goto(mock);
  await page.getByLabel('Caută document').fill('document inexistent');
  await expect(page.getByText('Nu există documente care să corespundă căutării și filtrelor.')).toBeVisible();
  await page.getByRole('button', { name: 'Șterge filtrele' }).click();
  await expect(page.locator('.group-container')).toHaveCount(3);
});
