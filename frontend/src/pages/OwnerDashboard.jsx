import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import api from '../services/api';
import { getInitials, getUser, isLoggedIn, logout } from '../utils/auth';
import { useToast } from '../context/ToastContext';
import {
  AlertTriangleIcon,
  ArrowRightIcon,
  BellIcon,
  BuildingIcon,
  CalendarIcon,
  CameraIcon,
  ChevronRightIcon,
  GridIcon,
  MenuIcon,
  PlusIcon,
  RefreshIcon,
  SearchIcon,
  StarIcon,
  TagIcon,
  XIcon,
} from '../components/Icons';
import {
  DonutChart,
  MiniBars,
  ProgressBar,
  Sparkline,
  TrendChart,
} from '../components/DashboardCharts';
import './OwnerDashboard.css';

const monthKey = (date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;

const buildMonthRange = (months) => {
  const now = new Date();
  return Array.from({ length: months }).map((_, index) => {
    const date = new Date(now.getFullYear(), now.getMonth() - (months - 1 - index), 1);
    return {
      key: monthKey(date),
      label: date.toLocaleString('en-US', { month: 'short' }),
      year: date.getFullYear(),
    };
  });
};

const formatCurrency = (amount) =>
  `RWF ${Number(amount || 0).toLocaleString('en-US', { maximumFractionDigits: 0 })}`;

const formatCompactCurrency = (amount) => {
  const value = Number(amount) || 0;
  if (Math.abs(value) >= 1_000_000) return `RWF ${(value / 1_000_000).toFixed(1)}M`;
  if (Math.abs(value) >= 1_000) return `RWF ${(value / 1_000).toFixed(0)}k`;
  return `RWF ${Math.round(value)}`;
};

const getStatusClass = (status) => {
  switch (status) {
    case 'approved':
    case 'confirmed':
    case 'completed':
    case 'active':
      return 'is-success';
    case 'pending':
    case 'quoted':
      return 'is-warning';
    case 'rejected':
    case 'cancelled':
    case 'inactive':
      return 'is-danger';
    default:
      return 'is-neutral';
  }
};

const StatusBadge = ({ status }) => (
  <span className={`owner-status-badge ${getStatusClass(status)}`}>
    <span className="owner-status-dot" />
    {status}
  </span>
);

const OwnerKpiCard = ({ icon, label, value, sub, tone, sparkValues, sparkColor, suffix }) => (
  <article className={`owner-kpi-card tone-${tone}`}>
    <div className="owner-kpi-top">
      <span className="owner-kpi-icon">{icon}</span>
      <span className="owner-kpi-pulse" />
    </div>
    <div className="owner-kpi-body">
      <span className="owner-kpi-label">{label}</span>
      <div className="owner-kpi-value-row">
        <strong className="owner-kpi-value">{value}</strong>
        {suffix && <span className="owner-kpi-suffix">{suffix}</span>}
      </div>
      <span className="owner-kpi-sub">{sub}</span>
    </div>
    <div className="owner-kpi-spark">
      <Sparkline values={sparkValues} color={sparkColor} height={42} />
    </div>
  </article>
);

const OwnerDashboard = () => {
  const navigate = useNavigate();
  const toast = useToast();
  const currentUser = getUser();

  const [venues, setVenues] = useState([]);
  const [bookings, setBookings] = useState([]);
  const [quotations, setQuotations] = useState([]);
  const [reviewsByVenue, setReviewsByVenue] = useState({});
  const [allReviews, setAllReviews] = useState([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState('');
  const [lastUpdated, setLastUpdated] = useState(null);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [sortBy, setSortBy] = useState('revenue');
  const [range, setRange] = useState('6m');

  // Access control guard
  useEffect(() => {
    if (!isLoggedIn()) {
      navigate('/login', { replace: true });
      return;
    }
    if (currentUser?.role !== 'venue_owner') {
      navigate('/', { replace: true });
    }
  }, [navigate, currentUser]);

  const fetchOwnerDashboardData = async () => {
    setLoading(true);
    setErrorMessage('');

    try {
      const dashboardRes = await api.get('/venues/my/dashboard');
      if (dashboardRes.data?.status !== 'success') {
        throw new Error(dashboardRes.data?.message || 'Failed to load owner dashboard.');
      }

      const payload = dashboardRes.data.data || {};
      setVenues(Array.isArray(payload.venues) ? payload.venues : []);
      setBookings(Array.isArray(payload.bookings) ? payload.bookings : []);
      setQuotations(Array.isArray(payload.quotations) ? payload.quotations : []);
      setAllReviews(Array.isArray(payload.reviews) ? payload.reviews : []);
      setReviewsByVenue(payload.reviews_by_venue || {});
      setUnreadCount(Number(payload.unread_notifications) || 0);
      setLastUpdated(new Date());
    } catch (err) {
      setErrorMessage(
        err.response?.data?.message || err.message || 'Unable to load your owner control center.'
      );
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (isLoggedIn() && currentUser?.role === 'venue_owner') {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      fetchOwnerDashboardData();
      window.scrollTo(0, 0);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleLogout = () => {
    logout();
    navigate('/', { replace: true });
  };

  const todayStr = new Date().toISOString().split('T')[0];
  const monthRange = useMemo(() => buildMonthRange(range === '12m' ? 12 : 6), [range]);

  const bookingRevenue = (statuses) =>
    bookings
      .filter((booking) => statuses.includes(booking.status))
      .reduce((sum, booking) => sum + Number(booking.total_amount || 0), 0);

  const totalRevenue = useMemo(
    () => bookingRevenue(['confirmed', 'completed']),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [bookings]
  );

  const revenueSpark = useMemo(
    () =>
      monthRange.map((month) =>
        bookings
          .filter(
            (booking) =>
              ['confirmed', 'completed'].includes(booking.status) &&
              String(booking.event_date || '').startsWith(month.key)
          )
          .reduce((sum, booking) => sum + Number(booking.total_amount || 0), 0)
      ),
    [bookings, monthRange]
  );

  const bookingSpark = useMemo(
    () =>
      monthRange.map(
        (month) =>
          bookings.filter((booking) => String(booking.event_date || '').startsWith(month.key)).length
      ),
    [bookings, monthRange]
  );

  const pendingQuotations = useMemo(
    () => quotations.filter((quote) => quote.status === 'pending'),
    [quotations]
  );

  const quotedQuotations = useMemo(
    () => quotations.filter((quote) => quote.status === 'quoted'),
    [quotations]
  );

  const upcomingBookings = useMemo(
    () =>
      bookings
        .filter((booking) => booking.event_date >= todayStr && booking.status === 'confirmed')
        .sort((a, b) => a.event_date.localeCompare(b.event_date)),
    [bookings, todayStr]
  );

  const totalReviews = useMemo(
    () => Object.values(reviewsByVenue).reduce((sum, item) => sum + item.count, 0),
    [reviewsByVenue]
  );

  const weightedRating = useMemo(() => {
    if (!totalReviews) return 0;
    const sum = Object.values(reviewsByVenue).reduce(
      (value, item) => value + item.average * item.count,
      0
    );
    return (sum / totalReviews).toFixed(1);
  }, [reviewsByVenue, totalReviews]);

  const activeVenues = venues.filter((venue) => venue.status === 'approved' && venue.is_active).length;

  const revenueTrend = useMemo(
    () =>
      monthRange.map((month) =>
        bookings
          .filter(
            (booking) =>
              ['confirmed', 'completed'].includes(booking.status) &&
              String(booking.event_date || '').startsWith(month.key)
          )
          .reduce((sum, booking) => sum + Number(booking.total_amount || 0), 0)
      ),
    [bookings, monthRange]
  );

  const pipelineTrend = useMemo(
    () =>
      monthRange.map((month) =>
        quotations
          .filter(
            (quote) =>
              quote.status === 'quoted' && String(quote.event_date || '').startsWith(month.key)
          )
          .reduce((sum, quote) => sum + Number(quote.total_amount || 0), 0)
      ),
    [quotations, monthRange]
  );

  const bookingMix = useMemo(() => {
    const counts = bookings.reduce(
      (acc, booking) => {
        acc[booking.status] = (acc[booking.status] || 0) + 1;
        return acc;
      },
      { confirmed: 0, completed: 0, cancelled: 0 }
    );
    return [
      { label: 'Confirmed', value: counts.confirmed, color: '#10b981' },
      { label: 'Completed', value: counts.completed, color: '#38bdf8' },
      { label: 'Cancelled', value: counts.cancelled, color: '#f87171' },
    ].filter((item) => item.value > 0);
  }, [bookings]);

  const venuePerformance = useMemo(() => {
    const rows = venues.map((venue) => {
      const venueBookings = bookings.filter((booking) => booking.venue_id === venue.id);
      const revenue = venueBookings
        .filter((booking) => ['confirmed', 'completed'].includes(booking.status))
        .reduce((sum, booking) => sum + Number(booking.total_amount || 0), 0);
      const rating = reviewsByVenue[venue.id] || { average: 0, count: 0 };
      const openQuotes = quotations.filter(
        (quote) => quote.venue_id === venue.id && quote.status === 'pending'
      ).length;
      return {
        ...venue,
        bookingsCount: venueBookings.length,
        revenue,
        rating: rating.average,
        reviewCount: rating.count,
        openQuotes,
      };
    });

    const maxRevenue = Math.max(...rows.map((row) => row.revenue), 1);
    const withShare = rows.map((row) => ({
      ...row,
      revenueShare: (row.revenue / maxRevenue) * 100,
    }));

    const filtered = withShare.filter((row) => {
      const matchesSearch = `${row.name} ${row.city}`.toLowerCase().includes(searchTerm.toLowerCase());
      const matchesStatus = statusFilter === 'all' || row.status === statusFilter;
      return matchesSearch && matchesStatus;
    });

    return filtered.sort((a, b) => {
      if (sortBy === 'revenue') return b.revenue - a.revenue;
      if (sortBy === 'bookings') return b.bookingsCount - a.bookingsCount;
      if (sortBy === 'rating') return b.rating - a.rating;
      if (sortBy === 'name') return a.name.localeCompare(b.name);
      return 0;
    });
  }, [venues, bookings, quotations, reviewsByVenue, searchTerm, statusFilter, sortBy]);

  const recentQuotes = useMemo(
    () =>
      [...pendingQuotations, ...quotedQuotations]
        .sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)))
        .slice(0, 5),
    [pendingQuotations, quotedQuotations]
  );

  const latestReviews = useMemo(
    () =>
      [...allReviews]
        .sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)))
        .slice(0, 3),
    [allReviews]
  );

  const nextEvent = upcomingBookings[0];

  const exportReport = () => {
    const header = ['Venue', 'City', 'Status', 'Bookings', 'Revenue (RWF)', 'Rating', 'Reviews', 'Open quotes'];
    const rows = venuePerformance.map((row) => [
      row.name,
      row.city,
      row.status,
      row.bookingsCount,
      row.revenue,
      row.rating ? row.rating.toFixed(1) : '0',
      row.reviewCount,
      row.openQuotes,
    ]);
    const csv = [header, ...rows]
      .map((row) => row.map((cell) => `"${String(cell).replaceAll('"', '""')}"`).join(','))
      .join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `venuehub-owner-report-${new Date().toISOString().slice(0, 10)}.csv`;
    link.click();
    URL.revokeObjectURL(url);
    toast.success('Owner performance report exported as CSV.');
  };

  const rangeLabel = range === '12m' ? '12 months' : '6 months';

  if (!currentUser) return null;

  return (
    <div className="owner-console">
      <div className="owner-console-noise" aria-hidden="true" />
      <div className="owner-console-layout">
        <button
          type="button"
          className="owner-mobile-toggle"
          onClick={() => setSidebarOpen((open) => !open)}
        >
          {sidebarOpen ? <XIcon size={18} /> : <MenuIcon size={18} />}
          {sidebarOpen ? 'Close menu' : 'Owner menu'}
        </button>

        {sidebarOpen && (
          <button
            type="button"
            className="owner-sidebar-backdrop"
            aria-label="Close owner menu"
            onClick={() => setSidebarOpen(false)}
          />
        )}

        <aside className={`owner-sidebar ${sidebarOpen ? 'is-open' : ''}`}>
          <div className="owner-sidebar-brand">
            <span className="owner-brand-mark brand-w" aria-hidden="true">W</span>
            <div>
              <strong>WeBook</strong>
              <span>Owner Studio</span>
            </div>
          </div>

          <div className="owner-sidebar-profile">
            <div className="owner-avatar">{getInitials(currentUser.full_name)}</div>
            <div className="owner-profile-copy">
              <strong>{currentUser.full_name}</strong>
              <span>Venue owner</span>
            </div>
            <span className="owner-online-dot" title="Account active" />
          </div>

          <nav className="owner-nav" aria-label="Owner dashboard">
            <span className="owner-nav-label">Workspace</span>
            <Link to="/owner/dashboard" className="owner-nav-link is-active">
              <GridIcon size={17} />
              <span>Overview</span>
              <span className="owner-nav-arrow">
                <ChevronRightIcon size={13} />
              </span>
            </Link>
            <Link to="/owner/venues" className="owner-nav-link">
              <BuildingIcon size={17} />
              <span>My venues</span>
              <span className="owner-nav-count">{venues.length}</span>
            </Link>
            <Link to="/owner/venues" className="owner-nav-link">
              <CameraIcon size={17} />
              <span>Venue photos</span>
              <ArrowRightIcon size={14} />
            </Link>
            <Link to="/owner/quotations" className="owner-nav-link">
              <TagIcon size={17} />
              <span>Quotations</span>
              {pendingQuotations.length > 0 && (
                <span className="owner-nav-badge">{pendingQuotations.length}</span>
              )}
            </Link>
            <Link to="/owner/bookings" className="owner-nav-link">
              <CalendarIcon size={17} />
              <span>Bookings</span>
              <span className="owner-nav-count">{bookings.length}</span>
            </Link>
            <Link to="/dashboard/notifications" className="owner-nav-link">
              <BellIcon size={17} />
              <span>Notifications</span>
              {unreadCount > 0 && <span className="owner-nav-badge">{unreadCount}</span>}
            </Link>

            <span className="owner-nav-label owner-nav-label-spaced">Growth</span>
            <Link to="/owner/venues" className="owner-nav-link">
              <PlusIcon size={17} />
              <span>List a new venue</span>
              <ArrowRightIcon size={14} />
            </Link>
          </nav>

          <div className="owner-sidebar-health">
            <div className="owner-health-head">
              <span>Portfolio health</span>
              <span className="owner-health-score">
                {totalReviews ? (
                  <>
                    <StarIcon size={12} filled /> {weightedRating}
                  </>
                ) : (
                  '—'
                )}
              </span>
            </div>
            <ProgressBar
              value={activeVenues}
              max={Math.max(venues.length, 1)}
              color="linear-gradient(90deg, #10b981, #34d399)"
            />
            <p>
              {activeVenues} of {venues.length || 0} listings active · {totalReviews} guest reviews
            </p>
          </div>

          <div className="owner-sidebar-footer">
            <Link to="/" className="owner-sidebar-link">
              <ArrowRightIcon size={15} />
              Back to marketplace
            </Link>
            <button type="button" className="owner-logout-btn" onClick={handleLogout}>
              Sign out
            </button>
          </div>
        </aside>

        <main className="owner-main">
          <header className="owner-topbar">
            <div className="owner-breadcrumb">
              <span>Owner studio</span>
              <span className="owner-breadcrumb-sep">/</span>
              <strong>Overview</strong>
            </div>
            <div className="owner-topbar-actions">
              <span className="owner-live-chip">
                <span className="owner-live-dot" />
                {lastUpdated
                  ? `Synced ${lastUpdated.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`
                  : 'Connecting'}
              </span>
              <Link to="/dashboard/notifications" className="owner-icon-btn" title="Notifications">
                <BellIcon size={17} />
                {unreadCount > 0 && <span className="owner-icon-badge">{unreadCount > 9 ? '9+' : unreadCount}</span>}
              </Link>
              <button
                type="button"
                className="owner-icon-btn"
                onClick={fetchOwnerDashboardData}
                title="Refresh data"
                aria-label="Refresh dashboard data"
              >
                <RefreshIcon size={16} />
              </button>
              <Link to="/owner/venues" className="owner-primary-btn">
                <PlusIcon size={16} /> Add venue
              </Link>
            </div>
          </header>

          {errorMessage && (
            <div className="owner-alert" role="alert">
              <AlertTriangleIcon size={16} />
              <span>{errorMessage}</span>
              <button type="button" onClick={fetchOwnerDashboardData}>
                Retry
              </button>
            </div>
          )}

          {loading ? (
            <div className="owner-loading-panel">
              <div className="owner-loading-spinner" />
              <h2>Preparing your control center…</h2>
              <p>Aggregating venues, quotations, bookings and guest reviews.</p>
            </div>
          ) : (
            <>
              <section className="owner-hero">
                <div className="owner-hero-copy">
                  <span className="owner-eyebrow">
                    <span className="owner-eyebrow-line" /> OWNER CONTROL CENTER
                  </span>
                  <h1>
                    Good {new Date().getHours() < 12 ? 'morning' : new Date().getHours() < 18 ? 'afternoon' : 'evening'},{' '}
                    <span className="owner-gradient-text">{currentUser.full_name.split(' ')[0]}</span>
                  </h1>
                  <p>
                    Your venues earned <strong>{formatCurrency(totalRevenue)}</strong> across{' '}
                    <strong>{bookings.length}</strong> bookings. {pendingQuotations.length} quote request
                    {pendingQuotations.length === 1 ? '' : 's'} need your attention.
                  </p>
                  <div className="owner-hero-actions">
                    <Link to="/owner/quotations" className="owner-primary-btn">
                      Review quotation pipeline <ArrowRightIcon size={15} />
                    </Link>
                    <Link
                      to={
                        venues.length === 1
                          ? `/owner/venues/${venues[0].id}/manage?tab=photos`
                          : '/owner/venues'
                      }
                      className="owner-ghost-btn"
                    >
                      <CameraIcon size={15} /> Upload photos
                    </Link>
                    <button type="button" className="owner-ghost-btn" onClick={exportReport}>
                      Export report
                    </button>
                  </div>
                </div>
                <div className="owner-hero-panel">
                  <div className="owner-hero-panel-head">
                    <span>Portfolio snapshot</span>
                    <span className="owner-live-chip">
                      <span className="owner-live-dot" /> Updated{' '}
                      {lastUpdated
                        ? lastUpdated.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
                        : 'Pending'}
                    </span>
                  </div>
                  <div className="owner-hero-stats">
                    <div>
                      <span>Active listings</span>
                      <strong>
                        {activeVenues}
                        <small>/{venues.length}</small>
                      </strong>
                    </div>
                    <div>
                      <span>Avg. rating</span>
                      <strong>
                        {totalReviews ? weightedRating : '—'}
                        <small>{totalReviews ? ' / 5' : ''}</small>
                      </strong>
                    </div>
                    <div>
                      <span>Next event</span>
                      <strong className="owner-hero-date">{nextEvent ? nextEvent.event_date : 'No date'}</strong>
                    </div>
                  </div>
                  <div className="owner-hero-sparkline">
                    <Sparkline
                      values={revenueSpark.length ? revenueSpark : [0, 0, 0, 0, 0, 0]}
                      color="#34d399"
                      height={54}
                    />
                  </div>
                  <p className="owner-hero-footnote">
                    Revenue is recognised on the event date. Pipeline is based on quoted requests.
                  </p>
                </div>
              </section>

              <section className="owner-kpi-grid" aria-label="Owner key performance indicators">
                <OwnerKpiCard
                  icon={<TagIcon size={19} />}
                  label="Portfolio revenue"
                  value={formatCompactCurrency(totalRevenue)}
                  sub={`${bookingRevenue(['confirmed', 'completed']) ? 'Confirmed + completed bookings' : 'No revenue yet'}`}
                  tone="emerald"
                  sparkValues={revenueSpark}
                  sparkColor="#34d399"
                />
                <OwnerKpiCard
                  icon={<CalendarIcon size={19} />}
                  label="Upcoming events"
                  value={upcomingBookings.length}
                  sub={`${bookings.length} total bookings booked`}
                  tone="cyan"
                  sparkValues={bookingSpark}
                  sparkColor="#22d3ee"
                />
                <OwnerKpiCard
                  icon={<TagIcon size={19} />}
                  label="Open quotations"
                  value={pendingQuotations.length}
                  sub={`${quotedQuotations.length} quoted · awaiting customer`}
                  tone="amber"
                  sparkValues={buildMonthRange(6).map(
                    (month) =>
                      quotations.filter(
                        (quote) =>
                          quote.status === 'pending' && String(quote.created_at || '').startsWith(month.key)
                      ).length
                  )}
                  sparkColor="#fbbf24"
                />
                <OwnerKpiCard
                  icon={<StarIcon size={19} filled />}
                  label="Portfolio rating"
                  value={totalReviews ? weightedRating : '—'}
                  suffix={totalReviews ? '/ 5' : ''}
                  sub={`${totalReviews} verified guest review${totalReviews === 1 ? '' : 's'}`}
                  tone="violet"
                  sparkValues={Object.values(reviewsByVenue).map((item) => item.average || 0)}
                  sparkColor="#a78bfa"
                />
              </section>

              <section className="owner-insight-grid">
                <article className="owner-panel owner-trend-panel">
                  <div className="owner-panel-head">
                    <div>
                      <span className="owner-panel-kicker">Performance</span>
                      <h2>Revenue &amp; pipeline</h2>
                    </div>
                    <div className="owner-range-toggle" role="group" aria-label="Chart range">
                      <button
                        type="button"
                        className={range === '6m' ? 'is-active' : ''}
                        onClick={() => setRange('6m')}
                      >
                        6M
                      </button>
                      <button
                        type="button"
                        className={range === '12m' ? 'is-active' : ''}
                        onClick={() => setRange('12m')}
                      >
                        12M
                      </button>
                    </div>
                  </div>
                  <div className="owner-trend-summary">
                    <div>
                      <span>Booked revenue</span>
                      <strong>{formatCompactCurrency(totalRevenue)}</strong>
                      <small>{rangeLabel} window</small>
                    </div>
                    <div>
                      <span>Quoted pipeline</span>
                      <strong>{formatCompactCurrency(pipelineTrend.reduce((a, b) => a + b, 0))}</strong>
                      <small>{quotedQuotations.length} customer-ready quotes</small>
                    </div>
                  </div>
                  <TrendChart
                    labels={monthRange.map((month) => month.label)}
                    series={[
                      {
                        name: 'Booked revenue',
                        color: '#34d399',
                        values: revenueTrend,
                      },
                      {
                        name: 'Quoted pipeline',
                        color: '#818cf8',
                        values: pipelineTrend,
                        fill: false,
                        dashed: true,
                      },
                    ]}
                    valueFormatter={formatCompactCurrency}
                    height={280}
                  />
                </article>

                <article className="owner-panel owner-mix-panel">
                  <div className="owner-panel-head">
                    <div>
                      <span className="owner-panel-kicker">Booking health</span>
                      <h2>Booking mix</h2>
                    </div>
                    <span className="owner-panel-tag">{bookings.length} total</span>
                  </div>
                  {bookingMix.length > 0 ? (
                    <div className="owner-donut-layout">
                      <DonutChart
                        data={bookingMix}
                        centerValue={bookings.length}
                        centerLabel="Bookings"
                        size={166}
                      />
                      <ul className="owner-donut-legend">
                        {bookingMix.map((item) => (
                          <li key={item.label}>
                            <span className="owner-legend-dot" style={{ background: item.color }} />
                            <span>{item.label}</span>
                            <strong>{item.value}</strong>
                          </li>
                        ))}
                      </ul>
                    </div>
                  ) : (
                    <div className="owner-empty-small">
                      <CalendarIcon size={26} />
                      <p>No bookings yet. Your confirmed events will appear here.</p>
                    </div>
                  )}
                  <div className="owner-volume-block">
                    <div className="owner-volume-head">
                      <span>Bookings by month</span>
                      <span>{bookingSpark.reduce((a, b) => a + b, 0)} events</span>
                    </div>
                    <MiniBars
                      values={bookingSpark}
                      labels={monthRange.map((month) => month.label)}
                      color="#6366f1"
                      height={58}
                    />
                  </div>
                </article>
              </section>

              <section className="owner-panel owner-venue-panel">
                <div className="owner-panel-head owner-panel-head-wrap">
                  <div>
                    <span className="owner-panel-kicker">Portfolio</span>
                    <h2>Venue performance</h2>
                    <p className="owner-panel-sub">Track revenue, guest ratings and quote attention per listing.</p>
                  </div>
                  <div className="owner-table-tools">
                    <div className="owner-search">
                      <SearchIcon size={15} />
                      <input
                        type="search"
                        value={searchTerm}
                        onChange={(event) => setSearchTerm(event.target.value)}
                        placeholder="Search venues or cities…"
                        aria-label="Search venues"
                      />
                    </div>
                    <select
                      value={statusFilter}
                      onChange={(event) => setStatusFilter(event.target.value)}
                      aria-label="Filter by status"
                    >
                      <option value="all">All statuses</option>
                      <option value="approved">Approved</option>
                      <option value="pending">Pending</option>
                      <option value="rejected">Rejected</option>
                    </select>
                    <select
                      value={sortBy}
                      onChange={(event) => setSortBy(event.target.value)}
                      aria-label="Sort venues"
                    >
                      <option value="revenue">Top revenue</option>
                      <option value="bookings">Most bookings</option>
                      <option value="rating">Highest rating</option>
                      <option value="name">Name A–Z</option>
                    </select>
                  </div>
                </div>

                {venuePerformance.length === 0 ? (
                  <div className="owner-empty-state">
                    <BuildingIcon size={34} />
                    <h3>No venues match this view</h3>
                    <p>Adjust your filters, or list a new venue to start receiving quote requests.</p>
                    <Link to="/owner/venues" className="owner-primary-btn">
                      <PlusIcon size={16} /> List a venue
                    </Link>
                  </div>
                ) : (
                  <div className="owner-table-scroll">
                    <table className="owner-venue-table">
                      <thead>
                        <tr>
                          <th>Venue</th>
                          <th>Status</th>
                          <th>Bookings</th>
                          <th>Revenue</th>
                          <th>Rating</th>
                          <th>Revenue share</th>
                          <th aria-label="Actions" />
                        </tr>
                      </thead>
                      <tbody>
                        {venuePerformance.map((venue) => (
                          <tr key={venue.id}>
                            <td>
                              <div className="owner-venue-cell">
                                <span className="owner-venue-avatar">
                                  {venue.name?.charAt(0)?.toUpperCase() || 'V'}
                                </span>
                                <div>
                                  <strong>{venue.name}</strong>
                                  <span>{venue.city}, {venue.state}</span>
                                </div>
                              </div>
                            </td>
                            <td>
                              <StatusBadge status={venue.status} />
                            </td>
                            <td>
                              <span className="owner-table-number">{venue.bookingsCount}</span>
                              {venue.openQuotes > 0 && (
                                <span className="owner-table-note">{venue.openQuotes} open quote{venue.openQuotes === 1 ? '' : 's'}</span>
                              )}
                            </td>
                            <td>
                              <span className="owner-table-money">{formatCompactCurrency(venue.revenue)}</span>
                            </td>
                            <td>
                              <span className="owner-rating-cell">
                                <StarIcon size={13} filled />
                                {venue.rating ? venue.rating.toFixed(1) : '—'}
                                <small>({venue.reviewCount})</small>
                              </span>
                            </td>
                            <td>
                              <div className="owner-share-cell">
                                <ProgressBar
                                  value={venue.revenueShare}
                                  max={100}
                                  color="linear-gradient(90deg, #10b981, #22d3ee)"
                                />
                                <span>{Math.round(venue.revenueShare)}%</span>
                              </div>
                            </td>
                            <td>
                              <div className="owner-row-actions">
                                <Link to={`/owner/venues/${venue.id}/manage`} title="Manage venue">
                                  <GridIcon size={15} />
                                </Link>
                                <Link
                                  to={`/owner/venues/${venue.id}/manage?tab=photos`}
                                  title="Upload photos"
                                  aria-label={`Upload photos for ${venue.name}`}
                                >
                                  <CameraIcon size={15} />
                                </Link>
                                <Link to={`/owner/venues/${venue.id}/availability`} title="Availability">
                                  <CalendarIcon size={15} />
                                </Link>
                                <Link to={`/venues/${venue.id}`} title="View public page">
                                  <ArrowRightIcon size={15} />
                                </Link>
                              </div>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </section>

              <section className="owner-lower-grid">
                <article className="owner-panel">
                  <div className="owner-panel-head">
                    <div>
                      <span className="owner-panel-kicker">Action needed</span>
                      <h2>Quotation pipeline</h2>
                    </div>
                    <Link to="/owner/quotations" className="owner-panel-link">
                      View all <ArrowRightIcon size={14} />
                    </Link>
                  </div>
                  {recentQuotes.length === 0 ? (
                    <div className="owner-empty-small">
                      <TagIcon size={26} />
                      <p>No open quotes. New customer requests will land here.</p>
                    </div>
                  ) : (
                    <ul className="owner-quote-list">
                      {recentQuotes.map((quote) => (
                        <li key={quote.id} className="owner-quote-item">
                          <div className="owner-quote-main">
                            <span className="owner-quote-icon"><TagIcon size={16} /></span>
                            <div>
                              <strong>{quote.venue_name || `Venue #${quote.venue_id}`}</strong>
                              <span>
                                {quote.customer_name || 'Customer'} · {quote.guest_count} guests ·{' '}
                                {quote.event_type_name || 'Event'}
                              </span>
                            </div>
                          </div>
                          <div className="owner-quote-side">
                            <span className="owner-quote-date">{quote.event_date}</span>
                            <StatusBadge status={quote.status} />
                          </div>
                          <div className="owner-quote-amount">
                            {Number(quote.total_amount) > 0 ? formatCompactCurrency(quote.total_amount) : 'Awaiting quote'}
                          </div>
                          <Link to="/owner/quotations" className="owner-quote-cta" title="Open quotations">
                            <ArrowRightIcon size={15} />
                          </Link>
                        </li>
                      ))}
                    </ul>
                  )}
                </article>

                <article className="owner-panel">
                  <div className="owner-panel-head">
                    <div>
                      <span className="owner-panel-kicker">Calendar</span>
                      <h2>Upcoming events</h2>
                    </div>
                    <Link to="/owner/bookings" className="owner-panel-link">
                      All bookings <ArrowRightIcon size={14} />
                    </Link>
                  </div>
                  {upcomingBookings.length === 0 ? (
                    <div className="owner-empty-small">
                      <CalendarIcon size={26} />
                      <p>No confirmed future events. Keep your availability fresh to win bookings.</p>
                    </div>
                  ) : (
                    <ul className="owner-event-list">
                      {upcomingBookings.slice(0, 4).map((booking) => {
                        const date = new Date(`${booking.event_date}T12:00:00`);
                        return (
                          <li key={booking.id} className="owner-event-item">
                            <span className="owner-event-date">
                              <strong>{date.getDate()}</strong>
                              <small>{date.toLocaleString('en-US', { month: 'short' })}</small>
                            </span>
                            <div className="owner-event-copy">
                              <strong>{booking.venue_name}</strong>
                              <span>
                                {booking.customer_name || 'Customer'} · {booking.guest_count} guests
                              </span>
                            </div>
                            <span className="owner-event-amount">{formatCompactCurrency(booking.total_amount)}</span>
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </article>
              </section>

              {latestReviews.length > 0 && (
                <section className="owner-panel owner-review-panel">
                  <div className="owner-panel-head">
                    <div>
                      <span className="owner-panel-kicker">Reputation</span>
                      <h2>Latest guest love</h2>
                    </div>
                    <span className="owner-panel-tag">{totalReviews} verified reviews</span>
                  </div>
                  <div className="owner-review-grid">
                    {latestReviews.map((review) => (
                      <article key={review.id} className="owner-review-card">
                        <div className="owner-review-stars">
                          {Array.from({ length: 5 }).map((_, index) => (
                            <StarIcon key={index} size={13} filled={index < review.rating} />
                          ))}
                          <span>{review.rating}.0</span>
                        </div>
                        <p>“{review.comment}”</p>
                        <footer>
                          <strong>{review.customer_name || 'Verified guest'}</strong>
                          <span>{review.venue_name}</span>
                        </footer>
                      </article>
                    ))}
                  </div>
                </section>
              )}

              <footer className="owner-main-footer">
                <span>WeBook owner studio · Figures refresh from your listings.</span>
                <button type="button" onClick={fetchOwnerDashboardData}>
                  <RefreshIcon size={13} /> Refresh insights
                </button>
              </footer>
            </>
          )}
        </main>
      </div>
    </div>
  );
};

export default OwnerDashboard;
