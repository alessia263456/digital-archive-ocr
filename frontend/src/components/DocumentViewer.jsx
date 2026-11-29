import React, { useEffect, useMemo, useState } from 'react';
import { api } from '../api.js';
import { PdfDocument, PdfPageSequence, PdfPageThumbnails } from './PdfDocument.jsx';
import { ShareLinkDialog } from './ShareLinkDialog.jsx';
import './DocumentViewer.css';

function dateLabel(value) {
  if (!value) return 'Dată necunoscută';
  return new Intl.DateTimeFormat('ro-RO', { dateStyle: 'medium' }).format(new Date(value));
}

function Glyph({ name }) {
  const paths = {
    back: <><path d="m15 18-6-6 6-6" /><path d="M20 12H9" /></>,
    pages: <><rect x="5" y="4" width="13" height="16" rx="1" /><path d="M8 8h7M8 11h7M8 14h5" /><path d="M8 2h13v16" /></>,
    download: <><path d="M12 3v12m-5-5 5 5 5-5" /><path d="M4 16v5h16v-5" /></>,
    share: <><path d="m8.7 10.5 6.6-4m-6.6 7 6.6 4" /><circle cx="6" cy="12" r="3" /><circle cx="18" cy="5" r="3" /><circle cx="18" cy="19" r="3" /></>,
    previous: <path d="m15 18-6-6 6-6" />,
    next: <path d="m9 18 6-6-6-6" />,
    minus: <><circle cx="10" cy="10" r="6" /><path d="m15 15 5 5M7 10h6" /></>,
    plus: <><circle cx="10" cy="10" r="6" /><path d="m15 15 5 5M7 10h6m-3-3v6" /></>,
  };
  return <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">{paths[name]}</svg>;
}

