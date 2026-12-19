import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import api from '../services/api';
import { getInitials, getUser, logout } from '../utils/auth';
import {
  BellIcon,
  BuildingIcon,
  CalendarIcon,
  CompassIcon,
  HeartIcon,
  HomeIcon,
  InfoIcon,
  LogOutIcon,
  MenuIcon,
  ReceiptIcon,
  RefreshIcon,
  XIcon,
} from './Icons';
import './CustomerShell.css';

const NAV_ITEMS = [
  { id: 'overview', label: 'Overview', to: '/dashboard', icon: HomeIcon },
  { id: 'bookings', label: 'My bookings', to: '/dashboard/bookings', icon: CalendarIcon },
  { id: 'quotations', label: 'Quotations', to: '/dashboard/quotations', icon: ReceiptIcon },
  { id: 'wishlist', label: 'Saved venues', to: '/dashboard/wishlist', icon: HeartIcon },
  { id: 'notifications', label: 'Notifications', to: '/dashboard/notifications', icon: BellIcon },
];

const readCounts = () => ({
  bookings: 0,
  quotations: 0,
  wishlist: 0,
  notifications: 0,
});

const CustomerSidebar = ({ active, mobileOpen, onClose, counts }) => {
  const navigate = useNavigate();
  const currentUser = getUser();
  const [liveCounts, setLiveCounts] = useState(readCounts);

  useEffect(() => {
    let cancelled = false;

    const loadCounts = async () => {
      const [bookingsRes, quotationsRes, wishlistRes, notifRes] = await Promise.allSettled([
        api.get('/bookings/my'),
        api.get('/quotations/my'),
        api.get('/wishlist/my'),
        api.get('/notifications/unread-count'),
      ]);

      if (cancelled) return;

      const next = readCounts();
      if (bookingsRes.status === 'fulfilled' && Array.isArray(bookingsRes.value.data?.data)) {
        next.bookings = bookingsRes.value.data.data.length;
      }
      if (quotationsRes.status === 'fulfilled' && Array.isArray(quotationsRes.value.data?.data)) {
        next.quotations = quotationsRes.value.data.data.length;
      }
      if (wishlistRes.status === 'fulfilled' && Array.isArray(wishlistRes.value.data?.data)) {
        next.wishlist = wishlistRes.value.data.data.length;
      }
      if (notifRes.status === 'fulfilled') {
        next.notifications = notifRes.value.data?.data?.unread_count || 0;
      }
      setLiveCounts(next);
    };

    loadCounts();

    const refreshCounts = () => loadCounts();
    window.addEventListener('notificationsUpdated', refreshCounts);
    window.addEventListener('wishlistUpdated', refreshCounts);

    return () => {
      cancelled = true;
      window.removeEventListener('notificationsUpdated', refreshCounts);
      window.removeEventListener('wishlistUpdated', refreshCounts);
    };
  }, []);

  const handleLogout = () => {
    logout();
    navigate('/', { replace: true });
  };

  const mergedCounts = { ...liveCounts, ...(counts || {}) };

  return (
    <>
      <button
        type="button"
        className="customer-menu-fab"
        onClick={() => onClose(!mobileOpen)}
        aria-label={mobileOpen ? 'Close dashboard menu' : 'Open dashboard menu'}
        aria-expanded={mobileOpen}
      >
        {mobileOpen ? <XIcon size={20} /> : <MenuIcon size={20} />}
      </button>

      {mobileOpen && (
        <button
          type="button"
          className="customer-menu-backdrop"
          aria-label="Close dashboard menu"
          onClick={() => onClose(false)}
        />
      )}

      <aside className={`customer-sidebar ${mobileOpen ? 'is-open' : ''}`}>
        <div className="customer-brand">
          <span className="customer-brand-mark brand-w" aria-hidden="true">W</span>
          <div>
            <strong>WeBook</strong>
            <span>Planner workspace</span>
          </div>
        </div>

        <div className="customer-profile">
          <span className="customer-avatar">{getInitials(currentUser?.full_name)}</span>
          <div className="customer-profile-copy">
            <strong>{currentUser?.full_name || 'Customer'}</strong>
            <span>Event planner</span>
          </div>
          <span className="customer-online-dot" title="Signed in" />
        </div>

        <nav className="customer-nav" aria-label="Customer dashboard">
          <span className="customer-nav-label">Workspace</span>
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const badge = mergedCounts[item.id];
            return (
              <Link
                key={item.id}
                to={item.to}
                className={`customer-nav-link ${active === item.id ? 'is-active' : ''}`}
                aria-current={active === item.id ? 'page' : undefined}
                onClick={() => onClose(false)}
              >
                <Icon size={17} />
                <span>{item.label}</span>
                {badge > 0 && (
                  <span className={`customer-nav-count ${item.id === 'notifications' ? 'is-alert' : ''}`}>
                    {badge > 99 ? '99+' : badge}
                  </span>
                )}
              </Link>
            );
          })}

          <span className="customer-nav-label customer-nav-label-spaced">Discover</span>
          <Link to="/venues" className="customer-nav-link" onClick={() => onClose(false)}>
            <CompassIcon size={17} />
            <span>Browse venues</span>
          </Link>
          <Link to="/compare" className="customer-nav-link" onClick={() => onClose(false)}>
            <BuildingIcon size={17} />
            <span>Compare shortlist</span>
          </Link>
        </nav>

        <div className="customer-sidebar-note">
          <InfoIcon size={15} />
          <p>
            Compare at least three venues and request itemised quotes before confirming a date.
          </p>
        </div>

        <div className="customer-sidebar-footer">
          <Link to="/" className="customer-sidebar-link">
            <CompassIcon size={15} />
            Back to marketplace
          </Link>
          <button type="button" className="customer-sidebar-logout" onClick={handleLogout}>
            <LogOutIcon size={15} />
            Sign out
          </button>
        </div>
      </aside>
    </>
  );
};

