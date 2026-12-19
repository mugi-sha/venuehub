import { useState, useEffect } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import api from '../services/api';
import {
  adminGetVenueImages,
  adminModerateVenueImage,
  deleteVenueImage,
} from '../services/venueImages';
import { isLoggedIn, getUser } from '../utils/auth';
import { formatRwf } from '../utils/format';
import AdminSidebar from '../components/AdminSidebar';
import {
  AlertTriangleIcon,
  CheckIcon,
  EyeIcon,
  MenuIcon,
  RefreshIcon,
  XIcon,
} from '../components/Icons';
import ImagePreview from '../components/ImagePreview';
import VenueImageCard from '../components/VenueImageCard';
import '../components/VenueImages.css';
import './AdminDashboard.css';
import './AdminUsers.css';
import './AdminVenues.css';

const AdminVenues = () => {
  const navigate = useNavigate();
  const currentUser = getUser();

  // Access Control Guard
  useEffect(() => {
    if (!isLoggedIn()) {
      navigate('/login', { replace: true });
      return;
    }
    if (currentUser?.role !== 'admin') {
      navigate('/', { replace: true });
    }
  }, [navigate, currentUser]);

  const [venues, setVenues] = useState([]);
  const [loading, setLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState('');
  const [successMessage, setSuccessMessage] = useState('');
  const [updatingId, setUpdatingId] = useState(null);

  // Filters
  const [filterApproval, setFilterApproval] = useState('all');
  const [filterActive, setFilterActive] = useState('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);

  // Photo moderation panel
  const [photoVenue, setPhotoVenue] = useState(null);
  const [photoImages, setPhotoImages] = useState([]);
  const [photoCounts, setPhotoCounts] = useState(null);
  const [photoLoading, setPhotoLoading] = useState(false);
  const [photoError, setPhotoError] = useState('');
  const [photoNotice, setPhotoNotice] = useState('');
  const [photoBusyId, setPhotoBusyId] = useState(null);
  const [photoPreviewIndex, setPhotoPreviewIndex] = useState(null);

  const fetchVenues = async () => {
    setLoading(true);
    setErrorMessage('');
    try {
      const res = await api.get('/admin/venues');
      if (res.data && res.data.status === 'success') {
        setVenues(Array.isArray(res.data.data) ? res.data.data : []);
      }
    } catch (err) {
      console.error('Failed to fetch venues:', err);
      setErrorMessage(err.response?.data?.message || 'Failed to fetch platform venues.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (currentUser?.role === 'admin') {
      fetchVenues();
    }
  }, []);

  // Handle Approval Status Change (Approved, Rejected, Pending)
  const handleUpdateApproval = async (venue, newStatus) => {
    const actionLabel = newStatus === 'approved' ? 'APPROVE' : (newStatus === 'rejected' ? 'REJECT' : 'set to PENDING');
    const confirmMsg = `Are you sure you want to ${actionLabel} venue "${venue.name}" (#${venue.id})?`;
    if (!window.confirm(confirmMsg)) return;

    setUpdatingId(venue.id);
    setErrorMessage('');
    setSuccessMessage('');

    try {
      const res = await api.put(`/admin/venues/${venue.id}/status`, { status: newStatus });
      if (res.data && res.data.status === 'success') {
        setSuccessMessage(`Successfully updated "${venue.name}" approval status to '${newStatus}'.`);
        setVenues(prev => prev.map(v => v.id === venue.id ? { ...v, status: newStatus } : v));
      }
    } catch (err) {
      console.error('Failed to update venue approval status:', err);
      setErrorMessage(err.response?.data?.message || 'Failed to update venue approval status.');
    } finally {
      setUpdatingId(null);
    }
  };

  // Handle Active/Inactive Toggle
  const handleToggleActive = async (venue) => {
    const newActive = !venue.is_active;
    const confirmMsg = `Are you sure you want to mark venue "${venue.name}" as ${newActive ? 'ACTIVE' : 'INACTIVE'}?`;
    if (!window.confirm(confirmMsg)) return;

    setUpdatingId(venue.id);
    setErrorMessage('');
    setSuccessMessage('');

    try {
      const res = await api.put(`/admin/venues/${venue.id}/active`, { is_active: newActive });
      if (res.data && res.data.status === 'success') {
        setSuccessMessage(`Successfully marked "${venue.name}" as ${newActive ? 'active' : 'inactive'}.`);
        setVenues(prev => prev.map(v => v.id === venue.id ? { ...v, is_active: newActive } : v));
      }
    } catch (err) {
      console.error('Failed to toggle venue active state:', err);
      setErrorMessage(err.response?.data?.message || 'Failed to toggle venue active state.');
    } finally {
      setUpdatingId(null);
    }
  };

  // ----------------------------------------------------
  // PHOTO MODERATION
  // ----------------------------------------------------
  const fetchVenuePhotos = async (venueId, { silent = false } = {}) => {
    if (!silent) setPhotoLoading(true);
    setPhotoError('');
    try {
      const res = await adminGetVenueImages(venueId);
      if (res.data?.status === 'success') {
        const data = res.data.data || {};
        setPhotoImages(Array.isArray(data.images) ? data.images : []);
        setPhotoCounts(data.counts || null);
      }
    } catch (err) {
      console.error('Failed to load venue photos:', err);
      setPhotoError(err.response?.data?.message || 'Could not load photos for this venue.');
    } finally {
      if (!silent) setPhotoLoading(false);
    }
  };

  const openPhotoManager = (venue) => {
    setPhotoVenue(venue);
    setPhotoImages([]);
    setPhotoCounts(null);
    setPhotoNotice('');
    setPhotoError('');
    setPhotoPreviewIndex(null);
    fetchVenuePhotos(venue.id);
  };

  const closePhotoManager = () => {
    setPhotoVenue(null);
    setPhotoImages([]);
    setPhotoCounts(null);
    setPhotoPreviewIndex(null);
    setPhotoError('');
    setPhotoNotice('');
  };

  const handleModeratePhoto = async (image, status) => {
    if (!photoVenue) return;

    let note = null;
    if (status === 'rejected') {
      note = window.prompt(
        'Reason for rejecting this photo (optional, shown to the owner):',
        image.moderation_note || '',
      );
      if (note === null) return;
    }

    setPhotoBusyId(image.id);
    setPhotoError('');
    setPhotoNotice('');
    try {
      await adminModerateVenueImage(photoVenue.id, image.id, status, note);
      await fetchVenuePhotos(photoVenue.id, { silent: true });
      setPhotoNotice(
        status === 'approved'
          ? 'Photo approved and eligible for public display.'
          : 'Photo rejected and removed from public display.',
      );
    } catch (err) {
      console.error('Failed to moderate venue photo:', err);
      setPhotoError(err.response?.data?.message || 'Could not update this photo.');
    } finally {
      setPhotoBusyId(null);
    }
  };

  const handleDeleteAdminPhoto = async (image) => {
    if (!photoVenue) return;
    const label = image.original_filename || image.caption || `photo #${image.id}`;
    if (!window.confirm(`Delete "${label}" permanently? This also removes the file from storage.`)) {
      return;
    }

    setPhotoBusyId(image.id);
    setPhotoError('');
    setPhotoNotice('');
    try {
      await deleteVenueImage(photoVenue.id, image.id);
      setPhotoPreviewIndex(null);
      await fetchVenuePhotos(photoVenue.id, { silent: true });
      setPhotoNotice('Photo deleted permanently.');
    } catch (err) {
      console.error('Failed to delete venue photo:', err);
      setPhotoError(err.response?.data?.message || 'Could not delete this photo.');
    } finally {
      setPhotoBusyId(null);
    }
  };

  // Filter Logic
  const filteredVenues = venues.filter(venue => {
    if (filterApproval !== 'all' && venue.status !== filterApproval) return false;
    if (filterActive !== 'all') {
      const isActiveBool = filterActive === 'active';
      if (venue.is_active !== isActiveBool) return false;
    }
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      const matchName = venue.name?.toLowerCase().includes(q);
      const matchCity = venue.city?.toLowerCase().includes(q);
      const matchOwner = venue.owner_name?.toLowerCase().includes(q) || venue.owner_email?.toLowerCase().includes(q);
      return matchName || matchCity || matchOwner;
    }
    return true;
  });

  return (
    <div className="admin-layout">
      <AdminSidebar 
        activeTab="venues" 
        mobileOpen={mobileSidebarOpen} 
        toggleMobileSidebar={(val) => setMobileSidebarOpen(typeof val === 'boolean' ? val : !mobileSidebarOpen)} 
      />

      <main className="admin-main-content">
        <div className="admin-header-bar">
          <div className="admin-title-area">
            <button 
              className="admin-mobile-toggle-btn"
              onClick={() => setMobileSidebarOpen(!mobileSidebarOpen)}
            >
              <MenuIcon size={18} />
            </button>
            <div>
              <h1 className="admin-page-title">Venue Approval & Control</h1>
              <p className="admin-page-subtitle">Approve pending venues, manage venue visibility, and inspect owner listings</p>
            </div>
          </div>

          <button className="btn btn-secondary btn-sm" onClick={fetchVenues} disabled={loading}>
            <RefreshIcon size={14} /> Refresh
          </button>
        </div>

        {errorMessage && (
          <div className="alert alert-error" style={{ marginBottom: '20px' }}>
            <span><AlertTriangleIcon size={15} /> {errorMessage}</span>
          </div>
        )}

        {successMessage && (
          <div className="alert alert-success" style={{ marginBottom: '20px' }}>
            <span><CheckIcon size={15} /> {successMessage}</span>
          </div>
        )}

        {/* Filter & Control Bar */}
        <div className="admin-glass-card admin-filter-bar">
          <div className="filter-group">
            <label className="filter-label">Search Venues:</label>
            <input 
              type="text" 
              className="admin-input-search"
              placeholder="Search by venue name, city, owner..." 
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
            />
          </div>

          <div className="filter-group">
            <label className="filter-label">Approval Status:</label>
            <select 
              className="admin-select"
              value={filterApproval}
              onChange={(e) => setFilterApproval(e.target.value)}
            >
              <option value="all">All Approvals ({venues.length})</option>
              <option value="pending">Pending ({venues.filter(v => v.status === 'pending').length})</option>
              <option value="approved">Approved ({venues.filter(v => v.status === 'approved').length})</option>
              <option value="rejected">Rejected ({venues.filter(v => v.status === 'rejected').length})</option>
            </select>
          </div>

          <div className="filter-group">
            <label className="filter-label">Active Flag:</label>
            <select 
              className="admin-select"
              value={filterActive}
              onChange={(e) => setFilterActive(e.target.value)}
            >
              <option value="all">All Visibility</option>
              <option value="active">Active ({venues.filter(v => v.is_active).length})</option>
              <option value="inactive">Inactive ({venues.filter(v => !v.is_active).length})</option>
            </select>
          </div>
        </div>

        {/* Venues Table */}
        {loading ? (
          <div className="admin-loading-container">
            <div className="spinner"></div>
            <p>Loading venue records...</p>
          </div>
        ) : (
          <div className="admin-glass-card table-wrapper-card">
            <div className="table-responsive">
              <table className="admin-table">
                <thead>
                  <tr>
                    <th>Venue ID</th>
                    <th>Venue Name</th>
                    <th>Owner</th>
                    <th>City</th>
                    <th>Capacity</th>
                    <th>Base Price</th>
                    <th>Approval Status</th>
                    <th>Active</th>
                    <th style={{ textAlign: 'right' }}>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredVenues.length === 0 ? (
                    <tr>
                      <td colSpan="9" className="empty-table-cell">
                        No venue records found matching selected criteria.
                      </td>
                    </tr>
                  ) : (
                    filteredVenues.map(v => (
                      <tr key={v.id}>
                        <td className="font-mono">#{v.id}</td>
                        <td>
                          <Link to={`/venues/${v.id}`} className="venue-name-link" target="_blank">
                            {v.name}
                          </Link>
                        </td>
                        <td>
                          <div className="owner-info">
                            <span className="font-semibold">{v.owner_name || `Owner #${v.owner_id}`}</span>
                            <span className="owner-email">{v.owner_email || ''}</span>
                          </div>
                        </td>
                        <td>{v.city}</td>
                        <td>{v.capacity_min} - {v.capacity_max} guests</td>
                        <td className="font-mono">{formatRwf(v.base_price)}</td>
                        <td>
                          <span className={`status-pill status-${v.status}`}>
                            {v.status}
                          </span>
                        </td>
                        <td>
                          <span className={`status-pill ${v.is_active ? 'status-active' : 'status-inactive'}`}>
                            {v.is_active ? 'Active' : 'Inactive'}
                          </span>
                        </td>
                        <td style={{ textAlign: 'right' }}>
                          <div className="action-buttons-group">
                            <button
                              className="btn-action btn-photos"
                              onClick={() => openPhotoManager(v)}
                              disabled={updatingId === v.id}
                              title="Review and moderate venue photos"
                            >
                              <EyeIcon size={14} /> Photos
                            </button>
                            {v.status === 'pending' && (
                              <>
                                <button
                                  className="btn-action btn-approve"
                                  onClick={() => handleUpdateApproval(v, 'approved')}
                                  disabled={updatingId === v.id}
                                >
                                  Approve
                                </button>
                                <button
                                  className="btn-action btn-reject"
                                  onClick={() => handleUpdateApproval(v, 'rejected')}
                                  disabled={updatingId === v.id}
                                >
                                  Reject
                                </button>
                              </>
                            )}

                            {v.status === 'approved' && (
                              <button
                                className="btn-action btn-reject"
                                onClick={() => handleUpdateApproval(v, 'rejected')}
                                disabled={updatingId === v.id}
                              >
                                Revoke (Reject)
                              </button>
                            )}

                            {v.status === 'rejected' && (
                              <button
                                className="btn-action btn-approve"
                                onClick={() => handleUpdateApproval(v, 'approved')}
                                disabled={updatingId === v.id}
                              >
                                Approve
                              </button>
                            )}

                            <button
                              className={`btn-action ${v.is_active ? 'btn-deactivate' : 'btn-activate'}`}
                              onClick={() => handleToggleActive(v)}
                              disabled={updatingId === v.id}
                              title="Toggle active status"
                            >
                              {v.is_active ? 'Deactivate' : 'Activate'}
                            </button>
                          </div>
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

      {photoVenue && (
        <div className="modal-overlay venue-photo-modal-overlay" onClick={closePhotoManager}>
          <div
            className="glass-card modal-content venue-photo-modal"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="venue-photo-modal-head">
              <div>
                <h2 className="modal-title">Photos - {photoVenue.name}</h2>
                <p className="venue-photo-modal-subtitle">
                  Verify owner uploads, approve or reject photos, and remove inappropriate
                  content. Only approved photos appear publicly.
                </p>
              </div>
              <div className="venue-photo-modal-head-actions">
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => fetchVenuePhotos(photoVenue.id)}
                  disabled={photoLoading || Boolean(photoBusyId)}
                >
                  {photoLoading ? 'Loading...' : (
                    <>
                      <RefreshIcon size={13} /> Refresh
                    </>
                  )}
                </button>
                <button
                  type="button"
                  className="modal-close-btn"
                  onClick={closePhotoManager}
                  aria-label="Close photo moderation panel"
                >
                  <XIcon size={16} />
                </button>
              </div>
            </div>

            {photoError && (
              <div className="alert alert-error" style={{ marginBottom: '16px' }}>
                <span><AlertTriangleIcon size={15} /> {photoError}</span>
              </div>
            )}

            {photoNotice && (
              <div className="alert alert-success" style={{ marginBottom: '16px' }}>
                <span><CheckIcon size={15} /> {photoNotice}</span>
              </div>
            )}

            <div className="venue-image-summary venue-photo-modal-summary">
              <span className="venue-image-summary-chip">
                Total <strong>{photoCounts?.total ?? photoImages.length}</strong>
              </span>
              <span className="venue-image-summary-chip is-approved">
                Approved <strong>{photoCounts?.approved ?? 0}</strong>
              </span>
              <span className="venue-image-summary-chip is-pending">
                Pending <strong>{photoCounts?.pending ?? 0}</strong>
              </span>
              <span className="venue-image-summary-chip is-rejected">
                Rejected <strong>{photoCounts?.rejected ?? 0}</strong>
              </span>
            </div>

            {photoLoading ? (
              <div className="admin-loading-container">
                <div className="spinner"></div>
                <p>Loading venue photos...</p>
              </div>
            ) : photoImages.length === 0 ? (
              <div className="venue-photo-modal-empty">
                <span><EyeIcon size={24} /></span>
                <h3>No gallery photos</h3>
                <p>This venue has not uploaded any photos yet.</p>
              </div>
            ) : (
              <div className="venue-image-grid venue-photo-modal-grid">
                {photoImages.map((image, index) => (
                  <VenueImageCard
                    key={image.id}
                    image={image}
                    index={index}
                    total={photoImages.length}
                    isAdmin
                    busy={photoBusyId === image.id}
                    onPreview={setPhotoPreviewIndex}
                    onModerate={handleModeratePhoto}
                    onDelete={handleDeleteAdminPhoto}
                  />
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {photoVenue && photoPreviewIndex !== null && (
        <ImagePreview
          images={photoImages.map((image) => ({
            src: image.image_url,
            caption: image.caption || image.original_filename || '',
          }))}
          index={photoPreviewIndex}
          name={`${photoVenue.name} photos`}
          onClose={() => setPhotoPreviewIndex(null)}
        />
      )}
    </div>
  );
};

export default AdminVenues;
