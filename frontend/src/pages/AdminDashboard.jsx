import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import api from '../services/api';
import { getUser, isLoggedIn } from '../utils/auth';
import { useToast } from '../context/ToastContext';
import AdminSidebar from '../components/AdminSidebar';
import {
  AlertTriangleIcon,
  ArrowRightIcon,
  BuildingIcon,
  CalendarIcon,
  CheckIcon,
  MenuIcon,
  RefreshIcon,
  SearchIcon,
  ShieldIcon,
  StarIcon,
  TagIcon,
  UsersIcon,
  XIcon,
} from '../components/Icons';
import {
  DonutChart,
  InteractiveTrendChart,
  MiniBars,
  ProgressBar,
  Sparkline,
  TrendChart,
} from '../components/DashboardCharts';
import './AdminDashboard.css';

const buildMonthRange = (months) => {
  const now = new Date();
  return Array.from({ length: months }).map((_, index) => {
    const date = new Date(now.getFullYear(), now.getMonth() - (months - 1 - index), 1);
    return {
      key: `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`,
      label: date.toLocaleString('en-US', { month: 'short' }),
    };
  });
};

const formatCompactCurrency = (amount) => {
  const value = Number(amount) || 0;
  if (Math.abs(value) >= 1_000_000) return `RWF ${(value / 1_000_000).toFixed(1)}M`;
  if (Math.abs(value) >= 1_000) return `RWF ${(value / 1_000).toFixed(0)}k`;
  return `RWF ${Math.round(value)}`;
};

const formatWhen = (value) => {
  if (!value) return '';
  const date = new Date(String(value).replace(' ', 'T'));
  if (Number.isNaN(date.getTime())) return String(value);
  return date.toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
};

const statusTone = (status) => {
  if (['approved', 'active', 'confirmed', 'completed'].includes(status)) return 'success';
  if (['pending', 'quoted'].includes(status)) return 'warning';
  if (['rejected', 'cancelled', 'inactive'].includes(status)) return 'danger';
  return 'neutral';
};

const AdminStatusPill = ({ status }) => (
  <span className={`admin-status-pill tone-${statusTone(status)}`}>
    <span className="admin-status-pill-dot" />
    {status || 'unknown'}
  </span>
);

const AdminKpiCard = ({ icon, label, value, sub, tone, sparkValues, sparkColor, badge }) => (
  <article className={`admin-kpi-card tone-${tone}`}>
    <div className="admin-kpi-top">
      <span className="admin-kpi-icon">{icon}</span>
      {badge ? <span className="admin-kpi-badge">{badge}</span> : <span className="admin-kpi-pulse" />}
    </div>
    <div className="admin-kpi-body">
      <span className="admin-kpi-label">{label}</span>
      <strong className="admin-kpi-value">{value}</strong>
      <span className="admin-kpi-sub">{sub}</span>
    </div>
    <div className="admin-kpi-spark">
      <Sparkline values={sparkValues} color={sparkColor} height={38} />
    </div>
  </article>
);

