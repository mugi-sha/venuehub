import fs from 'node:fs';
import path from 'node:path';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import api from '../services/api';
import { OFFLINE_VENUES, filterOfflineVenues } from '../data/offlineCatalog';
import { GUEST_COUNT_ERROR, formatNoVenuesForGuestsMessage, validateGuestCount } from '../utils/guestCount';
import Home from './Home';
import Venues from './Venues';

vi.mock('../services/api', () => ({
  default: {
    get: vi.fn(),
    post: vi.fn(),
    delete: vi.fn(),
  },
}));

vi.mock('../context/ToastContext', () => ({
  useToast: () => ({ success: vi.fn(), error: vi.fn(), info: vi.fn(), warning: vi.fn() }),
}));

vi.mock('../hooks/useScrollReveal', () => ({
  useScrollReveal: () => {},
}));

const VENUES = [
  {
    id: 1,
    name: 'Lakeview Garden Estate',
    city: 'Kigali',
    capacity_min: 100,
    capacity_max: 450,
    base_price: 1250000,
    pricing_type: 'fixed',
    venue_type: 'outdoor',
    status: 'approved',
    average_rating: 4.8,
    review_count: 12,
    booking_count: 3,
    image_count: 1,
    facility_ids: [1],
  },
  {
    id: 2,
    name: 'Kigali Grand Ballroom',
    city: 'Kigali',
    capacity_min: 200,
    capacity_max: 800,
    base_price: 1800000,
    pricing_type: 'semi_fixed',
    venue_type: 'indoor',
    status: 'approved',
    average_rating: 4.5,
    review_count: 8,
    booking_count: 5,
    image_count: 1,
    facility_ids: [2],
  },
  {
    id: 3,
    name: 'Rubavu Terrace',
    city: 'Rubavu',
    capacity_min: 20,
    capacity_max: 90,
    base_price: 600000,
    pricing_type: 'negotiable',
    venue_type: 'outdoor',
    status: 'approved',
    average_rating: 4.2,
    review_count: 3,
    booking_count: 1,
    image_count: 1,
    facility_ids: [1],
  },
];

const LocationDisplay = () => {
  const location = useLocation();
  return <div data-testid="location">{`${location.pathname}${location.search}`}</div>;
};

const renderHome = () =>
  render(
    <MemoryRouter initialEntries={['/']}>
      <LocationDisplay />
      <Routes>
        <Route path="/" element={<Home />} />
      </Routes>
    </MemoryRouter>
  );

const renderVenues = (entry = '/venues') =>
  render(
    <MemoryRouter initialEntries={[entry]}>
      <Routes>
        <Route path="/venues" element={<Venues />} />
      </Routes>
    </MemoryRouter>
  );

const searchCalls = () =>
  api.get.mock.calls
    .filter(([url, config]) => url === '/venues/search' && config?.params && !('sort' in config.params && config.params.sort === 'name' && config.params.limit === 100 && Object.keys(config.params).length === 2))
    .map(([, config]) => config.params);

const latestSearchParams = () => {
  const calls = searchCalls();
  return calls[calls.length - 1] || null;
};

beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
  api.get.mockImplementation((url, config) => {
    if (url === '/venues/search') {
      const params = config?.params || {};
      let data = VENUES;
      if (params.guest_count) {
        const guests = Number(params.guest_count);
        data = data.filter((venue) => venue.capacity_min <= guests && venue.capacity_max >= guests);
      }
      if (params.city) {
        data = data.filter((venue) => venue.city.toLowerCase().includes(String(params.city).toLowerCase()));
      }
      if (params.pricing_type) {
        data = data.filter((venue) => String(params.pricing_type).split(',').includes(venue.pricing_type));
      }
      return Promise.resolve({ data: { status: 'success', count: data.length, total: data.length, data } });
    }
    if (url === '/event-types') {
      return Promise.resolve({
        data: {
          status: 'success',
          data: [{ id: 6, name: 'Wedding' }, { id: 5, name: 'Birthday Party' }],
        },
      });
    }
    if (url === '/facilities') {
      return Promise.resolve({ data: { status: 'success', data: [] } });
    }
    if (url === '/venues/home-stats') {
      return Promise.resolve({ data: { status: 'success', data: { approved_venues: 3, venue_owners: 2, verified_reviews: 5 } } });
    }
    return Promise.resolve({ data: { status: 'success', data: [] } });
  });
});

