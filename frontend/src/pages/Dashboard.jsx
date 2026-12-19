import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import api from '../services/api';
import { getUser, isLoggedIn } from '../utils/auth';
import { formatCompactRwf, formatEventDate, formatRwf } from '../utils/format';
import { FALLBACK_IMAGE, resolveImageUrl } from '../utils/media';
import CustomerShell from '../components/CustomerShell';
import {
  AlertTriangleIcon,
  ArrowRightIcon,
  BellIcon,
  BuildingIcon,
  CalendarCheckIcon,
  CalendarIcon,
  CheckCircleIcon,
  CheckIcon,
  ChevronRightIcon,
  ClockIcon,
  CompassIcon,
  FileTextIcon,
  HeartIcon,
  InboxIcon,
  MapPinIcon,
  ReceiptIcon,
  StarIcon,
  UsersIcon,
  WalletIcon,
  XIcon,
} from '../components/Icons';
import { DonutChart, ProgressBar, Sparkline, TrendChart } from '../components/DashboardCharts';
import './DashboardConsole.css';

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

const parseDate = (value) => {
  if (!value) return null;
  const date = new Date(String(value).replace(' ', 'T'));
  return Number.isNaN(date.getTime()) ? null : date;
};

const formatRelativeTime = (value) => {
  const date = parseDate(value);
  if (!date) return '';
  const diffMinutes = Math.round((Date.now() - date.getTime()) / 60000);
  if (diffMinutes < 1) return 'Just now';
  if (diffMinutes < 60) return `${diffMinutes}m ago`;
  const diffHours = Math.round(diffMinutes / 60);
  if (diffHours < 24) return `${diffHours}h ago`;
  const diffDays = Math.round(diffHours / 24);
  if (diffDays < 7) return `${diffDays}d ago`;
  return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
};

const STATUS_META = {
  confirmed: { label: 'Confirmed', tone: 'success', Icon: CheckCircleIcon },
  completed: { label: 'Completed', tone: 'info', Icon: CheckIcon },
  pending: { label: 'Pending', tone: 'warning', Icon: ClockIcon },
  quoted: { label: 'Quote received', tone: 'info', Icon: FileTextIcon },
  accepted: { label: 'Accepted', tone: 'success', Icon: CheckCircleIcon },
  cancelled: { label: 'Cancelled', tone: 'danger', Icon: XIcon },
  rejected: { label: 'Declined', tone: 'danger', Icon: XIcon },
  expired: { label: 'Expired', tone: 'neutral', Icon: ClockIcon },
};

const StatusPill = ({ status }) => {
  const meta = STATUS_META[status] || { label: status || 'Unknown', tone: 'neutral', Icon: ClockIcon };
  return (
    <span className={`customer-status-pill is-${meta.tone}`}>
      <meta.Icon size={12} />
      {meta.label}
    </span>
  );
};

const CustomerKpiCard = ({ icon, label, value, sub, tone, sparkValues, sparkColor, loading }) => (
  <article className={`customer-kpi-card tone-${tone}`}>
    <div className="customer-kpi-top">
      <span className="customer-kpi-icon">{icon}</span>
      <span className="customer-kpi-accent" aria-hidden="true" />
    </div>
    <div className="customer-kpi-body">
      <span className="customer-kpi-label">{label}</span>
      {loading ? (
        <span className="customer-kpi-skeleton" aria-label="Loading value" />
      ) : (
        <strong className="customer-kpi-value">{value}</strong>
      )}
      <span className="customer-kpi-sub">{sub}</span>
    </div>
    {Array.isArray(sparkValues) && sparkValues.length > 1 && (
      <div className="customer-kpi-spark" aria-hidden="true">
        <Sparkline values={sparkValues} color={sparkColor} height={34} />
      </div>
    )}
  </article>
);

