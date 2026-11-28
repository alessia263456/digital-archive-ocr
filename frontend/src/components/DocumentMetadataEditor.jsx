import { useEffect, useRef, useState } from 'react';
import { ApiError, api } from '../api.js';
import './DocumentMetadataEditor.css';

const emptyMetadata = {
  act_date: '', act_number: '', physical_dossier_id: '', inventory_number: '', tags: [],
  contract_expiry: '', dossier_resolution_date: '', deposit_date: '', deposit_release_date: '',
};

function fieldValue(value) { return value ?? ''; }

function dateFieldValue(value) {
  const match = String(value ?? '').match(/^\d{4}-\d{2}-\d{2}/);
  return match?.[0] || '';
}

function normalizedFieldValue(name, value) {
  if (name === 'tags') {
    const values = Array.isArray(value) ? value : String(value || '').split(',');
    return values.map((tag) => tag.trim()).filter(Boolean);
  }
  if (name === 'physical_dossier_id') return value ? Number(value) : null;
  return value === '' || value === undefined ? null : value;
}

function optionValues(entries, key) {
  return [...new Set(entries.map((entry) => entry[key]).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'ro'));
}

function retentionDateField(retention) {
  if (!retention || retention.status === 'permanent') return null;
  const base = String(retention.computation_base || '').toLocaleLowerCase('ro');
  if (base.includes('expir') || base.includes('contract')) return ['contract_expiry', 'Expirarea contractului'];
  if (base.includes('soluțion') || base.includes('solution')) return ['dossier_resolution_date', 'Soluționarea dosarului'];
  if (base.includes('depun')) return ['deposit_date', 'Depunerea la păstrare'];
  if (base.includes('ridic') || base.includes('eliber')) return ['deposit_release_date', 'Ridicarea depozitului'];
  return null;
}

function retentionSummary(retention, entry, changed) {
  if (changed) return 'Retenție: Salvați clasificarea pentru recalculare.';
  const years = retention?.retention_years ?? entry?.retention_term;
  const base = retention?.computation_base || '';
  const duration = years === 'P' ? 'Permanent' : years ? `${years} ani` : '';
  return `Retenție: ${[duration, base].filter(Boolean).join(' · ') || '—'}`;
}

