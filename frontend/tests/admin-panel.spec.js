import { test, expect } from '@playwright/test';

const accounts = [
  { id: 1, name: 'Admin Sintetic', email: 'admin@example.test', username: 'admin', role: 'admin' },
  { id: 2, name: 'Ana Ionescu', email: 'ana@example.test', username: 'ana', role: 'cititor' },
  { id: 3, name: 'Mihai Pop', email: 'mihai@example.test', username: 'mihai', role: 'cititor' },
  { id: 4, name: 'Elena Dima', email: 'elena@example.test', username: 'elena', role: 'arhivar' },
];
const dossiers = [
  { id: 11, physical_dossier_number: 'Dosar nr. 001/2024', archival_indicator: 'IA 1 · Procuri', inventory_number: '1/2024', retention_time: 'P' },
  { id: 12, physical_dossier_number: 'Dosar nr. 002/2024', archival_indicator: 'IA 2 · Succesiuni', inventory_number: '2/2024', retention_time: '75 ani' },
  { id: 13, physical_dossier_number: 'Dosar nr. 003/2024', archival_indicator: 'IB 4 · Declarații', inventory_number: '3/2024', retention_time: '10 ani' },
];

async function installAdminApi(page, context, userRole = 'admin', failSelfDeactivation = false) {
  await context.addCookies([{ name: 'XSRF-TOKEN', value: 'synthetic-csrf', url: 'http://127.0.0.1:5173' }]);
  const permissions = new Map([
    [2, [
      { physical_dossier_id: 11, physical_dossier_number: dossiers[0].physical_dossier_number, role_permission: true, individual_override: false, effective_allowed: false },
      { physical_dossier_id: 12, physical_dossier_number: dossiers[1].physical_dossier_number, role_permission: false, individual_override: true, effective_allowed: true },
      { physical_dossier_id: 13, physical_dossier_number: dossiers[2].physical_dossier_number, role_permission: false, individual_override: null, effective_allowed: false },
    ]],
    [3, [
      { physical_dossier_id: 11, physical_dossier_number: dossiers[0].physical_dossier_number, role_permission: true, individual_override: null, effective_allowed: true },
      { physical_dossier_id: 12, physical_dossier_number: dossiers[1].physical_dossier_number, role_permission: false, individual_override: null, effective_allowed: false },
      { physical_dossier_id: 13, physical_dossier_number: dossiers[2].physical_dossier_number, role_permission: false, individual_override: null, effective_allowed: false },
    ]],
  ]);
  const writes = [];
  const dossierListRequests = [];
  const accountPosts = [];
  const accountDeletes = [];
  const accountRows = [...accounts];
  const failOnce = new Set([13]);
  await page.route('**/sanctum/csrf-cookie', (route) => route.fulfill({ status: 204, body: '' }));
  await page.route('**/api/user', (route) => route.fulfill({ json: { id: 1, username: 'admin', role: userRole } }));
  await page.route('**/api/archive/browse', (route) => route.fulfill({ json: { document_types: [], physical_dossiers: [], years: [], recent: [] } }));
  await page.route('**/api/physical-dossiers**', (route) => {
    const url = new URL(route.request().url());
    dossierListRequests.push(`${url.pathname}${url.search}`);
    return route.fulfill({ json: { dossiers } });
  });
  await page.route('**/api/admin/accounts**', async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    if (request.method() === 'GET' && url.pathname === '/api/admin/accounts') return route.fulfill({ json: { accounts: accountRows } });
    if (request.method() === 'POST' && url.pathname === '/api/admin/accounts') {
      const submitted = request.postDataJSON();
      accountPosts.push({ ...submitted, csrf: request.headers()['x-xsrf-token'] });
      if (submitted.username === 'admin') return route.fulfill({ status: 422, json: { eroare: 'Datele contului nu sunt valide.', cod: 'invalid_account', detalii: { username: ['Numele de utilizator este deja folosit. Alegeți alt nume de utilizator.'] } } });
      const account = { ...submitted, id: 5 };
      delete account.password;
      accountRows.push(account);
      return route.fulfill({ status: 201, json: { account } });
    }
    if (request.method() === 'DELETE' && /^\/api\/admin\/accounts\/\d+$/.test(url.pathname)) {
      accountDeletes.push({ path: url.pathname, csrf: request.headers()['x-xsrf-token'] });
      const id = Number(url.pathname.split('/').at(-1));
      if (id === 1 && failSelfDeactivation) return route.fulfill({ status: 422, json: { eroare: 'Nu poate fi dezactivat ultimul cont Admin activ.', cod: 'last_active_admin' } });
      const index = accountRows.findIndex((account) => account.id === id);
      if (index === -1) return route.fulfill({ status: 404, json: { eroare: 'Contul nu mai este activ.', cod: 'account_not_active' } });
      accountRows.splice(index, 1);
      return route.fulfill({ status: 204, body: '' });
    }
    if (request.method() === 'GET' && url.pathname.endsWith('/permissions')) {
      const id = Number(url.pathname.split('/').at(-2));
      return route.fulfill({ json: { permissions: permissions.get(id) || [] } });
    }
    return route.fulfill({ status: 404, json: { eroare: 'Rota de test necunoscută.' } });
  });
  await page.route('**/api/admin/permissions', async (route) => {
    const request = route.request();
    const payload = request.postDataJSON();
    writes.push({ method: request.method(), payload, csrf: request.headers()['x-xsrf-token'] });
    if (request.method() === 'PUT' && payload.physical_dossier_id === 13 && failOnce.has(13)) {
      failOnce.delete(13);
      return route.fulfill({ status: 500, json: { eroare: 'Modificarea nu a putut fi salvată.' } });
    }
    const targetIds = payload.target_type === 'role' ? [2, 3] : [payload.user_id];
    for (const id of targetIds) {
      const rows = permissions.get(id);
      const row = rows.find((item) => item.physical_dossier_id === payload.physical_dossier_id);
      if (!row) continue;
      if (request.method() === 'DELETE' && payload.target_type === 'role') row.role_permission = null;
      else if (request.method() === 'DELETE') row.individual_override = null;
      else if (payload.target_type === 'role') row.role_permission = payload.allowed;
      else row.individual_override = payload.allowed;
      row.effective_allowed = (row.individual_override ?? row.role_permission ?? false) === true;
    }
    return request.method() === 'DELETE' ? route.fulfill({ status: 204, body: '' }) : route.fulfill({ json: { updated: true } });
  });
  await page.goto('/admin');
  if (userRole === 'admin') await expect(page.getByRole('heading', { name: 'Administrare' })).toBeVisible();
  else await expect(page.getByRole('heading', { name: 'Căutare în arhivă' })).toBeVisible();
  return { writes, permissions, accountPosts, accountDeletes, dossierListRequests };
}