describe('A. Exact guest-count input on the homepage', () => {
  it('renders a single numeric Number of Guests input with exact-value constraints', () => {
    renderHome();
    const input = screen.getByRole('spinbutton', { name: 'Number of Guests' });

    expect(input).toHaveAttribute('type', 'number');
    expect(input).toHaveAttribute('min', '1');
    expect(input).toHaveAttribute('max', '10000');
    expect(input).toHaveAttribute('step', '1');
    expect(input).toHaveAttribute('placeholder', '150');
    expect(screen.queryByRole('combobox', { name: /guest capacity/i })).not.toBeInTheDocument();
    expect(screen.queryByText(/1–50 guests|51–100 guests|500\+ guests/)).not.toBeInTheDocument();
  });

  it('sends an exact guest_count and preserves every other homepage field', async () => {
    renderHome();
    await screen.findByRole('option', { name: 'Wedding' });

    fireEvent.change(screen.getByRole('combobox', { name: /Event type/i }), { target: { value: '6' } });
    fireEvent.change(screen.getByLabelText(/Location \/ city/i), { target: { value: 'Kigali' } });
    fireEvent.change(screen.getByLabelText(/Event date/i), { target: { value: '2027-06-15' } });
    fireEvent.change(screen.getByRole('spinbutton', { name: 'Number of Guests' }), { target: { value: '150' } });
    fireEvent.change(screen.getByRole('combobox', { name: /Maximum budget/i }), { target: { value: '2000000' } });
    fireEvent.click(screen.getByRole('button', { name: /Search Venues/i }));

    expect(screen.getByTestId('location')).toHaveTextContent(
      '/venues?event_type_id=6&city=Kigali&event_date=2027-06-15&guest_count=150&max_budget=2000000'
    );
  });
});

describe('B & C. Validation and friendly error messages', () => {
  it('validates guest count values and rejects non-integers, non-positive and excessive values', () => {
    expect(validateGuestCount('150')).toEqual({ valid: true, value: '150', error: '' });
    expect(validateGuestCount(' 250 ')).toEqual({ valid: true, value: '250', error: '' });
    expect(validateGuestCount('')).toEqual({ valid: true, value: '', error: '' });
    for (const invalid of ['0', '-5', '12.5', 'abc', '10001', '999999999', '1e3']) {
      expect(validateGuestCount(invalid)).toEqual({ valid: false, value: '', error: GUEST_COUNT_ERROR });
    }
  });

  it('blocks disallowed keystrokes and shows a friendly message on the homepage', () => {
    renderHome();
    const input = screen.getByRole('spinbutton', { name: 'Number of Guests' });

    fireEvent.keyDown(input, { key: 'a' });
    expect(screen.getByRole('alert')).toHaveTextContent(GUEST_COUNT_ERROR);
    expect(input).toHaveAttribute('aria-invalid', 'true');

    fireEvent.keyDown(input, { key: '.' });
    expect(screen.getByRole('alert')).toHaveTextContent(GUEST_COUNT_ERROR);

    fireEvent.change(input, { target: { value: '0' } });
    fireEvent.click(screen.getByRole('button', { name: /Search Venues/i }));
    expect(screen.getByTestId('location')).toHaveTextContent('/');
  });

  it('rejects pasted invalid values and blocks form submission with 0 or excessive guest counts', () => {
    renderHome();
    const input = screen.getByRole('spinbutton', { name: 'Number of Guests' });

    fireEvent.paste(input, { clipboardData: { getData: () => '150.5' } });
    expect(screen.getByRole('alert')).toHaveTextContent(GUEST_COUNT_ERROR);

    fireEvent.change(input, { target: { value: '10001' } });
    fireEvent.click(screen.getByRole('button', { name: /Search Venues/i }));
    expect(screen.getByTestId('location')).toHaveTextContent('/');
  });

  it('shows a friendly validation error for an invalid guest_count in the URL', async () => {
    renderVenues('/venues?guest_count=0');
    expect(await screen.findByRole('alert')).toHaveTextContent(GUEST_COUNT_ERROR);
    expect(latestSearchParams()).not.toHaveProperty('guest_count');
  });
});

describe('D & B. Empty guest count and exact API filtering', () => {
  it('preserves browse behavior when no guest count is entered', async () => {
    renderHome();
    fireEvent.click(screen.getByRole('button', { name: /Search Venues/i }));
    expect(screen.getByTestId('location')).toHaveTextContent('/venues');
  });

  it('requests exact guest_count and omits legacy range parameters', async () => {
    renderVenues('/venues?guest_count=150');
    await waitFor(() => expect(latestSearchParams()).toMatchObject({ guest_count: '150' }));

    const params = latestSearchParams();
    expect(params).not.toHaveProperty('capacity_min');
    expect(params).not.toHaveProperty('capacity_max');
    expect(await screen.findByText('Lakeview Garden Estate')).toBeInTheDocument();
    expect(screen.queryByText('Kigali Grand Ballroom')).not.toBeInTheDocument();
    expect(screen.queryByText('Rubavu Terrace')).not.toBeInTheDocument();
  });

  it('shows a clear empty-state message mentioning the requested guest count', async () => {
    renderVenues('/venues?guest_count=9999');
    expect(await screen.findByText(formatNoVenuesForGuestsMessage(9999))).toBeInTheDocument();
  });

  it('offline catalog fallback filters by both capacity bounds', () => {
    const result = filterOfflineVenues(OFFLINE_VENUES, { guestCount: '150' });
    expect(result.length).toBeGreaterThan(0);
    result.forEach((venue) => {
      expect(venue.capacity_min).toBeLessThanOrEqual(150);
      expect(venue.capacity_max).toBeGreaterThanOrEqual(150);
    });
    expect(filterOfflineVenues(OFFLINE_VENUES, { guestCount: '9999' })).toHaveLength(0);
  });
});