export function DocumentMetadataEditor({ documentId, onClose, onSaved }) {
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [creatingDossier, setCreatingDossier] = useState(false);
  const [data, setData] = useState(null);
  const [metadata, setMetadata] = useState(emptyMetadata);
  const [entryId, setEntryId] = useState('');
  const [dossiers, setDossiers] = useState([]);
  const [error, setError] = useState('');
  const [createError, setCreateError] = useState('');
  const [success, setSuccess] = useState(false);
  const [createOpen, setCreateOpen] = useState(false);
  const [newDossier, setNewDossier] = useState({ physical_dossier_number: '', inventory_number: '', description: '' });
  const closeRef = useRef(null);
  const dossierRequest = useRef(0);

  useEffect(() => {
    let active = true;
    api.documentMetadata(documentId)
      .then((result) => {
        if (!active) return;
        setData(result);
        setEntryId(String(result.nomenclature_entry?.id || ''));
        setMetadata({ ...emptyMetadata, ...result.metadata, tags: result.metadata.tags || [] });
        setDossiers(result.compatible_dossiers || []);
      })
      .catch((requestError) => { if (active) setError(requestError.message || 'Detaliile documentului nu au putut fi încărcate.'); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [documentId]);

  useEffect(() => {
    closeRef.current?.focus();
    function handleKeyDown(event) {
      if (event.key === 'Escape' && !saving) {
        if (createOpen) setCreateOpen(false);
        else onClose();
      }
      if (event.key === 'Tab') {
        const selector = createOpen
          ? '.metadata-create-dialog button:not(:disabled), .metadata-create-dialog input:not(:disabled)'
          : '.metadata-dialog button:not(:disabled), .metadata-dialog input:not(:disabled), .metadata-dialog select:not(:disabled)';
        const controls = [...document.querySelectorAll(selector)];
        if (!controls.length) return;
        const first = controls[0];
        const last = controls[controls.length - 1];
        if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
        else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
      }
    }
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose, saving, createOpen]);

  function setField(name, value) {
    setMetadata((previous) => ({ ...previous, [name]: value }));
    setError('');
    setSuccess(false);
  }

  function changeDossier(value) {
    const dossier = dossiers.find((option) => String(option.id) === value);
    setMetadata((previous) => ({ ...previous, physical_dossier_id: value, ...(dossier ? { inventory_number: dossier.inventory_number || '' } : {}) }));
    setError('');
    setSuccess(false);
  }

  async function changeClassification(value) {
    const requestId = ++dossierRequest.current;
    setEntryId(value);
    setMetadata((previous) => ({ ...previous, physical_dossier_id: '' }));
    setDossiers([]);
    setError('');
    setSuccess(false);
    if (!value) return;
    try {
      const result = await api.physicalDossiers(value);
      if (dossierRequest.current === requestId) setDossiers(result.dossiers || []);
    } catch (requestError) {
      if (dossierRequest.current === requestId) setError(requestError.message || 'Dosarele compatibile nu au putut fi încărcate.');
    }
  }

  function changeClassificationPart(field, value) {
    const entries = data?.nomenclature_entries || [];
    const current = entries.find((entry) => String(entry.id) === entryId);
    const target = { document_type: current?.document_type, subtype: current?.subtype, storage_context: current?.storage_context, [field]: value };
    const candidates = entries.filter((entry) => entry[field] === value);
    const matching = candidates.find((entry) => entry.document_type === target.document_type
      && entry.subtype === target.subtype && entry.storage_context === target.storage_context)
      || candidates[0];
    if (matching) void changeClassification(String(matching.id));
  }

  async function createDossier(event) {
    event.preventDefault();
    if (!entryId || creatingDossier) return;
    setCreatingDossier(true);
    setCreateError('');
    try {
      const result = await api.createPhysicalDossier({
        nomenclature_entry_id: Number(entryId),
        physical_dossier_number: newDossier.physical_dossier_number.trim(),
        inventory_number: newDossier.inventory_number.trim(),
        ...(newDossier.description.trim() ? { description: newDossier.description.trim() } : {}),
      });
      const dossier = result.dossier;
      setDossiers((previous) => [...previous.filter((item) => item.id !== dossier.id), dossier]);
      setMetadata((previous) => ({ ...previous, physical_dossier_id: String(dossier.id), inventory_number: dossier.inventory_number || '' }));
      setCreateOpen(false);
      setNewDossier({ physical_dossier_number: '', inventory_number: '', description: '' });
      setError('');
      setSuccess(false);
    } catch (requestError) {
      setCreateError(requestError.message || 'Dosarul fizic nu a putut fi creat. Verificați datele și încercați din nou.');
    } finally {
      setCreatingDossier(false);
    }
  }

  async function save(event) {
    event.preventDefault();
    if (!data || saving) return;
    setSaving(true);
    setError('');
    setSuccess(false);
    try {
      const originalMetadata = data.metadata || {};
      const metadataPayload = Object.fromEntries(Object.keys(emptyMetadata)
        .filter((field) => JSON.stringify(normalizedFieldValue(field, metadata[field]))
          !== JSON.stringify(normalizedFieldValue(field, originalMetadata[field])))
        .map((field) => [field, normalizedFieldValue(field, metadata[field])]));
      const classificationChanged = String(data.nomenclature_entry?.id || '') !== String(entryId);
      const result = await api.updateDocumentMetadata(documentId, metadataPayload, classificationChanged ? Number(entryId) : undefined, data.metadata_revision);
      setData((previous) => ({ ...previous, ...result, metadata_revision: result.metadata_revision }));
      setMetadata({ ...emptyMetadata, ...result.metadata, tags: result.metadata.tags || [] });
      setEntryId(String(result.nomenclature_entry?.id || entryId));
      setDossiers((previous) => previous.some((dossier) => dossier.id === result.physical_dossier?.id)
        ? previous : result.physical_dossier ? [...previous, result.physical_dossier] : previous);
      setSuccess(true);
      onSaved?.();
    } catch (requestError) {
      if (requestError instanceof ApiError && requestError.status === 409) {
        setError(requestError.message || 'Metadatele au fost modificate de alt utilizator. Reîncărcați documentul înainte de a salva din nou.');
      } else if (requestError instanceof ApiError && requestError.status === 422) {
        setError(requestError.message || 'Verificați datele introduse și dosarul fizic selectat.');
      } else {
        setError(requestError.message || 'Metadatele nu au putut fi salvate. Încercați din nou.');
      }
    } finally { setSaving(false); }
  }

  const entries = data?.nomenclature_entries || [];
  const selectedEntry = entries.find((entry) => String(entry.id) === entryId);
  const selectedParts = {
    document_type: selectedEntry?.document_type || '',
    subtype: selectedEntry?.subtype || '',
    storage_context: selectedEntry?.storage_context || '',
  };
  const classificationChanged = String(data?.nomenclature_entry?.id || '') !== entryId;
  const dateField = classificationChanged ? null : retentionDateField(data?.retention);
  const tagValues = Array.isArray(metadata.tags) ? metadata.tags : String(metadata.tags || '').split(',');
  const visibleTags = tagValues.length ? tagValues : [''];

  return <div className="metadata-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget && !saving && !createOpen) onClose(); }}>
    <form className="metadata-dialog" role="dialog" aria-modal="true" aria-labelledby="metadata-dialog-title" aria-busy={loading || saving} onSubmit={save} noValidate>
      <div className="metadata-dialog-head">
        <h2 id="metadata-dialog-title">Editează metadatele documentului</h2>
        <button ref={closeRef} className="metadata-close" type="button" onClick={onClose} aria-label="Închide" disabled={saving}>✕</button>
      </div>
      <div className="metadata-dialog-body">
        <p>Modificările se aplică documentului curent și se înregistrează în jurnalul de audit. Versiunea documentului nu se schimbă.</p>
        {loading && <p role="status">Se încarcă detaliile documentului…</p>}
        {!loading && data && <div className="metadata-form">
          <section className="metadata-section">
            <h3>Clasificare arhivistică</h3>
            <div className="metadata-fields">
              <label htmlFor="metadata-type">Tip document<select id="metadata-type" value={selectedParts.document_type} disabled={saving} onChange={(event) => changeClassificationPart('document_type', event.target.value)}>
                {optionValues(entries, 'document_type').map((value) => <option key={value}>{value}</option>)}
              </select></label>
              <label htmlFor="metadata-subtype">Subtip<select id="metadata-subtype" value={selectedParts.subtype} disabled={saving} onChange={(event) => changeClassificationPart('subtype', event.target.value)}>
                {optionValues(entries.filter((entry) => entry.document_type === selectedParts.document_type), 'subtype').map((value) => <option key={value}>{value}</option>)}
              </select></label>
              <label htmlFor="metadata-context">Context de arhivare<select id="metadata-context" value={selectedParts.storage_context} disabled={saving} onChange={(event) => changeClassificationPart('storage_context', event.target.value)}>
                {optionValues(entries.filter((entry) => entry.document_type === selectedParts.document_type && entry.subtype === selectedParts.subtype), 'storage_context').map((value) => <option key={value}>{value}</option>)}
              </select></label>
              <label htmlFor="metadata-indicator">Indicativ arhivistic<input id="metadata-indicator" value={selectedEntry?.archival_indicator || ''} readOnly disabled /></label>
            </div>
            <div className="metadata-retention">
              <p>{retentionSummary(data.retention, selectedEntry, classificationChanged)}</p>
            </div>
            {dateField && <label className="metadata-event-date" htmlFor={`metadata-${dateField[0]}`}>{dateField[1]}<input id={`metadata-${dateField[0]}`} type="date" value={dateFieldValue(metadata[dateField[0]])} disabled={saving} onChange={(event) => setField(dateField[0], event.target.value)} /></label>}
          </section>
          <section className="metadata-section metadata-identification">
            <h3>Identificarea actului</h3>
            <div className="identification-fields">
              <label htmlFor="metadata-act-date">Data actului<input id="metadata-act-date" type="date" value={fieldValue(metadata.act_date)} disabled={saving} onChange={(event) => setField('act_date', event.target.value)} /></label>
              <label htmlFor="metadata-act-number">Numărul actului<input id="metadata-act-number" value={fieldValue(metadata.act_number)} autoComplete="off" disabled={saving} onChange={(event) => setField('act_number', event.target.value)} /></label>
            </div>
          </section>
          <section className="metadata-section">
            <h3>Dosar fizic</h3>
            <label htmlFor="metadata-dossier">Dosar fizic<select id="metadata-dossier" value={metadata.physical_dossier_id || ''} disabled={saving || !entryId} onChange={(event) => changeDossier(event.target.value)}>
              <option value="">Selectați un dosar fizic</option>
              {dossiers.map((dossier) => <option key={dossier.id} value={dossier.id}>Dosar nr. {dossier.physical_dossier_number}</option>)}
            </select></label>
            <div className="metadata-dossier-details">
              <p className="muted">{selectedEntry ? `Indicativ: ${selectedEntry.archival_indicator} · Inventar: ${metadata.inventory_number || '—'} · Păstrare: ${selectedEntry.retention_term === 'P' ? 'Permanent' : `${selectedEntry.retention_term} ani`}` : 'Alegeți o clasificare arhivistică.'}</p>
              <button className="metadata-action" type="button" onClick={() => { setCreateError(''); setCreateOpen(true); }} disabled={saving || !entryId}>Creează dosarul fizic</button>
            </div>
            <label htmlFor="metadata-inventory">Număr de inventar<input id="metadata-inventory" value={fieldValue(metadata.inventory_number)} autoComplete="off" disabled={saving} onChange={(event) => setField('inventory_number', event.target.value)} /></label>
          </section>
          <section className="metadata-section">
            <h3>Etichete</h3>
            {visibleTags.map((tag, index) => <label key={`tag-${index}`} htmlFor={`metadata-tag-${index}`}>{index === 0 ? 'Etichete' : `Etichetă ${index + 1}`}<input id={`metadata-tag-${index}`} value={tag} disabled={saving} onChange={(event) => {
              const tags = [...tagValues];
              tags[index] = event.target.value;
              setField('tags', tags);
            }} /></label>)}
          <button className="metadata-action" type="button" disabled={saving} onClick={() => setField('tags', [...tagValues.filter((tag) => tag !== ''), ''])}>Adaugă etichetă</button>
          </section>
        </div>}
        {error && <div className="metadata-message error" role="alert">{error}</div>}
        {success && <div className="metadata-message success" role="status">Metadatele au fost actualizate.</div>}
      </div>
      <div className="metadata-dialog-foot">
        <button className="metadata-action" type="button" onClick={onClose} disabled={saving}>Anulează</button>
        <button className="metadata-action primary" type="submit" disabled={loading || saving || !data}>{saving ? 'Se salvează…' : 'Salvează modificările'}</button>
      </div>
    </form>
    {createOpen && <div className="metadata-create-backdrop">
      <form className="metadata-create-dialog" role="dialog" aria-modal="true" aria-labelledby="metadata-create-title" onSubmit={createDossier}>
        <h2 id="metadata-create-title">Creează dosarul fizic</h2>
        <label htmlFor="new-dossier-number">Numărul dosarului fizic<input id="new-dossier-number" required value={newDossier.physical_dossier_number} onChange={(event) => setNewDossier((previous) => ({ ...previous, physical_dossier_number: event.target.value }))} /></label>
        <label htmlFor="new-dossier-inventory">Număr inventar dosar<input id="new-dossier-inventory" required value={newDossier.inventory_number} onChange={(event) => setNewDossier((previous) => ({ ...previous, inventory_number: event.target.value }))} /></label>
        <label htmlFor="new-dossier-description">Descriere scurtă (opțional)<input id="new-dossier-description" value={newDossier.description} onChange={(event) => setNewDossier((previous) => ({ ...previous, description: event.target.value }))} /></label>
        {createError && <div className="metadata-message error" role="alert">{createError}</div>}
        <div className="metadata-create-actions">
          <button className="metadata-action" type="button" onClick={() => setCreateOpen(false)} disabled={creatingDossier}>Anulează</button>
          <button className="metadata-action primary" type="submit" disabled={creatingDossier}>{creatingDossier ? 'Se creează…' : 'Creează dosarul'}</button>
        </div>
      </form>
    </div>}
  </div>;
}
