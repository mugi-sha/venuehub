import { Link, Navigate, useLocation } from 'react-router-dom';
import {
  getDashboardPath,
  getOwnerAccessMessage,
  getUser,
  isActiveOwner,
  isLoggedIn,
  logout,
} from '../utils/auth';

const OwnerAccessDenied = ({ user }) => {
  const status = user?.onboarding_status;
  const heading = status === 'application_pending'
    ? 'Application pending'
    : status === 'approved' || status === 'invitation_pending'
      ? 'Activation required'
      : status === 'suspended'
        ? 'Account suspended'
        : status === 'access_revoked'
          ? 'Access revoked'
          : 'Access denied';

  return (
    <main className="container" style={{ maxWidth: 720, padding: '72px 20px' }}>
      <div className="glass-card" style={{ padding: 32 }}>
        <p className="auth-kicker">Venue owner access</p>
        <h1 style={{ fontSize: '1.8rem', marginBottom: 12 }}>{heading}</h1>
        <p style={{ color: 'var(--muted, #64748b)', lineHeight: 1.6 }}>
          {getOwnerAccessMessage(user)}
        </p>
        <div style={{ display: 'flex', gap: 12, marginTop: 24, flexWrap: 'wrap' }}>
          <Link to="/" className="btn btn-primary">Back to marketplace</Link>
          {status === 'application_pending' && (
            <Link to="/owner/apply" className="btn btn-secondary">View application status</Link>
          )}
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => {
              logout();
              window.location.assign('/login');
            }}
          >
            Sign out
          </button>
        </div>
      </div>
    </main>
  );
};

const ProtectedRoute = ({ children, roles }) => {
  const location = useLocation();

  if (!isLoggedIn()) {
    return (
      <Navigate
        to="/login"
        replace
        state={{ from: `${location.pathname}${location.search}` }}
      />
    );
  }

  const user = getUser();

  // A venue-owner role claim alone is not enough. The frontend mirrors the
  // backend approval/activation rule; the API remains the real enforcement.
  if (user?.role === 'venue_owner' && !isActiveOwner(user)) {
    return <OwnerAccessDenied user={user} />;
  }

  if (Array.isArray(roles) && roles.length > 0 && !roles.includes(user?.role)) {
    return <Navigate to={getDashboardPath(user?.role)} replace />;
  }

  return children;
};

export default ProtectedRoute;
