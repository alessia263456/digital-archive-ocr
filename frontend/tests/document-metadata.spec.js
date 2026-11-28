import { expect, test } from '@playwright/test';

const currentMetadata = {
  document_id: 'doc-1', current_version_id: 'version-1', metadata_revision: 1,
  metadata: {
    act_date: '2026-11-27', act_number: '184', physical_dossier_id: 29,
    physical_dossier_number: '29/2026', inventory_number: 'INV-29/2026', tags: ['contract'],
    contract_expiry: '2031-11-20T00:00:00.000Z', dossier_resolution_date: null, deposit_date: null, deposit_release_date: null,
  },
  physical_dossier: { id: 29, physical_dossier_number: '29/2026', inventory_number: 'INV-29/2026' },
  nomenclature_entry: { id: 1 },
  nomenclature_entries: [{ id: 1, document_type: 'Contract', subtype: 'Mandat', storage_context: 'Standalone', archival_indicator: 'IA 1', retention_term: '10' }],
  compatible_dossiers: [{ id: 29, physical_dossier_number: '29/2026', inventory_number: 'INV-29/2026' }],
  retention: { status: 'calculated', computation_base: 'De la împlinirea termenului prevăzut în contract', base_date: '2031-11-20', retention_years: 10, first_eligible_date: '2041-01-01' },
};

async function signIn(page, role = 'admin') {
  await page.route('**/api/user', (route) => route.fulfill({ json: { id: 1, username: `staff-${role}`, role } }));
  await page.route('**/api/archive/browse', (route) => route.fulfill({ json: {
    document_types: [], physical_dossiers: [], years: [], recent: [{
      document_id: 'doc-1', version_id: 'version-1', version_number: 1, document_type: 'Contract',
      act_date: '2026-11-27', act_number: '184', physical_dossier_number: '29/2026', physical_dossier_id: 29,
      inventory_number: 'INV-29/2026', approved_at: '2026-11-27T10:00:00Z', tags: [],
    }],
  } }));
  await page.goto('/');
}

test('staff can open Detalii, edit only approved fields, and save with the metadata revision', async ({ page }, testInfo) => {
  let updateBody;
  await signIn(page);
  await page.route('**/sanctum/csrf-cookie', (route) => route.fulfill({ status: 204, body: '' }));
  await page.route('**/api/documents/doc-1/metadata', async (route) => {
    if (route.request().method() === 'PATCH') {
      updateBody = route.request().postDataJSON();
      return route.fulfill({ json: { ...currentMetadata, metadata_revision: 2, metadata: { ...currentMetadata.metadata, act_number: '185' }, changed: true } });
    }
    return route.fulfill({ json: structuredClone(currentMetadata) });
  });

  await page.getByRole('button', { name: 'Detalii pentru Act nr. 184' }).click();
  const dialog = page.getByRole('dialog', { name: 'Editează metadatele documentului' });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByLabel('Tip document')).toHaveValue('Contract');
  await expect(dialog.getByLabel('Subtip')).toHaveValue('Mandat');
  await expect(dialog.getByLabel('Context de arhivare')).toHaveValue('Standalone');
  await expect(dialog.getByLabel('Indicativ arhivistic')).toHaveValue('IA 1');
  await expect(dialog.getByLabel('Indicativ arhivistic')).toBeDisabled();
  await expect(dialog.getByLabel('Data actului')).toHaveValue('2026-11-27');
  await expect(dialog.getByLabel('Numărul actului')).toHaveValue('184');
  await expect(dialog.getByText('Retenție: 10 ani · De la împlinirea termenului prevăzut în contract')).toBeVisible();
  await expect(dialog.getByText('Termenul de păstrare este în așteptarea datei de referință.')).toHaveCount(0);
  await expect(dialog.getByLabel('Expirarea contractului')).toHaveValue('2031-11-20');
  await expect(dialog.getByLabel('Valoare')).toHaveCount(0);
  await expect(dialog.getByLabel('Număr de inventar')).toBeVisible();
  await expect(dialog.getByRole('button', { name: 'Creează dosarul fizic' })).toBeVisible();
  await expect(dialog.getByText('Date pentru calculul termenului, dacă se aplică')).toHaveCount(0);
  await page.screenshot({ path: testInfo.outputPath('DS-002-metadata-dialog.png') });
  await page.keyboard.press('Shift+Tab');
  await expect(dialog.getByRole('button', { name: 'Salvează modificările' })).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await page.getByRole('button', { name: 'Detalii pentru Act nr. 184' }).click();
  await expect(page.getByRole('dialog')).toBeVisible();

  await dialog.getByLabel('Numărul actului').fill('185');
  await dialog.getByRole('button', { name: 'Salvează modificările' }).click();
  await expect(dialog.getByRole('status')).toHaveText('Metadatele au fost actualizate.');
  expect(updateBody.expected_metadata_revision).toBe(1);
  expect(updateBody.metadata.act_number).toBe('185');
  expect(Object.keys(updateBody.metadata)).toEqual(['act_number']);
  expect(updateBody.metadata.amount).toBeUndefined();
  expect(updateBody.nomenclature_entry_id).toBeUndefined();
});

