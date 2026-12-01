import React, { useEffect, useState } from 'react';
import { api } from '../api.js';
import './AppShell.css';

const navigationItems = [
  {
    id: 'home', label: 'Căutare în arhivă', roles: ['admin', 'arhivar', 'cititor'],
    icon: <><circle cx="10.5" cy="10.5" r="6.5" /><path d="m16 16 5 5" /></>,
  },
  {
    id: 'upload', label: 'Încărcare documente', roles: ['admin', 'arhivar'],
    icon: <><path d="M12 16V4m0 0L7 9m5-5 5 5" /><path d="M5 14v5a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-5" /></>,
  },
  {
    id: 'queue', label: 'Documente în lucru', roles: ['admin', 'arhivar'],
    icon: <><path d="M4 5h16M4 12h16M4 19h16" /><circle cx="7" cy="5" r="1" /><circle cx="7" cy="12" r="1" /><circle cx="7" cy="19" r="1" /></>,
  },
  {
    id: 'retention', label: 'Termene de păstrare', roles: ['admin', 'arhivar'],
    icon: <><path d="M6 3h12M6 21h12" /><path d="M7 3v3.5a5 5 0 0 0 1.8 3.8L12 12l-3.2 1.7A5 5 0 0 0 7 17.5V21m10-18v3.5a5 5 0 0 1-1.8 3.8L12 12l3.2 1.7a5 5 0 0 1 1.8 3.8V21" /></>,
  },
  {
    id: 'nomenclature', label: 'Nomenclator arhivistic', roles: ['admin', 'arhivar'],
    icon: <><path d="M5 4.5A2.5 2.5 0 0 1 7.5 2H20v17H7.5A2.5 2.5 0 0 0 5 21.5z" /><path d="M5 4.5v17M9 6h7M9 10h7" /></>,
  },
  {
    id: 'statistics', label: 'Statistici', roles: ['admin', 'arhivar'],
    icon: <><path d="M4 20V10m5 10V4m5 16v-7m5 7V7" /></>,
  },
  {
    id: 'activity', label: 'Activitate', roles: ['admin', 'arhivar'],
    icon: <><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></>,
  },
  {
    id: 'admin', label: 'Administrare', roles: ['admin'],
    icon: <><path d="M12 3 5 6v5c0 4.5 2.8 7.8 7 10 4.2-2.2 7-5.5 7-10V6l-7-3Z" /><path d="m9 12 2 2 4-4" /></>,
  },
];

function Icon({ children, className = '' }) {
  return <svg className={className} viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">{children}</svg>;
}

