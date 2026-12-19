import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import api from '../services/api';
import ProtectedRoute from '../components/ProtectedRoute';
import AdminOwners from './AdminOwners';
import OwnerActivation from './OwnerActivation';
import OwnerApply from './OwnerApply';

vi.mock('../services/api', () => ({
  default: {
    get: vi.fn(),
    post: vi.fn(),
    put: vi.fn(),
  },
}));

const STORAGE_KEYS = ['venuehub_token', 'venuehub_user'];

const clearStorage = () => {
  STORAGE_KEYS.forEach((key) => {
    localStorage.removeItem(key);
    sessionStorage.removeItem(key);
  });
};

const setSession = (user) => {
  localStorage.setItem('venuehub_token', 'test-token');
  localStorage.setItem('venuehub_user', JSON.stringify(user));
};

const submitForm = (container) => {
  fireEvent.submit(container.querySelector('form'));
};

const fillApplyForm = () => {
  fireEvent.change(screen.getByLabelText('Full name'), { target: { value: 'New Owner' } });
  fireEvent.change(screen.getByLabelText('Email address'), { target: { value: 'new-owner@example.com' } });
  fireEvent.change(screen.getByLabelText('Phone number'), { target: { value: '0788123456' } });
  fireEvent.change(screen.getByLabelText('Create password'), { target: { value: 'OwnerPass123!' } });
  fireEvent.change(screen.getByLabelText('Business name'), { target: { value: 'New Owner Venues' } });
  fireEvent.change(screen.getByLabelText('Business address'), { target: { value: 'KG 123 St' } });
  fireEvent.change(screen.getByLabelText('City'), { target: { value: 'Kigali' } });
};

const pendingApplication = {
  id: 7,
  user_id: 2,
  full_name: 'Owner One',
  email: 'owner1@example.com',
  business_name: 'Owner One Venues',
  city: 'Kigali',
  status: 'pending',
  onboarding_status: 'application_pending',
  venue_count: 0,
};

const activeApplication = {
  ...pendingApplication,
  status: 'activated',
  onboarding_status: 'active',
  venue_count: 2,
};

const renderAdminOwners = () =>
  render(
    <MemoryRouter initialEntries={['/admin/owners']}>
      <AdminOwners />
    </MemoryRouter>
  );

const stubAdminApi = (application) => {
  vi.mocked(api.get).mockImplementation((url) => {
    if (String(url).includes('/owner-applications/stats')) {
      return Promise.resolve({
        data: {
          status: 'success',
          data: {
            total_applications: 1,
            pending_applications: application.status === 'pending' ? 1 : 0,
            approved_owners: application.onboarding_status === 'active' ? 1 : 0,
            active_owners: application.onboarding_status === 'active' ? 1 : 0,
            suspended_owners: 0,
            rejected_applications: 0,
            revoked_accounts: 0,
          },
        },
      });
    }
    if (String(url).startsWith('/admin/owner-applications?')) {
      return Promise.resolve({ data: { status: 'success', data: [application] } });
    }
    return Promise.resolve({ data: { status: 'success', data: [] } });
  });
};

afterEach(() => {
  vi.restoreAllMocks();
});

beforeEach(() => {
  clearStorage();
  vi.clearAllMocks();
  vi.mocked(api.post).mockResolvedValue({
    data: { status: 'success', message: 'Action completed.', data: {} },
  });
});

describe('owner application and activation', () => {
  it('submits an application through the administrator-controlled endpoint', async () => {
    const { container } = render(
      <MemoryRouter initialEntries={['/owner/apply']}>
        <OwnerApply />
      </MemoryRouter>
    );
    fillApplyForm();
    submitForm(container);

    await waitFor(() => expect(api.post).toHaveBeenCalledTimes(1));
    expect(api.post).toHaveBeenCalledWith('/owner-applications', expect.objectContaining({
      full_name: 'New Owner',
      email: 'new-owner@example.com',
      business_name: 'New Owner Venues',
      city: 'Kigali',
    }));
    expect(await screen.findByText(/Application received/)).toBeInTheDocument();
  });

  it('activates an approved owner with the token from the URL', async () => {
    const { container } = render(
      <MemoryRouter initialEntries={['/owner/activate?token=activation-token']}>
        <OwnerActivation />
      </MemoryRouter>
    );

    fireEvent.change(screen.getByLabelText('New password'), {
      target: { value: 'OwnerPass123!' },
    });
    fireEvent.change(screen.getByLabelText('Confirm password'), {
      target: { value: 'OwnerPass123!' },
    });
    submitForm(container);

    await waitFor(() => expect(api.post).toHaveBeenCalledWith('/owner-applications/activate', {
      token: 'activation-token',
      password: 'OwnerPass123!',
    }));
    expect(await screen.findByText(/Account activated/)).toBeInTheDocument();
  });

  it('does not call the API when activation passwords do not match', async () => {
    const { container } = render(
      <MemoryRouter initialEntries={['/owner/activate?token=activation-token']}>
        <OwnerActivation />
      </MemoryRouter>
    );

    fireEvent.change(screen.getByLabelText('New password'), { target: { value: 'OwnerPass123!' } });
    fireEvent.change(screen.getByLabelText('Confirm password'), { target: { value: 'Different123!' } });
    submitForm(container);

    expect(await screen.findByRole('alert')).toHaveTextContent('Passwords do not match');
    expect(api.post).not.toHaveBeenCalled();
  });
});

