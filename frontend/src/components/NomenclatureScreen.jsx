import React, { useEffect, useMemo, useState } from 'react';
import { api } from '../api.js';
import './NomenclatureScreen.css';

const PAGE_SIZE = 10;
const searchableFields = ['document_type', 'subtype', 'storage_context', 'archival_indicator', 'retention_term', 'retention_computation_base', 'source_rule'];

export function NomenclatureScreen() {
  const [entries, setEntries] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState('');
  const [indicator, setIndicator] = useState('');
  const [term, setTerm] = useState('');
  const [cs, setCs] = useState('');
  const [page, setPage] = useState(1);

  async function load() {
    setLoading(true);
    setError('');
    try {
      const result = await api.nomenclature();
      setEntries(result.nomenclature_entries || []);
    } catch (requestError) {
      setError(requestError.message || 'Nomenclatorul nu a putut fi încărcat. Încercați din nou.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => { load(); }, []);

  const categories = useMemo(() => [...new Set(entries.map((entry) => entry.document_type))].sort((a, b) => a.localeCompare(b, 'ro')), [entries]);
  const indicators = useMemo(() => [...new Set(entries.map((entry) => entry.archival_indicator))].sort((a, b) => a.localeCompare(b, 'ro', { numeric: true })), [entries]);
  const filtered = useMemo(() => {
    const normalizedQuery = query.trim().toLocaleLowerCase('ro');
    return entries.filter((entry) => {
      const matchesQuery = !normalizedQuery || searchableFields.some((field) => String(entry[field] ?? '').toLocaleLowerCase('ro').includes(normalizedQuery));
      const matchesCategory = !category || entry.document_type === category;
      const matchesIndicator = !indicator || entry.archival_indicator === indicator;
      const matchesTerm = !term || (term === 'permanent' ? entry.retention_term === 'P' : entry.retention_term !== 'P');
      const matchesCs = !cs || (cs === 'yes' ? entry.cs_flag : !entry.cs_flag);
      return matchesQuery && matchesCategory && matchesIndicator && matchesTerm && matchesCs;
    });
  }, [entries, query, category, indicator, term, cs]);

  const pageCount = Math.ceil(filtered.length / PAGE_SIZE);
  const safePage = Math.min(page, Math.max(1, pageCount));
  const visible = filtered.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);
  const first = filtered.length ? (safePage - 1) * PAGE_SIZE + 1 : 0;
  const last = first + visible.length - 1;
  const totalLabel = filtered.length === 1 ? '1 rezultat' : `${filtered.length}${filtered.length >= 20 ? ' de' : ''} rezultate`;

  function resetPage(setter) {
    return (event) => { setter(event.target.value); setPage(1); };
  }

  function clearFilters() {
    setQuery(''); setCategory(''); setIndicator(''); setTerm(''); setCs(''); setPage(1);
  }

  return (
    <main className="nomenclature-screen" aria-busy={loading}>
      <header className="nomenclature-heading">
        <div><p className="nomenclature-eyebrow">ARHIVĂ · INSTRUMENTE DE LUCRU</p><h1>Nomenclator arhivistic</h1><p>Consultare clasificări și termene de păstrare</p></div>
        <span className="nomenclature-readonly">Doar consultare</span>
      </header>

      <section className="nomenclature-toolbar" aria-label="Căutare și filtre">
        <label className="nomenclature-search">Caută în nomenclator
          <input type="search" role="searchbox" aria-label="Caută în nomenclator" placeholder="Categorie, subtip, indicativ sau regulă…" value={query} onChange={resetPage(setQuery)} />
        </label>
        <div className="nomenclature-filters">
          <label>Categorie principală<select value={category} onChange={resetPage(setCategory)}><option value="">Toate categoriile</option>{categories.map((value) => <option key={value} value={value}>{value}</option>)}</select></label>
          <label>Indicativ arhivistic<select value={indicator} onChange={resetPage(setIndicator)}><option value="">Toate indicativele</option>{indicators.map((value) => <option key={value} value={value}>{value}</option>)}</select></label>
          <label>Termen de păstrare<select value={term} onChange={resetPage(setTerm)}><option value="">Toate termenele</option><option value="permanent">Permanent</option><option value="limited">Cu termen</option></select></label>
          <label>Marcaj C.S.<select value={cs} onChange={resetPage(setCs)}><option value="">Toate</option><option value="yes">Cu C.S.</option><option value="no">Fără C.S.</option></select></label>
        </div>
        <button className="nomenclature-reset" type="button" onClick={clearFilters}>Resetează filtrele</button>
      </section>

      <div className="nomenclature-results-line"><span id="nomenclature-result-count" aria-live="polite">{loading ? 'Se încarcă nomenclatorul…' : error ? 'Nomenclator indisponibil' : entries.length === 0 ? '0 clasificări' : `${first}–${last} din ${totalLabel}`}</span>{!loading && !error && entries.length > 0 && <span>{entries.length} clasificări în nomenclator</span>}</div>

      {loading ? <div className="nomenclature-state" role="status"><span className="nomenclature-spinner" aria-hidden="true" />Se încarcă nomenclatorul…</div>
        : error ? <section className="nomenclature-state is-error" role="alert"><h2>Nomenclatorul nu a putut fi încărcat</h2><p>{error}</p><button className="button secondary" type="button" onClick={load}>Reîncearcă</button></section>
          : !entries.length ? <section className="nomenclature-state"><h2>Nicio clasificare de afișat</h2><p>Nomenclatorul nu conține clasificări.</p></section>
            : !filtered.length ? <section className="nomenclature-state"><h2>Niciun rezultat găsit</h2><p>Încearcă alți termeni sau resetează filtrele pentru a vedea toate clasificările.</p><button className="button secondary" type="button" onClick={clearFilters}>Resetează filtrele</button></section>
              : <>
                <div className="nomenclature-table-wrap"><table className="nomenclature-table"><caption className="screen-reader-only">Clasificări și termene de păstrare din Nomenclatorul arhivistic</caption><thead><tr><th scope="col">Clasificare</th><th scope="col">Indicativ</th><th scope="col">Păstrare</th><th scope="col">De când curge timpul</th></tr></thead><tbody>{visible.map((entry) => <tr key={entry.id}>
                  <td data-label="Clasificare"><div className="nomenclature-classification"><strong>{entry.document_type}</strong><span>{entry.subtype}</span><small>{entry.storage_context}</small></div></td>
                  <td data-label="Indicativ"><span className="nomenclature-indicator">{entry.archival_indicator}</span></td>
                  <td data-label="Păstrare"><div className="nomenclature-term">{entry.retention_term === 'P' ? 'Păstrare permanentă' : entry.retention_term.replace(/ C\.S\./, '')}{entry.cs_flag && <span className="nomenclature-cs">Cu C.S.</span>}</div></td>
                  <td data-label="De când curge timpul"><span>{entry.retention_computation_base}</span><details><summary>Vezi regula</summary><p>{entry.source_rule}</p></details></td>
                </tr>)}</tbody></table></div>
                {pageCount > 1 && <nav id="nomenclature-pagination" className="nomenclature-pagination" aria-label="Paginarea nomenclatorului"><span>Pagina {safePage} din {pageCount}</span><div className="nomenclature-page-controls">
                  <button type="button" aria-label="Pagina anterioară" disabled={safePage === 1} onClick={() => setPage(safePage - 1)}>‹</button>
                  {Array.from({ length: pageCount }, (_, index) => index + 1).map((number) => <button key={number} type="button" aria-label={`Pagina ${number}`} aria-current={safePage === number ? 'page' : undefined} onClick={() => setPage(number)}>{number}</button>)}
                  <button type="button" aria-label="Pagina următoare" disabled={safePage === pageCount} onClick={() => setPage(safePage + 1)}>›</button>
                </div></nav>}
              </>}
    </main>
  );
}
