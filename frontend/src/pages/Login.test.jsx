import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import api from '../services/api';
import Login from './Login';

vi.mock('../services/api', () => ({
  default: {
    get: vi.fn(),
    post: vi.fn(),
  },
}));

vi.mock('../context/ToastContext', () => ({
  useToast: () => ({ success: vi.fn(), error: vi.fn(), info: vi.fn() }),
}));

const renderLogin = () =>
  render(
    <MemoryRouter initialEntries={['/login']}>
      <Routes>
        <Route path="/login" element={<Login />} />
        <Route path="/dashboard" element={<div>Customer dashboard</div>} />
        <Route path="/admin/dashboard" element={<div>Admin dashboard</div>} />
      </Routes>
    </MemoryRouter>
  );

const completeForm = (email, password) => {
  fireEvent.change(screen.getByLabelText('Email Address'), { target: { value: email } });
  fireEvent.change(screen.getByLabelText('Password'), { target: { value: password } });
};

const AUTH_KEYS = ['venuehub_token', 'venuehub_user'];

beforeEach(() => {
  AUTH_KEYS.forEach((key) => {
    localStorage.removeItem(key);
    sessionStorage.removeItem(key);
  });

  vi.mocked(api.get).mockResolvedValue({
    data: {
      status: 'success',
      data: { image_url: '/uploads/seed/grand-ballroom.jpg' },
    },
  });
  vi.mocked(api.post).mockResolvedValue({
    data: {
      status: 'success',
      token: 'test-token',
      user: {
        id: 5,
        email: 'admin@venuehub.rw',
        role: 'admin',
        full_name: 'WeBook Admin',
      },
    },
  });
});

describe('Login', () => {
  it('loads the login photograph from the database-backed API', async () => {
    const { container } = renderLogin();

    expect(api.get).toHaveBeenCalledWith('/venues/login-background');
    await waitFor(() => {
      expect(container.querySelector('.login-photo').style.backgroundImage).toContain(
        '/offline/grand-ballroom.jpg'
      );
    });

    expect(screen.getByRole('button', { name: 'Customer' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('button', { name: 'Venue Owner' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Administrator' })).toBeInTheDocument();
  });

  it('authenticates through the existing API and redirects by actual role', async () => {
    renderLogin();
    fireEvent.click(screen.getByRole('button', { name: 'Administrator' }));
    completeForm('admin@venuehub.rw', 'Admin@123');
    fireEvent.click(screen.getByRole('button', { name: /Sign In/ }));

    expect(await screen.findByText('Admin dashboard')).toBeInTheDocument();
    expect(api.post).toHaveBeenCalledWith('/auth/login', {
      email: 'admin@venuehub.rw',
      password: 'Admin@123',
    });
    expect(localStorage.getItem('venuehub_token')).toBe('test-token');
  });

  it('refuses to create a session when the account role does not match', async () => {
    vi.mocked(api.post).mockResolvedValue({
      data: {
        status: 'success',
        token: 'customer-token',
        user: { id: 4, email: 'customer@venuehub.rw', role: 'customer' },
      },
    });

    renderLogin();
    fireEvent.click(screen.getByRole('button', { name: 'Administrator' }));
    completeForm('customer@venuehub.rw', 'Customer@123');
    fireEvent.click(screen.getByRole('button', { name: /Sign In/ }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Customer account');
    expect(localStorage.getItem('venuehub_token')).toBeNull();
    expect(sessionStorage.getItem('venuehub_token')).toBeNull();
  });

  it('uses session storage when Remember Me is unchecked', async () => {
    vi.mocked(api.post).mockResolvedValue({
      data: {
        status: 'success',
        token: 'session-token',
        user: { id: 4, email: 'customer@venuehub.rw', role: 'customer' },
      },
    });

    renderLogin();
    fireEvent.click(screen.getByLabelText('Remember Me'));
    completeForm('customer@venuehub.rw', 'Customer@123');
    fireEvent.click(screen.getByRole('button', { name: /Sign In/ }));

    expect(await screen.findByText('Customer dashboard')).toBeInTheDocument();
    expect(sessionStorage.getItem('venuehub_token')).toBe('session-token');
    expect(localStorage.getItem('venuehub_token')).toBeNull();
  });

  it('shows validation errors before calling the API', async () => {
    renderLogin();
    fireEvent.click(screen.getByRole('button', { name: /Sign In/ }));

    expect(await screen.findByText('Enter your email address.')).toBeInTheDocument();
    expect(screen.getByText('Enter your password.')).toBeInTheDocument();
    expect(api.post).not.toHaveBeenCalled();
  });
});
