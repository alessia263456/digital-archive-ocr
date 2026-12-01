import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { api } from '../api.js';
import './RetentionScreen.css';

const GROUPS = [
  { key: 'expired', title: 'Termen expirat' },
  { key: 'upcoming', title: 'Termen apropiat' },
  { key: 'in_term', title: 'În termen' },
];
const EMPTY_GROUP = { total: 0, items: [], previewItems: [], pagination: null };

function formatDate(value) {
  if (!value) return '';
  const [year, month, day] = value.split('-').map(Number);
  return new Intl.DateTimeFormat('ro-RO').format(new Date(Date.UTC(year, month - 1, day, 12)));
}

function addCalendarMonths(value, months) {
  const [year, month, day] = value.split('-').map(Number);
  const target = new Date(Date.UTC(year, month - 1 + months, 1, 12));
  const lastDay = new Date(Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0, 12)).getUTCDate();
  target.setUTCDate(Math.min(day, lastDay));
  return `${target.getUTCFullYear()}-${String(target.getUTCMonth() + 1).padStart(2, '0')}-${String(target.getUTCDate()).padStart(2, '0')}`;
}

function todayInBucharest() {
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Bucharest', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date());
  return `${parts.find((part) => part.type === 'year').value}-${parts.find((part) => part.type === 'month').value}-${parts.find((part) => part.type === 'day').value}`;
}

function displayTitle(document) {
  if (document.act_number) return `Act nr. ${document.act_number}`;
  return document.document_type || 'Document arhivistic';
}

function queryForFilters(q, category) {
  return { ...(q.trim() ? { q: q.trim() } : {}), ...(category ? { category } : {}) };
}

