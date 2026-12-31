import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import api from '../services/api';
import VenueCard from '../components/VenueCard';
import VenueCardSkeleton from '../components/VenueCardSkeleton';
import GuestCountInput from '../components/GuestCountInput';
import { validateGuestCount } from '../utils/guestCount';
import { getUser, isLoggedIn } from '../utils/auth';
import { useToast } from '../context/ToastContext';
import { useScrollReveal } from '../hooks/useScrollReveal';
import {
  OFFLINE_EVENT_TYPES,
  OFFLINE_VENUES,
  isOfflineApiError,
} from '../data/offlineCatalog';
import {
  ArrowRightIcon,
  BuildingIcon,
  CalendarIcon,
  CheckCircleIcon,
  CompassIcon,
  MapPinIcon,
  MessageIcon,
  SearchIcon,
  SparklesIcon,
  UsersIcon,
  WalletIcon,
} from '../components/Icons';
import './Home.css';

const BUDGET_OPTIONS = [
  { value: '500000', label: 'Up to RWF 500,000' },
  { value: '1000000', label: 'Up to RWF 1,000,000' },
  { value: '2000000', label: 'Up to RWF 2,000,000' },
  { value: '5000000', label: 'Up to RWF 5,000,000' },
  { value: '10000000', label: 'RWF 5,000,000+' },
];

const FALLBACK_CITIES = ['Kigali', 'Musanze', 'Rubavu', 'Huye'];

const formatStatValue = (value) => {
  if (value === null || value === undefined || value === '') return '—';
  const number = Number(value);
  if (!Number.isFinite(number) || number < 0) return '—';
  return number.toLocaleString();
};

const rankVenues = (list) => [...list].sort((a, b) => {
  const ratingDiff = Number(b.average_rating || 0) - Number(a.average_rating || 0);
  if (ratingDiff !== 0) return ratingDiff;
  const reviewDiff = Number(b.review_count || 0) - Number(a.review_count || 0);
  if (reviewDiff !== 0) return reviewDiff;
  const bookingDiff = Number(b.booking_count || 0) - Number(a.booking_count || 0);
  if (bookingDiff !== 0) return bookingDiff;
  return Number(b.id || 0) - Number(a.id || 0);
});