describe('owner route guards', () => {
  it('blocks a suspended owner even when the browser still has a JWT', () => {
    setSession({
      id: 2,
      role: 'venue_owner',
      full_name: 'Suspended Owner',
      onboarding_status: 'suspended',
    });

    render(
      <MemoryRouter initialEntries={['/owner/dashboard']}>
        <Routes>
          <Route
            path="/owner/dashboard"
            element={
              <ProtectedRoute roles={['venue_owner']}>
                <div>Protected owner content</div>
              </ProtectedRoute>
            }
          />
        </Routes>
      </MemoryRouter>
    );

    expect(screen.getByText('Account suspended')).toBeInTheDocument();
    expect(screen.getByText(/has been suspended/)).toBeInTheDocument();
    expect(screen.queryByText('Protected owner content')).not.toBeInTheDocument();
  });

  it('allows an approved and activated owner into owner routes', () => {
    setSession({
      id: 2,
      role: 'venue_owner',
      full_name: 'Active Owner',
      onboarding_status: 'active',
    });

    render(
      <MemoryRouter initialEntries={['/owner/dashboard']}>
        <Routes>
          <Route
            path="/owner/dashboard"
            element={
              <ProtectedRoute roles={['venue_owner']}>
                <div>Protected owner content</div>
              </ProtectedRoute>
            }
          />
        </Routes>
      </MemoryRouter>
    );

    expect(screen.getByText('Protected owner content')).toBeInTheDocument();
  });
});

describe('administrator owner access controls', () => {
  it('loads onboarding counts and applications', async () => {
    stubAdminApi(pendingApplication);
    renderAdminOwners();

    expect(await screen.findByText('Owner One')).toBeInTheDocument();
    expect(screen.getByText('Total applications')).toBeInTheDocument();
    expect(screen.getByText('Pending')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Approve' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Reject' })).toBeInTheDocument();
  });

  it('requires confirmation before approving an application', async () => {
    stubAdminApi(pendingApplication);
    vi.spyOn(window, 'confirm').mockReturnValue(false);
    renderAdminOwners();

    fireEvent.click(await screen.findByRole('button', { name: 'Approve' }));

    expect(window.confirm).toHaveBeenCalled();
    expect(api.post).not.toHaveBeenCalled();
  });

  it('approves an application and exposes the activation link when confirmed', async () => {
    stubAdminApi(pendingApplication);
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    vi.mocked(api.post).mockResolvedValue({
      data: {
        status: 'success',
        message: 'Application approved.',
        data: { activation_link: 'http://localhost/owner/activate?token=secure' },
      },
    });
    renderAdminOwners();

    fireEvent.click(await screen.findByRole('button', { name: 'Approve' }));

    await waitFor(() => expect(api.post).toHaveBeenCalledWith(
      '/admin/owner-applications/7/approve',
      {}
    ));
    expect((await screen.findAllByText(/secure/)).length).toBeGreaterThan(0);
  });

  it('requires a reason and confirmation before suspending an active owner', async () => {
    stubAdminApi(activeApplication);
    vi.spyOn(window, 'prompt').mockReturnValue('Verification follow-up');
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    renderAdminOwners();

    fireEvent.click(await screen.findByRole('button', { name: 'Suspend' }));

    await waitFor(() => expect(api.post).toHaveBeenCalledWith(
      '/admin/owners/2/suspend',
      { reason: 'Verification follow-up' }
    ));
  });
});
