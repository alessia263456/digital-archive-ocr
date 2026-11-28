import React, { useEffect, useMemo, useState } from 'react';
import { api } from '../api.js';
import './DocumentViewer.css';

function dateLabel(value) {
  if (!value) return 'Dată necunoscută';
  return new Intl.DateTimeFormat('ro-RO', { dateStyle: 'medium' }).format(new Date(value));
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

  useEffect(() => {
    let active = true;
    setLoading(true);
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
  }, [documentId]);

  const pdfUrl = useMemo(() => selectedVersion
    ? api.documentPdf(documentId, selectedVersion.id, variant, 'inline', pdfOperation)
    : undefined, [documentId, selectedVersion, variant, pdfOperation]);

  function selectVersion(version) {
    setSelectedVersion(version);
    setPdfOperation(crypto.randomUUID());
  }

  function changeVariant(nextVariant) {
    if (nextVariant === variant) return;
    setVariant(nextVariant);
    setPdfOperation(crypto.randomUUID());
  }

  function downloadPdf() {
    if (!selectedVersion) return;
    window.open(api.documentPdf(documentId, selectedVersion.id, variant, 'attachment', crypto.randomUUID()), '_blank', 'noopener');
  }

  if (loading) return <main className="document-viewer-state" role="status">Se încarcă documentul…</main>;
  if (error || !document) return <main className="document-viewer-state"><p role="alert">{error || 'Documentul nu este disponibil.'}</p><button type="button" className="archive-button archive-button-secondary" onClick={onBack}>Înapoi la arhivă</button></main>;

  return <main className="document-viewer" data-testid="document-viewer">
    <header className="document-viewer-header">
      <button className="archive-button archive-button-secondary" type="button" onClick={onBack}>← Înapoi</button>
      <div className="document-viewer-title"><h1>{document.title}</h1><p>{document.document_type || 'Document arhivistic'}{document.act_date ? ` · ${dateLabel(document.act_date)}` : ''}</p></div>
      <div className="document-viewer-actions">
        {staff && <div className="document-viewer-variants" role="group" aria-label="Varianta documentului">
          <button type="button" aria-pressed={variant === 'original'} onClick={() => changeVariant('original')}>Original</button>
          <button type="button" aria-pressed={variant === 'redacted'} onClick={() => changeVariant('redacted')}>Anonimizat</button>
        </div>}
        <button type="button" className="archive-button" onClick={downloadPdf}>Descarcă PDF</button>
      </div>
    </header>
    <div className={`document-viewer-body ${sidebarOpen ? '' : 'sidebar-collapsed'}`}>
      <aside className="document-viewer-sidebar" aria-label="Navigare document" hidden={!sidebarOpen}>
        {!staff && <div className="document-viewer-tabs" role="tablist" aria-label="Panoul documentului">
          <button id="document-pages-tab" role="tab" aria-selected="true" aria-controls="document-pages-panel" type="button">Pagini</button>
        </div>}
        {!staff && <section id="document-pages-panel" role="tabpanel" aria-labelledby="document-pages-tab" className="document-pages-panel">
          <p>Documentul este afișat în vizualizatorul PDF.</p>
          <p className="document-version-current">Versiunea {selectedVersion?.version_number}{selectedVersion?.current ? ' · Actuală' : ''}</p>
        </section>}
        {staff && <section id="document-versions-panel" role="tabpanel" aria-label="Versiuni" className="document-versions-panel">
          <h2>Istoric versiuni</h2>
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
      </aside>
      <section className="document-pdf-area" aria-label="Vizualizator PDF">
        <button className="document-sidebar-toggle" type="button" aria-label={sidebarOpen ? 'Restrânge panoul' : 'Extinde panoul'} aria-expanded={sidebarOpen} onClick={() => setSidebarOpen((open) => !open)}>{sidebarOpen ? '‹' : '›'}</button>
        {pdfUrl && <iframe key={pdfUrl} title={`${document.title}, versiunea ${selectedVersion?.version_number}`} src={pdfUrl} />}
      </section>
    </div>
  </main>;
}
