import { useEffect, useRef, useState } from 'react';
import { NavLink, Link, useLocation, useNavigate } from 'react-router-dom';
import api from '../services/api';
import {
  getDashboardPath,
  getInitials,
  getRoleLabel,
  getUser,
  isActiveOwner,
  isLoggedIn,
  logout,
} from '../utils/auth';
import { useToast } from '../context/ToastContext';
import {
  BellIcon,
  ChevronDownIcon,
  CompareIcon,
  MenuIcon,
  SearchIcon,
  XIcon,
} from './Icons';
import './Navbar.css';

const getPrimaryLinks = (role, unreadCount) => {
  const bookingsPath =
    role === 'venue_owner'
      ? '/owner/bookings'
      : role === 'admin'
        ? '/admin/bookings'
        : '/dashboard/bookings';

  const favoritesPath =
    role === 'venue_owner'
      ? '/owner/venues'
      : role === 'admin'
        ? '/admin/venues'
        : '/dashboard/wishlist';

  const favoritesLabel =
    role === 'venue_owner' ? 'My Venues' : role === 'admin' ? 'Manage Venues' : 'Favorites';

  return [
    { to: '/', label: 'Home', end: true },
    { to: '/venues', label: 'Venues' },
    { to: bookingsPath, label: 'My Bookings' },
    { to: favoritesPath, label: favoritesLabel },
    { to: '/dashboard/notifications', label: 'Messages', badge: unreadCount },
  ];
};

const getMenuLinks = (role) => {
  const notifications = { to: '/dashboard/notifications', label: 'Messages' };

  if (role === 'customer') {
    return [
      { to: '/dashboard', label: 'Dashboard' },
      { to: '/dashboard/quotations', label: 'My Quotations' },
      { to: '/dashboard/bookings', label: 'My Bookings' },
      { to: '/dashboard/wishlist', label: 'My Wishlist' },
      notifications,
    ];
  }

  if (role === 'venue_owner') {
    return [
      { to: '/owner/dashboard', label: 'Owner Dashboard' },
      { to: '/owner/venues', label: 'My Venues' },
      { to: '/owner/quotations', label: 'Quotations' },
      { to: '/owner/bookings', label: 'Bookings' },
      notifications,
    ];
  }

  if (role === 'admin') {
    return [
      { to: '/admin/dashboard', label: 'Admin Dashboard' },
      { to: '/admin/users', label: 'Users' },
      { to: '/admin/venues', label: 'Venues' },
      { to: '/admin/bookings', label: 'Bookings' },
      { to: '/admin/quotations', label: 'Quotations' },
      notifications,
    ];
  }

  return [];
};

const readCompareCount = () => {
  try {
    const stored = localStorage.getItem('venuehub_compare');
    const list = stored ? JSON.parse(stored) : [];
    return Array.isArray(list) ? list.length : 0;
  } catch {
    return 0;
  }
};

