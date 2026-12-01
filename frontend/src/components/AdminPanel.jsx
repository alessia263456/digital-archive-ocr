import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { api, ApiError } from '../api.js';
import { ACCOUNT_PASSWORD_REQUIREMENTS, validateAccountPassword } from '../passwordPolicy.js';
import './AdminPanel.css';

const roleLabels = { admin: 'Admin', arhivar: 'Arhivar', cititor: 'Cititor' };
const dossierSearchHint = 'Caută după număr sau indicativ arhivistic';
const normalized = (value) => String(value || '').toLocaleLowerCase('ro').trim();

function failureMessage(error) {
  if (error instanceof ApiError && (error.status === 401 || error.status === 419)) return 'Sesiunea a expirat. Reîncărcați pagina și autentificați-vă din nou.';
  return error?.message || 'Cererea nu a putut fi finalizată. Încercați din nou.';
}

function ApiNotice({ state, onRetry }) {
  if (state.loading) return <p className="state-message loading" role="status" aria-live="polite">Se încarcă datele…</p>;
  if (state.error) return <p className="state-message error" role="alert">{state.error} <button className="button secondary" type="button" onClick={onRetry}>Încearcă din nou</button></p>;
  return null;
}

export function AdminPanel({ currentUserId, onCurrentAccountDeactivated }) {
  const [tab, setTab] = useState('accounts');
  const [accounts, setAccounts] = useState([]);
  const [accountState, setAccountState] = useState({ loading: true, error: '' });
  const [accountQuery, setAccountQuery] = useState('');
  const [accountDialog, setAccountDialog] = useState(null);
  const [accountForm, setAccountForm] = useState({ name: '', email: '', username: '', password: '', role: 'admin' });
  const [accountErrors, setAccountErrors] = useState({});
  const [accountBusy, setAccountBusy] = useState(false);
  const [deactivateBusy, setDeactivateBusy] = useState(false);
  const [accountNotice, setAccountNotice] = useState('');
  const [target, setTarget] = useState('');
  const [dossiers, setDossiers] = useState([]);
  const [permissions, setPermissions] = useState([]);
  const [permissionState, setPermissionState] = useState({ loading: false, error: '' });
  const [dossierQuery, setDossierQuery] = useState('');
  const [addOpen, setAddOpen] = useState(false);
  const [addQuery, setAddQuery] = useState('');
  const [selected, setSelected] = useState([]);
  const [itemErrors, setItemErrors] = useState({});
  const [operationBusy, setOperationBusy] = useState(false);
  const [permissionNotice, setPermissionNotice] = useState('');
  const [confirm, setConfirm] = useState(null);

  useEffect(() => {
    if (!accountDialog && !addOpen && !confirm) return undefined;
    const selector = confirm ? '.confirm-overlay .admin-dialog' : '.admin-overlay .admin-dialog';
    const dialog = document.querySelector(selector);
    const focusable = () => [...dialog.querySelectorAll('button:not(:disabled), input:not(:disabled), select:not(:disabled), [href], [tabindex]:not([tabindex="-1"])')].filter((node) => !node.hidden);
    focusable()[0]?.focus();
    function handleKeyDown(event) {
      if (event.key === 'Escape') {
        event.preventDefault();
        if (confirm) {
          setConfirm(null);
          if (confirm.kind === 'add-general') setOperationBusy(false);
        } else if (addOpen && !operationBusy) setAddOpen(false);
        else if (accountDialog && !accountBusy) setAccountDialog(null);
      }
      if (event.key === 'Tab') {
        const nodes = focusable();
        const first = nodes[0], last = nodes[nodes.length - 1];
        if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus(); }
        else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus(); }
      }
    }
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [accountBusy, accountDialog, addOpen, confirm, operationBusy]);

  const loadAccounts = useCallback(async () => {
    setAccountState({ loading: true, error: '' });
    try {
      const result = await api.adminAccounts();
      setAccounts(result.accounts || []);
      setAccountState({ loading: false, error: '' });
    } catch (error) {
      setAccountState({ loading: false, error: failureMessage(error) });
    }
  }, []);

  useEffect(() => { loadAccounts(); }, [loadAccounts]);

  const loadPermissions = useCallback(async (nextTarget = target) => {
    if (!nextTarget) return;
    setPermissionState({ loading: true, error: '' });
    try {
      const dossierResult = await api.physicalDossiers();
      setDossiers(dossierResult.dossiers || []);
      if (nextTarget === 'all') {
        const readers = accounts.filter((account) => account.role === 'cititor');
        const results = await Promise.all(readers.map((reader) => api.adminAccountPermissions(reader.id)));
        const byId = new Map();
        results.flatMap((result) => result.permissions || []).forEach((permission) => {
          byId.set(permission.physical_dossier_id, permission);
        });
        setPermissions([...byId.values()].map((permission) => ({ ...permission, effective_allowed: permission.role_permission === true })));
      } else {
        const result = await api.adminAccountPermissions(nextTarget);
        setPermissions(result.permissions || []);
      }
      setPermissionState({ loading: false, error: '' });
    } catch (error) {
      setPermissionState({ loading: false, error: failureMessage(error) });
    }
  }, [accounts, target]);

  useEffect(() => { if (target) loadPermissions(target); }, [target, loadPermissions]);

  const permissionRows = useMemo(() => {
    const lookup = new Map(permissions.map((permission) => [String(permission.physical_dossier_id), permission]));
    return dossiers.map((dossier) => ({
      ...dossier,
      permission: lookup.get(String(dossier.id)) || null,
    }));
  }, [dossiers, permissions]);

  const selectedAccount = accounts.find((account) => String(account.id) === target);
  const accessible = permissionRows.filter((dossier) => dossier.permission?.effective_allowed);
  const filteredAccessible = accessible.filter((dossier) => normalized(`${dossier.physical_dossier_number} ${dossier.archival_indicator}`).includes(normalized(dossierQuery)));
  const addCandidates = permissionRows.filter((dossier) => target === 'all'
    ? dossier.permission?.role_permission !== true
    : !dossier.permission?.effective_allowed);
  const filteredCandidates = addCandidates.filter((dossier) => addQuery && normalized(`${dossier.physical_dossier_number} ${dossier.archival_indicator}`).includes(normalized(addQuery)));
  const overrideRows = target !== 'all' ? permissionRows.filter((dossier) => dossier.permission?.individual_override !== null && dossier.permission?.individual_override !== undefined) : [];

  function openAccountForm() {
    setAccountForm({ name: '', email: '', username: '', password: '', role: 'admin' });
    setAccountErrors({});
    setAccountDialog('create');
  }

  async function submitAccount(event) {
    event.preventDefault();
    const passwordError = validateAccountPassword(accountForm.password)[0];
    if (passwordError) {
      setAccountErrors({ password: passwordError });
      return;
    }
    setAccountBusy(true);
    setAccountErrors({});
    setAccountNotice('');
    try {
      const result = await api.createAdminAccount(accountForm);
      setAccounts((current) => [...current, result.account].sort((a, b) => a.username.localeCompare(b.username, 'ro')));
      setAccountDialog(null);
      setAccountForm({ name: '', email: '', username: '', password: '', role: 'admin' });
      setAccountNotice('Contul a fost creat.');
    } catch (error) {
      const detailErrors = error instanceof ApiError ? error.body?.detalii : null;
      if (detailErrors) {
        const mapped = {};
        for (const key of ['name', 'email', 'username', 'password', 'role']) {
          if (detailErrors[key]?.length) mapped[key] = detailErrors[key][0];
        }
        if (error.body?.cod === 'duplicate_account_identity') {
          mapped.username = 'Numele de utilizator sau adresa de email există deja. Verificați aceste câmpuri.';
          mapped.email = mapped.username;
        }
        setAccountErrors(mapped);
      } else if (error instanceof ApiError && error.status === 422) {
        setAccountErrors({ email: error.message, username: error.message });
      } else setAccountNotice(failureMessage(error));
    } finally {
      setAccountBusy(false);
    }
  }

  async function deactivateAccount() {
    if (!confirm || confirm.kind !== 'deactivate-account') return;
    const account = confirm.account;
    setConfirm(null);
    setDeactivateBusy(true);
    setAccountNotice('');
    try {
      await api.deactivateAdminAccount(account.id);
      setAccounts((current) => current.filter((item) => item.id !== account.id));
      setAccountDialog(null);
      if (String(account.id) === String(currentUserId)) onCurrentAccountDeactivated?.();
      else setAccountNotice('Contul a fost dezactivat. Accesul și sesiunile au fost revocate; istoricul arhivistic și jurnalul de audit sunt păstrate.');
    } catch (error) {
      setAccountDialog(null);
      setAccountNotice(error instanceof ApiError && error.body?.cod === 'last_active_admin'
        ? 'Nu poate fi dezactivat ultimul cont Admin activ.'
        : failureMessage(error));
    } finally {
      setDeactivateBusy(false);
    }
  }

  function permissionPayload(dossier, nextTarget = target) {
    const physical_dossier_id = dossier.physical_dossier_id ?? dossier.id;
    return nextTarget === 'all'
      ? { physical_dossier_id, target_type: 'role', role: 'cititor' }
      : { physical_dossier_id, target_type: 'user', user_id: Number(nextTarget) };
  }

  async function mutatePermission(dossier, action, nextTarget = target) {
    const payload = permissionPayload(dossier, nextTarget);
    if (action === 'allow') await api.setAdminPermission({ ...payload, allowed: true });
    else if (action === 'deny') await api.setAdminPermission({ ...payload, allowed: false });
    else await api.removeAdminPermission(payload);
  }

  async function removeDossier(dossier) {
    setPermissionNotice('');
    if (target === 'all') {
      setConfirm({ kind: 'remove-general', dossier });
      return;
    }
    setOperationBusy(true);
    try {
      if (dossier.permission?.role_permission === true) {
        await mutatePermission(dossier, 'deny');
      } else await mutatePermission(dossier, 'remove');
      setPermissionNotice('Accesul a fost actualizat.');
      await loadPermissions(target);
    } catch (error) {
      setPermissionNotice(failureMessage(error));
    } finally { setOperationBusy(false); }
  }

  async function addOne(dossier) {
    const isInheritedDeny = target !== 'all' && dossier.permission?.role_permission === true && dossier.permission?.individual_override === false;
    await mutatePermission(dossier, isInheritedDeny ? 'remove' : 'allow');
    await loadPermissions(target);
    setSelected((current) => current.filter((id) => String(id) !== String(dossier.id)));
    setItemErrors((current) => { const next = { ...current }; delete next[dossier.id]; return next; });
    return true;
  }

  function beginAdd() {
    const queue = addCandidates.filter((dossier) => selected.includes(dossier.id));
    if (!queue.length) return;
    setPermissionNotice('');
    if (target === 'all') {
      setConfirm({ kind: 'add-general', queue });
    } else {
      setOperationBusy(true);
      processIndividualAdds(queue);
    }
  }

  async function processIndividualAdds(queue) {
    const failures = [];
    for (const dossier of queue) {
      try { await addOne(dossier); }
      catch (error) { failures.push(dossier); setItemErrors((current) => ({ ...current, [dossier.id]: failureMessage(error) })); }
    }
    setOperationBusy(false);
    const successCount = queue.length - failures.length;
    setPermissionNotice(failures.length
      ? `${successCount} ${successCount === 1 ? 'dosar adăugat' : 'dosare adăugate'}. ${failures.length} ${failures.length === 1 ? 'dosar nu a putut' : 'dosare nu au putut'} fi actualizat${failures.length === 1 ? '' : 'e'}.`
      : `${queue.length} ${queue.length === 1 ? 'dosar adăugat' : 'dosare adăugate'} cu succes.`);
    if (!failures.length) setAddOpen(false);
  }

  async function confirmGeneralAdd() {
    if (!confirm || confirm.kind !== 'add-general') return;
    const { queue } = confirm;
    setConfirm(null);
    setOperationBusy(true);
    await processIndividualAdds(queue);
  }

  async function restoreAllOverrides() {
    if (!confirm || confirm.kind !== 'restore-all') return;
    const rows = confirm.rows;
    setConfirm(null);
    setOperationBusy(true);
    let successes = 0;
    const failed = [];
    for (const dossier of rows) {
      try { await mutatePermission(dossier, 'remove'); successes += 1; }
      catch (error) { failed.push({ dossier, message: failureMessage(error) }); }
    }
    await loadPermissions(target);
    setOperationBusy(false);
    setPermissionNotice(failed.length
      ? `${successes} permisiuni individuale eliminate; ${failed.length} au rămas neschimbate.`
      : `Accesul general a fost restabilit pentru ${successes} dosare.`);
  }

  function toggleSelected(id) {
    setSelected((current) => current.includes(id) ? current.filter((item) => item !== id) : [...current, id]);
    setItemErrors((current) => { const next = { ...current }; delete next[id]; return next; });
  }

  const visibleAccounts = accounts.filter((account) => normalized(`${account.username} ${account.name} ${account.email} ${roleLabels[account.role]}`).includes(normalized(accountQuery)));

  function handleTabKeyDown(event) {
    const nextIndex = event.key === 'ArrowRight' || event.key === 'End' ? 1
      : event.key === 'ArrowLeft' || event.key === 'Home' ? 0 : null;
    if (nextIndex === null) return;
    event.preventDefault();
    const nextTab = nextIndex === 0 ? 'accounts' : 'permissions';
    setTab(nextTab);
    requestAnimationFrame(() => document.getElementById(`admin-${nextTab}-tab`)?.focus());
  }

  return (
    <main className="admin-wrap">
      <div className="page-intro"><h1>Administrare</h1></div>
      <div className="admin-tabs" role="tablist" aria-label="Secțiuni de administrare" onKeyDown={handleTabKeyDown}>
        <button type="button" role="tab" id="admin-accounts-tab" aria-selected={tab === 'accounts'} aria-controls="admin-accounts" tabIndex={tab === 'accounts' ? 0 : -1} onClick={() => setTab('accounts')}>Utilizatori</button>
        <button type="button" role="tab" id="admin-permissions-tab" aria-selected={tab === 'permissions'} aria-controls="admin-permissions" tabIndex={tab === 'permissions' ? 0 : -1} onClick={() => setTab('permissions')}>Drepturi de acces</button>
      </div>

      <section className="admin-panel" id="admin-accounts" role="tabpanel" aria-labelledby="admin-accounts-tab" hidden={tab !== 'accounts'}>
        <div className="admin-panel-head"><h2>Utilizatori</h2><div className="admin-tools"><label className="screen-reader-only" htmlFor="admin-account-search">Caută utilizatori</label><input id="admin-account-search" type="search" placeholder="Caută utilizatori" value={accountQuery} onChange={(event) => setAccountQuery(event.target.value)} /><button className="button" type="button" onClick={openAccountForm}>Cont nou</button></div></div>
        {accountNotice && <p className="state-message" role="status" aria-live="polite">{accountNotice}</p>}
        <ApiNotice state={accountState} onRetry={loadAccounts} />
        {!accountState.loading && !accountState.error && (visibleAccounts.length ? <div className="admin-table-wrap"><table className="admin-table"><caption className="screen-reader-only">Utilizatori existenți</caption><thead><tr><th scope="col">Nume de utilizator</th><th scope="col">Rol</th></tr></thead><tbody>{visibleAccounts.map((account) => <tr key={account.id}><td><span className="admin-username">{account.username}</span><button type="button" className="admin-link" onClick={() => setAccountDialog(account)}>Detalii</button></td><td><span className="admin-role">{roleLabels[account.role] || account.role}</span></td></tr>)}</tbody></table></div> : <p className="admin-empty">Nu există utilizatori care să corespundă căutării. Schimbă criteriul sau adaugă un utilizator.</p>)}
      </section>

      <section className="admin-panel" id="admin-permissions" role="tabpanel" aria-labelledby="admin-permissions-tab" hidden={tab !== 'permissions'}>
        <div className="admin-panel-head"><h2>Drepturi de acces</h2></div>
        <div className="permission-controls"><label htmlFor="permission-target">Gestionează accesul pentru</label><select id="permission-target" value={target} onChange={(event) => { setTarget(event.target.value); setDossierQuery(''); setPermissionNotice(''); }}><option value="">Alege un Cititor sau toți Cititorii</option>{accounts.filter((account) => account.role === 'cititor').map((account) => <option key={account.id} value={account.id}>{account.name} · {account.username}</option>)}<option value="all">Toți cititorii</option></select>{target && target !== 'all' && overrideRows.length > 0 && <button type="button" className="button secondary" disabled={operationBusy} onClick={() => setConfirm({ kind: 'restore-all', rows: overrideRows })}>Restabilește accesul general</button>}</div>
        {!target && <p className="admin-note">Alege un Cititor sau Toți cititorii pentru a vedea dosarele accesibile.</p>}
        {target && <div className="permission-workspace">
          <p className="admin-note">{target === 'all' ? 'Accesul general pentru Cititori. Modificările păstrează permisiunile individuale.' : `Dosarele la care ${selectedAccount?.name || 'Cititorul'} are acces efectiv.`}</p>
          <ApiNotice state={permissionState} onRetry={() => loadPermissions(target)} />
          {permissionNotice && <p className="state-message" role="status" aria-live="polite">{permissionNotice}</p>}
          {permissionState.loading ? null : !permissionState.error && <section aria-labelledby="accessible-dossiers-heading">
            <div className="admin-panel-head permission-list-head"><h3 id="accessible-dossiers-heading">Dosare accesibile</h3><div className="admin-tools"><label className="screen-reader-only" htmlFor="accessible-dossier-search">Caută dosare accesibile</label><input id="accessible-dossier-search" type="search" placeholder={dossierSearchHint} value={dossierQuery} onChange={(event) => setDossierQuery(event.target.value)} /><button type="button" className="button" onClick={() => { setAddOpen(true); setAddQuery(''); setSelected([]); setItemErrors({}); }}>Adaugă dosar</button></div></div>
            {accessible.length === 0 ? <p className="admin-empty">Nu există dosare accesibile. Poți adăuga un dosar.</p> : filteredAccessible.length === 0 ? <p className="admin-empty">Nu s-au găsit dosare</p> : <div className="permission-list">{filteredAccessible.map((dossier) => <article className="permission-card" key={dossier.id}><div className="dossier-identity"><strong>{dossier.physical_dossier_number}</strong><span>{dossier.archival_indicator}</span></div><div className="permission-card-actions">{target !== 'all' && dossier.permission?.individual_override !== null && dossier.permission?.individual_override !== undefined && <button type="button" className="admin-link" disabled={operationBusy} onClick={() => setConfirm({ kind: 'restore-one', dossier })}>Acces general</button>}<button type="button" className="button danger" disabled={operationBusy} onClick={() => removeDossier(dossier)}>Elimină accesul</button></div></article>)}</div>}
          </section>}
        </div>}
      </section>

      {accountDialog && <div className="admin-overlay" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget && !accountBusy) setAccountDialog(null); }}><section className="admin-dialog" role="dialog" aria-modal="true" aria-labelledby="admin-dialog-title"><div className="admin-dialog-head"><h2 id="admin-dialog-title">{accountDialog === 'create' ? 'Cont nou' : accountDialog.username}</h2><button type="button" className="admin-close" aria-label="Închide" onClick={() => setAccountDialog(null)}>×</button></div>{accountDialog === 'create' ? <form className="admin-form" onSubmit={submitAccount}>
        {[['name','Nume complet','text','name'],['email','Email','email','email'],['username','Nume de utilizator','text','username'],['password','Parolă inițială','password','new-password']].map(([key,label,type,autoComplete]) => <div className="field" key={key}><label htmlFor={`admin-${key}`}>{label}</label><input id={`admin-${key}`} type={type} autoComplete={autoComplete} value={accountForm[key]} onChange={(event) => setAccountForm((current) => ({ ...current, [key]: event.target.value }))} aria-invalid={Boolean(accountErrors[key])} aria-describedby={key === 'password' ? `admin-password-requirements${accountErrors[key] ? ' admin-password-error' : ''}` : accountErrors[key] ? `admin-${key}-error` : undefined} required disabled={accountBusy} />{key === 'password' && <p className="admin-password-requirements" id="admin-password-requirements">{ACCOUNT_PASSWORD_REQUIREMENTS}</p>}{accountErrors[key] && <span className="admin-field-error" id={key === 'password' ? 'admin-password-error' : `admin-${key}-error`} role="alert">{accountErrors[key]}</span>}</div>)}
        <div className="field"><label htmlFor="admin-role">Rol</label><select id="admin-role" value={accountForm.role} onChange={(event) => setAccountForm((current) => ({ ...current, role: event.target.value }))} disabled={accountBusy} required>{Object.entries(roleLabels).map(([value,label]) => <option value={value} key={value}>{label}</option>)}</select></div>
        <div className="admin-dialog-actions"><button className="button secondary" type="button" disabled={accountBusy} onClick={() => setAccountDialog(null)}>Anulează</button><button className="button" type="submit" disabled={accountBusy}>{accountBusy ? 'Se creează…' : 'Creează cont'}</button></div>
      </form> : <><dl className="admin-details">{[['Nume complet',accountDialog.name],['Email',accountDialog.email],['Nume de utilizator',accountDialog.username],['Rol',roleLabels[accountDialog.role]]].map(([label,value]) => <React.Fragment key={label}><dt>{label}</dt><dd>{value}</dd></React.Fragment>)}</dl><div className="admin-dialog-actions"><button type="button" className="button danger" disabled={deactivateBusy} onClick={() => setConfirm({ kind: 'deactivate-account', account: accountDialog })}>Șterge cont</button></div></>}</section></div>}

      {addOpen && <div className="admin-overlay" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget && !operationBusy) setAddOpen(false); }}><section className="admin-dialog add-dialog" role="dialog" aria-modal="true" aria-labelledby="add-dialog-title"><div className="admin-dialog-head"><div><h2 id="add-dialog-title">Adaugă dosare</h2><p>{target === 'all' ? 'Acordă acces general pentru Cititori.' : `Selectează dosarele pentru ${selectedAccount?.name || 'Cititor'}.`}</p></div><button type="button" className="admin-close" aria-label="Închide" disabled={operationBusy} onClick={() => setAddOpen(false)}>×</button></div><label className="screen-reader-only" htmlFor="add-dossier-search">Caută dosare de adăugat</label><input id="add-dossier-search" className="add-search" type="search" placeholder={dossierSearchHint} value={addQuery} onChange={(event) => setAddQuery(event.target.value)} />{!addQuery ? <p className="admin-empty">Introdu numărul sau indicativul pentru a căuta dosare.</p> : filteredCandidates.length ? <div className="add-results">{filteredCandidates.map((dossier) => <label className="add-choice" key={dossier.id}><input type="checkbox" checked={selected.includes(dossier.id)} onChange={() => toggleSelected(dossier.id)} disabled={operationBusy} /><span><strong>{dossier.physical_dossier_number}</strong><small>{dossier.archival_indicator}</small>{itemErrors[dossier.id] && <small className="admin-field-error" role="alert">{itemErrors[dossier.id]}</small>}</span></label>)}</div> : <p className="admin-empty">Nu s-au găsit dosare</p>}<p className="admin-selected-count" aria-live="polite">Dosare selectate: {selected.length}</p>{permissionNotice && <p className="state-message" role="status">{permissionNotice}</p>}<div className="admin-dialog-actions"><button className="button secondary" type="button" disabled={operationBusy} onClick={() => setAddOpen(false)}>Renunță</button><button className="button" type="button" disabled={operationBusy || selected.length === 0} onClick={beginAdd}>{operationBusy ? 'Se salvează…' : 'Adaugă'}</button></div></section></div>}

      {confirm && <div className="admin-overlay confirm-overlay"><section className="admin-dialog" role="alertdialog" aria-modal="true" aria-labelledby="confirm-title"><h2 id="confirm-title">{confirm.kind === 'deactivate-account' ? 'Șterge contul?' : confirm.kind === 'add-general' ? 'Acordă acces general' : confirm.kind === 'remove-general' ? 'Elimină accesul general' : 'Restabilește accesul general'}</h2><p>{confirm.kind === 'deactivate-account' ? `Contul ${confirm.account.username} nu se va mai putea autentifica, iar sesiunile vor fi revocate. Înregistrările arhivistice și jurnalul de audit asociate se păstrează.` : confirm.kind === 'add-general' ? `Se va acorda acces general la ${confirm.queue.length} ${confirm.queue.length === 1 ? 'dosar' : 'dosare'}. Permisiunile individuale rămân neschimbate.` : confirm.kind === 'restore-one' ? `Accesul pentru ${confirm.dossier.physical_dossier_number} va urma setarea generală a acestui Cititor.` : confirm.kind === 'restore-all' ? `Se vor elimina ${confirm.rows.length} permisiuni individuale. Accesul va urma setarea generală pentru fiecare dosar. Modificările reușite se păstrează dacă o cerere eșuează.` : `Se va elimina accesul general la ${confirm.dossier.physical_dossier_number}. Permisiunile individuale rămân neschimbate.`}</p><div className="admin-dialog-actions"><button type="button" className="button secondary" disabled={operationBusy || deactivateBusy} onClick={() => { setConfirm(null); if (operationBusy && confirm.kind === 'add-general') setOperationBusy(false); }}>Renunță</button><button type="button" className={confirm.kind === 'deactivate-account' ? 'button danger' : 'button'} disabled={operationBusy || deactivateBusy} onClick={confirm.kind === 'deactivate-account' ? deactivateAccount : confirm.kind === 'add-general' ? confirmGeneralAdd : confirm.kind === 'restore-all' ? restoreAllOverrides : async () => { const dossier = confirm.dossier; const restoring = confirm.kind === 'restore-one'; setConfirm(null); setOperationBusy(true); try { await mutatePermission(dossier, 'remove'); setPermissionNotice(restoring ? 'Accesul general a fost restabilit.' : 'Accesul general a fost eliminat.'); await loadPermissions(target); } catch (error) { setPermissionNotice(failureMessage(error)); } finally { setOperationBusy(false); } }}>{confirm.kind === 'deactivate-account' ? 'Șterge contul' : confirm.kind === 'add-general' ? 'Confirmă' : confirm.kind === 'remove-general' ? 'Elimină accesul' : 'Restabilește accesul general'}</button></div></section></div>}
    </main>
  );
}
