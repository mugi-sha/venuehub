import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import OwnerDashboard from './OwnerDashboard';
import OwnerVenueManage from './OwnerVenueManage';
import OwnerVenues from './OwnerVenues';

beforeEach(() => {
  vi.resetAllMocks();
});

vi.mock('react-router-dom', async (importOriginal) => {
  const actual = await importOriginal();
  return {
    ...actual,
    useParams: () => ({ venueId: '101' }),
    useSearchParams: () => {
      const params = new URLSearchParams('tab=photos');
      const searchParams = {
        get: (key) => params.get(key),
        has: (key) => params.has(key),
      };
      return [searchParams, () => {}];
    },
  };
});

vi.mock('../services/api', async () => {
  const mockData = {
    venue: { id: 101, name: 'Test Garden', base_price: 0, city: 'Test City', state: 'TS', is_active: true, owner_id: 2, status: 'pending' }
  };

  return {
    default: {
      get: vi.fn((url) => {
        if (url.includes('/venues/')) {
          return Promise.resolve({ data: { status: 'success', data: mockData } });
        }
        if (url.includes('/pricing')) {
          return Promise.resolve({ data: { status: 'success', data: [] } });
        }
        if (url === '/event-types') {
          return Promise.resolve({ data: { status: 'success', data: [] } });
        }
        if (url === '/facilities') {
          return Promise.resolve({ data: { status: 'success', data: [] } });
        }
        return Promise.resolve({ data: { status: 'success', data: {} } });
      }),
      post: vi.fn().mockResolvedValue({ data: { status: 'success', data: {} } }),
      put: vi.fn().mockResolvedValue({ data: { status: 'success', data: {} } }),
      patch: vi.fn().mockResolvedValue({ data: { status: 'success', data: {} } }),
      delete: vi.fn().mockResolvedValue({ data: { status: 'success', data: {} } }),
    },
  };
});

vi.mock('../utils/auth', () => ({
  isLoggedIn: () => true,
  getUser: () => ({ id: 2, role: 'venue_owner', full_name: 'Owner One' }),
  getInitials: () => 'OO',
  getToken: vi.fn(),
  logout: vi.fn(),
}));

describe('Owner venue photo upload access', () => {
  it('opens the photo manager when the manage page is deep-linked to the Photos tab', async () => {
    render(
      <MemoryRouter initialEntries={['/owner/venues/101/manage?tab=photos']}>
        <OwnerVenueManage />
      </MemoryRouter>
    );

    expect(await screen.findByTestId('venue-photo-manager')).toBeInTheDocument();
  });
});