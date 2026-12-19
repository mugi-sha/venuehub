import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import api from '../services/api';
import { getUser, isLoggedIn } from '../utils/auth';
import { PRICE_RANGES, getPriceRange } from '../utils/format';
import { useToast } from '../context/ToastContext';
import HeroSearch from '../components/HeroSearch';
import VenueFilters from '../components/VenueFilters';
import VenueCard from '../components/VenueCard';
import VenueCardSkeleton from '../components/VenueCardSkeleton';
import ComparisonBar from '../components/ComparisonBar';
import {
  OFFLINE_EVENT_TYPES,
  OFFLINE_FACILITIES,
  OFFLINE_VENUES,
  filterOfflineVenues,
  isOfflineApiError,
} from '../data/offlineCatalog';
import { ChevronDownIcon, SearchIcon, SlidersIcon } from '../components/Icons';
import './Venues.css';

const PAGE_SIZE = 12;
const CAPACITY_MAX = 2000;

const SORT_OPTIONS = [
  { value: 'popular', label: 'Most Popular' },
  { value: 'rating', label: 'Highest Rated' },
  { value: 'price_low', label: 'Lowest Price' },
  { value: 'price_high', label: 'Highest Price' },
  { value: 'newest', label: 'Newest Listings' },
];

const parseIdList = (value) => (
  (value || '')
    .split(',')
    .map((item) => Number(item))
    .filter((item) => Number.isFinite(item) && item > 0)
);