export function RetentionScreen({ role }) {
  const location = useLocation();
  const initialGroup = new URLSearchParams(location.search).get('group');
  const isAdmin = role === 'admin';
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState('');
  const [groups, setGroups] = useState({ expired: EMPTY_GROUP, upcoming: EMPTY_GROUP, in_term: EMPTY_GROUP });
  const [categories, setCategories] = useState([]);
  const [expanded, setExpanded] = useState(() => ['expired', 'upcoming', 'in_term'].includes(initialGroup) ? new Set([initialGroup]) : new Set());
  const [collapsed, setCollapsed] = useState(() => new Set());
  const [selected, setSelected] = useState(() => new Map());
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [feedback, setFeedback] = useState('');
  const [extension, setExtension] = useState(null);
  const [extensionChoice, setExtensionChoice] = useState('1-month');
  const [customDate, setCustomDate] = useState('');
  const [extensionError, setExtensionError] = useState('');
  const [savingExtension, setSavingExtension] = useState(false);
  const [busyGroup, setBusyGroup] = useState('');
  const sequence = useRef(0);
  const extensionDialog = useRef(null);
  const destructionDialog = useRef(null);
  const [destructionDocuments, setDestructionDocuments] = useState([]);
  const [destructionError, setDestructionError] = useState('');
  const [confirmOfflineProcedure, setConfirmOfflineProcedure] = useState(false);
  const [destroying, setDestroying] = useState(false);
  const extensionBase = extension?.effective_first_eligible_date || extension?.first_eligible_date;
  const proposedDate = useMemo(() => {
    if (!extensionBase) return '';
    if (extensionChoice === 'custom') return customDate;
    return addCalendarMonths(extensionBase, extensionChoice === '1-month' ? 1 : extensionChoice === '6-months' ? 6 : 12);
  }, [customDate, extensionBase, extensionChoice]);
  const minimumExtensionDate = useMemo(() => {
    if (!extensionBase) return todayInBucharest();
    const afterToday = addCalendarMonths(todayInBucharest(), 0);
    const tomorrow = (() => {
      const date = new Date(`${afterToday}T12:00:00Z`);
      date.setUTCDate(date.getUTCDate() + 1);
      return date.toISOString().slice(0, 10);
    })();
    const afterEffective = (() => {
      const date = new Date(`${extensionBase}T12:00:00Z`);
      date.setUTCDate(date.getUTCDate() + 1);
      return date.toISOString().slice(0, 10);
    })();
    return tomorrow > afterEffective ? tomorrow : afterEffective;
  }, [extensionBase]);

  async function loadPreview(filters, keepExpanded = true) {
    const requestId = ++sequence.current;
    setLoading(true);
    setError('');
    try {
      const result = await api.retentionDocuments(filters);
      if (requestId !== sequence.current) return;
      const loaded = Object.fromEntries(GROUPS.map(({ key }) => {
        const group = result.groups?.[key] || EMPTY_GROUP;
        return [key, { ...group, items: group.items || [], previewItems: group.items || [], pagination: null }];
      }));
      setGroups(loaded);
      setCategories((current) => [...new Set([...current, ...Object.values(loaded).flatMap((group) => group.items.map((row) => row.document_type).filter(Boolean))])].sort((a, b) => a.localeCompare(b, 'ro')));
      if (keepExpanded) {
        const expandedGroups = [...expanded];
        const pages = await Promise.all(expandedGroups.map(async (key) => {
          const page = await api.retentionDocuments({ ...filters, group: key, page: 1 });
          return [key, page.group];
        }));
        if (requestId !== sequence.current) return;
        setGroups((current) => {
          const next = { ...current };
          pages.forEach(([key, group]) => { if (group) next[key] = { ...next[key], ...group, previewItems: next[key].previewItems }; });
          return next;
        });
      }
    } catch (requestError) {
      if (requestId === sequence.current) setError(requestError.message || 'Termenele de păstrare nu au putut fi încărcate. Încercați din nou.');
    } finally {
      if (requestId === sequence.current) setLoading(false);
    }
  }

  useEffect(() => {
    let active = true;
    api.archiveBrowse().then((result) => {
      if (active) setCategories((current) => [...new Set([...current, ...(result.document_types || []).map((item) => item.document_type).filter(Boolean)])].sort((a, b) => a.localeCompare(b, 'ro')));
    }).catch(() => {});
    return () => { active = false; };
  }, []);

  useEffect(() => {
    setSelected(new Map());
    const timer = window.setTimeout(() => {
      setGroups((current) => Object.fromEntries(Object.entries(current).map(([key, group]) => [key, { ...group, pagination: group.pagination ? { ...group.pagination, current_page: 1 } : null }])));
      loadPreview(queryForFilters(query, category));
    }, 250);
    return () => window.clearTimeout(timer);
  }, [query, category]);

  async function loadPage(key, page) {
    setBusyGroup(key);
    setError('');
    try {
      const result = await api.retentionDocuments({ ...queryForFilters(query, category), group: key, page });
      const group = result.group;
      setGroups((current) => ({ ...current, [key]: { ...current[key], ...group, previewItems: current[key].previewItems } }));
    } catch (requestError) {
      setError(requestError.message || 'Lista nu a putut fi actualizată. Încercați din nou.');
    } finally {
      setBusyGroup('');
    }
  }

  async function showAll(key) {
    setExpanded((current) => new Set(current).add(key));
    await loadPage(key, 1);
  }

  function showFewer(key) {
    setExpanded((current) => { const next = new Set(current); next.delete(key); return next; });
    setGroups((current) => ({ ...current, [key]: { ...current[key], items: current[key].previewItems, pagination: null } }));
  }

  function toggleCollapsed(key) {
    setCollapsed((current) => { const next = new Set(current); if (next.has(key)) next.delete(key); else next.add(key); return next; });
  }

  function toggleSelected(documentId) {
    const document = [...groups.expired.items, ...groups.expired.previewItems].find((item) => item.document_id === documentId);
    if (!document) return;
    setSelected((current) => {
      const next = new Map(current);
      if (next.has(documentId)) next.delete(documentId);
      else if (document.eligible && document.retention_status !== 'permanent') next.set(documentId, document);
      return next;
    });
  }

  function openDestruction(documents) {
    const eligible = documents.filter((document) => document?.eligible && document.retention_status !== 'permanent');
    if (!isAdmin || eligible.length === 0) return;
    setDestructionDocuments(eligible);
    setDestructionError('');
    setConfirmOfflineProcedure(false);
    destructionDialog.current?.showModal();
  }

  async function confirmDestruction(event) {
    event.preventDefault();
    if (destroying || !confirmOfflineProcedure || destructionDocuments.length === 0) return;
    setDestroying(true);
    setDestructionError('');
    const failed = [];
    let firstError = '';
    for (const document of destructionDocuments) {
      try {
        await api.destroyDocument(document.document_id);
        setSelected((current) => { const next = new Map(current); next.delete(document.document_id); return next; });
      } catch (requestError) {
        failed.push(document);
        setSelected((current) => new Map(current).set(document.document_id, document));
        if (!firstError) firstError = requestError.message;
      }
    }
    setDestructionDocuments(failed);
    if (failed.length === 0) {
      destructionDialog.current?.close();
      setFeedback('Casarea digitală a fost confirmată. Documentele nu mai sunt disponibile în arhivă.');
    } else {
      setDestructionError(firstError || 'Casarea nu a putut fi confirmată. Încercați din nou.');
    }
    await loadPreview(queryForFilters(query, category));
    setDestroying(false);
  }

  function openExtension(document) {
    setExtension(document);
    setExtensionChoice('1-month');
    setCustomDate('');
    setExtensionError('');
    extensionDialog.current?.showModal();
  }

  async function saveExtension(event) {
    event.preventDefault();
    if (!extension || !proposedDate || proposedDate < minimumExtensionDate) {
      setExtensionError('Alegeți o dată ulterioară zilei de astăzi și termenului efectiv curent.');
      return;
    }
    setSavingExtension(true);
    setExtensionError('');
    try {
      await api.extendRetention(extension.document_id, proposedDate);
      extensionDialog.current?.close();
      setSelected((current) => { const next = new Map(current); next.delete(extension.document_id); return next; });
      setExtension(null);
      setFeedback('Noul termen de păstrare a fost salvat.');
      await loadPreview(queryForFilters(query, category));
    } catch (requestError) {
      setExtensionError(requestError.message || 'Prelungirea nu a putut fi salvată. Încercați din nou.');
    } finally {
      setSavingExtension(false);
    }
  }

  const selectedEligible = selected.size;

  return (
    <main className="retention-wrap" aria-busy={loading}>
      <header className="retention-heading"><h1>Termene de păstrare</h1>{!isAdmin && <span className="retention-readonly">Acces doar pentru citire</span>}</header>
      <div className="retention-filters" role="search" aria-label="Căutare și filtrare documente">
        <div className="retention-field"><label htmlFor="retention-search">Caută document</label><input id="retention-search" type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Număr act sau dosar" /></div>
        <div className="retention-field"><label htmlFor="retention-category">Categorie</label><select id="retention-category" value={category} onChange={(event) => setCategory(event.target.value)}><option value="">Toate categoriile</option>{categories.map((item) => <option key={item} value={item}>{item}</option>)}</select></div>
      </div>
      <p className="retention-notice">Expirarea termenului de păstrare nu autorizează automat casarea.</p>
      {feedback && <p className="retention-feedback" role="status">{feedback}</p>}
      {error && <div className="retention-error" role="alert"><span>{error}</span><button className="button secondary" type="button" onClick={() => loadPreview(queryForFilters(query, category))}>Încearcă din nou</button></div>}
      {error ? null : loading && !Object.values(groups).some((group) => group.total > 0) ? <div className="retention-loading" role="status">Se încarcă termenele de păstrare…</div>
        : Object.values(groups).every((group) => group.total === 0) && !loading ? <div className="retention-empty"><p>{query || category ? 'Nu există documente care să corespundă căutării și filtrelor.' : 'Nu există documente cu termene de păstrare de afișat.'}</p>{(query || category) && <button className="retention-link" type="button" onClick={() => { setQuery(''); setCategory(''); }}>Șterge filtrele</button>}</div>
          : <>
            <div role="table" aria-label="Termene de păstrare">
              <div className={`retention-column-head${isAdmin ? '' : ' retention-readonly-columns'}`} role="row"><span role="columnheader">Document</span><span role="columnheader">Termen de păstrare</span>{isAdmin && <span role="columnheader">Acțiuni</span>}</div>
            <div className="retention-groups" role="rowgroup">
              {GROUPS.map(({ key, title }) => {
                const group = groups[key];
                const isExpanded = expanded.has(key);
                const isCollapsed = collapsed.has(key);
                const page = group.pagination?.current_page || 1;
                const pages = group.pagination?.last_page || 1;
                const from = group.pagination?.from || 0;
                const to = group.pagination?.to || 0;
                const visibleRows = isExpanded ? group.items : group.previewItems;
                return <section className={`retention-group ${key}`} key={key} role="region" aria-labelledby={`retention-${key}-title`}>
                  <h2 className="retention-group-heading"><button type="button" className="retention-group-toggle" aria-expanded={!isCollapsed} aria-controls={`retention-${key}-rows`} onClick={() => toggleCollapsed(key)}><span><span id={`retention-${key}-title`}>{title}</span><span className="retention-count">({group.total})</span></span><span className="retention-chevron" aria-hidden="true" /></button></h2>
                  {!isCollapsed && <>
                    <div id={`retention-${key}-rows`} className="retention-rows" role="rowgroup" aria-busy={busyGroup === key}>
                      {visibleRows.length === 0 ? <p className="retention-group-empty">Nu există documente în această secțiune.</p> : visibleRows.map((document) => <RetentionRow key={document.document_id} document={document} group={key} isAdmin={isAdmin} selected={selected.has(document.document_id)} onSelect={() => toggleSelected(document.document_id)} onExtend={() => openExtension(document)} onDestroy={() => openDestruction([document])} />)}
                      {key === 'expired' && isAdmin && selectedEligible > 0 && <div className="retention-selection-summary"><p aria-live="polite">{selectedEligible} {selectedEligible === 1 ? 'document selectat' : 'documente selectate'} în această secțiune. Selecțiile se păstrează între pagini; casarea necesită confirmare explicită.</p><button className="button danger" type="button" onClick={() => openDestruction([...selected.values()])}>Confirmă casarea</button></div>}
                    </div>
                    {group.total > 3 && !isExpanded && <footer className="retention-group-footer"><span>3 din {group.total} documente</span><button className="retention-link" type="button" onClick={() => showAll(key)}>Vezi toate</button></footer>}
                    {isExpanded && <footer className="retention-group-footer"><div className="retention-footer-status"><span aria-live="polite">Documentele {from}–{to} din {group.total}</span>{key === 'expired' && pages > 1 && <span className="retention-selection-scope">Selecțiile pentru casare se păstrează între pagini.</span>}</div><div className="retention-footer-actions">{pages > 1 && <nav className="retention-pagination" aria-label={`Paginare ${title}`}><button className="retention-link" type="button" disabled={page <= 1 || busyGroup === key} onClick={() => loadPage(key, page - 1)}>Pagina anterioară</button><span aria-live="polite">Pagina {page} din {pages}</span><button className="retention-link" type="button" disabled={page >= pages || busyGroup === key} onClick={() => loadPage(key, page + 1)}>Pagina următoare</button></nav>}<button className="retention-link" type="button" onClick={() => showFewer(key)}>Vezi mai puține</button></div></footer>}
                  </>}
                </section>;
              })}
            </div>
            </div>
          </>}
      <dialog className="retention-dialog" ref={extensionDialog} aria-labelledby="retention-extension-title" onClose={() => { if (!savingExtension) setExtension(null); }}>
        {extension && <form onSubmit={saveExtension} noValidate>
          <div className="retention-dialog-head"><h2 id="retention-extension-title">Prelungire termen</h2><button className="retention-close" type="button" aria-label="Închide dialogul" onClick={() => extensionDialog.current?.close()}>×</button></div>
          <div className="retention-dialog-body">
            <div className="retention-document-info"><span>Document</span><strong>{displayTitle(extension)}</strong><span>Termen inițial</span><strong>{formatDate(extension.first_eligible_date)}</strong><span>Termen curent</span><strong>{formatDate(extensionBase)}</strong></div>
            <fieldset className="retention-extension-options"><legend>Prelungire</legend>{[['1-month', '1 lună'], ['6-months', '6 luni'], ['1-year', '1 an'], ['custom', 'Alege o dată']].map(([value, label]) => <label key={value} className="retention-extension-option"><input type="radio" name="extension-choice" value={value} checked={extensionChoice === value} onChange={() => setExtensionChoice(value)} />{label}</label>)}</fieldset>
            {extensionChoice === 'custom' && <div className="retention-field"><label htmlFor="retention-custom-date">Noul termen de păstrare</label><input id="retention-custom-date" type="date" value={customDate} min={minimumExtensionDate} onChange={(event) => setCustomDate(event.target.value)} aria-describedby="retention-extension-error" />{!customDate && <span className="retention-hint">Alegeți o dată ulterioară termenului curent.</span>}</div>}
            {proposedDate && <p className="retention-extension-preview" role="status" aria-live="polite">Noul termen de păstrare: <strong>{formatDate(proposedDate)}</strong></p>}
            {extensionError && <p className="retention-dialog-error" id="retention-extension-error" role="alert">{extensionError}</p>}
          </div>
          <div className="retention-dialog-actions"><button className="button secondary" type="button" onClick={() => extensionDialog.current?.close()} disabled={savingExtension}>Anulează</button><button className="button" type="submit" disabled={savingExtension || !proposedDate || proposedDate < minimumExtensionDate}>{savingExtension ? 'Se salvează…' : 'Salvează noul termen'}</button></div>
        </form>}
      </dialog>
      <dialog className="retention-dialog" ref={destructionDialog} aria-labelledby="retention-destruction-title" onCancel={(event) => { if (destroying) event.preventDefault(); }} onClose={() => { if (!destroying) { setDestructionDocuments([]); setDestructionError(''); } }}>
        <form onSubmit={confirmDestruction}>
          <div className="retention-dialog-head"><h2 id="retention-destruction-title">Confirmare casare</h2><button className="retention-close" type="button" aria-label="Închide dialogul" disabled={destroying} onClick={() => destructionDialog.current?.close()}>×</button></div>
          <div className="retention-dialog-body">
            <p>Documentele selectate:</p>
            <ul className="retention-destruction-list">{destructionDocuments.map((document) => <li key={document.document_id}><strong>{displayTitle(document)}</strong><span>Termen {formatDate(document.effective_first_eligible_date)}</span></li>)}</ul>
            <p className="retention-destruction-consequence">Confirmarea șterge definitiv scanurile și toate versiunile documentelor selectate și încheie accesul la acestea. Dovezile cerute se păstrează în jurnalul de audit.</p>
            <p>Pentru documentele C.S., administratorul se asigură că procedurile necesare în afara aplicației au fost parcurse.</p>
            <label className="retention-destruction-confirm"><input type="checkbox" checked={confirmOfflineProcedure} disabled={destroying} onChange={(event) => setConfirmOfflineProcedure(event.target.checked)} /><span>Confirm că procedurile aplicabile documentelor selectate au fost verificate și că solicit casarea acestora.</span></label>
            {destructionError && <p className="retention-dialog-error" role="alert">{destructionError}</p>}
          </div>
          <div className="retention-dialog-actions"><button className="button secondary" type="button" disabled={destroying} onClick={() => destructionDialog.current?.close()}>Anulează</button><button className="button danger" type="submit" disabled={!confirmOfflineProcedure || destroying || destructionDocuments.length === 0}>{destroying ? 'Se procesează…' : destructionError ? 'Reîncearcă' : 'Confirmă casarea'}</button></div>
        </form>
      </dialog>
    </main>
  );
}