const Navbar = () => {
  const location = useLocation();
  const navigate = useNavigate();
  const toast = useToast();

  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [userMenuOpen, setUserMenuOpen] = useState(false);
  const [, setSessionVersion] = useState(0);
  const [compareCount, setCompareCount] = useState(readCompareCount);
  const [unreadNotifCount, setUnreadNotifCount] = useState(0);

  const userMenuRef = useRef(null);

  const currentUser = isLoggedIn() ? getUser() : null;
  const authenticated = Boolean(currentUser);

  const fetchUnreadCount = async () => {
    if (!isLoggedIn()) {
      setUnreadNotifCount(0);
      return;
    }
    try {
      const res = await api.get('/notifications/unread-count');
      if (res.data?.status === 'success') {
        setUnreadNotifCount(res.data.data?.unread_count || 0);
      }
    } catch {
      setUnreadNotifCount(0);
    }
  };

  useEffect(() => {
    if (isLoggedIn()) {
      Promise.resolve().then(fetchUnreadCount);
    }
  }, [location.pathname]);

  useEffect(() => {
    const handleStorageChange = () => {
      setSessionVersion((version) => version + 1);
      setCompareCount(readCompareCount());
      if (isLoggedIn()) fetchUnreadCount();
    };

    const handleCompareUpdate = () => setCompareCount(readCompareCount());
    const handleNotifUpdate = () => {
      if (isLoggedIn()) fetchUnreadCount();
    };

    window.addEventListener('storage', handleStorageChange);
    window.addEventListener('compareUpdated', handleCompareUpdate);
    window.addEventListener('notificationsUpdated', handleNotifUpdate);

    return () => {
      window.removeEventListener('storage', handleStorageChange);
      window.removeEventListener('compareUpdated', handleCompareUpdate);
      window.removeEventListener('notificationsUpdated', handleNotifUpdate);
    };
  }, []);

  useEffect(() => {
    if (!userMenuOpen) return undefined;

    const handleClickOutside = (event) => {
      if (userMenuRef.current && !userMenuRef.current.contains(event.target)) {
        setUserMenuOpen(false);
      }
    };
    const handleEscape = (event) => {
      if (event.key === 'Escape') setUserMenuOpen(false);
    };

    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleEscape);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleEscape);
    };
  }, [userMenuOpen]);

  const closeMenus = () => {
    setMobileMenuOpen(false);
    setUserMenuOpen(false);
  };

  const openCommandPalette = () => {
    closeMenus();
    window.dispatchEvent(new Event('open-command-palette'));
  };

  const handleLogout = () => {
    logout();
    setSessionVersion((version) => version + 1);
    setUnreadNotifCount(0);
    closeMenus();
    toast.success('You have been signed out.');
    navigate('/', { replace: true });
  };

  // Do not render owner-management navigation for a pending, rejected,
  // suspended, revoked or unactivated owner even if local storage was edited.
  const role = isActiveOwner(currentUser)
    ? currentUser?.role
    : currentUser?.role === 'venue_owner'
      ? null
      : currentUser?.role;
  const primaryLinks = getPrimaryLinks(role, unreadNotifCount);
  const menuLinks = getMenuLinks(role);
  const dashboardPath = getDashboardPath(role);
  const initials = getInitials(currentUser?.full_name);
  const roleLabel = getRoleLabel(role);

  return (
    <header className="navbar">
      <div className="container navbar-container">
        <Link to="/" className="navbar-logo" onClick={closeMenus}>
          <span className="navbar-logo-mark brand-w" aria-hidden="true">W</span>
          <span className="navbar-logo-text">
            <span className="navbar-brand">WeBook</span>
            <span className="navbar-tagline">Book. Plan. Celebrate.</span>
          </span>
        </Link>

        <nav className="navbar-nav" aria-label="Primary navigation">
          {primaryLinks.map((link) => (
            <NavLink
              key={`${link.to}-${link.label}`}
              to={link.to}
              end={link.end}
              className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`}
            >
              {link.label}
              {link.badge > 0 && (
                <span className="nav-count-badge">{link.badge > 9 ? '9+' : link.badge}</span>
              )}
            </NavLink>
          ))}
        </nav>

        <div className="navbar-actions">
          <button
            type="button"
            className="navbar-icon-btn"
            onClick={openCommandPalette}
            title="Search pages and venues (Ctrl+K)"
            aria-label="Search pages and venues"
          >
            <SearchIcon size={18} />
          </button>

          {authenticated && currentUser ? (
            <div className="user-menu" ref={userMenuRef}>
              <button
                type="button"
                className="user-profile-badge"
                onClick={() => setUserMenuOpen((open) => !open)}
                aria-haspopup="menu"
                aria-expanded={userMenuOpen}
                title={currentUser.email || ''}
              >
                <span className="user-avatar">
                  {currentUser.avatar_url ? (
                    <img src={currentUser.avatar_url} alt="" />
                  ) : (
                    initials
                  )}
                </span>
                <span className="user-meta">
                  <span className="user-name">{currentUser.full_name || 'User'}</span>
                  <span className="user-role">{roleLabel}</span>
                </span>
                <span className={`user-chevron ${userMenuOpen ? 'is-open' : ''}`} aria-hidden="true">
                  <ChevronDownIcon size={15} />
                </span>
              </button>

              {userMenuOpen && (
                <div className="user-dropdown" role="menu">
                  <div className="user-dropdown-header">
                    <span className="user-dropdown-name">{currentUser.full_name || 'User'}</span>
                    <span className="user-dropdown-email">{currentUser.email}</span>
                    <span className="user-dropdown-role">{roleLabel}</span>
                  </div>

                  <div className="user-dropdown-links">
                    <NavLink
                      to={dashboardPath}
                      role="menuitem"
                      className="user-dropdown-link"
                      onClick={closeMenus}
                    >
                      Dashboard
                    </NavLink>
                    <NavLink
                      to="/compare"
                      role="menuitem"
                      className="user-dropdown-link"
                      onClick={closeMenus}
                    >
                      <span className="user-dropdown-link-row">
                        <CompareIcon size={15} />
                        Compare venues
                        {compareCount > 0 && <span className="user-dropdown-count">{compareCount}</span>}
                      </span>
                    </NavLink>
                    {menuLinks
                      .filter((link) => link.to !== dashboardPath && link.to !== '/dashboard/notifications')
                      .map((link) => (
                        <NavLink
                          key={link.to}
                          to={link.to}
                          role="menuitem"
                          className="user-dropdown-link"
                          onClick={closeMenus}
                        >
                          {link.label}
                        </NavLink>
                      ))}
                  </div>

                  <NavLink
                    to="/dashboard/notifications"
                    role="menuitem"
                    className="user-dropdown-link user-dropdown-messages"
                    onClick={closeMenus}
                  >
                    <BellIcon size={15} />
                    Messages
                    {unreadNotifCount > 0 && (
                      <span className="user-dropdown-count">{unreadNotifCount}</span>
                    )}
                  </NavLink>

                  <button
                    type="button"
                    role="menuitem"
                    className="user-dropdown-logout"
                    onClick={handleLogout}
                  >
                    Log out
                  </button>
                </div>
              )}
            </div>
          ) : (
            <div className="navbar-auth">
              <Link to="/login" className="navbar-login" onClick={closeMenus}>Login</Link>
              <Link to="/register" className="navbar-register" onClick={closeMenus}>Register</Link>
            </div>
          )}

          <button
            type="button"
            className="mobile-toggle"
            onClick={() => setMobileMenuOpen((open) => !open)}
            aria-label={mobileMenuOpen ? 'Close navigation menu' : 'Open navigation menu'}
            aria-expanded={mobileMenuOpen}
          >
            {mobileMenuOpen ? <XIcon size={22} /> : <MenuIcon size={22} />}
          </button>
        </div>
      </div>

      {mobileMenuOpen && (
        <div className="navbar-mobile">
          <nav className="navbar-mobile-nav" aria-label="Mobile navigation">
            {primaryLinks.map((link) => (
              <NavLink
                key={`${link.to}-${link.label}`}
                to={link.to}
                end={link.end}
                className={({ isActive }) => `navbar-mobile-link ${isActive ? 'active' : ''}`}
                onClick={closeMenus}
              >
                {link.label}
                {link.badge > 0 && <span className="nav-count-badge">{link.badge}</span>}
              </NavLink>
            ))}
            <NavLink to="/compare" className="navbar-mobile-link" onClick={closeMenus}>
              Compare venues
              {compareCount > 0 && <span className="nav-count-badge">{compareCount}</span>}
            </NavLink>
          </nav>

          <div className="navbar-mobile-actions">
            {authenticated ? (
              <>
                <Link to={dashboardPath} className="navbar-mobile-primary" onClick={closeMenus}>
                  Go to dashboard
                </Link>
                <button type="button" className="navbar-mobile-logout" onClick={handleLogout}>
                  Log out
                </button>
              </>
            ) : (
              <>
                <Link to="/login" className="navbar-mobile-secondary" onClick={closeMenus}>Login</Link>
                <Link to="/register" className="navbar-mobile-primary" onClick={closeMenus}>Create account</Link>
              </>
            )}
          </div>
        </div>
      )}
    </header>
  );
};

export default Navbar;
