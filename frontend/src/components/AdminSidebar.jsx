import { NavLink, Link, useNavigate } from 'react-router-dom';
import { getInitials, getUser, logout } from '../utils/auth';
import {
  BuildingIcon,
  CalendarIcon,
  GridIcon,
  ShieldIcon,
  StarIcon,
  TagIcon,
  UsersIcon,
  ArrowRightIcon,
} from './Icons';
import './AdminSidebar.css';

const AdminSidebar = ({ activeTab, mobileOpen, toggleMobileSidebar }) => {
  const navigate = useNavigate();
  const admin = getUser();

  const navItems = [
    { id: 'dashboard', label: 'Dashboard', path: '/admin/dashboard', icon: <GridIcon size={17} /> },
    { id: 'users', label: 'User Management', path: '/admin/users', icon: <UsersIcon size={17} /> },
    { id: 'owners', label: 'Owner Access', path: '/admin/owners', icon: <ShieldIcon size={17} /> },
    { id: 'venues', label: 'Venue Control', path: '/admin/venues', icon: <BuildingIcon size={17} /> },
    { id: 'bookings', label: 'Bookings Monitor', path: '/admin/bookings', icon: <CalendarIcon size={17} /> },
    { id: 'quotations', label: 'Quotations Monitor', path: '/admin/quotations', icon: <TagIcon size={17} /> },
    { id: 'reviews', label: 'Reviews Inspection', path: '/admin/reviews', icon: <StarIcon size={17} /> },
  ];

  const handleLogout = () => {
    logout();
    navigate('/', { replace: true });
  };

  return (
    <>
      {/* Mobile Backdrop */}
      {mobileOpen && (
        <div
          className="admin-sidebar-backdrop"
          onClick={toggleMobileSidebar}
          aria-hidden="true"
        />
      )}

      <aside className={`admin-sidebar ${mobileOpen ? 'mobile-open' : ''}`}>
        <div className="admin-sidebar-header">
          <div className="admin-brand-row">
            <span className="admin-brand-mark brand-w" aria-hidden="true">W</span>
            <div>
              <div className="admin-badge">ADMIN PORTAL</div>
              <h3 className="admin-sidebar-title">Control Center</h3>
            </div>
          </div>
        </div>

        <div className="admin-sidebar-profile">
          <div className="admin-sidebar-avatar">{getInitials(admin?.full_name)}</div>
          <div className="admin-sidebar-user">
            <strong>{admin?.full_name || 'Administrator'}</strong>
            <span>Super admin · full access</span>
          </div>
          <span className="admin-sidebar-online" title="Online" />
        </div>

        <nav className="admin-sidebar-nav">
          <span className="admin-nav-label">Workspace</span>
          <ul>
            {navItems.map((item) => (
              <li key={item.id}>
                <NavLink
                  to={item.path}
                  className={({ isActive }) =>
                    `admin-sidebar-link ${isActive || activeTab === item.id ? 'active' : ''}`
                  }
                  onClick={() => toggleMobileSidebar && toggleMobileSidebar(false)}
                >
                  <span className="nav-icon">{item.icon}</span>
                  <span className="nav-label">{item.label}</span>
                </NavLink>
              </li>
            ))}
          </ul>
        </nav>

        <div className="admin-sidebar-note">
          <span className="admin-note-icon">
            <ShieldIcon size={15} />
          </span>
          <p>Marketplace guardrails active. Pending venues require review before they are published.</p>
        </div>

        <div className="admin-sidebar-footer">
          <div className="admin-status-indicator">
            <span className="status-dot online" />
            <span className="status-text">Admin session active</span>
          </div>
          <Link to="/" className="admin-sidebar-exit">
            <ArrowRightIcon size={14} />
            Back to marketplace
          </Link>
          <button type="button" className="admin-sidebar-logout" onClick={handleLogout}>
            Sign out
          </button>
        </div>
      </aside>
    </>
  );
};

export default AdminSidebar;
