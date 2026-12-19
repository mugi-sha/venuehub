import { useCallback, useEffect, useState } from 'react';
import AdminSidebar from '../components/AdminSidebar';
import api from '../services/api';

const STAT_LABELS = [
  ['total_applications', 'Total applications'],
  ['pending_applications', 'Pending'],
  ['approved_owners', 'Approved owners'],
  ['active_owners', 'Active'],
  ['suspended_owners', 'Suspended'],
  ['rejected_applications', 'Rejected'],
  ['revoked_accounts', 'Revoked'],
];

const EMPTY_INVITE = {
  full_name: '',
  email: '',
  phone: '',
  business_name: '',
  business_address: '',
  city: '',
};

const AdminOwners = () => {
  const [stats, setStats] = useState({});
  const [applications, setApplications] = useState([]);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [inviteForm, setInviteForm] = useState(EMPTY_INVITE);
  const [lastInvite, setLastInvite] = useState(null);
  const [detail, setDetail] = useState(null);
  const [detailVenues, setDetailVenues] = useState([]);
  const [detailHistory, setDetailHistory] = useState([]);
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const params = new URLSearchParams({ limit: '200' });
      if (statusFilter) params.set('status', statusFilter);
      if (search.trim()) params.set('search', search.trim());
      const [statsRes, listRes] = await Promise.all([
        api.get('/admin/owner-applications/stats'),
        api.get(`/admin/owner-applications?${params.toString()}`),
      ]);
      setStats(statsRes.data?.data || {});
      setApplications(listRes.data?.data || []);
    } catch (err) {
      setError(err.response?.data?.message || 'Unable to load owner applications.');
    } finally {
      setLoading(false);
    }
  }, [search, statusFilter]);

  useEffect(() => {
    load();
  }, [load]);

  const runAction = async (url, payload, successMessage) => {
    setError('');
    setNotice('');
    try {
      const response = await api.post(url, payload || {});
      setNotice(successMessage || response.data?.message || 'Action completed.');
      await load();
      return response.data?.data || null;
    } catch (err) {
      setError(err.response?.data?.message || 'Action failed.');
      return null;
    }
  };

  const handleApprove = async (application) => {
    if (!window.confirm(`Approve ${application.full_name}'s venue-owner application?`)) return;
    const result = await runAction(
      `/admin/owner-applications/${application.id}/approve`,
      {},
      `${application.full_name} is approved. Activation link ready.`
    );
    if (result?.activation_link) setLastInvite(result.activation_link);
  };

  const handleReject = async (application) => {
    const reason = window.prompt(`Reason for rejecting ${application.full_name}'s application:`);
    if (reason === null) return;
    if (!reason.trim()) {
      setError('A rejection reason is required.');
      return;
    }
    if (!window.confirm(`Reject ${application.full_name}'s application?`)) return;
    await runAction(
      `/admin/owner-applications/${application.id}/reject`,
      { reason: reason.trim() },
      `${application.full_name}'s application was rejected.`
    );
  };

  const handleOwnerAction = async (application, action) => {
    if (!application.user_id) {
      setError('This application is not linked to an owner account.');
      return;
    }
    const reason = window.prompt(`Reason for ${action}ing ${application.full_name}'s access:`);
    if (reason === null) return;
    if (!reason.trim()) {
      setError('A reason is required.');
      return;
    }
    if (!window.confirm(`${action.charAt(0).toUpperCase()}${action.slice(1)} ${application.full_name}'s owner access?`)) return;
    await runAction(
      `/admin/owners/${application.user_id}/${action}`,
      { reason: reason.trim() },
      `${application.full_name}'s access was ${action}d.`
    );
  };

  const openDetail = async (application) => {
    setError('');
    try {
      const [detailRes, venuesRes, historyRes] = await Promise.all([
        api.get(`/admin/owner-applications/${application.id}`),
        api.get(`/admin/owners/${application.user_id}/venues`),
        api.get(`/admin/owners/${application.user_id}/history`),
      ]);
      setDetail(detailRes.data?.data || null);
      setDetailVenues(venuesRes.data?.data || []);
      setDetailHistory(historyRes.data?.data || []);
    } catch (err) {
      setError(err.response?.data?.message || 'Unable to load owner details.');
    }
  };

  const handleInvite = async (event) => {
    event.preventDefault();
    setError('');
    setNotice('');
    try {
      const response = await api.post('/admin/owner-invitations', inviteForm);
      setNotice(response.data?.message || 'Owner invitation created.');
      setLastInvite(response.data?.data?.activation_link || null);
      setInviteForm(EMPTY_INVITE);
      await load();
    } catch (err) {
      setError(err.response?.data?.message || 'Unable to create owner invitation.');
    }
  };

  return (
    <div className="admin-layout">
      <AdminSidebar
        activeTab="owners"
        mobileOpen={mobileSidebarOpen}
        toggleMobileSidebar={(value) => setMobileSidebarOpen(typeof value === 'boolean' ? value : !mobileSidebarOpen)}
      />

      <main className="admin-main-content">
        <div className="admin-header-bar">
          <div className="admin-title-area">
            <button className="admin-mobile-toggle-btn" onClick={() => setMobileSidebarOpen(!mobileSidebarOpen)}>☰</button>
            <div>
              <h1 className="admin-page-title">Venue Owner Access Control</h1>
              <p className="admin-page-subtitle">Review applications, activate approved owners, and manage live access.</p>
            </div>
          </div>
          <button className="btn btn-secondary btn-sm" onClick={load} disabled={loading}>Refresh</button>
        </div>

        {error && <div className="alert alert-error" style={{ marginBottom: 20 }} role="alert">{error}</div>}
        {notice && <div className="alert alert-success" style={{ marginBottom: 20 }} role="status">{notice}</div>}

        <div className="admin-stats-grid" style={{ marginBottom: 24 }}>
          {STAT_LABELS.map(([key, label]) => (
            <div className="admin-stat-card" key={key}>
              <span>{label}</span>
              <strong>{stats[key] ?? 0}</strong>
            </div>
          ))}
        </div>

        <div className="admin-glass-card" style={{ padding: 20, marginBottom: 24 }}>
          <h2 style={{ margin: 0, fontSize: '1.1rem', color: '#f8fafc' }}>Invite an approved owner</h2>
          <p style={{ margin: '6px 0 16px', color: '#94a3b8', fontSize: '0.9rem' }}>
            Direct invitations are administrator-only and still require the owner to complete activation.
          </p>
          <form
            onSubmit={handleInvite}
            style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: 12, alignItems: 'end' }}
          >
            {['full_name', 'email', 'phone', 'business_name', 'business_address', 'city'].map((name) => (
              <label key={name}>
                <span className="filter-label">{name.replaceAll('_', ' ')}</span>
                <input
                  className="admin-input-search"
                  required
                  value={inviteForm[name]}
                  onChange={(event) => setInviteForm((previous) => ({ ...previous, [name]: event.target.value }))}
                />
              </label>
            ))}
            <button type="submit" className="btn btn-primary">Create invitation</button>
          </form>
        </div>

        {lastInvite && (
          <div className="alert alert-success" style={{ marginBottom: 20 }}>
            Share this secure activation link only with the intended owner:
            <code style={{ display: 'block', marginTop: 8, wordBreak: 'break-all' }}>{lastInvite}</code>
          </div>
        )}

        <div className="admin-glass-card" style={{ padding: 20 }}>
          <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', marginBottom: 16 }}>
            <input
              className="admin-input-search"
              placeholder="Search name, email, business or city..."
              value={search}
              onChange={(event) => setSearch(event.target.value)}
            />
            <select className="admin-input-search" value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)}>
              <option value="">All statuses</option>
              {['pending', 'approved', 'rejected', 'activated', 'revoked'].map((status) => (
                <option key={status} value={status}>{status}</option>
              ))}
            </select>
          </div>

          <div className="table-responsive">
            <table className="admin-table">
              <thead>
                <tr>
                  <th>Applicant</th><th>Business</th><th>Application</th><th>Account</th><th>Venues</th><th style={{ textAlign: 'right' }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {loading ? (
                  <tr><td colSpan="6" className="empty-table-cell">Loading applications...</td></tr>
                ) : applications.length === 0 ? (
                  <tr><td colSpan="6" className="empty-table-cell">No applications match the current filters.</td></tr>
                ) : applications.map((application) => (
                  <tr key={application.id}>
                    <td>
                      <strong>{application.full_name}</strong><br />
                      <span className="owner-email">{application.email}</span>
                    </td>
                    <td>{application.business_name}<br /><span className="owner-email">{application.city}</span></td>
                    <td>{application.status}</td>
                    <td>{application.onboarding_status || application.account_status || '—'}</td>
                    <td>{application.venue_count ?? 0}</td>
                    <td style={{ textAlign: 'right' }}>
                      <div style={{ display: 'flex', gap: 6, justifyContent: 'flex-end', flexWrap: 'wrap' }}>
                        <button type="button" className="btn btn-secondary btn-sm" onClick={() => openDetail(application)}>Review</button>
                        {application.status === 'pending' && (
                          <>
                            <button type="button" className="btn btn-primary btn-sm" onClick={() => handleApprove(application)}>Approve</button>
                            <button type="button" className="btn btn-secondary btn-sm" onClick={() => handleReject(application)}>Reject</button>
                          </>
                        )}
                        {application.user_id && ['active', 'suspended'].includes(application.onboarding_status) && (
                          <button type="button" className="btn btn-secondary btn-sm" onClick={() => handleOwnerAction(application, application.onboarding_status === 'active' ? 'suspend' : 'reactivate')}>
                            {application.onboarding_status === 'active' ? 'Suspend' : 'Reactivate'}
                          </button>
                        )}
                        {application.user_id && ['active', 'suspended', 'approved'].includes(application.onboarding_status) && (
                          <button type="button" className="btn btn-secondary btn-sm" onClick={() => handleOwnerAction(application, 'revoke')}>Revoke</button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {detail && (
          <div className="admin-glass-card" style={{ padding: 20, marginTop: 24 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, alignItems: 'center' }}>
              <h2 style={{ margin: 0, fontSize: '1.1rem', color: '#f8fafc' }}>Review: {detail.full_name}</h2>
              <button type="button" className="btn btn-secondary btn-sm" onClick={() => setDetail(null)}>Close</button>
            </div>
            <p style={{ color: '#94a3b8' }}>
              {detail.email} · {detail.phone} · {detail.business_name} · {detail.business_address}, {detail.city}
            </p>
            {detail.rejection_reason && <p><strong>Rejection reason:</strong> {detail.rejection_reason}</p>}
            <h3 style={{ color: '#e2e8f0', fontSize: '0.95rem' }}>Associated venues</h3>
            <ul>{detailVenues.length === 0 ? <li>No venues yet.</li> : detailVenues.map((venue) => <li key={venue.id}>#{venue.id} {venue.name} — {venue.status}</li>)}</ul>
            <h3 style={{ color: '#e2e8f0', fontSize: '0.95rem' }}>Onboarding history</h3>
            <ul>
              {detailHistory.length === 0 ? <li>No history recorded.</li> : detailHistory.map((entry, index) => (
                <li key={index}>
                  {entry.previous_status || '—'} → {entry.new_status} {entry.reason ? `(${entry.reason})` : ''} · {entry.created_at}
                </li>
              ))}
            </ul>
          </div>
        )}
      </main>
    </div>
  );
};

export default AdminOwners;