test('staff can create a compatible dossier from Detalii and then save its assignment', async ({ page }) => {
  let creationBody;
  let updateBody;
  await signIn(page);
  await page.route('**/sanctum/csrf-cookie', (route) => route.fulfill({ status: 204, body: '' }));
  await page.route('**/api/physical-dossiers*', async (route) => {
    if (route.request().method() === 'POST') {
      creationBody = route.request().postDataJSON();
      return route.fulfill({ status: 201, json: { dossier: {
        id: 30, physical_dossier_number: '30/2026', inventory_number: 'INV-30/2026',
        archival_indicator: 'IA 1', retention_time: '75', description: 'Dosar nou',
      } } });
    }
    return route.fulfill({ json: { dossiers: [currentMetadata.physical_dossier] } });
  });
  await page.route('**/api/documents/doc-1/metadata', async (route) => {
    if (route.request().method() === 'PATCH') {
      updateBody = route.request().postDataJSON();
      return route.fulfill({ json: {
        ...currentMetadata, metadata_revision: 2,
        metadata: { ...currentMetadata.metadata, physical_dossier_id: 30, physical_dossier_number: '30/2026', inventory_number: 'INV-30/2026' },
        physical_dossier: { id: 30, physical_dossier_number: '30/2026', inventory_number: 'INV-30/2026' }, changed: true,
      } });
    }
    return route.fulfill({ json: structuredClone(currentMetadata) });
  });

  await page.getByRole('button', { name: 'Detalii pentru Act nr. 184' }).click();
  const dialog = page.getByRole('dialog', { name: 'Editează metadatele documentului' });
  await dialog.getByRole('button', { name: 'Creează dosarul fizic' }).click();
  const creationDialog = page.getByRole('dialog', { name: 'Creează dosarul fizic' });
  await creationDialog.getByLabel('Numărul dosarului fizic').fill('30/2026');
  await creationDialog.getByLabel('Număr inventar dosar').fill('INV-30/2026');
  await creationDialog.getByLabel('Descriere scurtă (opțional)').fill('Dosar nou');
  await creationDialog.getByRole('button', { name: 'Creează dosarul' }).click();
  await expect(dialog.getByLabel('Dosar fizic')).toHaveValue('30');
  expect(creationBody).toEqual({ nomenclature_entry_id: 1, physical_dossier_number: '30/2026', inventory_number: 'INV-30/2026', description: 'Dosar nou' });
  await dialog.getByRole('button', { name: 'Salvează modificările' }).click();
  await expect(dialog.getByRole('status')).toHaveText('Metadatele au fost actualizate.');
  expect(updateBody.metadata.physical_dossier_id).toBe(30);
  expect(updateBody.metadata.inventory_number).toBe('INV-30/2026');
  expect(updateBody.nomenclature_entry_id).toBeUndefined();
});

test('reader does not get a metadata editing action', async ({ page }) => {
  await signIn(page, 'cititor');
  await expect(page.getByRole('button', { name: /Detalii pentru/ })).toHaveCount(0);
});

test('metadata edit displays Romanian validation and stale revision errors', async ({ page }) => {
  await signIn(page);
  await page.route('**/sanctum/csrf-cookie', (route) => route.fulfill({ status: 204, body: '' }));
  let writes = 0;
  await page.route('**/api/documents/doc-1/metadata', async (route) => {
    if (route.request().method() === 'PATCH') {
      writes += 1;
      return writes === 1
        ? route.fulfill({ status: 422, json: { eroare: 'Nu există un dosar fizic compatibil cu clasificarea selectată. Alegeți o clasificare cu dosar disponibil.', cod: 'compatible_dossier_required' } })
        : route.fulfill({ status: 409, json: { eroare: 'Metadatele au fost modificate de alt utilizator. Reîncărcați documentul înainte de a salva din nou.', cod: 'stale_revision' } });
    }
    return route.fulfill({ json: structuredClone(currentMetadata) });
  });

  await page.getByRole('button', { name: 'Detalii pentru Act nr. 184' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('Numărul actului').fill('stale edit');
  await dialog.getByRole('button', { name: 'Salvează modificările' }).click();
  await expect(dialog.getByRole('alert')).toHaveText('Nu există un dosar fizic compatibil cu clasificarea selectată. Alegeți o clasificare cu dosar disponibil.');
  await dialog.getByRole('button', { name: 'Salvează modificările' }).click();
  await expect(dialog.getByRole('alert')).toHaveText(/Metadatele au fost modificate de alt utilizator/);
});
