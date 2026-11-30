import React, { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '../api.js';
import './Statistics.css';

const PERIODS = [
  ['today', 'Astăzi'], ['last-7-days', 'Ultimele 7 zile'], ['last-30-days', 'Ultimele 30 de zile'],
  ['this-month', 'Luna aceasta'], ['last-month', 'Luna trecută'], ['this-year', 'Anul acesta'],
  ['all-time', 'Toată perioada'], ['custom', 'Interval personalizat'],
];

function todayInBucharest() {
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Bucharest', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date());
  return `${parts.find((part) => part.type === 'year').value}-${parts.find((part) => part.type === 'month').value}-${parts.find((part) => part.type === 'day').value}`;
}

function monthStart(value) { return `${value.slice(0, 7)}-01`; }

function displayDate(value, withTime = false) {
  if (!value) return 'Dată indisponibilă';
  return new Intl.DateTimeFormat('ro-RO', {
    dateStyle: 'medium', ...(withTime ? { timeStyle: 'short' } : {}), timeZone: 'Europe/Bucharest',
  }).format(new Date(value));
}

function pluralDocuments(count) { return `${count} ${count === 1 ? 'document' : 'documente'} din perioada selectată`; }

function StatisticsMetric({ children, href, label, className = '' }) {
  return <a className={`statistics-deadline ${className}`} href={href} aria-label={label}>{children}</a>;
}

export function Statistics() {
  const today = todayInBucharest();
  const [period, setPeriod] = useState('this-month');
  const [dateFrom, setDateFrom] = useState(monthStart(today));
  const [dateTo, setDateTo] = useState(today);
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const requestSequence = useRef(0);

  const load = useCallback(async (selectedPeriod = period, from = dateFrom, to = dateTo) => {
    if (selectedPeriod === 'custom' && (!from || !to || from > to)) {
      setData(null);
      setLoading(false);
      setError(from && to ? 'Data de început trebuie să fie anterioară sau egală cu data de sfârșit.' : 'Alegeți data de început și data de sfârșit.');
      return;
    }
    const requestId = ++requestSequence.current;
    setLoading(true);
    setError('');
    try {
      const result = await api.statistics({
        period: selectedPeriod,
        ...(selectedPeriod === 'custom' ? { act_date_from: from, act_date_to: to } : {}),
      });
      if (requestId === requestSequence.current) setData(result);
    } catch (requestError) {
      if (requestId === requestSequence.current) setError(requestError.message || 'Statisticile nu au putut fi încărcate. Încercați din nou.');
    } finally {
      if (requestId === requestSequence.current) setLoading(false);
    }
  }, [dateFrom, dateTo, period]);

  useEffect(() => { void load(); }, [load]);

  function changePeriod(value) {
    if (value === 'custom') {
      const start = monthStart(todayInBucharest());
      const end = todayInBucharest();
      setDateFrom(start);
      setDateTo(end);
    }
    setPeriod(value);
  }

  function changeDateRange(nextFrom, nextTo) {
    setDateFrom(nextFrom);
    setDateTo(nextTo);
  }

  const count = data?.period_documents ?? 0;
  const total = data?.total_approved_documents ?? 0;
  const recent = data?.recent_documents || [];
  const types = data?.document_types || [];
  const retention = data?.retention || { overdue_count: 0, next_30_days_count: 0 };

  return (
    <main className="statistics-wrap" aria-busy={loading} data-state={error ? 'error' : loading ? 'loading' : data && total === 0 ? 'empty' : 'default'}>
      <div className="statistics-heading"><h1>Statistici</h1></div>
      {error && <p className="statistics-state statistics-error" role="alert">{error}<button className="button secondary" type="button" onClick={() => void load()}>Încearcă din nou</button></p>}
      {loading && !data && <p className="statistics-state" role="status">Se încarcă statisticile…</p>}
      <div className="statistics-sections">
        <div className="statistics-top">
          <section className="statistics-section" aria-labelledby="statistics-total-title">
            <div className="statistics-section-heading"><h2 id="statistics-total-title">Documente în arhivă</h2></div>
            <div className="statistics-metric-layout">
              <div className="statistics-metric-content"><strong className="statistics-value">{loading && !data ? '…' : total.toLocaleString('ro-RO')}</strong><span>documente aprobate</span></div>
              <a className="statistics-section-link" href="/?all=1">Vezi toate documentele</a>
            </div>
          </section>

          <section className="statistics-section" aria-labelledby="statistics-period-title">
            <div className="statistics-section-heading"><h2 id="statistics-period-title">Documente după data actului</h2></div>
            <div className="statistics-period-controls">
              <div className="statistics-field"><label htmlFor="statistics-period">Perioadă</label><select id="statistics-period" value={period} onChange={(event) => changePeriod(event.target.value)}>
                {PERIODS.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
              </select></div>
              {period === 'custom' && <div className="statistics-date-range">
                <div className="statistics-field"><label htmlFor="statistics-date-from">De la</label><input id="statistics-date-from" type="date" value={dateFrom} max={dateTo || undefined} onChange={(event) => changeDateRange(event.target.value, dateTo)} /></div>
                <div className="statistics-field"><label htmlFor="statistics-date-to">Până la</label><input id="statistics-date-to" type="date" value={dateTo} min={dateFrom || undefined} onChange={(event) => changeDateRange(dateFrom, event.target.value)} /></div>
              </div>}
            </div>
            <div className="statistics-period-summary"><p><strong className="statistics-value" aria-live="polite">{loading && !data ? '…' : count.toLocaleString('ro-RO')}</strong><span>{pluralDocuments(count)}</span></p></div>
          </section>
        </div>

        <section className="statistics-section" aria-labelledby="statistics-retention-title">
          <div className="statistics-section-heading"><h2 id="statistics-retention-title">Termene de păstrare</h2><p className="statistics-kicker">Expirarea termenului nu autorizează automat casarea.</p></div>
          <div className="statistics-deadlines">
            <StatisticsMetric href="/retention?group=expired" className="overdue" label="Vezi documentele cu termen de păstrare depășit"><span className="statistics-deadline-copy"><strong>{retention.overdue_count}</strong><span>Termen de păstrare depășit</span></span></StatisticsMetric>
            <StatisticsMetric href="/retention?group=upcoming" className="upcoming" label="Vezi documentele cu termen în următoarele 30 de zile"><span className="statistics-deadline-copy"><strong>{retention.next_30_days_count}</strong><span>Termenul expiră în următoarele 30 de zile</span></span></StatisticsMetric>
          </div>
        </section>

        <div className="statistics-bottom">
          <section className="statistics-section" aria-labelledby="statistics-recent-title">
            <div className="statistics-section-heading"><div><h2 id="statistics-recent-title">Documente digitalizate recent</h2><p className="statistics-kicker">Ultimele 5 documente aprobate</p></div><a className="statistics-section-link" href="/?all=1">Vezi toate documentele</a></div>
            {recent.length ? <ul className="statistics-recent-list">{recent.map((document) => <li className="statistics-recent-row" key={document.document_id}>
              <a className="statistics-recent-title" href={`/viewer/${encodeURIComponent(document.document_id)}`}>{document.document_type}{document.act_number ? ` nr. ${document.act_number}` : ''}</a>
              <span className="statistics-dossier">{document.physical_dossier_number ? `Dosar nr. ${document.physical_dossier_number}` : 'Dosar nespecificat'}</span>
              <time dateTime={document.approved_at}>{displayDate(document.approved_at)}</time>
            </li>)}</ul> : <p className="statistics-empty">{loading ? 'Se încarcă documentele…' : 'Documentele aprobate vor apărea aici.'}</p>}
          </section>

          <section className="statistics-section" aria-labelledby="statistics-types-title">
            <div className="statistics-section-heading"><div><h2 id="statistics-types-title">Documente pe tipuri</h2><p className="statistics-kicker">Documente aprobate</p></div></div>
            {types.length ? <ul className="statistics-types">{types.map((item) => <li className="statistics-type-row" key={item.document_type}>
              <a href={`/?document_type=${encodeURIComponent(item.document_type)}`}>{item.document_type}</a><span className="statistics-type-count">{item.count.toLocaleString('ro-RO')}</span>
            </li>)}</ul> : <p className="statistics-empty">{loading ? 'Se încarcă tipurile de documente…' : 'Nu există tipuri de documente aprobate.'}</p>}
          </section>
        </div>
      </div>
    </main>
  );
}