describe('E & F. Combined filters and shared sidebar state', () => {
  it('keeps guest_count alongside location, date, event type, price, pricing, facilities and sorting', async () => {
    renderVenues('/venues?city=Kigali&event_date=2027-06-15&event_type_id=6&guest_count=150&price_range=1m_2m&pricing_type=fixed&facility_ids=1&sort=price_low');
    await waitFor(() => expect(latestSearchParams()).toMatchObject({
      city: 'Kigali',
      event_date: '2027-06-15',
      event_type_id: '6',
      guest_count: '150',
      min_price: 1000000,
      max_price: 2000000,
      pricing_type: 'fixed',
      facility_ids: '1',
      sort: 'price_low',
      limit: 100,
    }));

    fireEvent.change(screen.getByLabelText('Sort venues'), { target: { value: 'rating' } });
    await waitFor(() => expect(latestSearchParams()).toMatchObject({
      guest_count: '150',
      sort: 'rating',
      city: 'Kigali',
      event_date: '2027-06-15',
      event_type_id: '6',
    }));
  });

  it('replaces the sidebar capacity range slider with a shared exact guest-count input', async () => {
    renderVenues('/venues?guest_count=150');
    await waitFor(() => expect(latestSearchParams()).toMatchObject({ guest_count: '150' }));

    expect(document.querySelector('input[type="range"]')).toBeNull();
    expect(screen.queryByText(/Capacity/)).not.toBeInTheDocument();
    expect(screen.getAllByText('Number of Guests')).toHaveLength(2);

    const guestInputs = screen.getAllByRole('spinbutton', { name: 'Number of Guests' });
    const heroInput = guestInputs[0];
    const sidebarInput = guestInputs[1];
    expect(sidebarInput).toHaveValue(150);
    expect(heroInput).toHaveValue(150);

    fireEvent.change(sidebarInput, { target: { value: '250' } });
    await waitFor(() => expect(latestSearchParams()).toMatchObject({ guest_count: '250' }));
    expect(screen.getAllByRole('spinbutton', { name: 'Number of Guests' }).every((input) => Number(input.value) === 250)).toBe(true);

    fireEvent.click(screen.getAllByRole('button', { name: /Clear All/i })[0]);
    await waitFor(() => expect(latestSearchParams()).not.toHaveProperty('guest_count'));
    expect(screen.getAllByRole('spinbutton', { name: 'Number of Guests' }).every((input) => input.value === '')).toBe(true);
  });

  it('applies mobile filters without submitting an invalid guest count', async () => {
    renderVenues('/venues');
    fireEvent.click(screen.getByText(/^Filters$/i));
    const sidebarInput = screen.getAllByRole('spinbutton', { name: 'Number of Guests' })[1];

    fireEvent.change(sidebarInput, { target: { value: '0' } });
    expect(screen.getAllByRole('alert').some((node) => node.textContent?.includes('whole number'))).toBe(true);

    fireEvent.click(screen.getByText(/Apply Filters/i));
    expect(latestSearchParams()).not.toHaveProperty('guest_count');

    fireEvent.change(sidebarInput, { target: { value: '150' } });
    fireEvent.click(screen.getByText(/Apply Filters/i));
    await waitFor(() => expect(latestSearchParams()).toMatchObject({ guest_count: '150' }));
  });
});

describe('G & H. Responsive styling and regression coverage', () => {
  it('keeps responsive search layouts and error styling in CSS', () => {
    const root = path.resolve(__dirname, '../..');
    const homeCss = fs.readFileSync(path.join(root, 'src/pages/Home.css'), 'utf8');
    const heroCss = fs.readFileSync(path.join(root, 'src/components/HeroSearch.css'), 'utf8');
    const filterCss = fs.readFileSync(path.join(root, 'src/components/VenueFilters.css'), 'utf8');

    expect(homeCss).toContain('.home-search-grid');
    expect(homeCss).toContain('.home-field-error');
    expect(homeCss).toMatch(/@media \(max-width: 700px\)/);
    expect(heroCss).toContain('.hero-search-error');
    expect(heroCss).toMatch(/@media \(max-width: 520px\)/);
    expect(filterCss).toContain('.filter-guest-count-input');
    expect(filterCss).not.toContain('.capacity-slider');
  });

  it('preserves sorting, pagination, comparison and favorites controls on the venues page', async () => {
    renderVenues('/venues?guest_count=150');
    await waitFor(() => expect(latestSearchParams()).toMatchObject({ guest_count: '150' }));

    expect(screen.getByRole('combobox', { name: 'Sort venues' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Clear all filters/i })).toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: /comparison/i }).length).toBeGreaterThan(0);
    expect(screen.getAllByRole('button', { name: /favorites|Save venue/i }).length).toBeGreaterThan(0);
  });
});
