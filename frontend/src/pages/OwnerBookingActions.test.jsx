import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import api from '../services/api';
import OwnerBookings from './OwnerBookings';

vi.mock('../services/api', () => ({
  default: {
    get: vi.fn(),
    post: vi.fn(),
  },
}));

vi.mock('../utils/auth', () => ({
  isLoggedIn: () => true,
  getUser: () => ({ id: 2, role: 'venue_owner', full_name: 'Owner One' }),
  logout: vi.fn(),
}));

const ownerVenue = {
  id: 101,
  name: 'Test Garden',
  city: 'Kigali',
};

const confirmedBooking = {
  id: 8,
  venue_id: 101,
  customer_id: 4,
  customer_name: 'Customer One',
  customer_phone: '+250700000004',
  event_date: '2030-08-01',
  guest_count: 120,
  total_amount: 420000,
  advance_paid: 0,
  status: 'confirmed',
  created_at: '2026-12-01 10:00:00',
  updated_at: '2026-12-01 10:00:00',
};

const renderOwnerBookings = () =>
  render(
    <MemoryRouter>
      <OwnerBookings />
    </MemoryRouter>
  );

beforeEach(() => {
  window.scrollTo = vi.fn();
  vi.mocked(api.get).mockImplementation((url) => {
    if (url === '/venues/my') {
      return Promise.resolve({ data: { status: 'success', data: [ownerVenue] } });
    }
    if (url === '/venues/101/bookings') {
      return Promise.resolve({ data: { status: 'success', data: [confirmedBooking] } });
    }
    return Promise.resolve({ data: { status: 'success', data: [] } });
  });
  vi.mocked(api.post).mockResolvedValue({
    data: {
      status: 'success',
      message: 'Booking marked as completed',
      data: { id: 8, status: 'completed' },
    },
  });
});

describe('OwnerBookings booking lifecycle', () => {
  it('marks a confirmed booking complete through the lifecycle endpoint', async () => {
    renderOwnerBookings();

    fireEvent.click(await screen.findByRole('button', { name: /Mark complete/i }));

    await waitFor(() => {
      expect(api.post).toHaveBeenCalledWith('/bookings/8/complete', {});
    });
    expect(await screen.findByText(/Booking marked as completed/i)).toBeInTheDocument();
  });

  it('sends the prompted cancellation reason through the cancel endpoint', async () => {
    const promptSpy = vi.spyOn(window, 'prompt').mockReturnValue('Schedule conflict');
    renderOwnerBookings();

    fireEvent.click(await screen.findByRole('button', { name: /^Cancel$/i }));

    await waitFor(() => {
      expect(api.post).toHaveBeenCalledWith('/bookings/8/cancel', { reason: 'Schedule conflict' });
    });
    expect(promptSpy).toHaveBeenCalled();
  });
});