const Home = () => {
  const navigate = useNavigate();
  const toast = useToast();
  useScrollReveal();

  const currentUser = getUser();
  const isCustomer = isLoggedIn() && currentUser?.role === 'customer';
  const today = new Date().toISOString().split('T')[0];

  const [searchParams, setSearchParams] = useState({
    eventType: '',
    location: '',
    eventDate: '',
    guests: '',
    budget: '',
  });

  const [featuredVenues, setFeaturedVenues] = useState([]);
  const [offlineMode, setOfflineMode] = useState(false);
  const [eventTypes, setEventTypes] = useState([]);
  const [stats, setStats] = useState({
    approved_venues: null,
    venue_owners: null,
    verified_reviews: null,
  });
  const [loading, setLoading] = useState(true);
  const [guestCountError, setGuestCountError] = useState('');
  const [wishlistedIds, setWishlistedIds] = useState([]);
  const [wishlistLoadingId, setWishlistLoadingId] = useState(null);

  useEffect(() => {
    let cancelled = false;

    const loadHomeData = async () => {
      const [venuesRes, eventTypesRes, statsRes] = await Promise.allSettled([
        api.get('/venues'),
        api.get('/event-types'),
        api.get('/venues/home-stats'),
      ]);

      if (cancelled) return;

      if (venuesRes.status === 'fulfilled' && venuesRes.value.data?.status === 'success') {
        const list = Array.isArray(venuesRes.value.data.data) ? venuesRes.value.data.data : [];
        setOfflineMode(false);
        setFeaturedVenues(rankVenues(list).slice(0, 4));
        setStats((current) => ({
          ...current,
          approved_venues: current.approved_venues ?? list.length,
        }));
      } else if (isOfflineApiError(venuesRes.reason)) {
        setOfflineMode(true);
        setFeaturedVenues(rankVenues(OFFLINE_VENUES).slice(0, 4));
        setStats((current) => ({
          ...current,
          approved_venues: current.approved_venues ?? OFFLINE_VENUES.length,
        }));
      } else {
        setFeaturedVenues([]);
      }

      if (eventTypesRes.status === 'fulfilled' && eventTypesRes.value.data?.status === 'success') {
        setEventTypes(Array.isArray(eventTypesRes.value.data.data) ? eventTypesRes.value.data.data : []);
      } else if (isOfflineApiError(eventTypesRes.reason)) {
        setEventTypes(OFFLINE_EVENT_TYPES);
      }

      if (statsRes.status === 'fulfilled' && statsRes.value.data?.status === 'success') {
        const data = statsRes.value.data.data || {};
        setStats({
          approved_venues: Number(data.approved_venues ?? 0),
          venue_owners: Number(data.venue_owners ?? 0),
          verified_reviews: Number(data.verified_reviews ?? 0),
        });
      } else {
        // Keep the venue count derived above and avoid a permanent dash placeholder
        // if the statistics endpoint is unavailable.
        setStats((current) => ({
          approved_venues: current.approved_venues ?? 0,
          venue_owners: current.venue_owners ?? 0,
          verified_reviews: current.verified_reviews ?? 0,
        }));
      }

      setLoading(false);
    };

    loadHomeData();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!isCustomer) return undefined;
    let cancelled = false;

    api
      .get('/wishlist/my')
      .then((res) => {
        if (!cancelled && res.data?.status === 'success') {
          setWishlistedIds((res.data.data || []).map((item) => item.venue_id));
        }
      })
      .catch(() => {
        /* wishlist is optional on homepage */
      });

    return () => {
      cancelled = true;
    };
  }, [isCustomer]);

  const popularCities = useMemo(() => {
    const counts = new Map();
    featuredVenues.forEach((venue) => {
      const city = String(venue.city || '').trim();
      if (!city) return;
      counts.set(city, (counts.get(city) || 0) + 1);
    });
    const ranked = Array.from(counts.entries())
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
      .map(([city]) => city);
    const merged = [...ranked, ...FALLBACK_CITIES].filter(
      (city, index, arr) => arr.findIndex((item) => item.toLowerCase() === city.toLowerCase()) === index
    );
    return merged.slice(0, 5);
  }, [featuredVenues]);

  const handleChange = (event) => {
    const { name, value } = event.target;
    setSearchParams((prev) => ({ ...prev, [name]: value }));
  };

  const handleGuestCountChange = (value) => {
    setSearchParams((prev) => ({ ...prev, guests: value }));
    setGuestCountError(validateGuestCount(value).error);
  };

  const handleSearch = (event) => {
    event.preventDefault();
    const guestValidation = validateGuestCount(searchParams.guests);
    if (!guestValidation.valid) {
      setGuestCountError(guestValidation.error);
      return;
    }

    const params = new URLSearchParams();
    if (searchParams.eventType) params.set('event_type_id', searchParams.eventType);
    if (searchParams.location.trim()) params.set('city', searchParams.location.trim());
    if (searchParams.eventDate) params.set('event_date', searchParams.eventDate);
    if (guestValidation.value) params.set('guest_count', guestValidation.value);
    if (searchParams.budget) params.set('max_budget', searchParams.budget);
    const query = params.toString();
    navigate(`/venues${query ? `?${query}` : ''}`);
  };

  const applyCity = (city) => {
    setSearchParams((prev) => ({ ...prev, location: city }));
  };

  const handleToggleWishlist = async (venue) => {
    if (!isLoggedIn()) {
      toast.info('Please log in to save venues to your favorites.');
      navigate('/login', { state: { from: '/' } });
      return;
    }
    if (!isCustomer) {
      toast.warning('Favorites are available for customer accounts.');
      return;
    }

    const isSaved = wishlistedIds.includes(venue.id);
    setWishlistLoadingId(venue.id);
    try {
      if (isSaved) {
        const res = await api.delete(`/wishlist/${venue.id}`);
        if (res.data?.status === 'success') {
          setWishlistedIds((prev) => prev.filter((id) => id !== venue.id));
          toast.info(`Removed "${venue.name}" from favorites.`);
        }
      } else {
        const res = await api.post('/wishlist', { venue_id: venue.id });
        if (res.data?.status === 'success') {
          setWishlistedIds((prev) => [...prev, venue.id]);
          toast.success(`Saved "${venue.name}" to favorites.`);
        }
      }
    } catch (err) {
      toast.error(err.response?.data?.message || 'Could not update favorites.');
    } finally {
      setWishlistLoadingId(null);
    }
  };

  return (
    <div className="home-page">
      <section className="home-hero">
        <div className="home-hero-glow home-hero-glow-a" aria-hidden="true" />
        <div className="home-hero-glow home-hero-glow-b" aria-hidden="true" />
        <div className="container home-hero-inner">
          <p className="home-eyebrow reveal">Rwanda&apos;s wedding venue marketplace</p>
          <h1 className="home-hero-title reveal reveal-delay-1">
            Find the Perfect Venue for Your{' '}
            <span className="home-accent">Unforgettable Event</span>
          </h1>
          <p className="home-hero-subtitle reveal reveal-delay-2">
            Discover exceptional wedding and event venues across Rwanda. Compare transparent
            pricing, request personalized quotations, and book your perfect space with confidence.
          </p>

          <div className="home-hero-actions reveal reveal-delay-3">
            <button type="button" className="btn btn-primary home-btn-primary" onClick={() => navigate('/venues')}>
              Explore All Venues
              <ArrowRightIcon size={17} />
            </button>
            <button
              type="button"
              className="btn btn-secondary home-btn-secondary"
              onClick={() => navigate('/owner/apply')}
            >
              Join as Venue Owner
            </button>
          </div>

          <div className="home-stats reveal reveal-delay-4" aria-label="Platform statistics">
            <div className="home-stat">
              <strong>{loading && stats.approved_venues === null ? '…' : formatStatValue(stats.approved_venues)}</strong>
              <span>Approved venues</span>
            </div>
            <div className="home-stat">
              <strong>{loading && stats.venue_owners === null ? '…' : formatStatValue(stats.venue_owners)}</strong>
              <span>Registered venue owners</span>
            </div>
            <div className="home-stat">
              <strong>{loading && stats.verified_reviews === null ? '…' : formatStatValue(stats.verified_reviews)}</strong>
              <span>Verified reviews</span>
            </div>
          </div>
        </div>
      </section>

      <section className="container home-search-wrap" aria-labelledby="home-search-heading">
        <div className="home-search-card">
          <div className="home-search-head">
            <div>
              <p className="home-kicker">Plan your event</p>
              <h2 id="home-search-heading">Search venues by what matters</h2>
            </div>
            <p className="home-search-note">Real listings, real availability, clear pricing.</p>
          </div>

          <form className="home-search-grid" onSubmit={handleSearch}>
            <label className="home-field">
              <span className="home-field-label"><SparklesIcon size={15} /> Event type</span>
              <select name="eventType" value={searchParams.eventType} onChange={handleChange} className="form-control">
                <option value="">All event types</option>
                {eventTypes.map((type) => (
                  <option key={type.id} value={type.id}>{type.name}</option>
                ))}
              </select>
            </label>

            <label className="home-field">
              <span className="home-field-label"><MapPinIcon size={15} /> Location / city</span>
              <input
                type="text"
                name="location"
                value={searchParams.location}
                onChange={handleChange}
                className="form-control"
                placeholder="Kigali, Musanze, Rubavu..."
                list="home-city-options"
                autoComplete="off"
              />
              <datalist id="home-city-options">
                {popularCities.map((city) => <option key={city} value={city} />)}
              </datalist>
            </label>

            <label className="home-field">
              <span className="home-field-label"><CalendarIcon size={15} /> Event date</span>
              <input
                type="date"
                name="eventDate"
                value={searchParams.eventDate}
                onChange={handleChange}
                className="form-control"
                min={today}
              />
            </label>

            <label className="home-field">
              <span className="home-field-label"><UsersIcon size={15} /> Number of Guests</span>
              <GuestCountInput
                name="guests"
                value={searchParams.guests}
                onChange={handleGuestCountChange}
                onInvalidInput={setGuestCountError}
                className="form-control"
                placeholder="150"
                aria-label="Number of Guests"
                aria-describedby={guestCountError ? 'home-guest-count-error' : undefined}
                aria-invalid={Boolean(guestCountError)}
              />
              {guestCountError && (
                <span id="home-guest-count-error" className="home-field-error" role="alert">
                  {guestCountError}
                </span>
              )}
            </label>

            <label className="home-field">
              <span className="home-field-label"><WalletIcon size={15} /> Maximum budget (RWF)</span>
              <select name="budget" value={searchParams.budget} onChange={handleChange} className="form-control">
                <option value="">Any budget</option>
                {BUDGET_OPTIONS.map((option) => (
                  <option key={option.value} value={option.value}>{option.label}</option>
                ))}
              </select>
            </label>

            <div className="home-search-action">
              <button type="submit" className="btn btn-primary home-search-btn">
                <SearchIcon size={18} />
                Search Venues
              </button>
            </div>
          </form>

          <div className="home-popular-cities">
            <span className="home-popular-label">Popular locations</span>
            <div className="home-popular-list">
              {popularCities.map((city) => (
                <button
                  key={city}
                  type="button"
                  className={`home-city-chip ${searchParams.location.toLowerCase() === city.toLowerCase() ? 'active' : ''}`}
                  onClick={() => applyCity(city)}
                >
                  {city}
                </button>
              ))}
            </div>
          </div>
        </div>
      </section>

      <section className="container home-section" aria-labelledby="featured-venues-heading">
        <div className="home-section-head home-section-head-row reveal">
          <div>
            <p className="home-kicker">Hand-picked spaces</p>
            <h2 id="featured-venues-heading" className="home-section-title">Featured venues</h2>
            <p className="home-section-desc">
              Explore attractive, approved spaces available for weddings and special occasions.
            </p>
          </div>
          <Link to="/venues" className="home-inline-link">
            View all venues <ArrowRightIcon size={16} />
          </Link>
        </div>

        {!loading && offlineMode && (
          <p className="home-offline-note" role="status">
            Offline preview — showing bundled venue photos while the backend is unavailable.
          </p>
        )}

        {loading ? (
          <div className="home-venue-grid">
            {[0, 1, 2, 3].map((item) => <VenueCardSkeleton key={item} />)}
          </div>
        ) : featuredVenues.length > 0 ? (
          <div className="home-venue-grid">
            {featuredVenues.map((venue) => (
              <VenueCard
                key={venue.id}
                venue={venue}
                isWishlisted={wishlistedIds.includes(venue.id)}
                wishlistLoading={wishlistLoadingId === venue.id}
                onToggleWishlist={handleToggleWishlist}
                onViewDetails={(id) => navigate(`/venues/${id}`)}
              />
            ))}
          </div>
        ) : (
          <div className="home-empty-card">
            <div className="home-empty-icon"><BuildingIcon size={24} /></div>
            <h3>No venues are published yet</h3>
            <p>Approved venue listings will appear here as venue owners join WeBook.</p>
            <Link to="/owner/apply" className="btn btn-primary">List your venue</Link>
          </div>
        )}
      </section>

      <section className="home-section home-section-muted" aria-labelledby="how-it-works-heading">
        <div className="container">
          <div className="home-section-head reveal">
            <p className="home-kicker">How WeBook works</p>
            <h2 id="how-it-works-heading" className="home-section-title">Streamlined venue booking in 4 easy steps</h2>
            <p className="home-section-desc">
              From discovering your ideal space to confirming your event, WeBook makes the process
              simple and transparent.
            </p>
          </div>

          <div className="home-steps-grid">
            <article className="home-step-card reveal reveal-delay-1">
              <span className="home-step-num">01</span>
              <div className="home-step-icon"><SearchIcon size={22} /></div>
              <h3>Discover venues</h3>
              <p>Explore available venues using location, event type, capacity, and budget filters.</p>
            </article>
            <article className="home-step-card reveal reveal-delay-2">
              <span className="home-step-num">02</span>
              <div className="home-step-icon"><MessageIcon size={22} /></div>
              <h3>Request a quotation</h3>
              <p>Send your event requirements and receive personalized quotations from venue owners.</p>
            </article>
            <article className="home-step-card reveal reveal-delay-3">
              <span className="home-step-num">03</span>
              <div className="home-step-icon"><CompassIcon size={22} /></div>
              <h3>Compare and decide</h3>
              <p>Compare venue options, pricing, and available services before making your decision.</p>
            </article>
            <article className="home-step-card reveal reveal-delay-4">
              <span className="home-step-num">04</span>
              <div className="home-step-icon"><CheckCircleIcon size={22} /></div>
              <h3>Confirm booking</h3>
              <p>Complete the booking process and track your reservation through your dashboard.</p>
            </article>
          </div>
        </div>
      </section>

      <section className="container home-section" aria-labelledby="why-choose-heading">
        <div className="home-section-head reveal">
          <p className="home-kicker">Why choose WeBook</p>
          <h2 id="why-choose-heading" className="home-section-title">Built for confident event planning</h2>
          <p className="home-section-desc">
            Practical tools that help customers and venue owners connect clearly and professionally.
          </p>
        </div>

        <div className="home-value-grid">
          <article className="home-value-card reveal reveal-delay-1">
            <div className="home-value-icon"><WalletIcon size={20} /></div>
            <h3>Transparent venue pricing</h3>
            <p>See fixed prices, semi-fixed starting prices, or negotiable listings clearly before you enquire.</p>
          </article>
          <article className="home-value-card reveal reveal-delay-2">
            <div className="home-value-icon"><MessageIcon size={20} /></div>
            <h3>Direct communication</h3>
            <p>Send event requirements to venue owners and receive quotations tailored to your needs.</p>
          </article>
          <article className="home-value-card reveal reveal-delay-3">
            <div className="home-value-icon"><CompassIcon size={20} /></div>
            <h3>Convenient venue comparison</h3>
            <p>Review venues side by side so you can choose the right space with less guesswork.</p>
          </article>
          <article className="home-value-card reveal reveal-delay-4">
            <div className="home-value-icon"><CalendarIcon size={20} /></div>
            <h3>Centralized booking management</h3>
            <p>Track quotations, bookings, favorites, and updates from one organized dashboard.</p>
          </article>
        </div>
      </section>

      <section className="container home-section home-owner-cta reveal" aria-labelledby="owner-cta-heading">
        <div className="home-owner-cta-inner">
          <div>
            <p className="home-kicker">For venue owners</p>
            <h2 id="owner-cta-heading" className="home-section-title">Have a venue? Let more people discover it.</h2>
            <p className="home-section-desc">
              Bring your venue to WeBook, showcase your space, manage quotation requests, and
              connect with customers planning their special events.
            </p>
          </div>
          <div className="home-owner-cta-actions">
            <button
              type="button"
              className="btn btn-primary home-btn-primary"
              onClick={() => navigate('/owner/apply')}
            >
              List Your Venue
              <ArrowRightIcon size={17} />
            </button>
            <p className="home-owner-note">Apply for administrator-approved venue-owner access.</p>
          </div>
        </div>
      </section>
    </div>
  );
};

export default Home;