const AdminDashboard = () => {
  const navigate = useNavigate();
  const toast = useToast();
  const currentUser = getUser();

  const [stats, setStats] = useState({
    total_users: 0,
    total_venues: 0,
    pending_venues: 0,
    total_bookings: 0,
    total_quotations: 0,
    total_reviews: 0,
  });
  const [users, setUsers] = useState([]);
  const [venues, setVenues] = useState([]);
  const [bookings, setBookings] = useState([]);
  const [quotations, setQuotations] = useState([]);
  const [reviews, setReviews] = useState([]);
  const [recentActivities, setRecentActivities] = useState([]);
  const [loading, setLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState('');
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);
  const [approvalSearch, setApprovalSearch] = useState('');
  const [busyVenueId, setBusyVenueId] = useState(null);
  const [lastUpdated, setLastUpdated] = useState(null);
  const [trendMode, setTrendMode] = useState('growth');
  const [growthWindow, setGrowthWindow] = useState('6months');

  // Access control guard
  useEffect(() => {
    if (!isLoggedIn()) {
      navigate('/login', { replace: true });
      return;
    }
    if (currentUser?.role !== 'admin') {
      navigate('/', { replace: true });
    }
  }, [navigate, currentUser]);

  const fetchDashboardData = async () => {
    setLoading(true);
    setErrorMessage('');

    const results = await Promise.allSettled([
      api.get('/admin/stats'),
      api.get('/admin/users'),
      api.get('/admin/venues'),
      api.get('/admin/bookings'),
      api.get('/admin/quotations'),
      api.get('/admin/reviews'),
    ]);

    const read = (index, fallback) => {
      const result = results[index];
      if (result.status === 'fulfilled' && result.value.data?.status === 'success') {
        return result.value.data.data ?? fallback;
      }
      return fallback;
    };

    const nextStats = read(0, null);
    const nextUsers = read(1, []);
    const nextVenues = read(2, []);
    const nextBookings = read(3, []);
    const nextQuotations = read(4, []);
    const nextReviews = read(5, []);

    const derivedStats = nextStats || {
      total_users: nextUsers.length,
      total_venues: nextVenues.length,
      pending_venues: nextVenues.filter((venue) => venue.status === 'pending').length,
      total_bookings: nextBookings.length,
      total_quotations: nextQuotations.length,
      total_reviews: nextReviews.length,
    };

    setStats(derivedStats);
    setUsers(Array.isArray(nextUsers) ? nextUsers : []);
    setVenues(Array.isArray(nextVenues) ? nextVenues : []);
    setBookings(Array.isArray(nextBookings) ? nextBookings : []);
    setQuotations(Array.isArray(nextQuotations) ? nextQuotations : []);
    setReviews(Array.isArray(nextReviews) ? nextReviews : []);

    const failedCount = results.filter((result) => result.status === 'rejected').length;
    if (failedCount > 0) {
      setErrorMessage(`Some platform feeds could not be refreshed (${failedCount} of ${results.length}). Showing the latest available data.`);
    }

    // Build unified activity stream
    const activities = [];
    (Array.isArray(nextVenues) ? nextVenues : []).slice(0, 4).forEach((venue) => {
      activities.push({
        id: `venue-${venue.id}`,
        icon: <BuildingIcon size={15} />,
        title: `Venue ${venue.status}: ${venue.name}`,
        meta: `${venue.owner_name || 'Owner'} · ${venue.city}`,
        date: venue.created_at,
        status: venue.status,
        link: '/admin/venues',
      });
    });
    (Array.isArray(nextBookings) ? nextBookings : []).slice(0, 4).forEach((booking) => {
      activities.push({
        id: `booking-${booking.id}`,
        icon: <CalendarIcon size={15} />,
        title: `Booking #${booking.id} ${booking.status}`,
        meta: `${booking.customer_name || 'Customer'} · ${booking.venue_name || 'Venue'}`,
        date: booking.created_at,
        status: booking.status,
        link: '/admin/bookings',
      });
    });
    (Array.isArray(nextReviews) ? nextReviews : []).slice(0, 3).forEach((review) => {
      activities.push({
        id: `review-${review.id}`,
        icon: <StarIcon size={15} />,
        title: `${review.rating}-star review posted`,
        meta: `${review.customer_name || 'Customer'} · ${review.venue_name || 'Venue'}`,
        date: review.created_at,
        status: 'published',
        link: '/admin/reviews',
      });
    });
    (Array.isArray(nextQuotations) ? nextQuotations : []).slice(0, 3).forEach((quote) => {
      activities.push({
        id: `quote-${quote.id}`,
        icon: <TagIcon size={15} />,
        title: `Quotation #${quote.id} ${quote.status}`,
        meta: `${quote.customer_name || 'Customer'} · ${quote.venue_name || 'Venue'}`,
        date: quote.created_at,
        status: quote.status,
        link: '/admin/quotations',
      });
    });

    activities.sort((a, b) => new Date(String(b.date).replace(' ', 'T')) - new Date(String(a.date).replace(' ', 'T')));
    setRecentActivities(activities.slice(0, 7));
    setLastUpdated(new Date());
    setLoading(false);
  };

  useEffect(() => {
    if (currentUser?.role === 'admin') {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      fetchDashboardData();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const pendingVenues = useMemo(
    () => venues.filter((venue) => venue.status === 'pending'),
    [venues]
  );

  const filteredPendingVenues = useMemo(() => {
    const query = approvalSearch.trim().toLowerCase();
    if (!query) return pendingVenues;
    return pendingVenues.filter((venue) =>
      `${venue.name} ${venue.city} ${venue.owner_name || ''}`.toLowerCase().includes(query)
    );
  }, [pendingVenues, approvalSearch]);

  const grossBookingValue = useMemo(
    () =>
      bookings
        .filter((booking) => ['confirmed', 'completed'].includes(booking.status))
        .reduce((sum, booking) => sum + Number(booking.total_amount || 0), 0),
    [bookings]
  );

  const averageRating = useMemo(() => {
    if (!reviews.length) return 0;
    return (reviews.reduce((sum, review) => sum + Number(review.rating || 0), 0) / reviews.length).toFixed(1);
  }, [reviews]);

  const monthRange = useMemo(() => buildMonthRange(6), []);

  // Booked value and quoted pipeline are grouped by the date the record was
  // created so the 6-month trend reflects real platform activity even when
  // events are scheduled in the future.
  const revenueTrend = useMemo(
    () =>
      monthRange.map((month) =>
        bookings
          .filter(
            (booking) =>
              ['confirmed', 'completed'].includes(booking.status) &&
              String(booking.created_at || '').startsWith(month.key)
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
              ['quoted', 'pending', 'accepted'].includes(quote.status) &&
              String(quote.created_at || '').startsWith(month.key)
          )
          .reduce((sum, quote) => sum + Number(quote.total_amount || 0), 0)
      ),
    [quotations, monthRange]
  );

  const bookingVolume = useMemo(
    () =>
      monthRange.map(
        (month) =>
          bookings.filter((booking) => String(booking.created_at || '').startsWith(month.key)).length
      ),
    [bookings, monthRange]
  );

  const newVenueVolume = useMemo(
    () =>
      monthRange.map(
        (month) =>
          venues.filter((venue) => String(venue.created_at || '').startsWith(month.key)).length
      ),
    [venues, monthRange]
  );

  // Cumulative, monotonically rising series derived directly from real
  // customer, venue-owner, venue, booking and quotation records.
  const cumulativeByMonth = (items, predicate, valueOf = () => 1) =>
    monthRange.map((month) =>
      items
        .filter(
          (item) =>
            predicate(item) && String(item.created_at || '').slice(0, 7) <= month.key
        )
        .reduce((sum, item) => sum + Number(valueOf(item) || 0), 0)
    );

  const communityGrowthSeries = useMemo(
    () => [
      {
        name: 'Customers',
        color: '#38bdf8',
        values: cumulativeByMonth(users, (user) => user.role === 'customer'),
      },
      {
        name: 'Venue owners',
        color: '#a78bfa',
        values: cumulativeByMonth(users, (user) => user.role === 'venue_owner'),
      },
      {
        name: 'Approved venues',
        color: '#34d399',
        values: cumulativeByMonth(venues, (venue) => venue.status === 'approved'),
      },
      {
        name: 'Bookings',
        color: '#fbbf24',
        values: cumulativeByMonth(bookings, () => true),
      },
    ],
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [users, venues, bookings, monthRange]
  );

  const dailyMonthBuckets = useMemo(() => {
    const now = new Date();
    return Array.from({ length: 14 }).map((_, index) => {
      const date = new Date(now.getFullYear(), now.getMonth(), now.getDate() - (13 - index));
      const key = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
      return { key, label: date.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }) };
    });
  }, []);

  const dailyGrowthSeries = useMemo(() => {
    const cumulative = (items, predicate) =>
      dailyMonthBuckets.map((day) =>
        items.filter(
          (item) => predicate(item) && String(item.created_at || '').slice(0, 10) <= day.key
        ).length
      );
    return [
      { name: 'Customers', color: '#38bdf8', values: cumulative(users, (u) => u.role === 'customer') },
      { name: 'Venue owners', color: '#a78bfa', values: cumulative(users, (u) => u.role === 'venue_owner') },
      { name: 'Approved venues', color: '#34d399', values: cumulative(venues, (v) => v.status === 'approved') },
      { name: 'Bookings', color: '#fbbf24', values: cumulative(bookings, () => true) },
    ];
  }, [users, venues, bookings, dailyMonthBuckets]);

  const eventMonthRange = useMemo(() => {
    const keys = new Set();
    [...bookings, ...quotations].forEach((item) => {
      const key = String(item.event_date || '').slice(0, 7);
      if (/^\d{4}-\d{2}$/.test(key)) keys.add(key);
    });
    return [...keys].sort().map((key) => {
      const [year, month] = key.split('-').map(Number);
      const date = new Date(year, month - 1, 1);
      return { key, label: date.toLocaleDateString('en-US', { month: 'short', year: '2-digit' }) };
    });
  }, [bookings, quotations]);

  const revenueGrowthSeries = useMemo(
    () =>
      eventMonthRange.length
        ? [
            {
              name: 'Booked revenue',
              color: '#34d399',
              values: eventMonthRange.map((month) =>
                bookings
                  .filter(
                    (booking) =>
                      ['confirmed', 'completed'].includes(booking.status) &&
                      String(booking.event_date || '').slice(0, 7) <= month.key
                  )
                  .reduce((sum, booking) => sum + Number(booking.total_amount || 0), 0)
              ),
            },
            {
              name: 'Quoted pipeline',
              color: '#818cf8',
              values: eventMonthRange.map((month) =>
                quotations
                  .filter(
                    (quote) =>
                      ['quoted', 'pending', 'accepted'].includes(quote.status) &&
                      String(quote.event_date || '').slice(0, 7) <= month.key
                  )
                  .reduce((sum, quote) => sum + Number(quote.total_amount || 0), 0)
              ),
            },
          ]
        : [
            { name: 'Booked revenue', color: '#34d399', values: cumulativeByMonth(bookings, (b) => ['confirmed', 'completed'].includes(b.status), (b) => Number(b.total_amount || 0)) },
            { name: 'Quoted pipeline', color: '#818cf8', values: cumulativeByMonth(quotations, (q) => ['quoted', 'pending', 'accepted'].includes(q.status), (q) => Number(q.total_amount || 0)) },
          ],
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [bookings, quotations, eventMonthRange, monthRange]
  );

  const activeGrowthChart =
    trendMode === 'revenue'
      ? {
          labels: eventMonthRange.length ? eventMonthRange.map((m) => m.label) : monthRange.map((m) => m.label),
          series: revenueGrowthSeries,
          valueFormatter: formatCompactCurrency,
          caption: 'Cumulative booked value and quoted pipeline across actual event months.',
        }
      : growthWindow === '14days'
        ? {
            labels: dailyMonthBuckets.map((day) => day.label),
            series: dailyGrowthSeries,
            valueFormatter: (value) => String(Math.round(value)),
            caption: 'Cumulative signups, listings and bookings over the last 14 days.',
          }
        : {
            labels: monthRange.map((month) => month.label),
            series: communityGrowthSeries,
            valueFormatter: (value) => String(Math.round(value)),
            caption: 'Cumulative growth of real customer, venue-owner, venue and booking records.',
          };

  const venueStatusData = useMemo(() => {
    const counts = venues.reduce(
      (acc, venue) => {
        acc[venue.status] = (acc[venue.status] || 0) + 1;
        return acc;
      },
      { approved: 0, pending: 0, rejected: 0 }
    );
    return [
      { label: 'Approved', value: counts.approved, color: '#10b981' },
      { label: 'Pending', value: counts.pending, color: '#fbbf24' },
      { label: 'Rejected', value: counts.rejected, color: '#f87171' },
    ].filter((item) => item.value > 0);
  }, [venues]);

  const roleDistribution = useMemo(() => {
    const counts = users.reduce(
      (acc, user) => {
        acc[user.role] = (acc[user.role] || 0) + 1;
        return acc;
      },
      { customer: 0, venue_owner: 0, admin: 0 }
    );
    return [
      { label: 'Customers', value: counts.customer, color: '#38bdf8' },
      { label: 'Venue owners', value: counts.venue_owner, color: '#a78bfa' },
      { label: 'Admins', value: counts.admin, color: '#f472b6' },
    ].filter((item) => item.value > 0);
  }, [users]);

  const venueLeaderboard = useMemo(() => {
    const bookingStats = new Map();
    bookings.forEach((booking) => {
      if (!['confirmed', 'completed'].includes(booking.status)) return;
      const current = bookingStats.get(booking.venue_id) || { bookings: 0, revenue: 0 };
      current.bookings += 1;
      current.revenue += Number(booking.total_amount || 0);
      bookingStats.set(booking.venue_id, current);
    });

    const ratingStats = new Map();
    reviews.forEach((review) => {
      const current = ratingStats.get(review.venue_id) || { total: 0, count: 0 };
      current.total += Number(review.rating || 0);
      current.count += 1;
      ratingStats.set(review.venue_id, current);
    });

    const rows = venues.map((venue) => {
      const bookingStat = bookingStats.get(venue.id) || { bookings: 0, revenue: 0 };
      const ratingStat = ratingStats.get(venue.id) || { total: 0, count: 0 };
      return {
        ...venue,
        bookings: bookingStat.bookings,
        revenue: bookingStat.revenue,
        rating: ratingStat.count ? ratingStat.total / ratingStat.count : 0,
        reviewCount: ratingStat.count,
      };
    });

    const maxRevenue = Math.max(...rows.map((row) => row.revenue), 1);
    return rows
      .map((row) => ({ ...row, revenueShare: (row.revenue / maxRevenue) * 100 }))
      .sort((a, b) => b.revenue - a.revenue)
      .slice(0, 6);
  }, [venues, bookings, reviews]);

  const latestReview = useMemo(
    () =>
      [...reviews].sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)))[0] || null,
    [reviews]
  );

  const handleVenueDecision = async (venue, status) => {
    if (status === 'rejected' && !window.confirm(`Reject “${venue.name}”? The owner will see the rejected status.`)) {
      return;
    }

    setBusyVenueId(venue.id);
    try {
      await api.put(`/admin/venues/${venue.id}/status`, { status });
      setVenues((prev) =>
        prev.map((item) => (item.id === venue.id ? { ...item, status } : item))
      );
      setStats((prev) => ({
        ...prev,
        pending_venues: Math.max(0, Number(prev.pending_venues || 0) - (venue.status === 'pending' ? 1 : 0)),
      }));
      toast.success(`“${venue.name}” ${status === 'approved' ? 'approved and published' : 'rejected'}.`);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Could not update the venue status.');
    } finally {
      setBusyVenueId(null);
    }
  };

  const exportPlatformReport = () => {
    const header = [
      'Venue',
      'Owner',
      'City',
      'Status',
      'Active',
      'Base price (RWF)',
      'Bookings',
      'Revenue (RWF)',
      'Rating',
    ];
    const leaderMap = new Map(venueLeaderboard.map((venue) => [venue.id, venue]));
    const rows = venues.map((venue) => {
      const leader = leaderMap.get(venue.id);
      return [
        venue.name,
        venue.owner_name || '',
        venue.city,
        venue.status,
        venue.is_active ? 'yes' : 'no',
        Number(venue.base_price || 0),
        leader?.bookings || 0,
        leader?.revenue || 0,
        leader?.rating ? leader.rating.toFixed(1) : '0',
      ];
    });
    const csv = [header, ...rows]
      .map((row) => row.map((cell) => `"${String(cell).replaceAll('"', '""')}"`).join(','))
      .join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `venuehub-platform-report-${new Date().toISOString().slice(0, 10)}.csv`;
    link.click();
    URL.revokeObjectURL(url);
    toast.success('Platform governance report exported as CSV.');
  };

  return (
    <div className="admin-layout">
      <AdminSidebar
        activeTab="dashboard"
        mobileOpen={mobileSidebarOpen}
        toggleMobileSidebar={(value) =>
          setMobileSidebarOpen(typeof value === 'boolean' ? value : !mobileSidebarOpen)
        }
      />

      <main className="admin-main-content">
        <header className="admin-dashboard-header">
          <div className="admin-title-area">
            <button
              type="button"
              className="admin-mobile-toggle-btn"
              onClick={() => setMobileSidebarOpen((open) => !open)}
              aria-label="Toggle admin menu"
            >
              <MenuIcon size={18} />
            </button>
            <div>
              <span className="admin-page-eyebrow">
                <span className="admin-eyebrow-dot" /> SYSTEM CONTROL CENTER
              </span>
              <h1 className="admin-page-title">Marketplace overview</h1>
              <p className="admin-page-subtitle">
                Welcome back, {currentUser?.full_name || 'Admin'}. Monitor marketplace health, moderation queues and revenue.
              </p>
            </div>
          </div>

          <div className="admin-header-actions">
            <span className="admin-live-chip">
              <span className="admin-live-dot" />
              {lastUpdated
                ? `Synced ${lastUpdated.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`
                : 'Connecting'}
            </span>
            <button
              type="button"
              className="admin-icon-button"
              onClick={fetchDashboardData}
              disabled={loading}
              title="Refresh dashboard"
              aria-label="Refresh dashboard"
            >
              <RefreshIcon size={16} />
            </button>
            <button type="button" className="admin-primary-action" onClick={exportPlatformReport}>
              Export report
            </button>
          </div>
        </header>

        {errorMessage && (
          <div className="admin-alert" role="alert">
            <AlertTriangleIcon size={16} />
            <span>{errorMessage}</span>
            <button type="button" onClick={fetchDashboardData}>Retry</button>
          </div>
        )}

        {loading ? (
          <div className="admin-loading-container">
            <div className="admin-loading-spinner" />
            <h2>Syncing platform control center…</h2>
            <p>Loading users, venues, bookings, quotations and reviews.</p>
          </div>
        ) : (
          <>
            <section className="admin-kpi-grid" aria-label="Platform key performance indicators">
              <AdminKpiCard
                icon={<UsersIcon size={19} />}
                label="Total users"
                value={stats.total_users}
                sub={`${users.filter((user) => user.status === 'active').length} active accounts`}
                tone="blue"
                sparkValues={roleDistribution.map((item) => item.value)}
                sparkColor="#38bdf8"
                badge="Platform"
              />
              <AdminKpiCard
                icon={<BuildingIcon size={19} />}
                label="Total venues"
                value={stats.total_venues}
                sub={`${venues.filter((venue) => venue.is_active).length} active listings`}
                tone="violet"
                sparkValues={venueStatusData.map((item) => item.value)}
                sparkColor="#a78bfa"
                badge="Inventory"
              />
              <AdminKpiCard
                icon={<ShieldIcon size={19} />}
                label="Pending approvals"
                value={stats.pending_venues}
                sub={stats.pending_venues ? 'Action required in approval queue' : 'Queue is clear'}
                tone="amber"
                sparkValues={newVenueVolume}
                sparkColor="#fbbf24"
                badge={stats.pending_venues ? 'Action' : 'Clear'}
              />
              <AdminKpiCard
                icon={<TagIcon size={19} />}
                label="Gross booking value"
                value={formatCompactCurrency(grossBookingValue)}
                sub="Confirmed + completed bookings"
                tone="emerald"
                sparkValues={revenueTrend}
                sparkColor="#34d399"
                badge="GMV"
              />
              <AdminKpiCard
                icon={<CalendarIcon size={19} />}
                label="Total bookings"
                value={stats.total_bookings}
                sub={`${bookings.filter((booking) => booking.status === 'confirmed').length} confirmed`}
                tone="cyan"
                sparkValues={bookingVolume}
                sparkColor="#22d3ee"
                badge="Demand"
              />
              <AdminKpiCard
                icon={<StarIcon size={19} filled />}
                label="Avg. guest rating"
                value={reviews.length ? averageRating : '—'}
                sub={`${stats.total_reviews} verified reviews`}
                tone="pink"
                sparkValues={[1, 2, 3, 4, 5].map(
                  (rating) => reviews.filter((review) => Number(review.rating) === rating).length
                )}
                sparkColor="#f472b6"
                badge="Quality"
              />
            </section>

            <section className="admin-insight-grid">
              <article className="admin-panel admin-trend-panel">
                <div className="admin-panel-head">
                  <div>
                    <span className="admin-panel-kicker">Marketplace economics</span>
                    <h2>Revenue &amp; quotation pipeline</h2>
                  </div>
                  <span className="admin-panel-tag">Last 6 months</span>
                </div>
                <div className="admin-trend-summary">
                  <div>
                    <span>Booked value</span>
                    <strong>{formatCompactCurrency(grossBookingValue)}</strong>
                    <small>{bookings.length} total bookings</small>
                  </div>
                  <div>
                    <span>Quoted pipeline</span>
                    <strong>{formatCompactCurrency(pipelineTrend.reduce((sum, value) => sum + value, 0))}</strong>
                    <small>{quotations.filter((quote) => quote.status === 'quoted').length} quotes awaiting customers</small>
                  </div>
                  <div>
                    <span>Avg. booking</span>
                    <strong>
                      {formatCompactCurrency(
                        bookings.length ? grossBookingValue / Math.max(bookings.length, 1) : 0
                      )}
                    </strong>
                    <small>per confirmed/completed event</small>
                  </div>
                </div>
                <TrendChart
                  labels={monthRange.map((month) => month.label)}
                  series={[
                    { name: 'Booked revenue', color: '#34d399', values: revenueTrend },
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

              <article className="admin-panel admin-status-panel">
                <div className="admin-panel-head">
                  <div>
                    <span className="admin-panel-kicker">Inventory health</span>
                    <h2>Venue status</h2>
                  </div>
                  <span className="admin-panel-tag">{venues.length} total</span>
                </div>
                {venueStatusData.length > 0 ? (
                  <div className="admin-donut-layout">
                    <DonutChart
                      data={venueStatusData}
                      centerValue={venues.length}
                      centerLabel="Venues"
                      size={166}
                    />
                    <ul className="admin-donut-legend">
                      {venueStatusData.map((item) => (
                        <li key={item.label}>
                          <span className="admin-legend-dot" style={{ background: item.color }} />
                          <span>{item.label}</span>
                          <strong>{item.value}</strong>
                        </li>
                      ))}
                    </ul>
                  </div>
                ) : (
                  <div className="admin-empty-small">
                    <BuildingIcon size={28} />
                    <p>No venues registered yet.</p>
                  </div>
                )}
                <div className="admin-volume-block">
                  <div className="admin-volume-head">
                    <span>New listings by month</span>
                    <span>{newVenueVolume.reduce((a, b) => a + b, 0)} added</span>
                  </div>
                  <MiniBars
                    values={newVenueVolume}
                    labels={monthRange.map((month) => month.label)}
                    color="#a78bfa"
                    height={52}
                  />
                </div>
              </article>
            </section>

            <section className="admin-growth-section" aria-label="Interactive growth trends">
              <article className="admin-panel admin-growth-panel">
                <div className="admin-panel-head admin-panel-head-wrap">
                  <div>
                    <span className="admin-panel-kicker">Rise-up analytics</span>
                    <h2>Growth trajectory</h2>
                    <p className="admin-panel-sub">
                      {activeGrowthChart.caption} Hover for exact values or toggle a series in the legend.
                    </p>
                  </div>
                  <div className="admin-growth-controls">
                    <div className="admin-growth-toggle" role="group" aria-label="Trend dataset">
                      <button
                        type="button"
                        className={trendMode === 'growth' ? 'is-active' : ''}
                        onClick={() => setTrendMode('growth')}
                      >
                        Customers &amp; owners
                      </button>
                      <button
                        type="button"
                        className={trendMode === 'revenue' ? 'is-active' : ''}
                        onClick={() => setTrendMode('revenue')}
                      >
                        Revenue &amp; pipeline
                      </button>
                    </div>
                    {trendMode === 'growth' && (
                      <div className="admin-growth-toggle" role="group" aria-label="Growth window">
                        <button
                          type="button"
                          className={growthWindow === '6months' ? 'is-active' : ''}
                          onClick={() => setGrowthWindow('6months')}
                        >
                          6 months
                        </button>
                        <button
                          type="button"
                          className={growthWindow === '14days' ? 'is-active' : ''}
                          onClick={() => setGrowthWindow('14days')}
                        >
                          14 days
                        </button>
                      </div>
                    )}
                  </div>
                </div>

                <div className="admin-growth-stats">
                  <div>
                    <span>Customers</span>
                    <strong>{users.filter((user) => user.role === 'customer').length}</strong>
                  </div>
                  <div>
                    <span>Venue owners</span>
                    <strong>{users.filter((user) => user.role === 'venue_owner').length}</strong>
                  </div>
                  <div>
                    <span>Approved venues</span>
                    <strong>{venues.filter((venue) => venue.status === 'approved').length}</strong>
                  </div>
                  <div>
                    <span>Booked value</span>
                    <strong>{formatCompactCurrency(grossBookingValue)}</strong>
                  </div>
                </div>

                <InteractiveTrendChart
                  labels={activeGrowthChart.labels}
                  series={activeGrowthChart.series}
                  valueFormatter={activeGrowthChart.valueFormatter}
                  height={300}
                />
              </article>
            </section>

            <section className="admin-ops-grid">
              <article className="admin-panel admin-approval-panel">
                <div className="admin-panel-head admin-panel-head-wrap">
                  <div>
                    <span className="admin-panel-kicker">Moderation</span>
                    <h2>Approval queue</h2>
                    <p className="admin-panel-sub">
                      {pendingVenues.length
                        ? `${pendingVenues.length} listing${pendingVenues.length === 1 ? '' : 's'} waiting for a decision.`
                        : 'No pending listings — the marketplace is fully reviewed.'}
                    </p>
                  </div>
                  <div className="admin-approval-tools">
                    <div className="admin-search">
                      <SearchIcon size={14} />
                      <input
                        type="search"
                        value={approvalSearch}
                        onChange={(event) => setApprovalSearch(event.target.value)}
                        placeholder="Search queue…"
                        aria-label="Search pending venues"
                      />
                    </div>
                    <Link to="/admin/venues" className="admin-panel-link">
                      Venue control <ArrowRightIcon size={13} />
                    </Link>
                  </div>
                </div>

                {filteredPendingVenues.length === 0 ? (
                  <div className="admin-approval-empty">
                    <span className="admin-empty-emoji">
                      <CheckIcon size={18} />
                    </span>
                    <div>
                      <h3>{pendingVenues.length ? 'No matching listings' : 'Inbox zero'}</h3>
                      <p>
                        {pendingVenues.length
                          ? 'Try a different search term.'
                          : 'Every venue has been reviewed. New submissions will appear here.'}
                      </p>
                    </div>
                  </div>
                ) : (
                  <ul className="admin-approval-list">
                    {filteredPendingVenues.slice(0, 5).map((venue) => (
                      <li key={venue.id} className="admin-approval-item">
                        <span className="admin-approval-icon">
                          <BuildingIcon size={17} />
                        </span>
                        <div className="admin-approval-copy">
                          <strong>{venue.name}</strong>
                          <span>
                            {venue.owner_name || 'Owner'} · {venue.city}, {venue.state} ·{' '}
                            {venue.capacity_min}–{venue.capacity_max} guests
                          </span>
                          <div className="admin-approval-meta">
                            <span>{formatCompactCurrency(venue.base_price)} base</span>
                            <span>Submitted {formatWhen(venue.created_at)}</span>
                          </div>
                        </div>
                        <div className="admin-approval-actions">
                          <button
                            type="button"
                            className="admin-approve-btn"
                            onClick={() => handleVenueDecision(venue, 'approved')}
                            disabled={busyVenueId === venue.id}
                          >
                            <CheckIcon size={14} /> Approve
                          </button>
                          <button
                            type="button"
                            className="admin-reject-btn"
                            onClick={() => handleVenueDecision(venue, 'rejected')}
                            disabled={busyVenueId === venue.id}
                          >
                            <XIcon size={14} /> Reject
                          </button>
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </article>

              <article className="admin-panel admin-activity-panel">
                <div className="admin-panel-head">
                  <div>
                    <span className="admin-panel-kicker">Activity feed</span>
                    <h2>Recent activity</h2>
                  </div>
                  <span className="admin-panel-tag">
                    {lastUpdated
                      ? `Synced ${lastUpdated.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`
                      : 'Not synced'}
                  </span>
                </div>
                {recentActivities.length === 0 ? (
                  <div className="admin-empty-small">
                    <CalendarIcon size={28} />
                    <p>No platform activity has been recorded yet.</p>
                  </div>
                ) : (
                  <ul className="admin-activity-feed">
                    {recentActivities.map((activity) => (
                      <li key={activity.id}>
                        <Link to={activity.link} className="admin-activity-row">
                          <span className="admin-activity-icon">{activity.icon}</span>
                          <span className="admin-activity-copy">
                            <strong>{activity.title}</strong>
                            <small>{activity.meta}</small>
                          </span>
                          <span className="admin-activity-side">
                            <AdminStatusPill status={activity.status} />
                            <small>{formatWhen(activity.date)}</small>
                          </span>
                        </Link>
                      </li>
                    ))}
                  </ul>
                )}
              </article>
            </section>

            <section className="admin-secondary-grid">
              <article className="admin-panel admin-leaderboard-panel">
                <div className="admin-panel-head">
                  <div>
                    <span className="admin-panel-kicker">Top performers</span>
                    <h2>Venue leaderboard</h2>
                    <p className="admin-panel-sub">Ranked by confirmed and completed booking value.</p>
                  </div>
                  <Link to="/admin/venues" className="admin-panel-link">
                    All venues <ArrowRightIcon size={13} />
                  </Link>
                </div>
                {venueLeaderboard.length === 0 ? (
                  <div className="admin-empty-small">
                    <BuildingIcon size={28} />
                    <p>No venue performance data yet.</p>
                  </div>
                ) : (
                  <div className="admin-table-scroll">
                    <table className="admin-leader-table">
                      <thead>
                        <tr>
                          <th>#</th>
                          <th>Venue</th>
                          <th>Status</th>
                          <th>Bookings</th>
                          <th>Revenue</th>
                          <th>Rating</th>
                          <th>Share</th>
                        </tr>
                      </thead>
                      <tbody>
                        {venueLeaderboard.map((venue, index) => (
                          <tr key={venue.id}>
                            <td>
                              <span className={`admin-rank ${index < 3 ? 'is-top' : ''}`}>{index + 1}</span>
                            </td>
                            <td>
                              <div className="admin-leader-venue">
                                <strong>{venue.name}</strong>
                                <span>{venue.city}</span>
                              </div>
                            </td>
                            <td><AdminStatusPill status={venue.status} /></td>
                            <td><span className="admin-strong-number">{venue.bookings}</span></td>
                            <td><span className="admin-money">{formatCompactCurrency(venue.revenue)}</span></td>
                            <td>
                              <span className="admin-rating">
                                <StarIcon size={12} filled />
                                {venue.rating ? venue.rating.toFixed(1) : '—'}
                                <small>({venue.reviewCount})</small>
                              </span>
                            </td>
                            <td>
                              <div className="admin-share">
                                <ProgressBar
                                  value={venue.revenueShare}
                                  max={100}
                                  color="linear-gradient(90deg, #8b5cf6, #22d3ee)"
                                />
                                <span>{Math.round(venue.revenueShare)}%</span>
                              </div>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </article>

              <div className="admin-side-column">
                <article className="admin-panel admin-role-panel">
                  <div className="admin-panel-head">
                    <div>
                      <span className="admin-panel-kicker">Community</span>
                      <h2>User distribution</h2>
                    </div>
                    <span className="admin-panel-tag">{users.length} accounts</span>
                  </div>
                  {roleDistribution.length > 0 ? (
                    <div className="admin-donut-layout admin-donut-compact">
                      <DonutChart
                        data={roleDistribution}
                        centerValue={users.length}
                        centerLabel="Users"
                        size={140}
                      />
                      <ul className="admin-donut-legend">
                        {roleDistribution.map((item) => (
                          <li key={item.label}>
                            <span className="admin-legend-dot" style={{ background: item.color }} />
                            <span>{item.label}</span>
                            <strong>{item.value}</strong>
                          </li>
                        ))}
                      </ul>
                    </div>
                  ) : (
                    <div className="admin-empty-small">
                      <UsersIcon size={28} />
                      <p>No user accounts yet.</p>
                    </div>
                  )}
                  <div className="admin-health-list">
                    <div>
                      <span className="admin-health-dot is-ok" />
                      <span>API &amp; database</span>
                      <strong>Connected</strong>
                    </div>
                    <div>
                      <span className="admin-health-dot is-ok" />
                      <span>Auth guardrails</span>
                      <strong>JWT active</strong>
                    </div>
                    <div>
                      <span className={`admin-health-dot ${pendingVenues.length ? 'is-warn' : 'is-ok'}`} />
                      <span>Moderation queue</span>
                      <strong>{pendingVenues.length ? `${pendingVenues.length} pending` : 'Clear'}</strong>
                    </div>
                  </div>
                </article>

                <article className="admin-panel admin-quality-panel">
                  <div className="admin-panel-head">
                    <div>
                      <span className="admin-panel-kicker">Quality signal</span>
                      <h2>Guest sentiment</h2>
                    </div>
                    <StarIcon size={18} filled />
                  </div>
                  <div className="admin-quality-score">
                    <strong>{reviews.length ? averageRating : '—'}</strong>
                    <div>
                      <span className="admin-quality-stars">
                        {Array.from({ length: 5 }).map((_, index) => (
                          <StarIcon
                            key={index}
                            size={14}
                            filled={index < Math.round(Number(averageRating) || 0)}
                          />
                        ))}
                      </span>
                      <span>{stats.total_reviews} verified reviews</span>
                    </div>
                  </div>
                  {latestReview ? (
                    <blockquote className="admin-quality-quote">
                      “{latestReview.comment}”
                      <footer>
                        {latestReview.customer_name || 'Guest'} · {latestReview.venue_name}
                      </footer>
                    </blockquote>
                  ) : (
                    <p className="admin-empty-small">No reviews posted yet.</p>
                  )}
                </article>
              </div>
            </section>

            <footer className="admin-dashboard-footer">
              <span>WeBook administration · Governance data refreshes on demand.</span>
              <button type="button" onClick={fetchDashboardData}>
                <RefreshIcon size={13} /> Refresh platform data
              </button>
            </footer>
          </>
        )}
      </main>
    </div>
  );
};

export default AdminDashboard;
