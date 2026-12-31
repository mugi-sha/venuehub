import { useEffect, useState } from 'react';
import GuestCountInput from './GuestCountInput';
import {
  BuildingIcon,
  CheckIcon,
  SlidersIcon,
  TagIcon,
  UsersIcon,
  XIcon,
} from './Icons';
import { PRICE_RANGES } from '../utils/format';
import { validateGuestCount } from '../utils/guestCount';
import './VenueFilters.css';

const PRICING_OPTIONS = [
  { value: 'fixed', label: 'Fixed Price' },
  { value: 'semi_fixed', label: 'Semi-Fixed Price' },
  { value: 'negotiable', label: 'Negotiable Price' },
];

const VENUE_TYPE_OPTIONS = [
  { value: 'indoor', label: 'Indoor' },
  { value: 'outdoor', label: 'Outdoor' },
  { value: 'both', label: 'Both' },
];

const AMENITY_LABELS = {
  Catering: 'Catering',
  Decoration: 'Decoration',
  Parking: 'Parking',
  Accommodation: 'Accommodation',
  'Wi-Fi': 'WiFi',
  Electricity: 'Electricity',
  Restrooms: 'Restrooms',
  'Garden / Lawn': 'Garden',
  'Sound System': 'Sound system',
};

const FILTER_AMENITIES = [
  'Catering',
  'Decoration',
  'Parking',
  'Accommodation',
  'Wi-Fi',
  'Electricity',
  'Restrooms',
  'Garden / Lawn',
  'Sound System',
];

const toggleValue = (list, value) => (
  list.includes(value) ? list.filter((item) => item !== value) : [...list, value]
);

const VenueFilters = ({
  facilities = [],
  pricingTypes = [],
  venueTypes = [],
  guestCount = '',
  priceRange = '',
  facilityIds = [],
  counts = {},
  onChange,
  onClear,
  mobileOpen = false,
  onClose = () => {},
}) => {
  const [guestCountError, setGuestCountError] = useState('');

  useEffect(() => {
    setGuestCountError(validateGuestCount(guestCount).error);
  }, [guestCount]);

  const amenityOptions = FILTER_AMENITIES.map((name) => {
    const facility = facilities.find((item) => item.name === name);
    return facility
      ? { id: facility.id, label: AMENITY_LABELS[name] || name, originalName: name }
      : null;
  }).filter(Boolean);

  const activeFilterCount =
    pricingTypes.length +
    venueTypes.length +
    facilityIds.length +
    (priceRange ? 1 : 0) +
    (guestCount ? 1 : 0);

  const updateGuestCount = (rawValue) => {
    const validation = validateGuestCount(rawValue);
    setGuestCountError(validation.error);
    if (validation.valid) {
      onChange({ guestCount: validation.value });
    }
  };

  const handleClear = () => {
    setGuestCountError('');
    onClear();
  };

  const handleApply = () => {
    if (guestCountError) return;
    onClose();
  };

  return (
    <>
      {mobileOpen && (
        <button
          type="button"
          className="venue-filters-backdrop"
          onClick={onClose}
          aria-label="Close filters"
        />
      )}

      <aside className={`venue-filters ${mobileOpen ? 'is-open' : ''}`} aria-label="Venue filters">
        <div className="venue-filters-header">
          <h2 className="venue-filters-title">
            <SlidersIcon size={19} />
            Filter Venues
          </h2>
          <div className="venue-filters-header-actions">
            <button type="button" className="venue-filters-clear" onClick={handleClear}>
              Clear All
            </button>
            <button
              type="button"
              className="venue-filters-close"
              onClick={onClose}
              aria-label="Close filters"
            >
              <XIcon size={18} />
            </button>
          </div>
        </div>

        <div className="venue-filters-scroll">
          <section className="filter-group">
            <h3 className="filter-group-title">
              <TagIcon size={16} />
              Pricing Type
              <span className="filter-info" title="Fixed: one price. Semi-fixed: base price plus extras. Negotiable: discuss the price with the owner.">i</span>
            </h3>
            <div className="filter-options">
              {PRICING_OPTIONS.map((option) => (
                <label key={option.value} className="filter-option">
                  <input
                    type="checkbox"
                    checked={pricingTypes.includes(option.value)}
                    onChange={() => onChange({ pricingTypes: toggleValue(pricingTypes, option.value) })}
                  />
                  <span className="filter-option-label">{option.label}</span>
                  <span className="filter-option-count">({counts.pricing?.[option.value] ?? 0})</span>
                </label>
              ))}
            </div>
          </section>

          <section className="filter-group">
            <h3 className="filter-group-title">
              <BuildingIcon size={16} />
              Venue Type
            </h3>
            <div className="filter-options">
              {VENUE_TYPE_OPTIONS.map((option) => (
                <label key={option.value} className="filter-option">
                  <input
                    type="checkbox"
                    checked={venueTypes.includes(option.value)}
                    onChange={() => onChange({ venueTypes: toggleValue(venueTypes, option.value) })}
                  />
                  <span className="filter-option-label">{option.label}</span>
                  <span className="filter-option-count">({counts.venueType?.[option.value] ?? 0})</span>
                </label>
              ))}
            </div>
          </section>

          <section className="filter-group">
            <div className="filter-group-title-row">
              <h3 className="filter-group-title">
                <UsersIcon size={16} />
                Number of Guests
              </h3>
            </div>
            <label className="filter-guest-count">
              <span className="filter-guest-count-label">Exact guest count</span>
              <GuestCountInput
                value={guestCount}
                onChange={updateGuestCount}
                onInvalidInput={setGuestCountError}
                className="filter-guest-count-input"
                placeholder="Enter number of guests"
                aria-label="Number of Guests"
                aria-describedby={guestCountError ? 'sidebar-guest-count-error' : undefined}
                aria-invalid={Boolean(guestCountError)}
              />
              {guestCountError && (
                <span id="sidebar-guest-count-error" className="filter-guest-count-error" role="alert">
                  {guestCountError}
                </span>
              )}
            </label>
          </section>

          <section className="filter-group">
            <h3 className="filter-group-title">
              <TagIcon size={16} />
              Price Range (RWF)
            </h3>
            <div className="filter-options">
              {PRICE_RANGES.map((range) => (
                <label key={range.value} className="filter-option">
                  <input
                    type="checkbox"
                    checked={priceRange === range.value}
                    onChange={() => onChange({ priceRange: priceRange === range.value ? '' : range.value })}
                  />
                  <span className="filter-option-label">{range.label}</span>
                  <span className="filter-option-count">({counts.priceRange?.[range.value] ?? 0})</span>
                </label>
              ))}
            </div>
          </section>

          <section className="filter-group">
            <h3 className="filter-group-title">
              <CheckIcon size={16} />
              Amenities
            </h3>
            <div className="filter-options">
              {amenityOptions.map((amenity) => (
                <label key={amenity.id} className="filter-option">
                  <input
                    type="checkbox"
                    checked={facilityIds.includes(amenity.id)}
                    onChange={() => onChange({ facilityIds: toggleValue(facilityIds, amenity.id) })}
                  />
                  <span className="filter-option-label">{amenity.label}</span>
                  <span className="filter-option-count">({counts.facilities?.[amenity.id] ?? 0})</span>
                </label>
              ))}
            </div>
          </section>
        </div>

        <div className="venue-filters-footer">
          <button type="button" className="venue-filters-apply" onClick={handleApply}>
            Apply Filters{activeFilterCount > 0 ? ` (${activeFilterCount})` : ''}
          </button>
        </div>
      </aside>
    </>
  );
};

export default VenueFilters;
