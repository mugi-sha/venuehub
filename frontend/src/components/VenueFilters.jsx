import {
  BuildingIcon,
  CheckIcon,
  SlidersIcon,
  TagIcon,
  UsersIcon,
  XIcon,
} from './Icons';
import { PRICE_RANGES } from '../utils/format';
import './VenueFilters.css';

const CAPACITY_MAX = 2000;
const CAPACITY_STEP = 50;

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
  capacity = { min: 0, max: CAPACITY_MAX },
  priceRange = '',
  facilityIds = [],
  counts = {},
  onChange,
  onClear,
  mobileOpen = false,
  onClose = () => {},
}) => {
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
    (capacity.min > 0 || capacity.max < CAPACITY_MAX ? 1 : 0);

  const capacityLeft = (capacity.min / CAPACITY_MAX) * 100;
  const capacityRight = 100 - (capacity.max / CAPACITY_MAX) * 100;

  const updateCapacity = (bound, rawValue) => {
    const value = Number(rawValue);
    if (bound === 'min') {
      onChange({ capacityMin: Math.min(value, capacity.max - CAPACITY_STEP) });
    } else {
      onChange({ capacityMax: Math.max(value, capacity.min + CAPACITY_STEP) });
    }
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
            <button type="button" className="venue-filters-clear" onClick={onClear}>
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
                Capacity
              </h3>
              <span className="filter-capacity-value">
                {capacity.min} – {capacity.max >= CAPACITY_MAX ? `${CAPACITY_MAX}+` : capacity.max} guests
              </span>
            </div>

            <div className="capacity-slider">
              <div className="capacity-track" />
              <div
                className="capacity-fill"
                style={{ left: `${capacityLeft}%`, right: `${capacityRight}%` }}
              />
              <input
                type="range"
                min="0"
                max={CAPACITY_MAX}
                step={CAPACITY_STEP}
                value={capacity.min}
                onChange={(event) => updateCapacity('min', event.target.value)}
                aria-label="Minimum guest capacity"
              />
              <input
                type="range"
                min="0"
                max={CAPACITY_MAX}
                step={CAPACITY_STEP}
                value={capacity.max}
                onChange={(event) => updateCapacity('max', event.target.value)}
                aria-label="Maximum guest capacity"
              />
            </div>
            <div className="capacity-ticks">
              <span>50</span>
              <span>500+</span>
            </div>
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
          <button type="button" className="venue-filters-apply" onClick={onClose}>
            Show results{activeFilterCount > 0 ? ` (${activeFilterCount} filters)` : ''}
          </button>
        </div>
      </aside>
    </>
  );
};

export default VenueFilters;