function RetentionRow({ document, group, isAdmin, selected, onSelect, onExtend, onDestroy }) {
  const extended = document.retention_extension_date && document.first_eligible_date !== document.effective_first_eligible_date;
  const remainingDays = Math.max(0, Math.ceil((new Date(`${document.effective_first_eligible_date}T12:00:00Z`) - new Date(`${todayInBucharest()}T12:00:00Z`)) / 86400000));
  const canExtend = isAdmin && !['pending', 'permanent'].includes(document.retention_status);
  const canDestroy = document.eligible && document.retention_status !== 'permanent';
  return <div className={`retention-row${isAdmin ? '' : ' retention-readonly-columns'}`} role="row">
    <div className="retention-document-cell" role="cell">
      <span className="retention-selection-slot">{isAdmin && group === 'expired' && <label className="retention-checkbox-label"><input type="checkbox" checked={selected} disabled={!document.eligible} onChange={onSelect} aria-label={`Selectează pentru casare: ${displayTitle(document)}`} /><span className="screen-reader-only">Selectează documentul eligibil pentru casare</span></label>}</span>
      <span className="retention-document-copy"><strong className="retention-document-title">{displayTitle(document)}</strong><span className="retention-document-meta"><span>{document.document_type || 'Document arhivistic'}</span><span aria-hidden="true">·</span><span>Dosar nr. {document.physical_dossier_number || '—'}</span>{document.cs_flag && <span className="retention-cs-badge">C.S.</span>}</span></span>
    </div>
    <div className="retention-date-cell" role="cell"><span className="retention-effective-date">{formatDate(document.effective_first_eligible_date)}</span>{extended && <><span className="retention-extended-badge">Prelungit</span><span className="retention-original-date">Termen inițial: {formatDate(document.first_eligible_date)}</span></>}{group === 'upcoming' && <span className="retention-days">{remainingDays} zile rămase</span>}</div>
    {isAdmin && <div className="retention-actions" role="cell">{canExtend && <button className="retention-action-extend" type="button" onClick={onExtend}>Prelungește termenul</button>}{canDestroy && <button className="retention-action-destroy" type="button" onClick={onDestroy}>Casează</button>}</div>}
  </div>;
}