const readCompareIds = () => {
  try {
    const stored = localStorage.getItem('venuehub_compare');
    const list = stored ? JSON.parse(stored) : [];
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
};

const Venues = () => {
  const navigate = useNavigate();
  const toast = useToast();
  const [searchParams, setSearchParams] = useSearchParams();

  const currentUser = getUser();
  const isCustomer = isLoggedIn() && currentUser?.role === 'customer';

  const filters = useMemo(() => {
    const rawCapacityMin = Number(searchParams.get('capacity_min'));
    const rawCapacityMax = Number(searchParams.get('capacity_max'));
    const rawMaxBudget = Number(searchParams.get('max_budget'));
    return {
      city: searchParams.get('city') || '',
      eventTypeId: searchParams.get('event_type_id') || '',
      eventDate: searchParams.get('event_date') || '',
      guestCount: searchParams.get('guest_count') || '',
      pricingTypes: (searchParams.get('pricing_type') || '').split(',').filter(Boolean),
      venueTypes: (searchParams.get('venue_type') || '').split(',').filter(Boolean),
      priceRange: searchParams.get('price_range') || '',
      maxBudget: Number.isFinite(rawMaxBudget) && rawMaxBudget > 0 ? rawMaxBudget : 0,
      facilityIds: parseIdList(searchParams.get('facility_ids')),
      capacityMin: Number.isFinite(rawCapacityMin) && rawCapacityMin > 0 ? rawCapacityMin : 0,
      capacityMax: Number.isFinite(rawCapacityMax) && rawCapacityMax > 0 ? rawCapacityMax : CAPACITY_MAX,
      sort: searchParams.get('sort') || 'popular',
    };
  }, [searchParams]);

  const [eventTypes, setEventTypes] = useState([]);
  const [facilities, setFacilities] = useState([]);
  const [allVenues, setAllVenues] = useState([]);
  const [venues, setVenues] = useState([]);
  const [wishlistedIds, setWishlistedIds] = useState([]);
  const [wishlistLoadingId, setWishlistLoadingId] = useState(null);
  const [compareIds, setCompareIds] = useState(readCompareIds);

  const [loading, setLoading] = useState(true);
  const [offlineMode, setOfflineMode] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  const [reloadToken, setReloadToken] = useState(0);
  const [page, setPage] = useState(1);
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false);

  const hasActiveFilters =
    Boolean(filters.city) ||
    Boolean(filters.eventTypeId) ||
    Boolean(filters.eventDate) ||
    Boolean(filters.guestCount) ||
    Boolean(filters.priceRange) ||
    filters.maxBudget > 0 ||
    filters.pricingTypes.length > 0 ||
    filters.venueTypes.length > 0 ||
    filters.facilityIds.length > 0 ||
    filters.capacityMin > 0 ||
    filters.capacityMax < CAPACITY_MAX;

  useEffect(() => {
    const syncCompare = () => setCompareIds(readCompareIds());
    window.addEventListener('compareUpdated', syncCompare);
    return () => window.removeEventListener('compareUpdated', syncCompare);
  }, []);

  useEffect(() => {
    let cancelled = false;

    const loadCatalogMeta = async () => {
      const [venuesRes, eventTypesRes, facilitiesRes] = await Promise.allSettled([
        api.get('/venues/search', { params: { sort: 'name', limit: 100 } }),
        api.get('/event-types'),
        api.get('/facilities'),
      ]);

      if (cancelled) return;

      if (venuesRes.status === 'fulfilled' && venuesRes.value.data?.status === 'success') {
        setAllVenues(Array.isArray(venuesRes.value.data.data) ? venuesRes.value.data.data : []);
        setOfflineMode(false);
      } else if (isOfflineApiError(venuesRes.reason)) {
        setAllVenues(OFFLINE_VENUES);
        setOfflineMode(true);
      }

      if (eventTypesRes.status === 'fulfilled' && eventTypesRes.value.data?.status === 'success') {
        setEventTypes(Array.isArray(eventTypesRes.value.data.data) ? eventTypesRes.value.data.data : []);
      } else if (isOfflineApiError(eventTypesRes.reason)) {
        setEventTypes(OFFLINE_EVENT_TYPES);
      }

      if (facilitiesRes.status === 'fulfilled' && facilitiesRes.value.data?.status === 'success') {
        setFacilities(Array.isArray(facilitiesRes.value.data.data) ? facilitiesRes.value.data.data : []);
      } else if (isOfflineApiError(facilitiesRes.reason)) {
        setFacilities(OFFLINE_FACILITIES);
      }
    };

    loadCatalogMeta();

    if (isCustomer) {
      api.get('/wishlist/my')
        .then((res) => {
          if (!cancelled && res.data?.status === 'success') {
            setWishlistedIds((res.data.data || []).map((item) => item.venue_id));
          }
        })
        .catch(() => {
          /* wishlist is optional */
        });
    }

    return () => {
      cancelled = true;
    };
  }, [isCustomer]);

  useEffect(() => {
    let cancelled = false;

    const loadVenues = async () => {
      setLoading(true);
      setErrorMessage('');

      const params = {
        sort: filters.sort,
        limit: 100,
      };

      if (filters.city) params.city = filters.city;
      if (filters.eventTypeId) params.event_type_id = filters.eventTypeId;
      if (filters.eventDate) params.event_date = filters.eventDate;
      if (filters.guestCount) params.guest_count = filters.guestCount;
      if (filters.pricingTypes.length) params.pricing_type = filters.pricingTypes.join(',');
      if (filters.venueTypes.length) params.venue_type = filters.venueTypes.join(',');
      if (filters.facilityIds.length) params.facility_ids = filters.facilityIds.join(',');
      if (filters.capacityMin > 0) params.capacity_min = filters.capacityMin;
      if (filters.capacityMax < CAPACITY_MAX) params.capacity_max = filters.capacityMax;

      const range = getPriceRange(filters.priceRange);
      if (range) {
        if (range.min !== null) params.min_price = range.min;
        if (range.max !== null) params.max_price = range.max;
      }

      try {
        const res = await api.get('/venues/search', { params });
        if (cancelled) return;

        if (res.data?.status === 'success') {
          setVenues(Array.isArray(res.data.data) ? res.data.data : []);
        } else {
          setVenues([]);
          setErrorMessage(res.data?.message || 'Failed to load the venue catalog.');
        }
      } catch (err) {
        if (cancelled) return;
        if (isOfflineApiError(err)) {
          setOfflineMode(true);
          setVenues(filterOfflineVenues(OFFLINE_VENUES, filters, getPriceRange(filters.priceRange)));
          setErrorMessage('');
        } else {
          setOfflineMode(false);
          setVenues([]);
          setErrorMessage(
            err.response?.data?.message ||
              'Unable to load venues right now. Please check that the WeBook backend is running.'
          );
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    };

    loadVenues();
    return () => {
      cancelled = true;
    };
  }, [filters, reloadToken]);

  const counts = useMemo(() => {
    const pricing = { fixed: 0, semi_fixed: 0, negotiable: 0 };
    const venueType = { indoor: 0, outdoor: 0, both: 0 };
    const priceRange = {};
    const facilityCounts = {};

    PRICE_RANGES.forEach((range) => {
      priceRange[range.value] = 0;
    });

    allVenues.forEach((venue) => {
      if (pricing[venue.pricing_type] !== undefined) pricing[venue.pricing_type] += 1;
      if (venueType[venue.venue_type] !== undefined) venueType[venue.venue_type] += 1;

      const price = Number(venue.base_price) || 0;
      if (price < 500000) priceRange.under_500k += 1;
      if (price >= 500000 && price < 1000000) priceRange['500k_1m'] += 1;
      if (price >= 1000000 && price < 2000000) priceRange['1m_2m'] += 1;
      if (price >= 2000000) priceRange.over_2m += 1;

      (venue.facility_ids || []).forEach((id) => {
        facilityCounts[id] = (facilityCounts[id] || 0) + 1;
      });
    });

    return { pricing, venueType, priceRange, facilities: facilityCounts };
  }, [allVenues]);

  const updateParams = (patch) => {
    const next = new URLSearchParams(searchParams);
    setPage(1);

    Object.entries(patch).forEach(([key, value]) => {
      const isEmpty =
        value === '' ||
        value === null ||
        value === undefined ||
        (Array.isArray(value) && value.length === 0);

      if (isEmpty) {
        next.delete(key);
      } else {
        next.set(key, Array.isArray(value) ? value.join(',') : String(value));
      }
    });

    if (next.get('sort') === 'popular') next.delete('sort');
    if (next.get('capacity_min') === '0') next.delete('capacity_min');
    if (next.get('capacity_max') === String(CAPACITY_MAX)) next.delete('capacity_max');

    setSearchParams(next, { replace: true });
  };

  const handleHeroSearch = (values) => {
    updateParams({
      city: values.city,
      event_type_id: values.event_type_id,
      event_date: values.event_date,
      guest_count: values.guest_count,
      price_range: values.price_range,
      max_budget: values.max_budget || '',
    });
  };

  const handleFilterChange = (patch) => {
    const next = {};

    if ('pricingTypes' in patch) next.pricing_type = patch.pricingTypes;
    if ('venueTypes' in patch) next.venue_type = patch.venueTypes;
    if ('facilityIds' in patch) next.facility_ids = patch.facilityIds;
    if ('priceRange' in patch) next.price_range = patch.priceRange;
    if ('capacityMin' in patch) next.capacity_min = patch.capacityMin > 0 ? patch.capacityMin : '';
    if ('capacityMax' in patch) {
      next.capacity_max = patch.capacityMax < CAPACITY_MAX ? patch.capacityMax : '';
    }

    updateParams(next);
  };

  const handleClearFilters = () => {
    setSearchParams({}, { replace: true });
    setPage(1);
    setMobileFiltersOpen(false);
  };

  const handleSortChange = (sort) => {
    updateParams({ sort: sort === 'popular' ? '' : sort });
  };

  const handleToggleWishlist = async (venue) => {
    if (!isLoggedIn()) {
      toast.warning('Please log in to save venues to your wishlist.');
      return;
    }

    if (!isCustomer) {
      toast.warning('Only customer accounts can save venues to their wishlist.');
      return;
    }

    setWishlistLoadingId(venue.id);
    const isSaved = wishlistedIds.includes(venue.id);

    try {
      if (isSaved) {
        const res = await api.delete(`/wishlist/${venue.id}`);
        if (res.data?.status === 'success') {
          setWishlistedIds((prev) => prev.filter((id) => id !== venue.id));
          toast.info(`Removed "${venue.name}" from your wishlist.`);
        }
      } else {
        const res = await api.post('/wishlist', { venue_id: venue.id });
        if (res.data?.status === 'success') {
          setWishlistedIds((prev) => [...prev, venue.id]);
          toast.success(`Saved "${venue.name}" to your wishlist.`);
        }
      }
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to update your wishlist.');
    } finally {
      setWishlistLoadingId(null);
    }
  };

  const handleToggleCompare = (venue) => {
    const list = readCompareIds();
    const exists = list.some((id) => String(id) === String(venue.id));

    if (exists) {
      const next = list.filter((id) => String(id) !== String(venue.id));
      localStorage.setItem('venuehub_compare', JSON.stringify(next));
      window.dispatchEvent(new Event('compareUpdated'));
      toast.info(`Removed "${venue.name}" from comparison.`);
      return;
    }

    if (list.length >= 3) {
      toast.warning('You can compare up to 3 venues at a time.');
      return;
    }

    const next = [...list, Number(venue.id)];
    localStorage.setItem('venuehub_compare', JSON.stringify(next));
    window.dispatchEvent(new Event('compareUpdated'));
    toast.success(`Added "${venue.name}" to comparison.`);
  };

  const handleClearCompare = () => {
    localStorage.setItem('venuehub_compare', '[]');
    window.dispatchEvent(new Event('compareUpdated'));
  };

  const totalPages = Math.max(1, Math.ceil(venues.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const visibleVenues = venues.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);

  const changePage = (nextPage) => {
    setPage(nextPage);
    const target = document.getElementById('venue-results');
    if (target) target.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const handleViewDetails = (venueId) => {
    navigate(`/venues/${venueId}`);
  };

  return (
    <div className="venues-page">
      <HeroSearch
        key={[
          filters.city,
          filters.eventTypeId,
          filters.eventDate,
          filters.guestCount,
          filters.priceRange,
        ].join('|')}
        eventTypes={eventTypes}
        initialValues={{
          city: filters.city,
          event_type_id: filters.eventTypeId,
          event_date: filters.eventDate,
          guest_count: filters.guestCount,
          price_range: filters.priceRange,
        }}
        onSearch={handleHeroSearch}
      />

      <div className="venues-container">
        <div className="venues-layout">
          <VenueFilters
            facilities={facilities}
            pricingTypes={filters.pricingTypes}
            venueTypes={filters.venueTypes}
            capacity={{ min: filters.capacityMin, max: filters.capacityMax }}
            priceRange={filters.priceRange}
            facilityIds={filters.facilityIds}
            counts={counts}
            onChange={handleFilterChange}
            onClear={handleClearFilters}
            mobileOpen={mobileFiltersOpen}
            onClose={() => setMobileFiltersOpen(false)}
          />

          <div className="venues-results" id="venue-results">
            <div className="venues-results-header">
              <div className="venues-results-heading">
                <h1>
                  {loading
                    ? 'Finding venuesâ€¦'
                    : `Showing ${venues.length} venue${venues.length === 1 ? '' : 's'}${filters.city ? ` in ${filters.city}` : ''}`}
                </h1>
                {hasActiveFilters && (
                  <button type="button" className="venues-clear-inline" onClick={handleClearFilters}>
                    Clear all filters
                  </button>
                )}
              </div>

              <div className="venues-toolbar">
                <button
                  type="button"
                  className="venues-filter-toggle"
                  onClick={() => setMobileFiltersOpen(true)}
                >
                  <SlidersIcon size={16} />
                  Filters
                </button>

                <label className="venues-sort">
                  <span>Sort by:</span>
                  <span className="venues-sort-select">
                    <select
                      value={filters.sort}
                      onChange={(event) => handleSortChange(event.target.value)}
                      aria-label="Sort venues"
                    >
                      {SORT_OPTIONS.map((option) => (
                        <option key={option.value} value={option.value}>{option.label}</option>
                      ))}
                    </select>
                    <ChevronDownIcon size={14} />
                  </span>
                </label>
              </div>
            </div>

            {!loading && offlineMode && (
              <p className="venues-offline-note" role="status">
                Offline preview — showing bundled venue photos while the backend is unavailable.
              </p>
            )}

            {loading && (
              <div className="venues-grid" aria-busy="true">
                {Array.from({ length: 8 }).map((_, index) => (
                  <VenueCardSkeleton key={index} />
                ))}
              </div>
            )}

            {!loading && errorMessage && (
              <div className="venues-state-card venues-error-card">
                <span className="venues-state-icon">!</span>
                <h2>Unable to load venues</h2>
                <p>{errorMessage}</p>
                <button
                  type="button"
                  className="venues-state-btn"
                  onClick={() => setReloadToken((token) => token + 1)}
                >
                  Try again
                </button>
              </div>
            )}

            {!loading && !errorMessage && venues.length === 0 && (
              <div className="venues-state-card">
                <span className="venues-state-icon"><SearchIcon size={26} /></span>
                <h2>No venues found</h2>
                <p>
                  {hasActiveFilters
                    ? 'Try widening your budget, changing the guest count, or removing a few filters.'
                    : 'There are no approved venues in the catalog yet. Please check back soon.'}
                </p>
                {hasActiveFilters && (
                  <button type="button" className="venues-state-btn" onClick={handleClearFilters}>
                    Clear all filters
                  </button>
                )}
              </div>
            )}

            {!loading && !errorMessage && venues.length > 0 && (
              <>
                <div className="venues-grid">
                  {visibleVenues.map((venue) => (
                    <VenueCard
                      key={venue.id}
                      venue={venue}
                      onViewDetails={handleViewDetails}
                      isWishlisted={wishlistedIds.includes(venue.id)}
                      onToggleWishlist={handleToggleWishlist}
                      wishlistLoading={wishlistLoadingId === venue.id}
                      isCompared={compareIds.some((id) => String(id) === String(venue.id))}
                      onToggleCompare={handleToggleCompare}
                    />
                  ))}
                </div>

                {totalPages > 1 && (
                  <div className="venues-pagination-bar">
                    <span>
                      Showing {(safePage - 1) * PAGE_SIZE + 1}â€“
                      {Math.min(safePage * PAGE_SIZE, venues.length)} of {venues.length}
                    </span>
                    <nav className="venues-pagination" aria-label="Venue result pages">
                      <button
                        type="button"
                        onClick={() => changePage(safePage - 1)}
                        disabled={safePage === 1}
                      >
                        Prev
                      </button>
                      {Array.from({ length: totalPages }, (_, index) => index + 1).map((pageNumber) => (
                        <button
                          key={pageNumber}
                          type="button"
                          className={pageNumber === safePage ? 'is-active' : ''}
                          onClick={() => changePage(pageNumber)}
                          aria-current={pageNumber === safePage ? 'page' : undefined}
                        >
                          {pageNumber}
                        </button>
                      ))}
                      <button
                        type="button"
                        onClick={() => changePage(safePage + 1)}
                        disabled={safePage === totalPages}
                      >
                        Next
                      </button>
                    </nav>
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      </div>

      <ComparisonBar count={compareIds.length} onClear={handleClearCompare} />
    </div>
  );
};

export default Venues;