const Dashboard = () => {
  const navigate = useNavigate();
  const currentUser = getUser();

  const [bookings, setBookings] = useState([]);
  const [quotations, setQuotations] = useState([]);
  const [wishlist, setWishlist] = useState([]);
  const [notifications, setNotifications] = useState([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState('');
  const [lastUpdated, setLastUpdated] = useState(null);

  useEffect(() => {
    if (!isLoggedIn()) {
      navigate('/login', { replace: true });
      return;
    }
    if (currentUser?.role !== 'customer') {
      navigate('/', { replace: true });
    }
  }, [navigate, currentUser]);

  const fetchDashboardData = async () => {
    setLoading(true);
    setErrorMessage('');

    const results = await Promise.allSettled([
      api.get('/bookings/my'),
      api.get('/quotations/my'),
      api.get('/wishlist/my'),
      api.get('/notifications/unread-count'),
      api.get('/notifications'),
    ]);

    const read = (index, fallback) => {
      const result = results[index];
      if (result.status === 'fulfilled' && result.value.data?.status === 'success') {
        return result.value.data.data ?? fallback;
      }
      return fallback;
    };

    const nextBookings = read(0, []);
    const nextQuotations = read(1, []);
    const nextWishlist = read(2, []);
    const nextUnread = read(3, null);
    const nextNotifications = read(4, []);

    setBookings(Array.isArray(nextBookings) ? nextBookings : []);
    setQuotations(Array.isArray(nextQuotations) ? nextQuotations : []);
    setWishlist(Array.isArray(nextWishlist) ? nextWishlist : []);
    setNotifications(Array.isArray(nextNotifications) ? nextNotifications : []);
    setUnreadCount(Number(nextUnread?.unread_count) || 0);

    const failedCount = results.filter((result) => result.status === 'rejected').length;
    if (failedCount > 0) {
      setErrorMessage(
        `Some planner feeds could not be refreshed (${failedCount} of ${results.length}). Showing the latest available data.`
      );
    }

    setLastUpdated(new Date());
    setLoading(false);
  };

  useEffect(() => {
    if (isLoggedIn() && currentUser?.role === 'customer') {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      fetchDashboardData();
      window.scrollTo(0, 0);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const todayStr = new Date().toISOString().split('T')[0];

  const upcomingBookings = useMemo(
    () =>
      bookings
        .filter((booking) => booking.event_date >= todayStr && booking.status !== 'cancelled')
        .sort((a, b) => a.event_date.localeCompare(b.event_date)),
    [bookings, todayStr]
  );

  const completedBookings = useMemo(
    () => bookings.filter((booking) => booking.status === 'completed'),
    [bookings]
  );

  const confirmedBookings = useMemo(
    () => bookings.filter((booking) => ['confirmed', 'completed'].includes(booking.status)),
    [bookings]
  );

  const activeQuotations = useMemo(
    () => quotations.filter((quote) => ['pending', 'quoted'].includes(quote.status)),
    [quotations]
  );

  const pendingQuotes = useMemo(
    () => quotations.filter((quote) => quote.status === 'pending'),
    [quotations]
  );

  const quotedQuotes = useMemo(
    () => quotations.filter((quote) => quote.status === 'quoted'),
    [quotations]
  );

  const committedSpend = useMemo(
    () =>
      confirmedBookings.reduce((sum, booking) => sum + Number(booking.total_amount || 0), 0),
    [confirmedBookings]
  );

  const pipelineValue = useMemo(
    () => quotedQuotes.reduce((sum, quote) => sum + Number(quote.total_amount || 0), 0),
    [quotedQuotes]
  );

  const nextEvent = upcomingBookings[0] || null;

  const daysUntilNextEvent = useMemo(() => {
    if (!nextEvent) return null;
    const eventDate = new Date(`${nextEvent.event_date}T00:00:00`);
    const today = new Date(`${todayStr}T00:00:00`);
    return Math.max(0, Math.round((eventDate - today) / 86400000));
  }, [nextEvent, todayStr]);

  const nextEventLabel = useMemo(() => {
    if (daysUntilNextEvent === null) return '';
    if (daysUntilNextEvent === 0) return 'Today';
    if (daysUntilNextEvent === 1) return 'Tomorrow';
    return `${daysUntilNextEvent} days`;
  }, [daysUntilNextEvent]);

  const monthRange = useMemo(() => buildMonthRange(6), []);

  const bookingVolume = useMemo(
    () =>
      monthRange.map(
        (month) =>
          bookings.filter((booking) => String(booking.event_date || '').startsWith(month.key)).length
      ),
    [bookings, monthRange]
  );

  const quotationVolume = useMemo(
    () =>
      monthRange.map(
        (month) =>
          quotations.filter((quote) => String(quote.created_at || '').startsWith(month.key)).length
      ),
    [quotations, monthRange]
  );

  const spendSeries = useMemo(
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

  const pipelineSeries = useMemo(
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

  const hasChartData = [...spendSeries, ...pipelineSeries].some((value) => Number(value) > 0);

  const quotationMix = useMemo(() => {
    const counts = quotations.reduce((acc, quote) => {
      acc[quote.status] = (acc[quote.status] || 0) + 1;
      return acc;
    }, {});
    const palette = {
      pending: { label: 'Pending', color: '#fbbf24' },
      quoted: { label: 'Quoted', color: '#818cf8' },
      accepted: { label: 'Accepted', color: '#34d399' },
      rejected: { label: 'Declined', color: '#f87171' },
      cancelled: { label: 'Cancelled', color: '#64748b' },
      expired: { label: 'Expired', color: '#94a3b8' },
    };
    return Object.entries(counts)
      .filter(([, value]) => value > 0)
      .map(([status, value]) => ({
        label: palette[status]?.label || status,
        color: palette[status]?.color || '#94a3b8',
        value,
      }));
  }, [quotations]);

  const recentUpdates = useMemo(
    () =>
      [...notifications]
        .sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)))
        .slice(0, 5),
    [notifications]
  );

  const savedVenues = useMemo(() => wishlist.slice(0, 3), [wishlist]);

  const checklist = useMemo(
    () => [
      {
        id: 'shortlist',
        title: 'Shortlist venues',
        detail: 'Save the spaces you want to revisit.',
        done: wishlist.length > 0 || bookings.length > 0,
        to: '/venues',
      },
      {
        id: 'quote',
        title: 'Request itemised quotes',
        detail: 'Ask owners for a full cost breakdown.',
        done: quotations.length > 0,
        to: '/venues',
      },
      {
        id: 'confirm',
        title: 'Confirm your event date',
        detail: 'Accept a quote and lock the calendar.',
        done: confirmedBookings.length > 0,
        to: '/dashboard/quotations',
      },
    ],
    [wishlist.length, bookings.length, quotations.length, confirmedBookings.length]
  );

  const completedSteps = checklist.filter((step) => step.done).length;
  const nextStep = checklist.find((step) => !step.done);

  const greeting = useMemo(() => {
    const hour = new Date().getHours();
    if (hour < 12) return 'Good morning';
    if (hour < 18) return 'Good afternoon';
    return 'Good evening';
  }, []);

  const firstName = (currentUser?.full_name || 'there').split(' ')[0];

  const updateIcon = (notification) => {
    const text = `${notification.title || ''} ${notification.message || ''}`.toLowerCase();
    if (text.includes('booking') || text.includes('reservation')) return CalendarIcon;
    if (text.includes('quotation') || text.includes('quote')) return ReceiptIcon;
    if (text.includes('review') || text.includes('rating')) return StarIcon;
    return BellIcon;
  };

  const notificationTarget = (notification) => {
    const text = `${notification.title || ''} ${notification.message || ''}`.toLowerCase();
    if (text.includes('quotation') || text.includes('quote')) return '/dashboard/quotations';
    if (text.includes('booking') || text.includes('reservation')) return '/dashboard/bookings';
    return '/dashboard/notifications';
  };

  if (!currentUser) return null;

  return (
    <CustomerShell
      active="overview"
      pageLabel="Overview"
      statusLabel={
        lastUpdated
          ? `Synced ${lastUpdated.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`
          : 'Connecting'
      }
      unreadCount={unreadCount}
      counts={{
        bookings: bookings.length,
        quotations: quotations.length,
        wishlist: wishlist.length,
        notifications: unreadCount,
      }}
      onRefresh={fetchDashboardData}
      refreshing={loading}
      actions={
        <Link to="/venues" className="customer-primary-btn">
          <CompassIcon size={15} />
          Find venues
        </Link>
      }
    >
      {errorMessage && (
        <div className="customer-alert" role="alert">
          <AlertTriangleIcon size={16} />
          <span>{errorMessage}</span>
          <button type="button" onClick={fetchDashboardData}>
            Retry
          </button>
        </div>
      )}

      <section className="customer-hero">
        <div className="customer-hero-copy">
          <span className="customer-eyebrow">
            <span className="customer-eyebrow-line" /> PLANNER WORKSPACE
          </span>
          <h1>
            {greeting}, <span className="customer-gradient-text">{firstName}</span>
          </h1>
          <p>
            {nextEvent ? (
              <>
                Your next confirmed event is at <strong>{nextEvent.venue_name}</strong>
                {daysUntilNextEvent === 0 ? ' today' : ` in ${daysUntilNextEvent} days`}.
              </>
            ) : (
              'No event is confirmed yet. Shortlist venues and request quotes to get started.'
            )}{' '}
            {pendingQuotes.length > 0
              ? `${pendingQuotes.length} quote request${pendingQuotes.length === 1 ? '' : 's'} awaiting a venue response.`
              : quotedQuotes.length > 0
                ? `${quotedQuotes.length} quote${quotedQuotes.length === 1 ? '' : 's'} ready for your review.`
                : 'No open quote requests.'}
          </p>
          <div className="customer-hero-actions">
            <Link to="/venues" className="customer-primary-btn">
              <CompassIcon size={15} />
              Explore venues
            </Link>
            <Link to="/compare" className="customer-ghost-btn">
              <BuildingIcon size={15} />
              Compare shortlist
            </Link>
          </div>
        </div>

        <div className="customer-hero-panel">
          <div className="customer-hero-panel-head">
            <span>Next event</span>
            {nextEvent ? <StatusPill status={nextEvent.status} /> : <span className="customer-hero-tag">Not booked</span>}
          </div>

          {nextEvent ? (
            <>
              <div className="customer-next-event">
                <div className="customer-date-tile">
                  <strong>{new Date(`${nextEvent.event_date}T12:00:00`).getDate()}</strong>
                  <span>
                    {new Date(`${nextEvent.event_date}T12:00:00`).toLocaleString('en-US', {
                      month: 'short',
                    })}
                  </span>
                  <small>{new Date(`${nextEvent.event_date}T12:00:00`).getFullYear()}</small>
                </div>
                <div className="customer-next-event-copy">
                  <h2>{nextEvent.venue_name}</h2>
                  <p>
                    <MapPinIcon size={13} /> {nextEvent.venue_city}
                  </p>
                  <p>
                    <UsersIcon size={13} /> {nextEvent.guest_count} guests
                  </p>
                </div>
              </div>
              <div className="customer-countdown">
                <ClockIcon size={15} />
                <span>
                  <strong>{nextEventLabel}</strong> until the event
                </span>
              </div>
              <Link to="/dashboard/bookings" className="customer-hero-link">
                View booking details <ArrowRightIcon size={14} />
              </Link>
            </>
          ) : (
            <div className="customer-hero-empty">
              <CalendarCheckIcon size={30} />
              <h2>No date locked in</h2>
              <p>Save venues you like, then request a quote for your preferred date.</p>
              <Link to="/venues" className="customer-primary-btn">
                Start shortlisting <ArrowRightIcon size={14} />
              </Link>
            </div>
          )}
        </div>
      </section>

      <section className="customer-kpi-grid" aria-label="Planner summary">
        <CustomerKpiCard
          icon={<CalendarCheckIcon size={19} />}
          label="Upcoming events"
          value={upcomingBookings.length}
          sub={nextEvent ? `Next on ${formatEventDate(nextEvent.event_date)}` : 'No confirmed dates yet'}
          tone="cyan"
          sparkValues={bookingVolume}
          sparkColor="#22d3ee"
          loading={loading}
        />
        <CustomerKpiCard
          icon={<ReceiptIcon size={19} />}
          label="Active quotations"
          value={activeQuotations.length}
          sub={
            pendingQuotes.length
              ? `${pendingQuotes.length} awaiting owner reply`
              : quotedQuotes.length
                ? `${quotedQuotes.length} ready to review`
                : 'No open requests'
          }
          tone="amber"
          sparkValues={quotationVolume}
          sparkColor="#fbbf24"
          loading={loading}
        />
        <CustomerKpiCard
          icon={<WalletIcon size={19} />}
          label="Committed spend"
          value={formatCompactRwf(committedSpend)}
          sub={`${confirmedBookings.length} confirmed booking${confirmedBookings.length === 1 ? '' : 's'}`}
          tone="emerald"
          sparkValues={spendSeries}
          sparkColor="#34d399"
          loading={loading}
        />
        <CustomerKpiCard
          icon={<HeartIcon size={19} />}
          label="Saved venues"
          value={wishlist.length}
          sub={wishlist[0]?.venue_name ? `Latest: ${wishlist[0].venue_name}` : 'Start your shortlist'}
          tone="violet"
          loading={loading}
        />
      </section>

      <section className="customer-main-grid">
        <div className="customer-column">
          <article className="customer-panel">
            <div className="customer-panel-head">
              <div>
                <span className="customer-panel-kicker">Calendar</span>
                <h2>Upcoming bookings</h2>
                <p className="customer-panel-sub">Confirmed dates and the details you need on the day.</p>
              </div>
              <Link to="/dashboard/bookings" className="customer-panel-link">
                View all <ArrowRightIcon size={13} />
              </Link>
            </div>

            {loading ? (
              <div className="customer-skeleton-list">
                {[0, 1, 2].map((item) => (
                  <div key={item} className="customer-skeleton-row">
                    <span className="skeleton customer-skeleton-thumb" />
                    <span className="skeleton customer-skeleton-line" />
                  </div>
                ))}
              </div>
            ) : upcomingBookings.length === 0 ? (
              <div className="customer-empty">
                <span className="customer-empty-icon">
                  <CalendarIcon size={24} />
                </span>
                <div>
                  <h3>No upcoming bookings</h3>
                  <p>Once you accept a quotation, the confirmed date and venue will appear here.</p>
                </div>
                <Link to="/venues" className="customer-ghost-btn">
                  Browse venues
                </Link>
              </div>
            ) : (
              <ul className="customer-booking-list">
                {upcomingBookings.slice(0, 4).map((booking) => (
                  <li key={booking.id} className="customer-booking-row">
                    <img
                      className="customer-booking-thumb"
                      src={resolveImageUrl(booking.primary_image_url)}
                      alt=""
                      loading="lazy"
                      onError={(event) => {
                        event.currentTarget.src = FALLBACK_IMAGE;
                      }}
                    />
                    <div className="customer-booking-main">
                      <strong>{booking.venue_name}</strong>
                      <span>
                        <MapPinIcon size={12} /> {booking.venue_city} · Booking #{booking.id}
                      </span>
                    </div>
                    <div className="customer-booking-meta">
                      <span className="customer-booking-label">Event date</span>
                      <span>{formatEventDate(booking.event_date)}</span>
                    </div>
                    <div className="customer-booking-meta">
                      <span className="customer-booking-label">Guests</span>
                      <span>{booking.guest_count}</span>
                    </div>
                    <div className="customer-booking-meta is-amount">
                      <span className="customer-booking-label">Total</span>
                      <span>{formatRwf(booking.total_amount)}</span>
                    </div>
                    <div className="customer-booking-side">
                      <StatusPill status={booking.status} />
                      <Link to="/dashboard/bookings" aria-label={`Open booking ${booking.id}`}>
                        <ChevronRightIcon size={16} />
                      </Link>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </article>

          <article className="customer-panel">
            <div className="customer-panel-head">
              <div>
                <span className="customer-panel-kicker">Budget</span>
                <h2>Spend &amp; quote pipeline</h2>
                <p className="customer-panel-sub">Committed booking value compared with open quote requests.</p>
              </div>
              <span className="customer-panel-tag">Last 6 months</span>
            </div>

            <div className="customer-chart-summary">
              <div>
                <span>Committed</span>
                <strong>{formatCompactRwf(committedSpend)}</strong>
                <small>{confirmedBookings.length} confirmed items</small>
              </div>
              <div>
                <span>Open pipeline</span>
                <strong>{formatCompactRwf(pipelineValue)}</strong>
                <small>{quotedQuotes.length} quoted requests</small>
              </div>
              <div>
                <span>Average booking</span>
                <strong>
                  {formatCompactRwf(
                    confirmedBookings.length ? committedSpend / confirmedBookings.length : 0
                  )}
                </strong>
                <small>per confirmed event</small>
              </div>
            </div>

            {hasChartData ? (
              <TrendChart
                labels={monthRange.map((month) => month.label)}
                series={[
                  { name: 'Committed spend', color: '#34d399', values: spendSeries },
                  {
                    name: 'Open pipeline',
                    color: '#818cf8',
                    values: pipelineSeries,
                    fill: false,
                    dashed: true,
                  },
                ]}
                valueFormatter={(value) => formatCompactRwf(value)}
                height={270}
              />
            ) : (
              <div className="customer-empty customer-empty-chart">
                <span className="customer-empty-icon">
                  <WalletIcon size={24} />
                </span>
                <div>
                  <h3>No spend history yet</h3>
                  <p>Your confirmed bookings and quoted requests will build this view.</p>
                </div>
                <Link to="/venues" className="customer-ghost-btn">
                  Explore venues
                </Link>
              </div>
            )}
          </article>

          <article className="customer-panel">
            <div className="customer-panel-head">
              <div>
                <span className="customer-panel-kicker">Shortlist</span>
                <h2>Saved venues</h2>
                <p className="customer-panel-sub">Keep your favourite spaces close while you compare.</p>
              </div>
              <Link to="/dashboard/wishlist" className="customer-panel-link">
                View all <ArrowRightIcon size={13} />
              </Link>
            </div>

            {savedVenues.length === 0 ? (
              <div className="customer-empty">
                <span className="customer-empty-icon">
                  <HeartIcon size={24} />
                </span>
                <div>
                  <h3>Your shortlist is empty</h3>
                  <p>Save venues while browsing to compare prices, capacity and facilities.</p>
                </div>
                <Link to="/venues" className="customer-ghost-btn">
                  Find venues
                </Link>
              </div>
            ) : (
              <div className="customer-saved-grid">
                {savedVenues.map((venue) => (
                  <Link key={venue.id} to={`/venues/${venue.venue_id}`} className="customer-saved-card">
                    <div className="customer-saved-media">
                      <img
                        src={resolveImageUrl(venue.primary_image_url)}
                        alt=""
                        loading="lazy"
                        onError={(event) => {
                          event.currentTarget.src = FALLBACK_IMAGE;
                        }}
                      />
                      {Number(venue.average_rating) > 0 && (
                        <span className="customer-saved-rating">
                          <StarIcon size={11} filled /> {Number(venue.average_rating).toFixed(1)}
                        </span>
                      )}
                    </div>
                    <div className="customer-saved-body">
                      <strong>{venue.venue_name}</strong>
                      <span>
                        <MapPinIcon size={12} /> {venue.venue_city}
                      </span>
                      <small>
                        {formatCompactRwf(venue.base_price)} · {venue.capacity_min}–{venue.capacity_max} guests
                      </small>
                    </div>
                  </Link>
                ))}
              </div>
            )}
          </article>
        </div>

        <aside className="customer-side-column">
          <article className="customer-panel customer-checklist-panel">
            <div className="customer-panel-head">
              <div>
                <span className="customer-panel-kicker">Plan</span>
                <h2>Planning checklist</h2>
              </div>
              <span className="customer-panel-tag">
                {completedSteps}/{checklist.length} done
              </span>
            </div>
            <ProgressBar
              value={completedSteps}
              max={checklist.length}
              color="linear-gradient(90deg, #6366f1, #22d3ee)"
            />
            <ul className="customer-checklist">
              {checklist.map((step) => (
                <li key={step.id} className={step.done ? 'is-done' : ''}>
                  <span className="customer-checklist-mark">
                    {step.done ? <CheckIcon size={13} /> : <span />}
                  </span>
                  <div>
                    <strong>{step.title}</strong>
                    <span>{step.detail}</span>
                  </div>
                </li>
              ))}
            </ul>
            {nextStep && (
              <Link to={nextStep.to} className="customer-checklist-cta">
                Next: {nextStep.title} <ArrowRightIcon size={14} />
              </Link>
            )}
          </article>

          <article className="customer-panel">
            <div className="customer-panel-head">
              <div>
                <span className="customer-panel-kicker">Requests</span>
                <h2>Quotation status</h2>
              </div>
              <span className="customer-panel-tag">{quotations.length} total</span>
            </div>

            {quotationMix.length > 0 ? (
              <>
                <div className="customer-quote-mix">
                  <DonutChart
                    data={quotationMix}
                    centerValue={quotations.length}
                    centerLabel="Quotes"
                    size={148}
                  />
                  <ul className="customer-legend">
                    {quotationMix.map((item) => (
                      <li key={item.label}>
                        <span className="customer-legend-dot" style={{ background: item.color }} />
                        <span>{item.label}</span>
                        <strong>{item.value}</strong>
                      </li>
                    ))}
                  </ul>
                </div>
                <div className="customer-quote-list">
                  {activeQuotations.slice(0, 3).map((quote) => (
                    <Link key={quote.id} to="/dashboard/quotations" className="customer-quote-row">
                      <span className="customer-quote-icon">
                        <ReceiptIcon size={15} />
                      </span>
                      <span className="customer-quote-copy">
                        <strong>{quote.venue_name || `Venue #${quote.venue_id}`}</strong>
                        <small>
                          {quote.event_type_name || 'Event'} · {formatEventDate(quote.event_date)}
                        </small>
                      </span>
                      <StatusPill status={quote.status} />
                    </Link>
                  ))}
                </div>
              </>
            ) : (
              <div className="customer-empty customer-empty-small">
                <span className="customer-empty-icon">
                  <ReceiptIcon size={22} />
                </span>
                <div>
                  <h3>No quote requests</h3>
                  <p>Request a tailored quote from any venue to start the conversation.</p>
                </div>
              </div>
            )}
          </article>

          <article className="customer-panel">
            <div className="customer-panel-head">
              <div>
                <span className="customer-panel-kicker">Updates</span>
                <h2>Recent activity</h2>
              </div>
              <Link to="/dashboard/notifications" className="customer-panel-link">
                View all <ArrowRightIcon size={13} />
              </Link>
            </div>

            {recentUpdates.length === 0 ? (
              <div className="customer-empty customer-empty-small">
                <span className="customer-empty-icon">
                  <InboxIcon size={22} />
                </span>
                <div>
                  <h3>Nothing new</h3>
                  <p>Quote responses and booking updates will appear here.</p>
                </div>
              </div>
            ) : (
              <ul className="customer-activity-list">
                {recentUpdates.map((notification) => {
                  const Icon = updateIcon(notification);
                  return (
                    <li key={notification.id}>
                      <Link
                        to={notificationTarget(notification)}
                        className={`customer-activity-row ${notification.is_read ? '' : 'is-unread'}`}
                      >
                        <span className="customer-activity-icon">
                          <Icon size={15} />
                        </span>
                        <span className="customer-activity-copy">
                          <strong>{notification.title}</strong>
                          <small>{notification.message}</small>
                        </span>
                        <span className="customer-activity-side">
                          {!notification.is_read && <span className="customer-unread-dot" />}
                          <small>{formatRelativeTime(notification.created_at)}</small>
                        </span>
                      </Link>
                    </li>
                  );
                })}
              </ul>
            )}
          </article>

          <article className="customer-panel customer-support-panel">
            <span className="customer-support-icon">
              <BuildingIcon size={18} />
            </span>
            <div>
              <h2>Need a hand comparing?</h2>
              <p>Use the side-by-side view to weigh capacity, facilities and total cost.</p>
            </div>
            <Link to="/compare" className="customer-ghost-btn">
              Open comparison
            </Link>
          </article>
        </aside>
      </section>
    </CustomerShell>
  );
};

export default Dashboard;