test('Admin can deactivate an account after confirmation and its account row disappears', async ({ page, context }) => {
  const { accountDeletes } = await installAdminApi(page, context);
  await page.getByRole('button', { name: 'Detalii' }).nth(1).click();
  await page.getByRole('button', { name: 'Șterge cont' }).click();
  const confirmation = page.getByRole('alertdialog', { name: 'Șterge contul?' });
  await expect(confirmation).toContainText('sesiunile vor fi revocate');
  await confirmation.getByRole('button', { name: 'Șterge contul' }).click();
  await expect(page.getByRole('row').filter({ hasText: 'ana' })).toHaveCount(0);
  await expect(page.getByRole('status')).toContainText('Contul a fost dezactivat');
  expect(accountDeletes).toEqual([{ path: '/api/admin/accounts/2', csrf: 'synthetic-csrf' }]);
});

test('deactivating the signed-in Admin clears the browser session', async ({ page, context }) => {
  const { accountDeletes } = await installAdminApi(page, context);
  await page.getByRole('button', { name: 'Detalii' }).first().click();
  await page.getByRole('button', { name: 'Șterge cont' }).click();
  const confirmation = page.getByRole('alertdialog', { name: 'Șterge contul?' });
  await confirmation.getByRole('button', { name: 'Șterge contul' }).click();
  await expect(page).toHaveURL(/\/login$/);
  await expect(page.getByRole('heading', { name: 'Autentificare' })).toBeVisible();
  expect(accountDeletes).toEqual([{ path: '/api/admin/accounts/1', csrf: 'synthetic-csrf' }]);
});

