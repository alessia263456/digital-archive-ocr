import React, { useEffect, useRef, useState } from 'react';
import { api } from '../api.js';
import './ShareLinkDialog.css';

function localDateTimeMin() {
  const value = new Date(Date.now() + 60_000);
  value.setMinutes(value.getMinutes() - value.getTimezoneOffset());
  return value.toISOString().slice(0, 16);
}

export function ShareLinkDialog({ version, variant, onClose }) {
  const [expiry, setExpiry] = useState('7d');
  const [customExpiry, setCustomExpiry] = useState('');
  const [password, setPassword] = useState('');
  const [shareUrl, setShareUrl] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const dialogRef = useRef(null);
  const firstRef = useRef(null);
  const busyRef = useRef(busy);
  const onCloseRef = useRef(onClose);
  busyRef.current = busy;
  onCloseRef.current = onClose;

  useEffect(() => {
    const previous = document.activeElement;
    firstRef.current?.focus();
    function onKeyDown(event) {
      if (event.key === 'Escape' && !busyRef.current) { event.preventDefault(); onCloseRef.current(); }
      if (event.key !== 'Tab') return;
      const items = [...dialogRef.current.querySelectorAll('button:not(:disabled), input:not(:disabled), select:not(:disabled)')];
      const first = items[0]; const last = items.at(-1);
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus(); }
    }
    document.addEventListener('keydown', onKeyDown);
    return () => { document.removeEventListener('keydown', onKeyDown); previous?.focus?.(); };
  }, []);

  async function create(event) {
    event.preventDefault();
    setBusy(true); setError(''); setNotice('');
    try {
      const values = {
        document_version_id: version.id,
        variant,
        ...(expiry === 'custom'
          ? { expires_at: new Date(customExpiry).toISOString() }
          : { expiry }),
        ...(password ? { password } : {}),
      };
      const created = await api.createShareLink(values);
      setShareUrl(created.url);
      setNotice('Linkul public de partajare a fost creat.');
    } catch (requestError) {
      setError(requestError.message || 'Linkul nu a putut fi creat. Încearcă din nou.');
    } finally { setBusy(false); }
  }

  async function copy() {
    setNotice(''); setError('');
    try {
      await navigator.clipboard.writeText(shareUrl);
      setNotice('Linkul a fost copiat.');
    } catch {
      setError('Linkul nu a putut fi copiat automat. Selectează-l și copiază-l manual.');
    }
  }

  return <div className="share-dialog-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget && !busy) onClose(); }}>
    <section className="share-dialog" role="dialog" aria-modal="true" aria-labelledby="share-dialog-title" aria-busy={busy} ref={dialogRef}>
      <header className="share-dialog-header">
        <div>
          <h2 id="share-dialog-title">Creează link de partajare</h2>
          <p>Versiunea {version.version_number} · {variant === 'original' ? 'Original' : 'Anonimizat'}</p>
        </div>
        <button className="share-dialog-close" type="button" aria-label="Închide" onClick={onClose} disabled={busy}>×</button>
      </header>

      {shareUrl ? <div className="share-link-result">
        <label htmlFor="share-public-url">Link public de partajare</label>
        <input id="share-public-url" value={shareUrl} readOnly onFocus={(event) => event.currentTarget.select()} />
        <p>Linkul deschide vizualizatorul public. Se aplică expirarea și parola configurate.</p>
        {error && <p className="share-dialog-error" role="alert">{error}</p>}
        {notice && <p className="share-dialog-notice" role="status">{notice}</p>}
        <div className="share-dialog-actions">
          <button className="share-button secondary" type="button" onClick={copy}>Copiază linkul</button>
          <button className="share-button" type="button" onClick={onClose}>Închide</button>
        </div>
      </div> : <form className="share-dialog-form" onSubmit={create}>
        <div className="share-field">
          <label htmlFor="share-expiry">Expiră în</label>
          <select id="share-expiry" ref={firstRef} value={expiry} onChange={(event) => setExpiry(event.target.value)} disabled={busy}>
            <option value="24h">24 de ore</option>
            <option value="7d">7 zile</option>
            <option value="30d">30 de zile</option>
            <option value="custom">Dată și oră alese</option>
          </select>
        </div>
        {expiry === 'custom' && <div className="share-field">
          <label htmlFor="share-custom-expiry">Data expirării</label>
          <input id="share-custom-expiry" type="datetime-local" min={localDateTimeMin()} value={customExpiry} onChange={(event) => setCustomExpiry(event.target.value)} required disabled={busy} />
        </div>}
        <div className="share-field">
          <label htmlFor="share-password-create">Parolă (opțional)</label>
          <input id="share-password-create" type="password" autoComplete="new-password" value={password} onChange={(event) => setPassword(event.target.value)} maxLength={255} disabled={busy} />
        </div>
        <p className="share-dialog-note">Destinatarul va putea consulta numai PDF-ul acestei versiuni.</p>
        {error && <p className="share-dialog-error" role="alert">{error}</p>}
        <div className="share-dialog-actions">
          <button className="share-button secondary" type="button" onClick={onClose} disabled={busy}>Renunță</button>
          <button className="share-button" type="submit" disabled={busy || (expiry === 'custom' && !customExpiry)}>{busy ? 'Se creează…' : 'Creează linkul'}</button>
        </div>
      </form>}
    </section>
  </div>;
}