export function DocumentViewer({ documentId, role, onBack }) {
  const staff = role === 'admin' || role === 'arhivar';
  const [document, setDocument] = useState(null);
  const [versions, setVersions] = useState([]);
  const [selectedVersion, setSelectedVersion] = useState(null);
  const [variant, setVariant] = useState(staff ? 'original' : 'redacted');
  const [pdfOperation, setPdfOperation] = useState(() => crypto.randomUUID());
  const [loading, setLoading] = useState(true);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [error, setError] = useState('');
  const [historyError, setHistoryError] = useState('');
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [sidebarTab, setSidebarTab] = useState('pages');
  const [currentPage, setCurrentPage] = useState(1);
  const [pageCount, setPageCount] = useState(0);
  const [zoom, setZoom] = useState(100);
  const [shareOpen, setShareOpen] = useState(false);
  const archiveTitle = document?.act_number ? `Act nr. ${document.act_number}` : document?.document_type || document?.title;

  useEffect(() => {
    let active = true;
    setLoading(true);
    setDocument(null);
    setSelectedVersion(null);
    setVersions([]);
    setPdfOperation(crypto.randomUUID());
    setCurrentPage(1);
    setPageCount(0);
    setError('');
    setHistoryError('');
    setSidebarTab('pages');
    api.documentViewer(documentId).then(({ document: current }) => {
      if (!active) return;
      setDocument(current);
      setSelectedVersion({ id: current.version_id, version_number: current.version_number, current: true, created_at: current.created_at });
      setError('');
      if (staff) {
        setHistoryLoading(true);
        api.documentVersions(documentId, crypto.randomUUID())
          .then((result) => { if (active) setVersions(result.data); })
          .catch((requestError) => { if (active) setHistoryError(requestError.message || 'Versiunile nu au putut fi încărcate.'); })
          .finally(() => { if (active) setHistoryLoading(false); });
      }
    }).catch((requestError) => { if (active) setError(requestError.message || 'Documentul nu a putut fi încărcat.'); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [documentId, staff]);

  const pdfUrl = useMemo(() => selectedVersion
    ? api.documentPdf(documentId, selectedVersion.id, variant, 'inline', pdfOperation)
    : undefined, [documentId, selectedVersion, variant, pdfOperation]);

  function selectVersion(version) {
    if (!version || version.id === selectedVersion?.id) return;
    setSelectedVersion(version);
    setPdfOperation(crypto.randomUUID());
    setCurrentPage(1);
    setPageCount(0);
  }

  function changeVariant(nextVariant) {
    if (nextVariant === variant) return;
    setVariant(nextVariant);
    setPdfOperation(crypto.randomUUID());
    setCurrentPage(1);
  }

  function downloadPdf() {
    if (!selectedVersion) return;
    window.open(api.documentPdf(documentId, selectedVersion.id, variant, 'attachment', crypto.randomUUID()), '_blank', 'noopener');
  }

  if (loading) return <main className="document-viewer-state" role="status">Se încarcă documentul…</main>;
  if (error || !document) return <main className="document-viewer-state"><p role="alert">{error || 'Documentul nu este disponibil.'}</p><button type="button" className="archive-button archive-button-secondary" onClick={onBack}>Înapoi la arhivă</button></main>;

  return <main className="document-viewer" data-testid="document-viewer">
    <header className="document-viewer-header">
      <button className="document-back" type="button" aria-label="Înapoi la lista documentelor" onClick={onBack}><Glyph name="back" /></button>
      <h1 className="document-viewer-title">{archiveTitle}</h1>
      <p className="document-viewer-dossier">{[document.document_type, document.act_date ? dateLabel(document.act_date) : null].filter(Boolean).join(' · ')}</p>
    </header>
    <PdfDocument key={pdfUrl} source={pdfUrl} className="document-viewer-pdf-scope" onPageCount={setPageCount}>
    {({ status, pageCount: renderedPages, currentPage: activePage, setCurrentPage: choosePage, goToPage }) => <section className={`document-viewer-workspace${sidebarOpen ? '' : ' sidebar-collapsed'}`}>
      {sidebarOpen && <aside className="document-viewer-sidebar" aria-label="Navigarea documentului">
        <div className="document-sidebar-header">
          <div className="document-viewer-tabs" role="tablist" aria-label="Navigare în document">
            <button id="document-pages-tab" role="tab" aria-selected={sidebarTab === 'pages'} aria-controls="document-pages-panel" tabIndex={sidebarTab === 'pages' ? 0 : -1} type="button" onClick={() => setSidebarTab('pages')}>Pagini{pageCount ? ` (${pageCount})` : ''}</button>
            {staff && <button id="document-versions-tab" role="tab" aria-selected={sidebarTab === 'versions'} aria-controls="document-versions-panel" tabIndex={sidebarTab === 'versions' ? 0 : -1} type="button" onClick={() => setSidebarTab('versions')}>Versiuni</button>}
          </div>
          <button className="document-close-sidebar" type="button" aria-label="Închide panoul" onClick={() => setSidebarOpen(false)}>×</button>
        </div>
        <section id="document-pages-panel" role="tabpanel" aria-labelledby="document-pages-tab" hidden={sidebarTab !== 'pages'} className="document-pages-panel">
          {status === 'ready' && <PdfPageThumbnails currentPage={activePage} onSelectPage={(page) => { choosePage(page); setCurrentPage(page); }} />}
          <p className="document-version-current">Versiunea {selectedVersion?.version_number}{selectedVersion?.current ? ' · Actuală' : ''}</p>
        </section>
        {staff && <section id="document-versions-panel" role="tabpanel" aria-labelledby="document-versions-tab" hidden={sidebarTab !== 'versions'} className="document-versions-panel">
          {historyLoading && <p role="status">Se încarcă versiunile…</p>}
          {historyError && <p role="alert">{historyError}</p>}
          {!historyLoading && !historyError && <ul>
            {versions.map((version) => <li key={version.id}>
              <button type="button" className={selectedVersion?.id === version.id ? 'selected' : ''} aria-current={selectedVersion?.id === version.id ? 'true' : undefined} onClick={() => selectVersion(version)}>
                <strong>Versiunea {version.version_number}</strong>
                <time dateTime={version.created_at}>{dateLabel(version.created_at)}</time>
                {version.current && <span className="document-current-badge">Actuală</span>}
              </button>
            </li>)}
          </ul>}
          {selectedVersion && !selectedVersion.current && <button className="document-return-current" type="button" onClick={() => selectVersion(versions.find((version) => version.current))}>← Revino la versiunea actuală</button>}
        </section>}
      </aside>}
      <section className="document-viewer-canvas" aria-label="Vizualizator PDF">
        <div className="document-viewer-overlay">
          <button className="document-sidebar-toggle" type="button" aria-label={sidebarOpen ? 'Restrânge panoul' : 'Extinde panoul'} aria-expanded={sidebarOpen} aria-controls="document-pages-panel" onClick={() => setSidebarOpen((open) => !open)}><Glyph name="pages" /></button>
          <div className="document-center-control">
            {staff && <div className="document-viewer-variants" role="group" aria-label="Varianta documentului">
              <button type="button" aria-pressed={variant === 'original'} onClick={() => changeVariant('original')}>Original</button>
              <button type="button" aria-pressed={variant === 'redacted'} onClick={() => changeVariant('redacted')}>Anonimizat</button>
            </div>}
            {!staff && <span className="document-reader-badge">Anonimizat</span>}
          </div>
          <div className="document-viewer-actions">
            <button className="document-icon-button" type="button" aria-label="Descarcă PDF" title="Descarcă PDF" onClick={downloadPdf} disabled={!selectedVersion}><Glyph name="download" /></button>
            {staff && <button className="document-icon-button" type="button" aria-label="Partajare link" title="Partajare link" onClick={() => setShareOpen(true)} disabled={!selectedVersion}><Glyph name="share" /></button>}
          </div>
        </div>
        {status === 'ready' && <PdfPageSequence currentPage={activePage} onPageChange={(page) => { choosePage(page); setCurrentPage(page); }} scale={zoom} />}
        {status === 'ready' && <nav className="document-floating-toolbar" aria-label="Controale vizualizator document">
          <button type="button" aria-label="Pagina anterioară" title="Pagina anterioară" disabled={activePage <= 1} onClick={() => goToPage(Math.max(1, activePage - 1))}><Glyph name="previous" /></button>
          <span>Pagina {activePage} / {renderedPages}</span>
          <button type="button" aria-label="Pagina următoare" title="Pagina următoare" disabled={activePage >= renderedPages} onClick={() => goToPage(Math.min(renderedPages, activePage + 1))}><Glyph name="next" /></button>
          <i aria-hidden="true" />
          <button type="button" aria-label="Micșorare zoom" title="Micșorare zoom" disabled={zoom <= 60} onClick={() => setZoom((value) => Math.max(60, value - 10))}><Glyph name="minus" /></button>
          <output aria-live="polite">{zoom}%</output>
          <button type="button" aria-label="Mărire zoom" title="Mărire zoom" disabled={zoom >= 180} onClick={() => setZoom((value) => Math.min(180, value + 10))}><Glyph name="plus" /></button>
          <i aria-hidden="true" />
          <button type="button" className="document-fit-button" onClick={() => setZoom(100)}>Potrivește</button>
        </nav>}
      </section>
    </section>}
    </PdfDocument>
    {shareOpen && staff && selectedVersion && <ShareLinkDialog version={selectedVersion} variant={variant} onClose={() => setShareOpen(false)} />}
  </main>;
}