test('last active Admin deletion shows the server refusal and keeps the account', async ({ page, context }) => {
  const { accountDeletes } = await installAdminApi(page, context, 'admin', true);
  await page.getByRole('button', { name: 'Detalii' }).first().click();
  await page.getByRole('button', { name: 'Șterge cont' }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Șterge contul' }).click();
  await expect(page.getByRole('status')).toContainText('Nu poate fi dezactivat ultimul cont Admin activ');
  await expect(page.getByRole('row').filter({ hasText: 'admin' })).toHaveCount(1);
  expect(accountDeletes).toHaveLength(1);
});

test('Admin accounts show details and submit explicit identity fields through the session API', async ({ page, context }) => {
  const { writes, accountPosts } = await installAdminApi(page, context);
  if ((page.viewportSize()?.width || 1600) <= 639) {
    await page.getByRole('button', { name: 'Deschide meniul' }).click();
    await page.getByRole('navigation', { name: 'Navigare principală' }).getByRole('button', { name: 'Administrare' }).click();
  }
  await expect(page).toHaveURL(/\/admin$/);
  await expect(page.getByRole('row').filter({ hasText: 'ana' })).toContainText('Cititor');
  await page.getByRole('button', { name: 'Detalii' }).nth(1).click();
  const details = page.getByRole('dialog');
  await expect(details).toContainText('Nume complet');
  await expect(details).toContainText('ana@example.test');
  await details.getByRole('button', { name: 'Închide' }).click();
  await page.getByRole('button', { name: 'Cont nou' }).click();
  const form = page.getByRole('dialog', { name: 'Cont nou' });
  await form.getByLabel('Nume complet').fill('Nume Test');
  await form.getByLabel('Email').fill('nou@example.test');
  await form.getByLabel('Nume de utilizator').fill('admin');
  await form.getByLabel('Parolă inițială').fill('Synthetic-Password1!');
  await expect(form).toContainText(/minimum 12 caractere/i);
  await form.getByLabel('Rol', { exact: true }).selectOption('arhivar');
  await form.getByRole('button', { name: 'Creează cont' }).click();
  await expect(form.getByText('Numele de utilizator este deja folosit. Alegeți alt nume de utilizator.')).toBeVisible();
  await expect(form.getByLabel('Nume complet')).toHaveValue('Nume Test');
  await form.getByLabel('Nume de utilizator').fill('nou');
  await form.getByRole('button', { name: 'Creează cont' }).click();
  await expect(page.getByRole('status')).toContainText('Contul a fost creat.');
  expect(writes).toEqual([]);
  expect(accountPosts[1]).toMatchObject({ name: 'Nume Test', email: 'nou@example.test', username: 'nou', password: 'Synthetic-Password1!', role: 'arhivar', csrf: 'synthetic-csrf' });
  expect(accountPosts[1]).not.toHaveProperty('id');
  await expect(page.getByRole('row').filter({ hasText: 'nou' })).toContainText('Arhivar');
  await page.getByRole('tab', { name: 'Drepturi de acces' }).click();
  await expect(page.getByLabel('Gestionează accesul pentru')).toHaveValue('');
});

test('new account form blocks each password policy violation before sending the request', async ({ page, context }) => {
  const { accountPosts } = await installAdminApi(page, context);
  await page.getByRole('button', { name: 'Cont nou' }).click();
  const form = page.getByRole('dialog', { name: 'Cont nou' });
  await form.getByLabel('Nume complet').fill('Test Policy');
  await form.getByLabel('Email').fill('policy@example.test');
  await form.getByLabel('Nume de utilizator').fill('policy');
  const password = form.getByLabel('Parolă inițială');
  await expect(form).not.toContainText('72 de octeți în UTF-8');

  for (const invalid of ['Abcd1!xyz', 'synthetic-password1!', 'SYNTHETIC-PASSWORD1!', 'Synthetic-Password!!', 'SyntheticPassword123', `${'A'.repeat(70)}1!a`, `${'Ä'.repeat(36)}a1!`]) {
    await password.fill(invalid);
    await form.getByRole('button', { name: 'Creează cont' }).click();
    await expect(form.locator('.admin-field-error')).toBeVisible();
  }

  expect(accountPosts).toHaveLength(0);
  const maximumPassword = `${'A'.repeat(69)}a1!`;
  await password.fill(maximumPassword);
  await form.getByRole('button', { name: 'Creează cont' }).click();
  await expect(page.getByRole('status')).toContainText('Contul a fost creat.');
  expect(accountPosts).toHaveLength(1);
  expect(accountPosts[0].password).toBe(maximumPassword);
});

test('Cititor access honors inheritance and restore actions while mutations keep CSRF', async ({ page, context }) => {
  const { writes, dossierListRequests } = await installAdminApi(page, context);
  await page.getByRole('tab', { name: 'Drepturi de acces' }).click();
  const target = page.getByLabel('Gestionează accesul pentru');
  const dossierListResponse = page.waitForResponse((response) => new URL(response.url()).pathname === '/api/physical-dossiers');
  await target.selectOption('2');
  await dossierListResponse;
  expect(dossierListRequests).toContain('/api/physical-dossiers');
  await expect(page.getByText('Dosar nr. 002/2024')).toBeVisible();
  await expect(page.getByText('Dosar nr. 001/2024')).toHaveCount(0);
  await page.getByRole('button', { name: 'Adaugă dosar' }).click();
  const add = page.getByRole('dialog', { name: 'Adaugă dosare' });
  const search = add.getByRole('searchbox', { name: 'Caută dosare de adăugat' });
  await expect(add.getByRole('checkbox')).toHaveCount(0);
  await search.fill('001/2024');
  await add.getByRole('checkbox', { name: /Dosar nr\. 001\/2024/ }).check();
  await add.getByRole('button', { name: 'Adaugă', exact: true }).click();
  await expect(add).toBeHidden();
  expect(writes.at(-1)).toMatchObject({ method: 'DELETE', payload: { physical_dossier_id: 11, target_type: 'user', user_id: 2 }, csrf: 'synthetic-csrf' });
  await expect(page.getByText('Dosar nr. 001/2024')).toBeVisible();
  const dossier = page.locator('.permission-card').filter({ hasText: 'Dosar nr. 001/2024' });
  await dossier.getByRole('button', { name: 'Elimină accesul' }).click();
  await expect(page.getByText('Dosar nr. 001/2024')).toHaveCount(0);
  expect(writes.at(-1)).toMatchObject({ method: 'PUT', payload: { physical_dossier_id: 11, target_type: 'user', user_id: 2, allowed: false }, csrf: 'synthetic-csrf' });
});

test('general Cititor permission is confirmed once for a batch and retains individual overrides', async ({ page, context }, info) => {
  const { writes, permissions } = await installAdminApi(page, context);
  await page.getByRole('tab', { name: 'Drepturi de acces' }).click();
  await page.getByLabel('Gestionează accesul pentru').selectOption('all');
  await expect(page.locator('.permission-card')).toHaveCount(1);
  await expect(page.locator('.permission-card')).toContainText('Dosar nr. 001/2024');
  await page.getByRole('button', { name: 'Adaugă dosar' }).click();
  const add = page.getByRole('dialog', { name: 'Adaugă dosare' });
  await add.getByRole('searchbox', { name: 'Caută dosare de adăugat' }).fill('2024');
  await add.getByRole('checkbox', { name: /Dosar nr\. 002\/2024/ }).check();
  await add.getByRole('checkbox', { name: /Dosar nr\. 003\/2024/ }).check();
  await add.getByRole('button', { name: 'Adaugă', exact: true }).click();
  const confirmation = page.getByRole('alertdialog', { name: 'Acordă acces general' });
  await expect(confirmation).toContainText('Se va acorda acces general la 2 dosare.');
  await expect(confirmation).toContainText('Permisiunile individuale rămân neschimbate');
  await page.screenshot({ path: `/app/screens/DS-006.${info.project.name}.batch-confirmation.png`, fullPage: true, scale: 'css' });
  await confirmation.getByRole('button', { name: 'Confirmă' }).click();
  await expect(add).toBeVisible();
  await expect(page.getByRole('alertdialog')).toHaveCount(0);
  await expect(add.getByRole('status')).toContainText('1 dosar adăugat. 1 dosar nu a putut fi actualizat.');
  expect(writes.filter((item) => item.method === 'PUT' && item.payload.target_type === 'role')).toHaveLength(2);
  expect(writes.map((item) => item.payload.physical_dossier_id)).toEqual([12, 13]);
  expect(permissions.get(2).find((row) => row.physical_dossier_id === 12).individual_override).toBe(true);
  expect(permissions.get(3).find((row) => row.physical_dossier_id === 12).individual_override).toBe(null);
  await add.getByRole('button', { name: 'Renunță' }).click();
  await page.locator('.permission-card').filter({ hasText: 'Dosar nr. 002/2024' }).getByRole('button', { name: 'Elimină accesul' }).click();
  const remove = page.getByRole('alertdialog', { name: 'Elimină accesul general' });
  await expect(remove).toContainText('Permisiunile individuale rămân neschimbate');
  await remove.getByRole('button', { name: 'Elimină accesul' }).click();
  await expect(page.locator('.permission-card').filter({ hasText: 'Dosar nr. 002/2024' })).toHaveCount(0);
  expect(writes.at(-1)).toMatchObject({ method: 'DELETE', payload: { physical_dossier_id: 12, target_type: 'role', role: 'cititor' } });
  expect(permissions.get(2).find((row) => row.physical_dossier_id === 12).individual_override).toBe(true);
});

test('non-Admin sessions cannot render the Admin Screen', async ({ page, context }) => {
  await installAdminApi(page, context, 'arhivar');
  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByRole('heading', { name: 'Căutare în arhivă' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Administrare' })).toHaveCount(0);
});

test('multi-dossier additions keep successes and allow a failed-only retry', async ({ page, context }) => {
  const { writes } = await installAdminApi(page, context);
  await page.getByRole('tab', { name: 'Drepturi de acces' }).click();
  await page.getByLabel('Gestionează accesul pentru').selectOption('2');
  await page.getByRole('button', { name: 'Adaugă dosar' }).click();
  const add = page.getByRole('dialog', { name: 'Adaugă dosare' });
  await add.getByRole('searchbox', { name: 'Caută dosare de adăugat' }).fill('2024');
  const inheritedDeny = add.getByRole('checkbox', { name: /Dosar nr\. 001\/2024/ });
  const explicitAllow = add.getByRole('checkbox', { name: /Dosar nr\. 003\/2024/ });
  await inheritedDeny.check();
  await explicitAllow.check();
  await add.getByRole('button', { name: 'Adaugă', exact: true }).click();
  await expect(add).toBeVisible();
  await expect(add.getByRole('checkbox', { name: /Dosar nr\. 001\/2024/ })).toHaveCount(0);
  await expect(explicitAllow).toBeChecked();
  await expect(add.getByRole('status')).toContainText('1 dosar adăugat. 1 dosar nu a putut fi actualizat.');
  await expect(add.locator('.admin-field-error')).toContainText('Modificarea nu a putut fi salvată.');
  expect(writes.some((item) => item.method === 'DELETE' && item.payload.physical_dossier_id === 11)).toBe(true);
  await add.getByRole('button', { name: 'Adaugă', exact: true }).click();
  await expect(add).toBeHidden();
  expect(writes.filter((item) => item.payload.physical_dossier_id === 13)).toHaveLength(2);
  await expect(page.locator('.permission-card').filter({ hasText: 'Dosar nr. 003/2024' })).toBeVisible();
});

test('DS-006 is usable at desktop and mobile widths and captures both themes', async ({ page, context }, info) => {
  await installAdminApi(page, context);
  const mobile = info.project.name.startsWith('mobile');
  await page.setViewportSize(mobile ? { width: 320, height: 740 } : { width: 1600, height: 900 });
  await page.screenshot({ path: `/app/screens/DS-006.${info.project.name}.accounts.png`, fullPage: true, scale: 'css' });
  await page.getByRole('button', { name: 'Detalii' }).nth(1).click();
  await page.screenshot({ path: `/app/screens/DS-006.${info.project.name}.account-deactivation.png`, fullPage: true, scale: 'css' });
  await page.getByRole('button', { name: 'Șterge cont' }).click();
  await page.screenshot({ path: `/app/screens/DS-006.${info.project.name}.account-deactivation-confirmation.png`, fullPage: true, scale: 'css' });
  await page.getByRole('button', { name: 'Renunță' }).click();
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Cont nou' }).click();
  await page.screenshot({ path: `/app/screens/DS-006.${info.project.name}.account-form.png`, fullPage: true, scale: 'css' });
  await page.keyboard.press('Escape');
  const permissionsTab = page.getByRole('tab', { name: 'Drepturi de acces' });
  await page.getByRole('tab', { name: 'Utilizatori' }).focus();
  await page.keyboard.press('ArrowRight');
  await expect(permissionsTab).toBeFocused();
  await page.keyboard.press('Enter');
  await page.getByLabel('Gestionează accesul pentru').selectOption('2');
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(await page.evaluate(() => innerWidth));
  await page.screenshot({ path: `/app/screens/DS-006.${info.project.name}.permissions.png`, fullPage: true, scale: 'css' });
  await page.getByRole('button', { name: 'Adaugă dosar' }).click();
  await page.getByRole('searchbox', { name: 'Caută dosare de adăugat' }).fill('001/2024');
  await page.screenshot({ path: `/app/screens/DS-006.${info.project.name}.add.png`, fullPage: true, scale: 'css' });
});
