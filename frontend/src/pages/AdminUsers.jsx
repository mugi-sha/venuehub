import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import api from '../services/api';
import { isLoggedIn, getUser } from '../utils/auth';
import AdminSidebar from '../components/AdminSidebar';
import './AdminDashboard.css';
import './AdminUsers.css';

const AdminUsers = () => {
  const navigate = useNavigate();
  const currentUser = getUser();

  useEffect(() => {
    if (!isLoggedIn()) {
      navigate('/login', { replace: true });
      return;
    }
    if (currentUser?.role !== 'admin') {
      navigate('/', { replace: true });
    }
  }, [navigate, currentUser]);

  const [users, setUsers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState('');
  const [successMessage, setSuccessMessage] = useState('');
  const [updatingId, setUpdatingId] = useState(null);

  const [filterRole, setFilterRole] = useState('all');
  const [filterStatus, setFilterStatus] = useState('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);

  // Admin invitations
  const [invitations, setInvitations] = useState([]);
  const [invitesLoading, setInvitesLoading] = useState(false);
  const [inviteForm, setInviteForm] = useState({ full_name: '', email: '' });
  const [inviteSubmitting, setInviteSubmitting] = useState(false);
  const [inviteActionId, setInviteActionId] = useState(null);
  const [lastInviteLink, setLastInviteLink] = useState('');

  const fetchUsers = async () => {
    setLoading(true);
    setErrorMessage('');
    try {
      const res = await api.get('/admin/users');
      if (res.data && res.data.status === 'success') {
        setUsers(Array.isArray(res.data.data) ? res.data.data : []);
      }
    } catch (err) {
      console.error('Failed to fetch users:', err);
      setErrorMessage(err.response?.data?.message || 'Failed to fetch user accounts.');
    } finally {
      setLoading(false);
    }
  };

  const fetchInvitations = async () => {
    setInvitesLoading(true);
    try {
      const res = await api.get('/admin/invitations');
      if (res.data?.status === 'success') {
        setInvitations(Array.isArray(res.data.data) ? res.data.data : []);
      }
    } catch (err) {
      console.error('Failed to fetch invitations:', err);
    } finally {
      setInvitesLoading(false);
    }
  };

  useEffect(() => {
    if (currentUser?.role === 'admin') {
      fetchUsers();
      fetchInvitations();
    }
  }, []);

  const handleToggleStatus = async (user) => {
    if (user.id === currentUser?.id) {
      alert('Security Protection: You cannot deactivate your own admin account.');
      return;
    }
    if (user.role === 'venue_owner') {
      navigate('/admin/owners');
      return;
    }

    const newStatus = user.status === 'active' ? 'inactive' : 'active';
    const confirmMsg = `Are you sure you want to mark user "${user.full_name}" (${user.email}) as ${newStatus.toUpperCase()}?`;
    if (!window.confirm(confirmMsg)) return;

    setUpdatingId(user.id);
    setErrorMessage('');
    setSuccessMessage('');

    try {
      const res = await api.put(`/admin/users/${user.id}/status`, { status: newStatus });
      if (res.data && res.data.status === 'success') {
        setSuccessMessage(`Successfully updated ${user.full_name}'s status to '${newStatus}'.`);
        setUsers(prev => prev.map(u => u.id === user.id ? { ...u, status: newStatus } : u));
      }
    } catch (err) {
      console.error('Failed to update user status:', err);
      setErrorMessage(err.response?.data?.message || 'Failed to update user status.');
    } finally {
      setUpdatingId(null);
    }
  };

  const handleInviteSubmit = async (e) => {
    e.preventDefault();
    setErrorMessage('');
    setSuccessMessage('');
    setLastInviteLink('');
    const full_name = inviteForm.full_name.trim();
    const email = inviteForm.email.trim().toLowerCase();
    if (!full_name || !email) {
      setErrorMessage('Full name and email are required to invite an administrator.');
      return;
    }
    setInviteSubmitting(true);
    try {
      const res = await api.post('/admin/invitations', { full_name, email });
      if (res.data?.status === 'success') {
        const baseMsg = res.data.message || 'Administrator invitation created.';
        const notice = res.data.data?.email_notice && !res.data.data?.email_sent ? ` ${res.data.data.email_notice}` : '';
        setSuccessMessage(baseMsg + notice);
        setInviteForm({ full_name: '', email: '' });
        setLastInviteLink(res.data.data?.invite_link || '');
        fetchInvitations();
      } else {
        setErrorMessage(res.data?.message || 'Failed to create invitation.');
      }
    } catch (err) {
      setErrorMessage(err.response?.data?.message || 'Failed to create invitation.');
    } finally {
      setInviteSubmitting(false);
    }
  };

  const handleRevokeInvite = async (invite) => {
    if (!window.confirm(`Revoke the pending invitation for ${invite.invited_email}?`)) return;
    setInviteActionId(invite.id);
    setErrorMessage('');
    setSuccessMessage('');
    try {
      const res = await api.post(`/admin/invitations/${invite.id}/revoke`);
      if (res.data?.status === 'success') {
        setSuccessMessage('Invitation revoked.');
        fetchInvitations();
      }
    } catch (err) {
      setErrorMessage(err.response?.data?.message || 'Failed to revoke invitation.');
    } finally {
      setInviteActionId(null);
    }
  };

  const handleResendInvite = async (invite) => {
    setInviteActionId(invite.id);
    setErrorMessage('');
    setSuccessMessage('');
    setLastInviteLink('');
    try {
      const res = await api.post(`/admin/invitations/${invite.id}/resend`);
      if (res.data?.status === 'success') {
        const baseMsg = res.data.message || 'Invitation resent.';
        const notice = res.data.data?.email_notice && !res.data.data?.email_sent ? ` ${res.data.data.email_notice}` : '';
        setSuccessMessage(baseMsg + notice);
        setLastInviteLink(res.data.data?.invite_link || '');
        fetchInvitations();
      }
    } catch (err) {
      setErrorMessage(err.response?.data?.message || 'Failed to resend invitation.');
    } finally {
      setInviteActionId(null);
    }
  };

  const copyInviteLink = async () => {
    if (!lastInviteLink) return;
    try {
      await navigator.clipboard.writeText(lastInviteLink);
      setSuccessMessage('Invitation link copied to clipboard.');
    } catch {
      setErrorMessage('Could not copy automatically. Please copy the link manually.');
    }
  };

  const filteredUsers = users.filter(user => {
    if (filterRole !== 'all' && user.role !== filterRole) return false;
    if (filterStatus !== 'all' && user.status !== filterStatus) return false;
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      const matchName = user.full_name?.toLowerCase().includes(q);
      const matchEmail = user.email?.toLowerCase().includes(q);
      const matchPhone = user.phone?.toLowerCase().includes(q);
      return matchName || matchEmail || matchPhone;
    }
    return true;
  });

  return (
    <div className="admin-layout">
      <AdminSidebar
        activeTab="users"
        mobileOpen={mobileSidebarOpen}
        toggleMobileSidebar={(val) => setMobileSidebarOpen(typeof val === 'boolean' ? val : !mobileSidebarOpen)}
      />

      <main className="admin-main-content">
        <div className="admin-header-bar">
          <div className="admin-title-area">
            <button className="admin-mobile-toggle-btn" onClick={() => setMobileSidebarOpen(!mobileSidebarOpen)}>☰</button>
            <div>
              <h1 className="admin-page-title">User Account Management</h1>
              <p className="admin-page-subtitle">View and manage registered customers, venue owners, and platform administrators</p>
            </div>
          </div>
          <button className="btn btn-secondary btn-sm" onClick={() => { fetchUsers(); fetchInvitations(); }} disabled={loading || invitesLoading}>Refresh</button>
        </div>

        {errorMessage && <div className="alert alert-error" style={{ marginBottom: '20px' }}><span>{errorMessage}</span></div>}
        {successMessage && <div className="alert alert-success" style={{ marginBottom: '20px' }}><span>{successMessage}</span></div>}

        <div className="admin-glass-card" style={{ padding: '20px', marginBottom: '24px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', gap: '16px', alignItems: 'flex-start', flexWrap: 'wrap', marginBottom: '16px' }}>
            <div>
              <h2 style={{ margin: 0, fontSize: '1.1rem', color: '#f8fafc' }}>Administrator management</h2>
              <p style={{ margin: '6px 0 0', color: '#94a3b8', fontSize: '0.9rem' }}>
                Invite new administrators with a secure, single-use link. Public registration cannot create admin accounts.
              </p>
            </div>
          </div>

          <form onSubmit={handleInviteSubmit} style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '12px', alignItems: 'end' }}>
            <div>
              <label className="filter-label" htmlFor="inviteFullName">Full name</label>
              <input id="inviteFullName" className="admin-input-search" value={inviteForm.full_name} onChange={(e) => setInviteForm((p) => ({ ...p, full_name: e.target.value }))} placeholder="Administrator full name" maxLength={100} />
            </div>
            <div>
              <label className="filter-label" htmlFor="inviteEmail">Email address</label>
              <input id="inviteEmail" type="email" className="admin-input-search" value={inviteForm.email} onChange={(e) => setInviteForm((p) => ({ ...p, email: e.target.value }))} placeholder="admin@example.com" maxLength={100} />
            </div>
            <div>
              <button type="submit" className="btn btn-primary" disabled={inviteSubmitting}>{inviteSubmitting ? 'Creating invite...' : 'Invite Administrator'}</button>
            </div>
          </form>

          {lastInviteLink && (
            <div style={{ marginTop: '14px', padding: '12px', borderRadius: '10px', background: 'rgba(99,102,241,0.08)', border: '1px solid rgba(99,102,241,0.25)' }}>
              <div style={{ fontSize: '0.82rem', color: '#cbd5e1', marginBottom: '6px' }}>Secure invitation link (share only with the intended administrator):</div>
              <div style={{ display: 'flex', gap: '10px', alignItems: 'center', flexWrap: 'wrap' }}>
                <code style={{ fontSize: '0.78rem', color: '#e2e8f0', wordBreak: 'break-all' }}>{lastInviteLink}</code>
                <button type="button" className="btn btn-secondary btn-sm" onClick={copyInviteLink}>Copy link</button>
              </div>
            </div>
          )}

          <div style={{ marginTop: '18px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '10px', marginBottom: '10px' }}>
              <h3 style={{ margin: 0, fontSize: '0.95rem', color: '#e2e8f0' }}>Administrator invitations</h3>
              <span style={{ color: '#94a3b8', fontSize: '0.8rem' }}>{invitations.length} total</span>
            </div>
            <div className="table-responsive">
              <table className="admin-table">
                <thead>
                  <tr>
                    <th>Name</th><th>Email</th><th>Status</th><th>Expires</th><th>Invited by</th><th style={{ textAlign: 'right' }}>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {invitesLoading ? (
                    <tr><td colSpan="6" className="empty-table-cell">Loading invitations...</td></tr>
                  ) : invitations.length === 0 ? (
                    <tr><td colSpan="6" className="empty-table-cell">No administrator invitations yet.</td></tr>
                  ) : (
                    invitations.map((invite) => (
                      <tr key={invite.id}>
                        <td className="font-semibold">{invite.full_name}</td>
                        <td>{invite.invited_email}</td>
                        <td><span className={`status-pill status-${invite.status === 'pending' ? 'active' : invite.status === 'used' ? 'active' : 'inactive'}`}>{invite.status}</span></td>
                        <td className="text-muted">{invite.expires_at || 'N/A'}</td>
                        <td className="text-muted">{invite.invited_by_name || 'System/Admin'}</td>
                        <td style={{ textAlign: 'right' }}>
                          {invite.status === 'pending' ? (
                            <div style={{ display: 'inline-flex', gap: '8px', flexWrap: 'wrap', justifyContent: 'flex-end' }}>
                              <button className="btn-action btn-activate" onClick={() => handleResendInvite(invite)} disabled={inviteActionId === invite.id}>{inviteActionId === invite.id ? 'Working...' : 'Resend'}</button>
                              <button className="btn-action btn-deactivate" onClick={() => handleRevokeInvite(invite)} disabled={inviteActionId === invite.id}>Revoke</button>
                            </div>
                          ) : (
                            <span className="text-muted">—</span>
                          )}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>

        <div className="admin-glass-card admin-filter-bar">
          <div className="filter-group">
            <label className="filter-label">Search Users:</label>
            <input type="text" className="admin-input-search" placeholder="Search by name, email, phone..." value={searchQuery} onChange={(e) => setSearchQuery(e.target.value)} />
          </div>
          <div className="filter-group">
            <label className="filter-label">Role:</label>
            <select className="admin-select" value={filterRole} onChange={(e) => setFilterRole(e.target.value)}>
              <option value="all">All Roles ({users.length})</option>
              <option value="customer">Customers ({users.filter(u => u.role === 'customer').length})</option>
              <option value="venue_owner">Venue Owners ({users.filter(u => u.role === 'venue_owner').length})</option>
              <option value="admin">Admins ({users.filter(u => u.role === 'admin').length})</option>
            </select>
          </div>
          <div className="filter-group">
            <label className="filter-label">Account Status:</label>
            <select className="admin-select" value={filterStatus} onChange={(e) => setFilterStatus(e.target.value)}>
              <option value="all">All Statuses</option>
              <option value="active">Active ({users.filter(u => u.status === 'active').length})</option>
              <option value="inactive">Inactive ({users.filter(u => u.status === 'inactive').length})</option>
            </select>
          </div>
        </div>

        {loading ? (
          <div className="admin-loading-container"><div className="spinner"></div><p>Loading user accounts...</p></div>
        ) : (
          <div className="admin-glass-card table-wrapper-card">
            <div className="table-responsive">
              <table className="admin-table">
                <thead>
                  <tr>
                    <th>User ID</th><th>Full Name</th><th>Email Address</th><th>Phone</th><th>Role</th><th>Status</th><th>Registered</th><th style={{ textAlign: 'right' }}>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredUsers.length === 0 ? (
                    <tr><td colSpan="8" className="empty-table-cell">No user accounts found matching selected criteria.</td></tr>
                  ) : (
                    filteredUsers.map(user => (
                      <tr key={user.id}>
                        <td className="font-mono">#{user.id}</td>
                        <td className="font-semibold">{user.full_name}</td>
                        <td>{user.email}</td>
                        <td>{user.phone || 'N/A'}</td>
                        <td><span className={`role-badge role-${user.role}`}>{user.role === 'venue_owner' ? 'Venue Owner' : user.role.toUpperCase()}</span></td>
                        <td>
                          <span className={`status-pill status-${user.status}`}>{user.status}</span>
                          {user.role === 'venue_owner' && user.onboarding_status && (
                            <div className="text-muted" style={{ fontSize: '0.78rem', marginTop: 4 }}>
                              {user.onboarding_status.replaceAll('_', ' ')}
                            </div>
                          )}
                        </td>
                        <td className="text-muted">{user.created_at || 'N/A'}</td>
                        <td style={{ textAlign: 'right' }}>
                          {user.id === currentUser?.id ? (
                            <span className="self-badge" title="Your account">Current Admin</span>
                          ) : user.role === 'venue_owner' ? (
                            <button className="btn-action btn-activate" onClick={() => navigate('/admin/owners')}>
                              Manage owner access
                            </button>
                          ) : (
                            <button className={`btn-action ${user.status === 'active' ? 'btn-deactivate' : 'btn-activate'}`} onClick={() => handleToggleStatus(user)} disabled={updatingId === user.id}>
                              {updatingId === user.id ? 'Updating...' : (user.status === 'active' ? 'Deactivate' : 'Activate')}
                            </button>
                          )}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </main>
    </div>
  );
};

export default AdminUsers;
