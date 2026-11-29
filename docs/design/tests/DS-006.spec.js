import { test, expect } from '@playwright/test';
const mock = new URL('../mocks/DS-006.html', import.meta.url).href;
const placeholder = 'Caută după număr sau indicativ arhivistic';

async function openTab(page, name) {
  await page.getByRole('tab', { name }).click();
  return page.getByRole('tabpanel', { name });
}

async function openAddModal(page, permissions) {
  await permissions.getByRole('button', { name: 'Adaugă dosar' }).click();
  return page.getByRole('dialog', { name: 'Adaugă dosare' });
}

test('renders compact admin sections at desktop and mobile sizes in both themes', async ({ page }, info) => {
  const mobile = info.project.name.startsWith('mobile');
  await page.setViewportSize(mobile ? { width: 320, height: 800 } : { width: 1440, height: 900 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto(mock);
  await expect(page.getByRole('navigation', { name: 'Navigare între machete de design' })).toBeVisible();
  await expect(page.getByText('NUMAI PENTRU REVIZUIREA DESIGNULUI · nu face parte din aplicație')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Administrare', level: 1 })).toBeVisible();
  const accounts = page.getByRole('tabpanel', { name: 'Utilizatori' });
  await expect(accounts.getByRole('row')).toHaveCount(5);
  await expect(accounts.getByRole('columnheader')).toHaveText(['Nume de utilizator', 'Rol']);
  await expect(accounts.getByText('Cititor', { exact: true })).toHaveCount(2);
  await expect(accounts.getByText('Admin', { exact: true })).toBeVisible();
  await expect(accounts.getByText('Arhivar', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Utilizator nou' })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(await page.evaluate(() => innerWidth));

  if (mobile) {
    if (info.project.name.endsWith('dark')) await page.getByLabel('Mod întunecat').click();
    await page.screenshot({ path: `/app/screens/DS-006.mobile-${info.project.name.endsWith('dark') ? 'dark' : 'light'}.png`, fullPage: true, scale: 'css' });
  } else if (info.project.name === 'desktop-light') {
    await page.screenshot({ path: '/app/screens/DS-006.light.png', fullPage: true, scale: 'css' });
    await page.getByLabel('Mod întunecat').click();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
    await page.screenshot({ path: '/app/screens/DS-006.dark.png', fullPage: true, scale: 'css' });
  }
});

test('account details show all identity fields and creation validates duplicates then succeeds', async ({ page }) => {
  await page.goto(mock);
  const accounts = page.getByRole('tabpanel', { name: 'Utilizatori' });
  await accounts.getByRole('button', { name: 'Detalii' }).first().click();
  const detail = page.getByRole('dialog', { name: 'ana.ionescu' });
  for (const text of ['Nume complet', 'Ana Ionescu', 'Email', 'ana.ionescu@cabinet.ro', 'Nume de utilizator', 'Rol', 'Cititor']) await expect(detail).toContainText(text);
  await page.keyboard.press('Escape');
  await accounts.getByRole('button', { name: 'Utilizator nou' }).click();
  const dialog = page.getByRole('dialog', { name: 'Cont nou' });
  for (const label of ['Nume complet', 'Email', 'Nume de utilizator', 'Parolă inițială', 'Rol']) await expect(dialog.getByLabel(label, { exact: true })).toBeVisible();
  await expect(dialog.locator('#new-password')).toHaveAttribute('type', 'password');
  await expect(dialog.getByText('ID cont')).toHaveCount(0);
  await dialog.getByLabel('Nume complet').fill('Nume păstrat');
  await dialog.getByLabel('Email').fill('ana.ionescu@cabinet.ro');
  await dialog.getByLabel('Nume de utilizator').fill('ana.ionescu');
  await dialog.getByLabel('Parolă inițială').fill('parola-sintetica');
  await dialog.getByLabel('Rol', { exact: true }).selectOption('cititor');
  await dialog.getByRole('button', { name: 'Creează cont' }).click();
  await expect(dialog.locator('#email-error')).toHaveText('Acest email este deja folosit.');
  await expect(dialog.locator('#username-error')).toHaveText('Acest nume de utilizator este deja folosit.');
  await expect(dialog.getByLabel('Nume complet')).toHaveValue('Nume păstrat');
  await expect(dialog.getByLabel('Parolă inițială')).toHaveValue('parola-sintetica');
  await dialog.getByLabel('Email').fill('nou@cabinet.ro');
  await dialog.getByLabel('Nume de utilizator').fill('cititor.nou');
  await dialog.getByRole('button', { name: 'Creează cont' }).click();
  await expect(dialog).toBeHidden();
  await expect(accounts.getByRole('row')).toHaveCount(6);
  await expect(accounts.getByRole('row').last()).toContainText('cititor.nou');
  await expect(accounts.getByRole('row').last()).toContainText('Cititor');
  await expect(accounts.getByRole('status')).toHaveText('Modificarea a fost aplicată în această previzualizare locală.');
  await expect(accounts.getByRole('button', { name: /reset|dezactiv|editeaz/i })).toHaveCount(0);
});

test('administration has only the user and access-management tabs', async ({ page }) => {
  await page.goto(mock);
  const tabs = page.getByRole('tablist', { name: 'Secțiuni de administrare' });
  await expect(tabs.getByRole('tab')).toHaveText(['Utilizatori', 'Drepturi de acces']);
  await expect(page.locator('[role="tabpanel"]')).toHaveCount(2);
  await expect(page.getByRole('tab', { name: 'Dosare fizice' })).toHaveCount(0);
  const access = await openTab(page, 'Drepturi de acces');
  await access.getByLabel('Gestionează accesul pentru').selectOption('reader:1');
  await expect(access.getByRole('searchbox', { name: 'Caută dosare accesibile' })).toBeVisible();
  await expect(access.getByRole('button', { name: 'Adaugă dosar' })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(await page.evaluate(() => innerWidth));
});

test('requires an explicit Cititor target and shows only accessible dossiers with independent search', async ({ page }, info) => {
  await page.setViewportSize(info.project.name.startsWith('mobile') ? { width: 320, height: 800 } : { width: 1440, height: 900 });
  await page.goto(mock);
  const permissions = await openTab(page, 'Drepturi de acces');
  await expect(permissions.getByLabel('Gestionează accesul pentru')).toHaveValue('');
  await expect(permissions.getByRole('heading', { name: 'Dosare accesibile' })).toBeHidden();
  const target = permissions.getByLabel('Gestionează accesul pentru');
  await target.selectOption('reader:1');
  const accessibleSearch = permissions.getByRole('searchbox', { name: 'Caută dosare accesibile' });
  let modal = await openAddModal(page, permissions);
  const addSearch = modal.getByRole('searchbox', { name: placeholder });
  await expect(accessibleSearch).toHaveAttribute('placeholder', placeholder);
  await expect(addSearch).toHaveAttribute('placeholder', placeholder);
  await expect(permissions.getByText('Dosar nr. 029/02014')).toHaveCount(0);
  await expect(permissions.locator('.permission-card')).toHaveCount(3);
  await expect(modal.locator('#add-results .choice')).toHaveCount(3);
  await expect(modal.getByText('Dosare selectate: 0')).toBeVisible();
  await expect(modal.getByRole('button', { name: 'Renunță' })).toBeVisible();
  await expect(modal.getByRole('button', { name: 'Adaugă', exact: true })).toBeDisabled();
  await addSearch.fill('DOSAR NR. 004');
  await expect(modal.locator('#add-results .choice')).toHaveCount(1);
  await expect(modal.locator('#add-results')).toContainText('Dosar nr. 004/2022');
  await expect(modal.locator('#add-results')).not.toContainText('Dosar nr. 004/2024');
  await modal.getByRole('checkbox', { name: /Dosar nr\. 004\/2022/ }).check();
  await expect(modal.getByText('Dosare selectate: 1')).toBeVisible();
  await addSearch.fill('fără potrivire');
  await expect(modal.locator('#add-no-match')).toBeVisible();
  await expect(modal.getByText('Dosare selectate: 1')).toBeVisible();
  await addSearch.fill('004/2022');
  await expect(modal.getByRole('checkbox', { name: /Dosar nr\. 004\/2022/ })).toBeChecked();
  await page.keyboard.press('Escape');
  await expect(modal).toBeHidden();
  await accessibleSearch.fill('succesiuni');
  await expect(permissions.locator('.permission-card')).toHaveCount(1);
  await expect(permissions.locator('.permission-card').filter({ hasText: 'Dosar nr. 004/2024' })).toBeVisible();
  await accessibleSearch.fill('nimic');
  await expect(permissions.locator('#accessible-no-match')).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(await page.evaluate(() => innerWidth));
});

test('individual readers can reset all overrides with explicit partial-failure recovery', async ({ page }, info) => {
  await page.goto(mock);
  const permissions = await openTab(page, 'Drepturi de acces');
  const target = permissions.getByLabel('Gestionează accesul pentru');
  const reset = permissions.getByRole('button', { name: 'Restabilește accesul general' });
  await expect(reset).toBeHidden();
  await target.selectOption('reader:1');
  await expect(reset).toBeVisible();
  await expect(permissions.locator('.permission-card')).toHaveCount(3);
  await expect(permissions.getByRole('button', { name: 'Acces general' })).toHaveCount(0);
  await expect(permissions.locator('.permission-card').getByRole('button', { name: 'Elimină accesul' })).toHaveCount(3);
  const heading = permissions.getByRole('heading', { name: 'Dosare accesibile' });
  await expect(heading.locator('..')).toContainText('Adaugă dosar');
  const modal = await openAddModal(page, permissions);
  const addSearch = modal.getByRole('searchbox', { name: placeholder });
  await addSearch.fill('029/02014');
  await modal.getByRole('checkbox', { name: /Dosar nr\. 029\/02014/ }).check();
  const apply = modal.getByRole('button', { name: 'Adaugă', exact: true });
  await expect(apply).toBeEnabled();
  await apply.click();
  await expect(modal).toBeHidden();
  await expect(permissions.locator('.permission-card').filter({ hasText: 'Dosar nr. 029/02014' })).toBeVisible();
  await expect(permissions.locator('#permission-status')).toContainText('1 dosar adăugat cu succes.');
  await expect(permissions.getByRole('button', { name: 'Acces general' })).toHaveCount(0);
  await reset.click();
  const confirm = page.getByRole('dialog', { name: 'Restabilește accesul general' });
  await expect(confirm).toContainText('toate cele 3 permisiuni individuale');
  await expect(confirm).toContainText('un dosar permis general va deveni accesibil');
  await expect(confirm).toContainText('un dosar fără acces general va deveni inaccesibil');
  await expect(confirm).toContainText('Setările generale ale Cititorilor rămân neschimbate');
  await expect(confirm).toContainText('cele reușite se păstrează');
  if (info.project.name === 'desktop-light') {
    await page.screenshot({ path: '/app/screens/DS-006.permissions-reset-confirm.light.png', fullPage: true, scale: 'css' });
    await page.keyboard.press('Escape');
    await page.getByLabel('Mod întunecat').click();
    await reset.click();
    await expect(confirm).toBeVisible();
    await page.screenshot({ path: '/app/screens/DS-006.permissions-reset-confirm.dark.png', fullPage: true, scale: 'css' });
  }
  await confirm.getByRole('button', { name: 'Restabilește accesul general' }).click();
  const status = permissions.locator('#reset-status');
  await expect(status).toContainText('2 permisiuni individuale eliminate');
  await expect(status).toContainText('Dosar nr. 004/2022');
  await expect(status).toContainText('a rămas neschimbată');
  await expect(reset).toBeVisible();
  await expect(permissions.locator('.permission-card').filter({ hasText: 'Dosar nr. 004/2024' })).toHaveCount(0);
  await expect(permissions.locator('.permission-card').filter({ hasText: 'Dosar nr. 120/2025' })).toBeVisible();
  await expect(permissions.locator('.permission-card').filter({ hasText: 'Dosar nr. 029/02014' })).toBeVisible();
  if (info.project.name === 'desktop-light') {
    await page.getByLabel('Mod luminos').click();
    await page.screenshot({ path: '/app/screens/DS-006.permissions-reset-partial.light.png', fullPage: true, scale: 'css' });
    await page.getByLabel('Mod întunecat').click();
    await page.screenshot({ path: '/app/screens/DS-006.permissions-reset-partial.dark.png', fullPage: true, scale: 'css' });
    await page.getByLabel('Mod luminos').click();
  }
  await reset.click();
  const retryConfirm = page.getByRole('dialog', { name: 'Restabilește accesul general' });
  await expect(retryConfirm).toContainText('Se va elimina permisiunea individuală');
  await retryConfirm.getByRole('button', { name: 'Restabilește accesul general' }).click();
  await expect(reset).toBeHidden();
  await expect(status).toContainText('Accesul general a fost restabilit pentru Ana Ionescu');
  await expect(permissions.locator('.permission-card').filter({ hasText: 'Dosar nr. 004/2024' })).toHaveCount(0);
  await expect(permissions.locator('.permission-card').filter({ hasText: 'Dosar nr. 004/2022' })).toBeVisible();
  await expect(permissions.locator('.permission-card').filter({ hasText: 'Dosar nr. 031/2021' })).toHaveCount(0);
  await target.selectOption('all');
  await expect(reset).toBeHidden();
});

test('general access changes are confirmed and individual overrides remain unchanged', async ({ page }) => {
  await page.goto(mock);
  const permissions = await openTab(page, 'Drepturi de acces');
  const target = permissions.getByLabel('Gestionează accesul pentru');
  await target.selectOption('all');
  const addModal = await openAddModal(page, permissions);
  const search = addModal.getByRole('searchbox', { name: placeholder });
  await search.fill('Dosar nr. 031/2021');
  await addModal.getByRole('checkbox', { name: /Dosar nr\. 031\/2021/ }).check();
  await addModal.getByRole('button', { name: 'Adaugă', exact: true }).click();
  const confirm = page.getByRole('dialog', { name: 'Acordă acces general' });
  await expect(confirm).toContainText('Permisiunile individuale rămân neschimbate');
  await confirm.getByRole('button', { name: 'Confirmă' }).click();
  await expect(addModal).toBeHidden();
  await expect(permissions.locator('.permission-card').filter({ hasText: 'Dosar nr. 031/2021' })).toBeVisible();
  await expect(permissions.locator('#permission-status')).toContainText('1 dosar adăugat cu succes.');
  const card=permissions.locator('.permission-card').filter({hasText:'Dosar nr. 031/2021'});
  await card.getByRole('button', { name: 'Elimină accesul' }).click();
  const remove=page.getByRole('dialog',{name:'Elimină accesul general'});
  await expect(remove).toContainText('Permisiunile individuale rămân neschimbate');
  await remove.getByRole('button',{name:'Elimină accesul'}).click();
  await expect(card).toHaveCount(0);
  await target.selectOption('reader:1');
  await expect(permissions.locator('.permission-card').filter({hasText:'Dosar nr. 031/2021'})).toBeVisible();
});

test('individual additions keep a failed dossier selected in the open modal', async ({ page }) => {
  await page.goto(mock);
  const permissions = await openTab(page, 'Drepturi de acces');
  await permissions.getByLabel('Gestionează accesul pentru').selectOption('reader:2');
  const modal = await openAddModal(page, permissions);
  const search = modal.getByRole('searchbox', { name: placeholder });
  await search.fill('004/2024');
  const dossier = modal.getByRole('checkbox', { name: /Dosar nr\. 004\/2024/ });
  await dossier.check();
  await modal.getByRole('button', { name: 'Adaugă', exact: true }).click();
  await expect(modal).toBeVisible();
  await expect(modal.getByText('Dosare selectate: 1')).toBeVisible();
  await expect(dossier).toBeChecked();
  await expect(modal.locator('#add-status')).toContainText('1 dosar nu a putut fi actualizat.');
  await expect(modal.locator('.choice-error')).toContainText('Nu s-a putut adăuga Dosar nr. 004/2024');
  await modal.getByRole('button', { name: 'Adaugă', exact: true }).click();
  await expect(modal).toBeHidden();
  await expect(permissions.locator('.permission-card').filter({ hasText: 'Dosar nr. 004/2024' })).toBeVisible();
  await expect(permissions.locator('#permission-status')).toContainText('1 dosar adăugat cu succes.');
});

test('multi-select additions keep successful items and allow failed-only retry', async ({ page }, info) => {
  await page.goto(mock);
  const permissions = await openTab(page, 'Drepturi de acces');
  await permissions.getByLabel('Gestionează accesul pentru').selectOption('all');
  let addModal=await openAddModal(page,permissions);
  let search=addModal.getByRole('searchbox',{name:placeholder});
  await search.fill('Dosar nr.');
  await addModal.getByRole('checkbox',{name:/Dosar nr\. 004\/2024/}).check();
  await addModal.getByRole('checkbox',{name:/Dosar nr\. 18\/2019/}).check();
  const apply=addModal.getByRole('button',{name:'Adaugă',exact:true});
  await apply.click();
  const batchConfirm=page.getByRole('dialog',{name:'Acordă acces general'});
  await expect(batchConfirm).toContainText('2 dosare.');
  await expect(page.getByRole('dialog',{name:'Acordă acces general'})).toHaveCount(1);
  await batchConfirm.getByRole('button',{name:'Confirmă'}).click();
  addModal=page.getByRole('dialog',{name:'Adaugă dosare'});
  await expect(page.getByRole('dialog',{name:'Acordă acces general'})).toHaveCount(0);
  await expect(addModal).toBeVisible();
  search=addModal.getByRole('searchbox',{name:placeholder});
  await expect(permissions.locator('.permission-card').filter({ hasText: 'Dosar nr. 18/2019' })).toBeVisible();
  await expect(permissions.locator('.permission-card').filter({hasText:'Dosar nr. 004/2024'})).toHaveCount(0);
  await expect(addModal.locator('#add-status')).toContainText('1 dosar adăugat. 1 dosar nu a putut fi actualizat.');
  await expect(addModal.getByRole('checkbox',{name:/Dosar nr\. 004\/2024/})).toBeChecked();
  await expect(addModal.getByRole('checkbox',{name:/Dosar nr\. 18\/2019/})).toHaveCount(0);
  await expect(addModal.locator('.choice-error')).toContainText('Nu s-a putut acorda acces general la Dosar nr. 004/2024');
  if(info.project.name==='desktop-light') {
    await page.screenshot({path:'/app/screens/DS-006.add-modal-partial.light.png',fullPage:true,scale:'css'});
    await page.locator('#theme-toggle').evaluate(button=>button.click());
    await page.screenshot({path:'/app/screens/DS-006.add-modal-partial.dark.png',fullPage:true,scale:'css'});
    await page.locator('#theme-toggle').evaluate(button=>button.click());
  }
  await search.fill('Dosar nr. 004/2024');
  await expect(addModal.getByRole('checkbox',{name:/Dosar nr\. 004\/2024/})).toBeChecked();
  await addModal.getByRole('button',{name:'Adaugă',exact:true}).click();
  await page.getByRole('dialog',{name:'Acordă acces general'}).getByRole('button',{name:'Confirmă'}).click();
  await expect(addModal).toBeHidden();
  await expect(permissions.locator('.permission-card').filter({hasText:'Dosar nr. 004/2024'})).toBeVisible();
  await expect(permissions.locator('#permission-status')).toContainText('1 dosar adăugat cu succes.');
});

test('supports empty, loading, error, success, long, one and many account preview states locally', async ({ page }, info) => {
  const outgoing=[];
  page.on('request',request=>{if(!request.url().startsWith('file:'))outgoing.push(request.url());});
  await page.addInitScript(()=>{window.fetch=()=>{throw new Error('Unexpected network request');};Storage.prototype.setItem=()=>{throw new Error('Unexpected persistence');};});
  await page.goto(mock);
  const accounts=page.getByRole('tabpanel',{name:'Utilizatori'}),state=page.getByLabel('Stare pentru previzualizare');
  for(const [value,copy] of [['empty',''],['loading','Se încarcă lista de conturi…'],['error','Lista nu s-a putut actualiza. Încearcă din nou.'],['success','Modificarea a fost aplicată în această previzualizare locală.'],['long','Utilizator cu nume complet extins pentru verificarea adaptării la text lung.'],['one',''],['many','']]){
    await state.selectOption(value);
    await expect(accounts).toHaveAttribute('data-state',value);
    if(copy)await expect(accounts.getByRole('status')).toContainText(copy);else await expect(accounts.getByRole('status')).toBeHidden();
    if(value==='empty')await expect(accounts.getByText('Nu există utilizatori care să corespundă căutării. Schimbă criteriul sau adaugă un utilizator.')).toBeVisible();
    if(value==='one')await expect(accounts.getByRole('row')).toHaveCount(2);
    if(value==='many')expect(await accounts.getByRole('row').count()).toBeGreaterThan(5);
    expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(await page.evaluate(()=>innerWidth));
    if(info.project.name==='desktop-light'&&['empty','error','long'].includes(value)){
      await page.screenshot({path:`/app/screens/DS-006.${value}.light.png`,fullPage:true,scale:'css'});
      await page.getByLabel('Mod întunecat').click();
      await page.screenshot({path:`/app/screens/DS-006.${value}.dark.png`,fullPage:true,scale:'css'});
      await page.getByLabel('Mod luminos').click();
    }
  }
  expect(outgoing).toEqual([]);
});

test('keyboard focus and touch controls remain usable without horizontal overflow', async ({ page }, info) => {
  await page.setViewportSize(info.project.name.startsWith('mobile')?{width:320,height:800}:{width:1440,height:900});
  await page.goto(mock);
  const tabs=page.getByRole('tablist',{name:'Secțiuni de administrare'});
  await tabs.getByRole('tab',{name:'Utilizatori'}).focus();
  await page.keyboard.press('ArrowRight');
  await expect(tabs.getByRole('tab',{name:'Drepturi de acces'})).toBeFocused();
  await page.keyboard.press('Enter');
  const button=page.getByRole('tab',{name:'Drepturi de acces'});
  await button.hover();
  await expect(button).toHaveCSS('color',await page.locator('html').getAttribute('data-theme')==='dark'?'rgb(248, 250, 252)':'rgb(7, 45, 92)');
  await page.mouse.down();
  await expect(button).toHaveCSS('background-color','rgb(242, 239, 233)');
  await page.mouse.up();
  await tabs.getByRole('tab',{name:'Utilizatori'}).focus();
  await page.keyboard.press('ArrowRight');
  await expect(button).toBeFocused();
  await expect(button).toHaveCSS('outline-style','solid');
  const permissions=await openTab(page,'Drepturi de acces');
  await permissions.getByLabel('Gestionează accesul pentru').selectOption('reader:1');
  const modal=await openAddModal(page,permissions);
  const addSearch=modal.getByRole('searchbox',{name:placeholder});
  await addSearch.fill('029/02014');
  await expect(modal.getByRole('button',{name:'Adaugă',exact:true})).toBeDisabled();
  await modal.getByRole('checkbox',{name:/Dosar nr\. 029\/02014/}).check();
  await expect(modal.getByRole('button',{name:'Adaugă',exact:true})).toBeEnabled();
  await page.keyboard.press('Escape');
  await expect(modal).toBeHidden();
  expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(await page.evaluate(()=>innerWidth));
});

test('captures user, access-management and add-modal views for review', async ({ page }, info) => {
  const mobile=info.project.name.startsWith('mobile');
  await page.setViewportSize(mobile?{width:320,height:800}:{width:1440,height:900});
  await page.goto(mock);
  const dark=info.project.name.endsWith('dark');
  if(dark)await page.getByLabel('Mod întunecat').click();
  const permissions=await openTab(page,'Drepturi de acces');
  await permissions.getByLabel('Gestionează accesul pentru').selectOption('reader:1');
  if(mobile) {
    await page.screenshot({path:`/app/screens/DS-006.permissions.mobile-${dark?'dark':'light'}.png`,fullPage:true,scale:'css'});
    const modal=await openAddModal(page,permissions);
    await modal.getByRole('searchbox',{name:placeholder}).fill('029/02014');
    await page.screenshot({path:`/app/screens/DS-006.add-modal.mobile-${dark?'dark':'light'}.png`,fullPage:true,scale:'css'});
  }
  else if(info.project.name==='desktop-light') {
    await page.screenshot({path:'/app/screens/DS-006.permissions.light.png',fullPage:true,scale:'css'});
    await page.getByLabel('Mod întunecat').click();
    await page.screenshot({path:'/app/screens/DS-006.permissions.dark.png',fullPage:true,scale:'css'});
    await page.getByLabel('Mod luminos').click();
  }
  if(!mobile&&info.project.name==='desktop-light') {
    const modal=await openAddModal(page,permissions);
    await modal.getByRole('searchbox',{name:placeholder}).fill('029/02014');
    await page.screenshot({path:'/app/screens/DS-006.add-modal.light.png',fullPage:true,scale:'css'});
    await page.locator('#theme-toggle').evaluate(button=>button.click());
    await page.screenshot({path:'/app/screens/DS-006.add-modal.dark.png',fullPage:true,scale:'css'});
  }
  expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(await page.evaluate(()=>innerWidth));
});
