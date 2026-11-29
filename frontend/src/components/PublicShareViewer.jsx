import React, { useEffect, useState } from 'react';
import { api } from '../api.js';
import { PdfDocument, PdfPageSequence, PdfPageThumbnails } from './PdfDocument.jsx';
import './PublicShareViewer.css';

function messageFor(error) {
  if (error?.body?.cod === 'link_unavailable' || error?.body?.cod === 'version_not_found' || error?.body?.cod === 'pdf_unavailable') return 'Linkul nu este disponibil. Poate să fi expirat sau să fi fost revocat. Cere un link nou persoanei care ți l-a trimis.';
  if (error?.body?.cod === 'too_many_attempts') return 'Prea multe încercări. Încearcă din nou mai târziu.';
  if (error?.body?.cod === 'password_invalid') return 'Parola nu este corectă. Verifică parola primită și încearcă din nou.';
  return error?.message || 'Documentul nu a putut fi încărcat. Încearcă din nou.';
}

export function PublicShareViewer({ token }) {
  const [state, setState] = useState('loading');
  const [password, setPassword] = useState('');
  const [passwordError, setPasswordError] = useState('');
  const [deliveryUrl, setDeliveryUrl] = useState('');
  const [downloadUrl, setDownloadUrl] = useState('');
  const [busy, setBusy] = useState(false);
  const [pageCount, setPageCount] = useState(0);
  const [currentPage, setCurrentPage] = useState(1);

  function reject(error) {
    if (error?.body?.cod === 'password_required' || error?.body?.cod === 'password_invalid' || error?.body?.cod === 'too_many_attempts') {
      setPasswordError(error?.body?.cod === 'password_required' ? '' : messageFor(error));
      setState('password');
      return;
    }
    setPasswordError('');
    setState(error?.body?.cod === 'link_unavailable' || error?.body?.cod === 'version_not_found' || error?.body?.cod === 'pdf_unavailable' ? 'unavailable' : 'error');
  }

  async function authorizeView(value = '') {
    setState('loading'); setPasswordError(''); setBusy(true);
    try {
      const result = await api.authorizeShareLink(token, 'view', value);
      setDeliveryUrl(result.delivery_url);
      setDownloadUrl('');
      setPageCount(0); setCurrentPage(1);
      setState('ready');
    } catch (error) { reject(error); }
    finally { setBusy(false); }
  }

  useEffect(() => {
    let active = true;
    setState('loading'); setPasswordError(''); setDeliveryUrl(''); setDownloadUrl('');
    api.authorizeShareLink(token, 'view').then((result) => {
      if (!active) return;
      setDeliveryUrl(result.delivery_url); setState('ready');
    }).catch((error) => {
      if (!active) return;
      if (error?.body?.cod === 'password_required') { setState('password'); return; }
      reject(error);
    });
    return () => { active = false; };
  }, [token]);

  async function submitPassword(event) {
    event.preventDefault();
    await authorizeView(password);
  }

  async function startDownload() {
    setBusy(true); setState('downloading'); setPasswordError('');
    try {
      const result = await api.authorizeShareLink(token, 'download', password);
      setDeliveryUrl(''); setDownloadUrl(result.delivery_url); setState('download');
    } catch (error) { reject(error); }
    finally { setBusy(false); }
  }

  return <main className="public-share-screen" data-state={state}>
    <header className="public-share-header"><h1>Document partajat</h1></header>
    {state === 'loading' && <section className="public-share-message" aria-busy="true"><p role="status">Se verifică linkul și se încarcă documentul…</p><div className="public-share-skeleton" aria-hidden="true" /><div className="public-share-skeleton" aria-hidden="true" /><div className="public-share-skeleton" aria-hidden="true" /></section>}
    {(state === 'password' || state === 'downloading') && <section className="public-share-message" aria-busy={busy}>
      {state === 'downloading' ? <p role="status">Se pregătește descărcarea…</p> : <>
        <h2>Document protejat cu parolă</h2>
        <p>Introdu parola primită de la persoana care ți-a trimis linkul.</p>
        <form className="public-share-password" onSubmit={submitPassword}>
          <label htmlFor="public-share-password">Parolă</label>
          <input id="public-share-password" type="password" autoComplete="off" value={password} onChange={(event) => setPassword(event.target.value)} aria-invalid={Boolean(passwordError && !passwordError.startsWith('Prea multe'))} aria-describedby={passwordError ? 'public-share-password-error' : undefined} disabled={busy} required />
          {passwordError && <p className="public-share-error" id="public-share-password-error" role="alert">{passwordError}</p>}
          <button type="submit" className="public-share-button" disabled={busy || !password}>{busy ? 'Se verifică…' : 'Deschide documentul'}</button>
        </form>
      </>}
    </section>}
    {state === 'unavailable' && <section className="public-share-message" role="alert"><h2>Link indisponibil</h2><p>{messageFor({ body: { cod: 'link_unavailable' } })}</p></section>}
    {state === 'error' && <section className="public-share-message" role="alert"><h2>Document indisponibil</h2><p>Documentul nu a putut fi încărcat. Încearcă din nou.</p><button type="button" className="public-share-button" onClick={() => authorizeView(password)}>Încearcă din nou</button></section>}
    {state === 'ready' && <PdfDocument key={deliveryUrl} source={deliveryUrl} className="public-share-pdf" onPageCount={(count) => { setPageCount(count); setCurrentPage(1); }}>
      {({ status, pageCount: renderedPages, currentPage: activePage, setCurrentPage: choosePage, goToPage }) => <section className="public-share-workspace">
        <aside className="public-share-pages" aria-label="Navigarea paginilor documentului">
          {status === 'ready' && <PdfPageThumbnails currentPage={activePage} onSelectPage={(page) => { choosePage(page); setCurrentPage(page); }} />}
          {status === 'ready' && <p>Versiunea selectată · {pageCount || renderedPages} pagini</p>}
        </aside>
        <section className="public-share-canvas" aria-label="PDF-ul partajat">
          {status === 'error' && <p className="public-share-error" role="alert">PDF-ul nu a putut fi încărcat. Reîncarcă pagina pentru a încerca din nou.</p>}
          {status === 'ready' && <PdfPageSequence currentPage={activePage} onPageChange={(page) => { choosePage(page); setCurrentPage(page); }} />}
          {status === 'ready' && <nav className="public-share-toolbar" aria-label="Controale PDF">
            <button type="button" aria-label="Pagina anterioară" disabled={activePage <= 1} onClick={() => goToPage(Math.max(1, activePage - 1))}>‹</button>
            <span aria-live="polite">Pagina {activePage} / {renderedPages}</span>
            <button type="button" aria-label="Pagina următoare" disabled={activePage >= renderedPages} onClick={() => goToPage(Math.min(renderedPages, activePage + 1))}>›</button>
            <button type="button" className="public-share-button" onClick={startDownload} disabled={busy}>Descarcă PDF</button>
          </nav>}
        </section>
      </section>}
    </PdfDocument>}
    {state === 'download' && <section className="public-share-message" aria-live="polite"><h2>Descărcarea a fost inițiată</h2><p>După finalizarea descărcării, poți reveni la vizualizarea documentului.</p><button type="button" className="public-share-button" onClick={() => authorizeView(password)}>Revino la vizualizare</button></section>}
    {downloadUrl && <iframe className="public-share-download-frame" title="Descărcare PDF" src={downloadUrl} aria-hidden="true" tabIndex={-1} />}
  </main>;
}
