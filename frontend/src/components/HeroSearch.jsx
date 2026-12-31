import { useState } from 'react';
import heroImage from '../assets/venue-hero.jpg';
import GuestCountInput from './GuestCountInput';
import { PRICE_RANGES } from '../utils/format';
import { validateGuestCount } from '../utils/guestCount';
import {
  CalendarIcon,
  ChevronDownIcon,
  MapPinIcon,
  SearchIcon,
  SparklesIcon,
  TagIcon,
  UsersIcon,
} from './Icons';
import './HeroSearch.css';

const EMPTY_VALUES = {
  city: '',
  event_type_id: '',
  event_date: '',
  guest_count: '',
  price_range: '',
};

const HeroSearch = ({ eventTypes = [], initialValues = {}, onSearch }) => {
  const [values, setValues] = useState(() => ({ ...EMPTY_VALUES, ...initialValues }));
  const [guestCountError, setGuestCountError] = useState('');

  const updateValue = (field, value) => {
    setValues((current) => ({ ...current, [field]: value }));
    if (field === 'guest_count') {
      setGuestCountError(validateGuestCount(value).error);
    }
  };

  const handleSubmit = (event) => {
    event.preventDefault();
    const validation = validateGuestCount(values.guest_count);
    if (!validation.valid) {
      setGuestCountError(validation.error);
      return;
    }
    if (onSearch) onSearch({ ...values, guest_count: validation.value });
  };

  return (
    <section className="venues-hero">
      <div
        className="venues-hero-bg"
        style={{ backgroundImage: `url(${heroImage})` }}
        aria-hidden="true"
      />
      <div className="venues-hero-overlay" aria-hidden="true" />

      <div className="container venues-hero-inner">
        <div className="venues-hero-copy">
          <h1>Discover Amazing Wedding Venues</h1>
          <p>Search, compare and book the perfect venue for your special day.</p>
        </div>

        <form className="hero-search-panel" onSubmit={handleSubmit}>
          <label className="hero-search-field">
            <span className="hero-search-icon"><MapPinIcon size={20} /></span>
            <span className="hero-search-text">
              <span className="hero-search-label">Location</span>
              <input
                type="text"
                value={values.city}
                onChange={(event) => updateValue('city', event.target.value)}
                placeholder="Kigali, Rwanda"
                autoComplete="off"
              />
            </span>
          </label>

          <label className="hero-search-field">
            <span className="hero-search-icon"><CalendarIcon size={20} /></span>
            <span className="hero-search-text">
              <span className="hero-search-label">Event Date</span>
              <input
                type="date"
                value={values.event_date}
                min={new Date().toISOString().split('T')[0]}
                onChange={(event) => updateValue('event_date', event.target.value)}
              />
            </span>
          </label>

          <label className="hero-search-field">
            <span className="hero-search-icon"><UsersIcon size={20} /></span>
            <span className="hero-search-text">
              <span className="hero-search-label">Number of Guests</span>
              <GuestCountInput
                value={values.guest_count}
                onChange={(value) => updateValue('guest_count', value)}
                onInvalidInput={setGuestCountError}
                placeholder="150"
                aria-label="Number of Guests"
                aria-describedby={guestCountError ? 'hero-guest-count-error' : undefined}
                aria-invalid={Boolean(guestCountError)}
              />
              {guestCountError && (
                <span id="hero-guest-count-error" className="hero-search-error" role="alert">
                  {guestCountError}
                </span>
              )}
            </span>
          </label>

          <label className="hero-search-field">
            <span className="hero-search-icon"><SparklesIcon size={20} /></span>
            <span className="hero-search-text">
              <span className="hero-search-label">Event Type</span>
              <select
                value={values.event_type_id}
                onChange={(event) => updateValue('event_type_id', event.target.value)}
              >
                <option value="">All Events</option>
                {eventTypes.map((eventType) => (
                  <option key={eventType.id} value={eventType.id}>{eventType.name}</option>
                ))}
              </select>
            </span>
            <ChevronDownIcon size={16} />
          </label>

          <label className="hero-search-field">
            <span className="hero-search-icon"><TagIcon size={20} /></span>
            <span className="hero-search-text">
              <span className="hero-search-label">Price Range</span>
              <select
                value={values.price_range}
                onChange={(event) => updateValue('price_range', event.target.value)}
              >
                <option value="">All Prices</option>
                {PRICE_RANGES.map((range) => (
                  <option key={range.value} value={range.value}>{range.heroLabel}</option>
                ))}
              </select>
            </span>
            <ChevronDownIcon size={16} />
          </label>

          <button type="submit" className="hero-search-submit">
            <SearchIcon size={18} />
            Search Venues
          </button>
        </form>
      </div>
    </section>
  );
};

export default HeroSearch;
