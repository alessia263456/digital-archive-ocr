import React, { useEffect, useRef, useState } from 'react';
import { api } from '../api.js';
import './AuditLog.css';

const actionOptions = [
  { label: 'Acces și descărcări', options: [['access', 'Vizualizări și descărcări'], ['history', 'Istoric versiuni']] },
  { label: 'Publicare și modificări', options: [['publish', 'Publicare și metadate']] },
  { label: 'Partajare', options: [['sharing', 'Linkuri de partajare']] },
  { label: 'Administrare', options: [['admin', 'Conturi și permisiuni']] },
  { label: 'Distrugere', options: [['destruction', 'Ștergere digitală']] },
  { label: 'Procesare și revizuire', options: [['processing', 'Ciorne și revizuire']] },
];

function formatDate(value) {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? 'Dată indisponibilă' : new Intl.DateTimeFormat('ro-RO', {
    dateStyle: 'medium', timeStyle: 'short', timeZone: 'Europe/Bucharest',
  }).format(date);
}

function LinkVariant({ value }) {
  return <span className={`audit-variant${value === 'original' ? ' original' : ''}`}>{value === 'original' ? 'Original' : 'Anonimizat'}</span>;
}

export function AuditLog() {
  const [tab, setTab] = useState('history');
  const [userId, setUserId] = useState('');
  const [category, setCategory] = useState('all');
  const [period, setPeriod] = useState('all');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [page, setPage] = useState(1);
  const [history, setHistory] = useState({ data: [], meta: { current_page: 1, last_page: 1, per_page: 10, total: 0 }, filters: { users: [] } });
  const [historyLoading, setHistoryLoading] = useState(true);
  const [historyError, setHistoryError] = useState('');
  const [historyRetry, setHistoryRetry] = useState(0);
  const [links, setLinks] = useState([]);
  const [linksLoading, setLinksLoading] = useState(false);
  const [linksError, setLinksError] = useState('');
  const [linksRetry, setLinksRetry] = useState(0);
  const [selectedLink, setSelectedLink] = useState(null);
  const [revoking, setRevoking] = useState(false);
  const [actionError, setActionError] = useState('');
  const [status, setStatus] = useState('');
  const dialogRef = useRef(null);
  const toastTimer = useRef(null);
  const customIncomplete = period === 'custom' && (!from || !to);

  useEffect(() => {
    if (customIncomplete) {
      setHistoryLoading(false);
      setHistoryError('');
      setHistory({ data: [], meta: { current_page: 1, last_page: 1, per_page: 10, total: 0 }, filters: { users: [] } });
      return undefined;
    }

    let active = true;
    setHistoryLoading(true);
    setHistoryError('');
    api.auditEvents({
      ...(userId ? { user_id: userId } : {}), category, period,
      ...(period === 'custom' ? { from, to } : {}), page,
    }).then((result) => {
      if (active) setHistory(result);
    }).catch((error) => {
      if (active) setHistoryError(error.message || 'Istoricul nu a putut fi încărcat. Încearcă din nou.');
    }).finally(() => {
      if (active) setHistoryLoading(false);
    });
    return () => { active = false; };
  }, [userId, category, period, from, to, page, historyRetry, customIncomplete]);

  useEffect(() => {
    if (tab !== 'links') return undefined;
    let active = true;
    setLinksLoading(true);
    setLinksError('');
    api.shareLinks().then((result) => {
      if (active) setLinks(Array.isArray(result.data) ? result.data : []);
    }).catch((error) => {
      if (active) setLinksError(error.message || 'Linkurile active nu au putut fi încărcate. Încearcă din nou.');
    }).finally(() => {
      if (active) setLinksLoading(false);
    });
    return () => { active = false; };
  }, [tab, linksRetry]);

  useEffect(() => () => window.clearTimeout(toastTimer.current), []);

  function changeFilter(setter, value) {
    setter(value);
    setPage(1);
  }

  function resetFilters() {
    setUserId('');
    setCategory('all');
    setPeriod('all');
    setFrom('');
    setTo('');
    setPage(1);
  }

  async function copyLink(link) {
    let duration = 2400;
    try {
      await navigator.clipboard.writeText(link.url);
      setStatus('Link copiat');
      duration = 6000;
    } catch {
      setStatus('Linkul nu a putut fi copiat. Verifică permisiunea clipboardului și încearcă din nou.');
    }
    window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setStatus(''), duration);
  }

  function openRevoke(link) {
    setSelectedLink(link);
    setActionError('');
    dialogRef.current?.showModal();
  }

  async function revokeLink() {
    if (!selectedLink || revoking) return;
    setRevoking(true);
    setActionError('');
    try {
      await api.revokeShareLink(selectedLink.id);
      setLinks((items) => items.filter((item) => item.id !== selectedLink.id));
      setStatus('Link dezactivat');
      window.clearTimeout(toastTimer.current);
      toastTimer.current = window.setTimeout(() => setStatus(''), 6000);
      dialogRef.current?.close();
    } catch (error) {
      setActionError(error.message || 'Linkul nu a putut fi dezactivat. Încearcă din nou.');
    } finally {
      setRevoking(false);
    }
  }

  return (
    <main className="audit-page">
      <header className="audit-heading">
        <div>
          <h1>Activitate</h1>
          <p>Istoricul evenimentelor și gestionarea linkurilor de partajare.</p>
        </div>
      </header>

      <section className="audit-panel" aria-label="Activitate arhivă">
        <div className="audit-tabs" role="tablist" aria-label="Tip activitate">
          <button id="audit-history-tab" className="audit-tab" type="button" role="tab" aria-controls="audit-history-panel"
            aria-selected={tab === 'history'} tabIndex={tab === 'history' ? 0 : -1} onClick={() => setTab('history')}>Istoric</button>
          <button id="audit-links-tab" className="audit-tab" type="button" role="tab" aria-controls="audit-links-panel"
            aria-selected={tab === 'links'} tabIndex={tab === 'links' ? 0 : -1} onClick={() => setTab('links')}>Linkuri active{links.length > 0 && <span className="audit-count">{links.length}</span>}</button>
        </div>

        {tab === 'history' ? (
          <section id="audit-history-panel" className="audit-history" role="tabpanel" aria-labelledby="audit-history-tab" tabIndex="0">
            <div className="audit-toolbar">
              <label className="audit-field">
                <span>Utilizator</span>
                <select value={userId} onChange={(event) => changeFilter(setUserId, event.target.value)}>
                  <option value="">Toți utilizatorii</option>
                  {(history.filters?.users || []).map((user) => <option key={user.id} value={user.id}>{user.label}</option>)}
                </select>
              </label>
              <label className="audit-field">
                <span>Acțiune</span>
                <select value={category} onChange={(event) => changeFilter(setCategory, event.target.value)}>
                  <option value="all">Toate acțiunile</option>
                  {actionOptions.map((group) => <optgroup key={group.label} label={group.label}>
                    {group.options.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                  </optgroup>)}
                </select>
              </label>
              <label className="audit-field">
                <span>Perioadă</span>
                <select value={period} onChange={(event) => changeFilter(setPeriod, event.target.value)}>
                  <option value="all">Oricând</option>
                  <option value="7">Ultimele 7 zile</option>
                  <option value="30">Ultimele 30 de zile</option>
                  <option value="custom">Interval personalizat</option>
                </select>
              </label>
              {period === 'custom' && <>
                <label className="audit-field"><span>De la</span><input type="date" value={from} onChange={(event) => changeFilter(setFrom, event.target.value)} /></label>
                <label className="audit-field"><span>Până la</span><input type="date" value={to} onChange={(event) => changeFilter(setTo, event.target.value)} /></label>
              </>}
              <button className="audit-button audit-reset" type="button" onClick={resetFilters}>Resetează filtrele</button>
            </div>

            {customIncomplete && <p className="audit-message" role="status">Selectează datele intervalului personalizat.</p>}
            {historyLoading ? <p className="audit-message" role="status" aria-live="polite">Se încarcă istoricul…</p>
              : historyError ? <div className="audit-message audit-error"><p role="alert">{historyError}</p><button className="audit-button" type="button" onClick={() => setHistoryRetry((value) => value + 1)}>Încearcă din nou</button></div>
                : history.data.length === 0 ? <p className="audit-message">{userId || category !== 'all' || period !== 'all' ? 'Nu există evenimente pentru filtrele selectate.' : 'Nu există evenimente de audit.'}</p>
                  : <>
                    <div className="audit-table-wrap">
                      <table className="audit-table">
                        <thead><tr><th scope="col">Data și ora</th><th scope="col">Utilizator</th><th scope="col">Acțiune</th><th scope="col">Referință</th></tr></thead>
                        <tbody>{history.data.map((event, index) => <tr key={`${event.event}-${event.occurred_at}-${index}`}>
                          <td data-label="Data și ora"><time dateTime={event.occurred_at}>{formatDate(event.occurred_at)}</time></td>
                          <td data-label="Utilizator">{event.actor_label}</td>
                          <td data-label="Acțiune"><span className="audit-action">{event.action}</span>{event.detail && <span className="audit-detail">{event.detail}</span>}</td>
                          <td data-label="Referință">{event.reference || 'Referință indisponibilă'}</td>
                        </tr>)}</tbody>
                      </table>
                    </div>
                    <div className="audit-pagination">
                      <span>{history.meta.total === 0 ? '0 evenimente' : `${(page - 1) * 10 + 1}–${Math.min(page * 10, history.meta.total)} din ${history.meta.total} evenimente`}</span>
                      <div className="audit-page-controls">
                        <button className="audit-button audit-page-button" type="button" aria-label="Pagina anterioară" disabled={page <= 1 || historyLoading} onClick={() => setPage((value) => value - 1)}>‹</button>
                        <span aria-live="polite">Pagina {history.meta.total ? page : 0} din {history.meta.last_page}</span>
                        <button className="audit-button audit-page-button" type="button" aria-label="Pagina următoare" disabled={page >= history.meta.last_page || historyLoading} onClick={() => setPage((value) => value + 1)}>›</button>
                      </div>
                    </div>
                  </>}
          </section>
        ) : (
          <section id="audit-links-panel" className="audit-links" role="tabpanel" aria-labelledby="audit-links-tab" tabIndex="0">
            <p className="audit-links-note">Linkurile expirate sau dezactivate sunt disponibile în „Istoric”.</p>
            {linksLoading ? <p className="audit-message" role="status" aria-live="polite">Se încarcă linkurile active…</p>
              : linksError ? <div className="audit-message audit-error"><p role="alert">{linksError}</p><button className="audit-button" type="button" onClick={() => setLinksRetry((value) => value + 1)}>Încearcă din nou</button></div>
                : links.length === 0 ? <p className="audit-message">Nu există linkuri active. Linkurile noi vor apărea aici după ce sunt create.</p>
                  : <div className="audit-table-wrap">
                    <table className="audit-table audit-links-table">
                      <thead><tr><th scope="col">Document</th><th scope="col">Variantă PDF</th><th scope="col">Versiune document</th><th scope="col">Expiră</th><th scope="col">Parolă</th><th scope="col">Acțiuni</th></tr></thead>
                      <tbody>{links.map((link) => <tr key={link.id}>
                        <td data-label="Document"><span className="audit-link-reference">{link.document_reference || 'Referință indisponibilă'}</span></td>
                        <td data-label="Variantă PDF"><LinkVariant value={link.variant} /></td>
                        <td data-label="Versiune document">{link.document_version_number ? `Versiunea ${link.document_version_number}` : 'Versiune indisponibilă'}</td>
                        <td data-label="Expiră">{formatDate(link.expires_at)}</td>
                        <td data-label="Parolă"><span className="audit-password">{link.password_protected ? 'Cu parolă' : 'Fără parolă'}</span></td>
                        <td data-label="Acțiuni"><div className="audit-link-actions">
                          <button className="audit-button" type="button" onClick={() => copyLink(link)}>Copiază linkul</button>
                          <button className="audit-button audit-danger-button" type="button" onClick={() => openRevoke(link)}>Dezactivează</button>
                        </div></td>
                      </tr>)}</tbody>
                    </table>
                  </div>}
          </section>
        )}
      </section>

      {status && <div className={`audit-toast${['Link dezactivat', 'Link copiat'].includes(status) ? ' audit-toast-top-right' : ''}`} role="status" aria-live="polite">{status}</div>}
      <dialog ref={dialogRef} className="audit-dialog" aria-labelledby="audit-dialog-title" aria-describedby="audit-dialog-copy"
        onClose={() => { setSelectedLink(null); setActionError(''); }}>
        <div className="audit-dialog-content">
          <h2 id="audit-dialog-title">Dezactivezi linkul?</h2>
          <p id="audit-dialog-copy">Persoanele care au acest link nu vor mai putea accesa documentul. Linkul nu poate fi reactivat, dar poți crea unul nou.</p>
          {actionError && <p className="audit-error" role="alert">{actionError}</p>}
          <div className="audit-dialog-actions">
            <button className="audit-button" type="button" onClick={() => dialogRef.current?.close()} disabled={revoking}>Renunță</button>
            <button className="audit-button audit-danger-button" type="button" onClick={revokeLink} disabled={revoking}>{revoking ? 'Se dezactivează…' : 'Dezactivează'}</button>
          </div>
        </div>
      </dialog>
    </main>
  );
}