const CustomerShell = ({
  active = 'overview',
  pageLabel = 'Overview',
  statusLabel = 'Connected',
  unreadCount = 0,
  counts,
  onRefresh,
  refreshing = false,
  actions,
  children,
}) => {
  const [mobileOpen, setMobileOpen] = useState(false);

  return (
    <div className="customer-console">
      <div className="customer-layout">
        <CustomerSidebar
          active={active}
          mobileOpen={mobileOpen}
          onClose={setMobileOpen}
          counts={counts}
        />

        <main className="customer-main">
          <header className="customer-topbar">
            <div className="customer-topbar-left">
              <button
                type="button"
                className="customer-topbar-menu"
                onClick={() => setMobileOpen(true)}
                aria-label="Open dashboard menu"
              >
                <MenuIcon size={18} />
              </button>
              <nav className="customer-breadcrumb" aria-label="Breadcrumb">
                <Link to="/dashboard">Planner workspace</Link>
                <span>/</span>
                <strong>{pageLabel}</strong>
              </nav>
            </div>

            <div className="customer-topbar-actions">
              <span className="customer-status-chip">
                <span className="customer-status-dot" />
                {statusLabel}
              </span>

              <Link
                to="/dashboard/notifications"
                className="customer-icon-btn"
                title="Notifications"
                aria-label={`Notifications${unreadCount > 0 ? `, ${unreadCount} unread` : ''}`}
              >
                <BellIcon size={17} />
                {unreadCount > 0 && (
                  <span className="customer-icon-badge">{unreadCount > 9 ? '9+' : unreadCount}</span>
                )}
              </Link>

              {onRefresh && (
                <button
                  type="button"
                  className="customer-icon-btn"
                  onClick={onRefresh}
                  disabled={refreshing}
                  title="Refresh dashboard data"
                  aria-label="Refresh dashboard data"
                >
                  <RefreshIcon size={16} />
                </button>
              )}

              {actions}
            </div>
          </header>

          {children}
        </main>
      </div>
    </div>
  );
};

export default CustomerShell;
