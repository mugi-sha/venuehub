import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import api from '../services/api';
import MyBookings from './MyBookings';

vi.mock('../services/api', () => ({
  default: {
    get: vi.fn(),
    post: vi.fn(),
  },
}));

vi.mock('../utils/auth', () => ({
  isLoggedIn: () => true,
  getUser: () => ({ id: 4, role: 'customer', full_name: 'Customer One' }),
  logout: vi.fn(),
}));

vi.mock('../components/CustomerShell', () => ({
  default: ({ children }) => <div data-testid="customer-shell">{children}</div>,
}));

const confirmedBooking = {
  id: 7,
  venue_id: 101,
  venue_name: 'Test Garden',
  venue_city: 'Kigali',
  primary_image_url: '/offline/grand-ballroom.jpg',
  event_date: '2030-07-01',
  guest_count: 100,
  total_amount: 300000,
  advance_paid: 0,
  status: 'confirmed',
  created_at: '2026-12-01 10:00:00',
  updated_at: '2026-12-01 10:00:00',
};

const renderMyBookings = () =>
  render(
    <MemoryRouter>
      <MyBookings />
    </MemoryRouter>
  );

beforeEach(() => {
  window.scrollTo = vi.fn();
  vi.mocked(api.get).mockImplementation((url) => {
    if (url === '/bookings/my') {
      return Promise.resolve({ data: { status: 'success', data: [confirmedBooking] } });
    }
    return Promise.resolve({ data: { status: 'success', data: [] } });
  });
  vi.mocked(api.post).mockResolvedValue({
    data: {
      status: 'success',
      message: 'Booking cancelled successfully',
      data: { id: 7, status: 'cancelled' },
    },
  });
});

describe('MyBookings booking lifecycle', () => {
  it('sends a cancellation reason through the booking cancel endpoint', async () => {
    renderMyBookings();

    fireEvent.click(await screen.findByRole('button', { name: /Cancel booking/i }));
    fireEvent.change(await screen.findByLabelText('Reason (optional)'), {
      target: { value: 'Plans changed' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Confirm cancellation/i }));

    await waitFor(() => {
      expect(api.post).toHaveBeenCalledWith('/bookings/7/cancel', { reason: 'Plans changed' });
    });
    expect(await screen.findByText(/Booking cancelled successfully/i)).toBeInTheDocument();
  });
});
