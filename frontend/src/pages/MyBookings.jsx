import { useState, useEffect, useCallback } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import api from '../services/api';
import { isLoggedIn, getUser } from '../utils/auth';
import { formatRwf } from '../utils/format';
import { FALLBACK_IMAGE, resolveImageUrl } from '../utils/media';
import CustomerShell from '../components/CustomerShell';
import {
  AlertTriangleIcon,
  ArrowLeftIcon,
  BuildingIcon,
  CalendarIcon,
  CheckIcon,
  EyeIcon,
  MapPinIcon,
  RefreshIcon,
  StarIcon,
  UsersIcon,
  XIcon,
} from '../components/Icons';
import './Dashboard.css';
import './AccountShared.css';
import './MyBookings.css';

const MyBookings = () => {
  const navigate = useNavigate();
  const currentUser = getUser();

  // 1. Access Control Guard
  useEffect(() => {
    if (!isLoggedIn()) {
      navigate('/login', { replace: true });
      return;
    }
    if (currentUser?.role !== 'customer') {
      navigate('/', { replace: true });
    }
  }, [navigate, currentUser]);

  // Primary State
  const [bookings, setBookings] = useState([]);
  const [loading, setLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');

  // Booking Details Modal State
  const [selectedBookingId, setSelectedBookingId] = useState(null);
  const [detailsData, setDetailsData] = useState(null);
  const [detailsLoading, setDetailsLoading] = useState(false);
  const [detailsError, setDetailsError] = useState('');

  // Review Submission Modal State
  const [reviewBooking, setReviewBooking] = useState(null); // Booking object to review
  const [rating, setRating] = useState(5);
  const [comment, setComment] = useState('');
  const [reviewSubmitting, setReviewSubmitting] = useState(false);
  const [reviewError, setReviewError] = useState('');
  const [reviewedBookingIds, setReviewedBookingIds] = useState([]); // Track bookings reviewed
  const [existingReviewsMap, setExistingReviewsMap] = useState({}); // Map of bookingId -> review obj
  const [cancelModal, setCancelModal] = useState(null);
  const [cancelReason, setCancelReason] = useState('');
  const [cancelSubmitting, setCancelSubmitting] = useState(false);

  // View Submitted Review Modal State
  const [viewReviewModal, setViewReviewModal] = useState(null); // { booking, review }

  // Toast Notification State
  const [toastNotice, setToastNotice] = useState({ type: '', text: '' });

  // 2. Fetch Customer Bookings List and Existing Reviews
  const fetchBookings = useCallback(async () => {
    try {
      const res = await api.get('/bookings/my');
      if (res.data && res.data.status === 'success') {
        const bList = Array.isArray(res.data.data) ? res.data.data : [];
        setBookings(bList);

        // Fetch existing reviews for completed bookings
        const completedList = bList.filter(b => b.status === 'completed');
        if (completedList.length > 0) {
          const venueIds = [...new Set(completedList.map(b => b.venue_id))];
          const reviewPromises = venueIds.map(vId => 
            api.get(`/venues/${vId}/reviews`).catch(() => ({ data: { data: { reviews: [] } } }))
          );
          const reviewResults = await Promise.all(reviewPromises);

          const reviewedIds = [];
          const reviewsMap = {};

          reviewResults.forEach(rRes => {
            if (rRes.data && rRes.data.status === 'success') {
              const vData = rRes.data.data || {};
              const revList = vData.reviews || [];
              revList.forEach(rev => {
                if (rev.customer_id === currentUser?.id) {
                  // Find completed bookings for this venue
                  const matches = completedList.filter(b => b.venue_id === vData.venue_id);
                  matches.forEach(m => {
                    reviewedIds.push(m.id);
                    reviewsMap[m.id] = rev;
                  });
                }
              });
            }
          });

          setReviewedBookingIds([...new Set(reviewedIds)]);
          setExistingReviewsMap(reviewsMap);
        }
      } else {
        setErrorMessage(res.data?.message || 'Failed to load booking history.');
      }
    } catch (err) {
      console.error('Error fetching bookings:', err);
      setErrorMessage(
        err.response?.data?.message || 'Unable to fetch booking history. Please check if the backend server is running.'
      );
    } finally {
      setLoading(false);
    }
  }, [currentUser?.id]);

  const handleRetryBookings = () => {
    setLoading(true);
    setErrorMessage('');
    fetchBookings();
  };

  useEffect(() => {
    if (isLoggedIn() && currentUser?.role === 'customer') {
      // This request updates state only after the network promise resolves.
      // eslint-disable-next-line react-hooks/set-state-in-effect
      fetchBookings();
      window.scrollTo(0, 0);
    }
  }, [currentUser?.role, fetchBookings]);

  // 3. Fetch Single Booking Details with Itemized Line Items
  const handleOpenDetails = async (bookingId) => {
    setSelectedBookingId(bookingId);
    setDetailsLoading(true);
    setDetailsError('');
    setDetailsData(null);

    try {
      const res = await api.get(`/bookings/${bookingId}`);
      if (res.data && res.data.status === 'success') {
        setDetailsData(res.data.data);
      } else {
        setDetailsError(res.data?.message || 'Failed to fetch booking details.');
      }
    } catch (err) {
      console.error('Error fetching booking details:', err);
      setDetailsError(
        err.response?.data?.message || 'An error occurred while loading booking details.'
      );
    } finally {
      setDetailsLoading(false);
    }
  };

  const handleCloseDetails = () => {
    setSelectedBookingId(null);
    setDetailsData(null);
    setDetailsError('');
  };

  // 4. Booking Cancellation
  const openCancelModal = (booking) => { setCancelModal(booking); setCancelReason(''); };
  const closeCancelModal = () => { if (cancelSubmitting) return; setCancelModal(null); setCancelReason(''); };
  const confirmCancelBooking = async () => {
    if (!cancelModal) return;
    setCancelSubmitting(true);
    try {
      const res = await api.post(`/bookings/${cancelModal.id}/cancel`, { reason: cancelReason.trim() });
      if (res.data?.status === 'success') {
        setBookings(prev => prev.map(b => b.id === cancelModal.id ? { ...b, status: 'cancelled', cancellation_reason: cancelReason.trim() } : b));
        setDetailsData(prev => (prev && prev.id === cancelModal.id ? { ...prev, status: 'cancelled', cancellation_reason: cancelReason.trim() } : prev));
        triggerToast('success', res.data?.message || 'Booking cancelled. The venue date was released if no other confirmed booking exists.');
        closeCancelModal();
      } else {
        triggerToast('warning', res.data?.message || 'Failed to cancel booking.');
      }
    } catch (err) {
      triggerToast('warning', err.response?.data?.message || 'An error occurred while cancelling this booking.');
    } finally {
      setCancelSubmitting(false);
    }
  };

  const handleOpenReview = (booking) => {
    setReviewBooking(booking);
    setRating(5);
    setComment('');
    setReviewError('');
  };

  const handleCloseReview = () => {
    setReviewBooking(null);
    setRating(5);
    setComment('');
    setReviewError('');
  };

  // View Submitted Review Handler
  const handleViewSubmittedReview = (booking) => {
    const rev = existingReviewsMap[booking.id];
    setViewReviewModal({
      booking,
      review: rev || { rating: 5, comment: 'Review submitted for this completed event.' }
    });
  };

  // 5. Submit Review Handler
  const handleSubmitReview = async (e) => {
    e.preventDefault();
    if (!reviewBooking) return;

    if (rating < 1 || rating > 5) {
      setReviewError('Please select a rating between 1 and 5 stars.');
      return;
    }

    setReviewSubmitting(true);
    setReviewError('');

    try {
      const payload = {
        booking_id: reviewBooking.id,
        rating: Number(rating),
        comment: comment.trim() || undefined
      };

      const res = await api.post('/reviews', payload);

      if (res.data && res.data.status === 'success') {
        triggerToast('success', 'Review submitted successfully. Thank you for your feedback.');
        setReviewedBookingIds(prev => [...prev, reviewBooking.id]);
        setExistingReviewsMap(prev => ({
          ...prev,
          [reviewBooking.id]: {
            rating: Number(rating),
            comment: comment.trim() || undefined,
            created_at: new Date().toISOString().split('T')[0]
          }
        }));
        handleCloseReview();
      } else {
        setReviewError(res.data?.message || 'Failed to submit review.');
      }
    } catch (err) {
      console.error('Error submitting review:', err);
      if (err.response?.status === 409) {
        setReviewError('A review has already been submitted for this booking.');
        setReviewedBookingIds(prev => [...prev, reviewBooking.id]);
      } else {
        setReviewError(
          err.response?.data?.message || 'An error occurred while submitting your review. Please try again.'
        );
      }
    } finally {
      setReviewSubmitting(false);
    }
  };

  const triggerToast = (type, text) => {
    setToastNotice({ type, text });
    setTimeout(() => {
      setToastNotice({ type: '', text: '' });
    }, 4000);
  };

  // Filtering & Sorting Logic
  const todayStr = new Date().toISOString().split('T')[0];

  const upcomingBookings = bookings
    .filter(b => b.event_date >= todayStr && b.status !== 'cancelled')
    .sort((a, b) => a.event_date.localeCompare(b.event_date));

  const filteredBookings = bookings.filter(b => {
    if (statusFilter === 'all') return true;
    if (statusFilter === 'upcoming') {
      return b.event_date >= todayStr && b.status !== 'cancelled';
    }
    return b.status === statusFilter;
  });

  // Formatting Helpers
  const formatCurrency = (amount) => {
    const value = Number(amount);
    return formatRwf(Number.isFinite(value) && value >= 0 ? value : 0);
  };

  const handleVenueImageError = (event) => {
    event.currentTarget.onerror = null;
    event.currentTarget.src = FALLBACK_IMAGE;
  };

  const getStatusBadgeClass = (status) => {
    switch (status) {
      case 'confirmed':
        return 'badge-success';
      case 'completed':
        return 'badge-info';
      case 'cancelled':
        return 'badge-danger';
      default:
        return 'badge-secondary';
    }
  };

  const getStatusLabel = (status) => {
    switch (status) {
      case 'confirmed': return 'Confirmed';
      case 'completed': return 'Completed';
      case 'cancelled': return 'Cancelled';
      default: return status;
    }
  };

  if (!currentUser) return null;

  return (
    <>
      {/* Toast Notice Banner */}
      {toastNotice.text && (
        <div className={`toast-notice toast-${toastNotice.type}`}>
          {toastNotice.text}
        </div>
      )}

      <CustomerShell
        active="bookings"
        pageLabel="My bookings"
        statusLabel={loading ? 'Syncing' : 'Up to date'}
        counts={{ bookings: bookings.length }}
        onRefresh={handleRetryBookings}
        refreshing={loading}
        actions={
          <Link to="/venues" className="customer-primary-btn">
            <EyeIcon size={15} />
            Browse venues
          </Link>
        }
      >
          {/* Header Bar */}
          <div className="glass-card page-header-card">
            <div className="header-top-row">
              <Link to="/dashboard" className="back-link">
                <ArrowLeftIcon size={14} /> Back to dashboard
              </Link>
            </div>
            <h1 className="page-header-title">
              My <span className="gradient-text">Venue Bookings</span>
            </h1>
            <p className="page-header-subtitle">
              Manage your confirmed venue bookings, inspect itemized pricing breakdowns, and leave reviews for completed events.
            </p>
          </div>

          {/* Error Banner */}
          {errorMessage && (
            <div className="glass-card filter-validation-error" style={{ marginBottom: '1.5rem' }}>
              <AlertTriangleIcon size={16} />
              <span>{errorMessage}</span>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={handleRetryBookings}
                style={{ marginLeft: '1rem' }}
              >
                <RefreshIcon size={13} /> Try again
              </button>
            </div>
          )}

          {/* 3. Dedicated Upcoming Bookings Section */}
          <section className="glass-card dashboard-section upcoming-section">
            <div className="section-header-row">
              <h2 className="dashboard-section-title">Upcoming bookings</h2>
              <span className="count-tag">{upcomingBookings.length} future events</span>
            </div>

            {loading ? (
              <div className="loading-container" style={{ padding: '2rem 0' }}>
                <div className="loading-spinner"></div>
              </div>
            ) : upcomingBookings.length > 0 ? (
              <div className="upcoming-cards-grid">
                {upcomingBookings.map((b) => (
                  <div key={b.id} className="glass-card upcoming-card-item">
                    <div className="ucard-header">
                      <span className="ucard-badge">
                        <BuildingIcon size={12} /> Confirmed venue
                      </span>
                      <span className={`status-pill ${getStatusBadgeClass(b.status)}`}>
                        {getStatusLabel(b.status)}
                      </span>
                    </div>

                    <div className="booking-venue-feature">
                      <img
                        className="booking-venue-image"
                        src={resolveImageUrl(b.primary_image_url)}
                        alt={`${b.venue_name} venue`}
                        loading="lazy"
                        onError={handleVenueImageError}
                      />
                      <div>
                        <h3 className="ucard-title">{b.venue_name}</h3>
                        <p className="ucard-location">
                          <MapPinIcon size={12} /> {b.venue_city}
                        </p>
                      </div>
                    </div>

                    <div className="ucard-meta-grid">
                      <div className="umeta-item">
                        <span className="umeta-label">Event Date</span>
                        <span className="umeta-val">
                          <CalendarIcon size={12} /> {b.event_date}
                        </span>
                      </div>
                      <div className="umeta-item">
                        <span className="umeta-label">Guest Capacity</span>
                        <span className="umeta-val">
                          <UsersIcon size={12} /> {b.guest_count} guests
                        </span>
                      </div>
                      <div className="umeta-item">
                        <span className="umeta-label">Total Amount</span>
                        <span className="umeta-val price-val">{formatCurrency(b.total_amount)}</span>
                      </div>
                    </div>

                    <div className="ucard-footer">
                      <button
                        type="button"
                        className="btn btn-secondary btn-block"
                        onClick={() => handleOpenDetails(b.id)}
                      >
                        <EyeIcon size={14} /> View booking details
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div className="dashboard-empty-state" style={{ padding: '2rem 1rem' }}>
                <div className="empty-state-icon">
                  <CalendarIcon size={24} />
                </div>
                <h3 className="empty-state-title">No Upcoming Bookings</h3>
                <p className="empty-state-text">
                  You have no scheduled future venue bookings. Explore our curated venues to plan your next event.
                </p>
                <Link to="/venues" className="btn btn-primary" style={{ marginTop: '0.5rem' }}>
                  <EyeIcon size={14} /> Explore venues
                </Link>
              </div>
            )}
          </section>

          {/* 4. Status Filter Tabs */}
          <div className="glass-card filter-tabs-card">
            <div className="filter-tabs-container">
              <button
                type="button"
                className={`filter-tab-btn ${statusFilter === 'all' ? 'active' : ''}`}
                onClick={() => setStatusFilter('all')}
              >
                All Bookings ({bookings.length})
              </button>
              <button
                type="button"
                className={`filter-tab-btn ${statusFilter === 'upcoming' ? 'active' : ''}`}
                onClick={() => setStatusFilter('upcoming')}
              >
                Upcoming ({upcomingBookings.length})
              </button>
              <button
                type="button"
                className={`filter-tab-btn ${statusFilter === 'confirmed' ? 'active' : ''}`}
                onClick={() => setStatusFilter('confirmed')}
              >
                Confirmed ({bookings.filter(b => b.status === 'confirmed').length})
              </button>
              <button
                type="button"
                className={`filter-tab-btn ${statusFilter === 'completed' ? 'active' : ''}`}
                onClick={() => setStatusFilter('completed')}
              >
                Completed ({bookings.filter(b => b.status === 'completed').length})
              </button>
              <button
                type="button"
                className={`filter-tab-btn ${statusFilter === 'cancelled' ? 'active' : ''}`}
                onClick={() => setStatusFilter('cancelled')}
              >
                Cancelled ({bookings.filter(b => b.status === 'cancelled').length})
              </button>
            </div>
          </div>

          {/* 5. Booking List Section */}
          {loading ? (
            <div className="glass-card loading-container" style={{ padding: '3rem 0' }}>
              <div className="loading-spinner"></div>
              <p style={{ color: 'var(--text-muted)', marginTop: '1rem' }}>Loading your booking records...</p>
            </div>
          ) : filteredBookings.length > 0 ? (
            <div className="booking-cards-stack">
              {filteredBookings.map((b) => (
                <div key={b.id} className="glass-card booking-full-card">
                  <div className="bcard-header">
                    <div className="bcard-title-group">
                      <img
                        className="booking-venue-image"
                        src={resolveImageUrl(b.primary_image_url)}
                        alt={`${b.venue_name} venue`}
                        loading="lazy"
                        onError={handleVenueImageError}
                      />
                      <div>
                        <h3 className="bcard-venue-name">{b.venue_name}</h3>
                        <span className="bcard-location">
                          <MapPinIcon size={12} /> {b.venue_city} - Booking #{b.id}
                        </span>
                      </div>
                    </div>

                    <div className="bcard-status-box">
                      <span className={`status-pill ${getStatusBadgeClass(b.status)}`}>
                        {getStatusLabel(b.status)}
                      </span>
                    </div>
                  </div>

                  <div className="bcard-body-grid">
                    <div className="bspec-item">
                      <span className="bspec-label">Event Date</span>
                      <span className="bspec-val">
                        <CalendarIcon size={12} /> {b.event_date}
                      </span>
                    </div>

                    <div className="bspec-item">
                      <span className="bspec-label">Guest Capacity</span>
                      <span className="bspec-val">
                        <UsersIcon size={12} /> {b.guest_count} guests
                      </span>
                    </div>

                    <div className="bspec-item">
                      <span className="bspec-label">Advance Paid</span>
                      <span className="bspec-val">{formatCurrency(b.advance_paid)}</span>
                    </div>

                    <div className="bspec-item">
                      <span className="bspec-label">Total Amount</span>
                      <span className="bspec-val price-val">{formatCurrency(b.total_amount)}</span>
                    </div>
                  </div>

                  <div className="bcard-footer-actions">
                    <button
                      type="button"
                      className="btn btn-secondary"
                      onClick={() => handleOpenDetails(b.id)}
                    >
                      <EyeIcon size={14} /> View details &amp; items
                    </button>

                    {b.status === 'confirmed' && (
                      <button
                        type="button"
                        className="btn btn-secondary"
                        style={{ borderColor: '#f87171', color: '#fca5a5' }}
                        onClick={() => openCancelModal(b)}
                      >
                        Cancel booking
                      </button>
                    )}

                    {b.status === 'completed' && (
                      reviewedBookingIds.includes(b.id) ? (
                        <button
                          type="button"
                          className="btn btn-secondary"
                          style={{ borderColor: '#22c55e', color: '#4ade80' }}
                          onClick={() => handleViewSubmittedReview(b)}
                        >
                          <CheckIcon size={14} /> Review submitted
                        </button>
                      ) : (
                        <button
                          type="button"
                          className="btn btn-primary"
                          onClick={() => handleOpenReview(b)}
                        >
                          <StarIcon size={14} filled /> Write a review
                        </button>
                      )
                    )}
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="glass-card empty-quotations-card">
              <div className="empty-qicon">
                <CalendarIcon size={24} />
              </div>
              <h3 className="empty-qtitle">
                {statusFilter === 'all' ? 'No Booking Records Found' : `No ${getStatusLabel(statusFilter)} Bookings`}
              </h3>
              <p className="empty-qtext">
                {statusFilter === 'all' 
                  ? 'Accept a custom quotation from your requested venues to confirm your booking date.'
                  : `You currently have no booking records with status "${getStatusLabel(statusFilter)}".`}
              </p>
              <Link to="/venues" className="btn btn-primary" style={{ marginTop: '0.5rem' }}>
                <EyeIcon size={14} /> Browse venues
              </Link>
            </div>
          )}
      </CustomerShell>

      {/* 6. Booking Details & Itemized Quotation Modal */}
      {selectedBookingId && (
        <div className="modal-overlay" onClick={handleCloseDetails}>
          <div className="glass-card modal-content qdetails-modal" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <div>
                <h2 className="modal-title">
                  Booking Details #{selectedBookingId}
                </h2>
                {detailsData && (
                  <span className="modal-subtitle-venue">
                    {detailsData.venue_name} ({detailsData.venue_city})
                  </span>
                )}
              </div>
              <button type="button" className="modal-close-btn" onClick={handleCloseDetails}>
                <XIcon size={16} />
              </button>
            </div>

            {detailsLoading ? (
              <div className="loading-container" style={{ padding: '3rem 0' }}>
                <div className="loading-spinner"></div>
                <p style={{ color: 'var(--text-muted)', marginTop: '1rem' }}>Fetching booking details...</p>
              </div>
            ) : detailsError ? (
              <div className="filter-validation-error">
                <AlertTriangleIcon size={15} /> {detailsError}
              </div>
            ) : detailsData ? (
              <div className="qdetails-body">
                {/* Basic Meta Summary */}
                <div className="qdetails-meta-grid">
                  <div className="qmeta-item">
                    <span className="qmeta-label">Booking ID</span>
                    <span className="qmeta-val">#{detailsData.id}</span>
                  </div>
                  <div className="qmeta-item">
                    <span className="qmeta-label">Venue</span>
                    <span className="qmeta-val">{detailsData.venue_name} ({detailsData.venue_city})</span>
                  </div>
                  <div className="qmeta-item">
                    <span className="qmeta-label">Event Date</span>
                    <span className="qmeta-val">{detailsData.event_date}</span>
                  </div>
                  <div className="qmeta-item">
                    <span className="qmeta-label">Guest Count</span>
                    <span className="qmeta-val">{detailsData.guest_count} Guests</span>
                  </div>
                  <div className="qmeta-item">
                    <span className="qmeta-label">Advance Paid</span>
                    <span className="qmeta-val">{formatCurrency(detailsData.advance_paid)}</span>
                  </div>
                  <div className="qmeta-item">
                    <span className="qmeta-label">Booking Status</span>
                    <span className={`status-pill ${getStatusBadgeClass(detailsData.status)}`}>
                      {getStatusLabel(detailsData.status)}
                    </span>
                  </div>
                </div>

                {/* Itemized Quotation Table */}
                <div className="itemized-section">
                  <h3 className="itemized-heading">Itemized Quotation Breakdown</h3>
                  {detailsData.items && detailsData.items.length > 0 ? (
                    <div className="pricing-table-container">
                      <table className="pricing-table">
                        <thead>
                          <tr>
                            <th>Item Description</th>
                            <th>Unit Price</th>
                            <th>Qty</th>
                            <th>Total Price</th>
                          </tr>
                        </thead>
                        <tbody>
                          {detailsData.items.map((item) => (
                            <tr key={item.id}>
                              <td>{item.item_name}</td>
                              <td>{formatCurrency(item.unit_price)}</td>
                              <td>{item.quantity}</td>
                              <td className="price-cell">{formatCurrency(item.total_price)}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  ) : (
                    <p className="empty-section-text">
                      No itemized breakdown associated with this booking.
                    </p>
                  )}
                </div>

                {/* Authoritative Total */}
                <div className="qdetails-total-box">
                  <span className="total-box-label">Authoritative Total Amount:</span>
                  <span className="total-box-val">{formatCurrency(detailsData.total_amount)}</span>
                </div>

                {/* Modal Footer Actions */}
                <div className="modal-footer-actions">
                  <button type="button" className="btn btn-secondary" onClick={handleCloseDetails}>
                    Close
                  </button>

                  {detailsData.status === 'completed' && (
                    !reviewedBookingIds.includes(detailsData.id) ? (
                      <button
                        type="button"
                        className="btn btn-primary"
                        onClick={() => {
                          handleCloseDetails();
                          handleOpenReview(detailsData);
                        }}
                      >
                        <StarIcon size={14} filled /> Write a review
                      </button>
                    ) : (
                      <button
                        type="button"
                        className="btn btn-secondary"
                        style={{ borderColor: '#22c55e', color: '#4ade80' }}
                        onClick={() => {
                          handleCloseDetails();
                          handleViewSubmittedReview(detailsData);
                        }}
                      >
                        <CheckIcon size={14} /> View submitted review
                      </button>
                    )
                  )}
                </div>
              </div>
            ) : null}
          </div>
        </div>
      )}

      {/* Cancel booking modal */}
      {cancelModal && (
        <div className="modal-overlay" onClick={closeCancelModal}>
          <div className="glass-card modal-content" onClick={(e) => e.stopPropagation()} style={{ maxWidth: 520 }}>
            <div className="modal-header">
              <div>
                <h2 className="modal-title">Cancel booking</h2>
                <p className="modal-subtitle-venue">{cancelModal.venue_name} · {cancelModal.event_date}</p>
              </div>
              <button type="button" className="modal-close-btn" onClick={closeCancelModal}><XIcon size={16} /></button>
            </div>
            <div className="modal-body">
              <p style={{ color: 'var(--text-secondary)', marginBottom: 12 }}>Cancelling will release this venue date for others if there is no other confirmed booking for the same date. This action keeps the booking record in your history.</p>
              <label className="field-label" htmlFor="cancel-reason">Reason (optional)</label>
              <textarea id="cancel-reason" className="field-input" rows={4} maxLength={500} value={cancelReason} onChange={(e) => setCancelReason(e.target.value)} placeholder="Tell the venue owner why you need to cancel" />
            </div>
            <div className="modal-footer" style={{ display: 'flex', gap: 10, justifyContent: 'flex-end' }}>
              <button type="button" className="btn btn-secondary" onClick={closeCancelModal} disabled={cancelSubmitting}>Keep booking</button>
              <button type="button" className="btn btn-primary" style={{ background: '#dc2626', borderColor: '#dc2626' }} onClick={confirmCancelBooking} disabled={cancelSubmitting}>{cancelSubmitting ? 'Cancelling...' : 'Confirm cancellation'}</button>
            </div>
          </div>
        </div>
      )}

      {/* 7. Write a Review Modal */}
      {reviewBooking && (
        <div className="modal-overlay" onClick={handleCloseReview}>
          <div className="glass-card modal-content confirm-modal" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <div>
                <h2 className="modal-title">Write a review</h2>
                <span className="modal-subtitle-venue">For {reviewBooking.venue_name}</span>
              </div>
              <button type="button" className="modal-close-btn" onClick={handleCloseReview}>
                <XIcon size={16} />
              </button>
            </div>

            <form onSubmit={handleSubmitReview}>
              <div className="review-form-body">
                {reviewError && (
                  <div className="filter-validation-error" style={{ marginBottom: '1rem' }}>
                    <AlertTriangleIcon size={15} /> {reviewError}
                  </div>
                )}

                <div className="form-group">
                  <label className="form-label">Rating (1 to 5 Stars) *</label>
                  <div className="star-rating-picker">
                    {[1, 2, 3, 4, 5].map((star) => (
                      <button
                        key={star}
                        type="button"
                        className={`star-btn ${star <= rating ? 'selected' : ''}`}
                        onClick={() => setRating(star)}
                      >
                        <StarIcon size={20} filled />
                      </button>
                    ))}
                    <span className="rating-num-label">{rating} / 5 Stars</span>
                  </div>
                </div>

                <div className="form-group" style={{ marginTop: '1.2rem' }}>
                  <label htmlFor="review-comment" className="form-label">
                    Your Review & Experience (Optional)
                  </label>
                  <textarea
                    id="review-comment"
                    className="form-control"
                    rows="4"
                    placeholder="Share details about the venue service, ambiance, hospitality, and event experience..."
                    value={comment}
                    onChange={(e) => setComment(e.target.value)}
                    disabled={reviewSubmitting}
                  ></textarea>
                </div>
              </div>

              <div className="modal-footer-actions" style={{ marginTop: '1.5rem' }}>
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={handleCloseReview}
                  disabled={reviewSubmitting}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="btn btn-primary"
                  disabled={reviewSubmitting}
                >
                  {reviewSubmitting ? 'Submitting...' : 'Submit Review'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* 8. View Submitted Review Modal */}
      {viewReviewModal && (
        <div className="modal-overlay" onClick={() => setViewReviewModal(null)}>
          <div className="glass-card modal-content confirm-modal" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <div>
                <h2 className="modal-title">Your submitted review</h2>
                <span className="modal-subtitle-venue">For {viewReviewModal.booking.venue_name}</span>
              </div>
              <button type="button" className="modal-close-btn" onClick={() => setViewReviewModal(null)}>
                <XIcon size={16} />
              </button>
            </div>

            <div className="confirm-body" style={{ padding: '1rem 0' }}>
              <div className="submitted-review-box" style={{
                padding: '1.25rem',
                background: 'rgba(255,255,255,0.03)',
                borderRadius: '12px',
                border: '1px solid rgba(34, 197, 94, 0.3)'
              }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.75rem' }}>
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.3rem', color: '#fcd34d', fontWeight: 700 }}>
                    <StarIcon size={16} filled /> {viewReviewModal.review?.rating || 5} / 5
                  </span>
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.3rem', fontSize: '0.85rem', color: '#4ade80', fontWeight: 600 }}>
                    <CheckIcon size={13} /> Verified review
                  </span>
                </div>
                {viewReviewModal.review?.comment ? (
                  <p style={{ fontStyle: 'italic', color: '#e2e8f0', lineHeight: 1.5, margin: 0 }}>
                    "{viewReviewModal.review.comment}"
                  </p>
                ) : (
                  <p style={{ color: 'var(--text-muted)', fontStyle: 'italic', margin: 0 }}>
                    No written comment provided.
                  </p>
                )}
              </div>
            </div>

            <div className="modal-footer-actions">
              <button type="button" className="btn btn-secondary" onClick={() => setViewReviewModal(null)}>
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
};

export default MyBookings;