export function AppShell({ user, screen, onNavigate, onLogout, busy, children }) {
  const [minimized, setMinimized] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [notificationState, setNotificationState] = useState({ data: [], unreadCount: 0, loading: true, error: '' });
  const visibleItems = navigationItems.filter((item) => item.roles.includes(user.role));
  const activeScreen = screen.startsWith('review:') || screen.startsWith('editor:') ? 'queue' : screen;

  useEffect(() => {
    function closeOnEscape(event) {
      if (event.key === 'Escape') setMobileOpen(false);
    }
    window.addEventListener('keydown', closeOnEscape);
    return () => window.removeEventListener('keydown', closeOnEscape);
  }, []);

  useEffect(() => {
    let active = true;
    api.notifications().then((result) => {
      if (active) setNotificationState({ data: result.data || [], unreadCount: result.unread_count || 0, loading: false, error: '' });
    }).catch((error) => {
      if (active) setNotificationState({ data: [], unreadCount: 0, loading: false, error: error.message || 'Notificările nu au putut fi încărcate.' });
    });
    return () => { active = false; };
  }, [user.id]);

  useEffect(() => {
    function closeOnEscape(event) {
      if (event.key === 'Escape') setNotificationsOpen(false);
    }
    window.addEventListener('keydown', closeOnEscape);
    return () => window.removeEventListener('keydown', closeOnEscape);
  }, []);

  const notificationDate = (value) => new Intl.DateTimeFormat('ro-RO', {
    dateStyle: 'medium', timeStyle: 'short', timeZone: 'Europe/Bucharest',
  }).format(new Date(value));

  function navigate(id) {
    onNavigate(id);
    setMobileOpen(false);
  }

  return (
    <div className={`app-shell${screen.startsWith('editor:') ? ' editor-mode' : ''}${screen.startsWith('viewer:') ? ' viewer-mode' : ''}`} data-sidebar={minimized ? 'minimized' : 'expanded'} role="application" aria-label="Arhivă digitală">
      <header className="app-header">
        <button className="app-icon-button desktop-sidebar-toggle" type="button"
          aria-label={minimized ? 'Extinde meniul' : 'Minimizează meniul'} aria-expanded={!minimized}
          aria-controls="app-sidebar" title={minimized ? 'Extinde meniul' : 'Minimizează meniul'}
          onClick={() => setMinimized((value) => !value)}>
          <Icon>{minimized
            ? <path d="m5 6 6 6-6 6m8-12 6 6-6 6" />
            : <path d="m11 6-6 6 6 6m8-12-6 6 6 6" />}</Icon>
        </button>
        <button className="app-icon-button mobile-menu-button" type="button" aria-label="Deschide meniul"
          aria-controls="app-sidebar" aria-expanded={mobileOpen} onClick={() => setMobileOpen(true)}>
          <Icon><path d="M4 6h16M4 12h16M4 18h16" /></Icon>
        </button>
        <span className="app-brand-icon" aria-hidden="true">
          <svg viewBox="0 0 32 32"><path d="M3 11 16 4l13 7H3Zm2 2h4v11H5zm9 0h4v11h-4zm9 0h4v11h-4zM3 27h26v2H3zm2-2h22v2H5z" fill="currentColor" /></svg>
        </span>
        <span className="app-brand-divider" aria-hidden="true" />
        <span className="app-brand-name">Arhivă digitală</span>
        <span className="app-cabinet-name">Cabinet Individual Notarial&nbsp; · &nbsp;Gestionare, căutare și procesare documente</span>
        <div className="app-account-actions">
          <span className="app-account-label">{user.username} · {user.role}</span>
          <span className="screen-reader-only">Cont: {user.username}, rol {user.role}.</span>
          <div className="app-notification-control">
            <button className="app-icon-button app-notification-toggle" type="button"
              aria-label={notificationState.unreadCount ? `Notificări, ${notificationState.unreadCount} necitite` : 'Notificări'}
              aria-expanded={notificationsOpen} aria-controls="app-notifications-panel"
              onClick={() => setNotificationsOpen((open) => !open)}>
              <Icon><path d="M18 9a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9M10 21h4" /></Icon>
              <span className="app-notification-count" aria-hidden="true" hidden={notificationState.unreadCount === 0}>{notificationState.unreadCount}</span>
            </button>
            {notificationsOpen && <section id="app-notifications-panel" className="app-notification-panel" role="region" aria-label="Notificări">
              <h2>Notificări</h2>
              {notificationState.loading ? <p className="app-notification-empty" role="status">Se încarcă notificările…</p>
                : notificationState.error ? <p className="app-notification-empty" role="alert">{notificationState.error}</p>
                  : notificationState.data.length ? <ul className="app-notification-list">{notificationState.data.map((notification) => <li className="app-notification-item" key={notification.id}>
                    <h3>{notification.title}</h3><p>{notification.body}</p><time dateTime={notification.created_at}>{notificationDate(notification.created_at)}</time>
                  </li>)}</ul>
                    : <p className="app-notification-empty">Nu există notificări.</p>}
            </section>}
          </div>
          <button className="app-logout" type="button" aria-label="Deconectare" title="Deconectare" onClick={onLogout} disabled={busy}>
            <Icon><path d="M10 17l5-5-5-5M15 12H3" /><path d="M12 3h6a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-6" /></Icon>
            <span className="app-logout-label">Deconectare</span>
          </button>
        </div>
      </header>
      <div className="app-shell-body">
        <aside id="app-sidebar" className="app-sidebar" hidden={mobileOpen ? undefined : true}>
          <div className="app-nav-toggle">
            <button className="app-mobile-close" type="button" aria-label="Închide meniul" onClick={() => setMobileOpen(false)}>
              <Icon><path d="m6 6 12 12M18 6 6 18" /></Icon>
            </button>
          </div>
          <nav aria-label="Navigare principală">
            <ul className="app-nav-list">
              {visibleItems.map((item) => (
                <li key={item.id}>
                  <button className="app-nav-link" type="button" onClick={() => navigate(item.id)}
                    aria-current={activeScreen === item.id ? 'page' : undefined} title={minimized ? item.label : undefined}>
                    <span className="app-nav-icon"><Icon>{item.icon}</Icon></span>
                    <span className="app-nav-label">{item.label}</span>
                  </button>
                </li>
              ))}
            </ul>
          </nav>
        </aside>
        {mobileOpen && <button className="app-mobile-backdrop" type="button" aria-label="Închide meniul" onClick={() => setMobileOpen(false)} />}
        <section className={`app-workspace${screen.startsWith('editor:') ? ' editor-workspace' : ''}`} key={screen}>{children}</section>
      </div>
    </div>
  );
}
