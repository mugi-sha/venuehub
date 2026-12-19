// Storage keys. Remember Me chooses localStorage; otherwise the session store
// is used so the sign-in ends when the browser/tab session ends.
const TOKEN_KEY = 'venuehub_token';
const USER_KEY = 'venuehub_user';

const STORES = [localStorage, sessionStorage];

const clearAuthData = () => {
  STORES.forEach((store) => {
    store.removeItem(TOKEN_KEY);
    store.removeItem(USER_KEY);
  });
};

/**
 * Saves the JWT token and non-sensitive user details.
 * Passwords are never accepted or stored here.
 *
 * @param {string} token - The JWT authentication token.
 * @param {object} user - The user info object returned from backend.
 * @param {{ remember?: boolean }} options - Remember Me selection.
 */
export const saveAuthData = (token, user, options = {}) => {
  const store = options.remember === false ? sessionStorage : localStorage;
  clearAuthData();

  if (token) {
    store.setItem(TOKEN_KEY, token);
  }
  if (user) {
    // Exclude sensitive fields if any, store clean user metadata
    const userToSave = {
      id: user.id,
      email: user.email,
      full_name: user.full_name,
      role: user.role,
      phone: user.phone || '',
      onboarding_status: user.onboarding_status || null
    };
    store.setItem(USER_KEY, JSON.stringify(userToSave));
  }
};

/**
 * Retrieves the stored JWT token.
 * @returns {string|null} The token string or null if not logged in.
 */
export const getToken = () => {
  return localStorage.getItem(TOKEN_KEY) || sessionStorage.getItem(TOKEN_KEY) || null;
};

/**
 * Retrieves the stored logged-in user object.
 * @returns {object|null} The user object or null if not logged in.
 */
export const getUser = () => {
  const userJson = localStorage.getItem(USER_KEY) || sessionStorage.getItem(USER_KEY);
  if (!userJson) return null;
  try {
    return JSON.parse(userJson);
  } catch (e) {
    console.error('Error parsing stored user data:', e);
    return null;
  }
};

/**
 * Checks if the user is currently logged in.
 * @returns {boolean} True if a token and valid user object exist.
 */
export const isLoggedIn = () => {
  return Boolean(getToken() && getUser());
};

/**
 * Clears authentication data from localStorage (Logout).
 */
export const logout = () => {
  clearAuthData();
};

/**
 * True only for a venue owner whose administrator-approved account has been
 * activated. This is a UI guard only; the backend re-checks live status on
 * every protected request.
 */
export const isActiveOwner = (user = getUser()) =>
  user?.role === 'venue_owner' && user?.onboarding_status === 'active';

const OWNER_STATUS_MESSAGES = {
  application_pending: 'Your venue-owner application is pending administrator review.',
  approved: 'Your application is approved. Complete activation using the link sent by the administrator.',
  invitation_pending: 'Your venue-owner invitation is pending activation.',
  rejected: 'Your venue-owner application was not approved.',
  suspended: 'This venue-owner account has been suspended.',
  access_revoked: 'Venue-owner access has been revoked.',
};

export const getOwnerAccessMessage = (user = getUser()) =>
  OWNER_STATUS_MESSAGES[user?.onboarding_status] ||
  'You are not authorized to access venue-management pages.';

/**
 * Returns the primary landing route for a given role.
 * @param {string} role - customer | venue_owner | admin
 * @returns {string} Dashboard path for the role.
 */
export const getDashboardPath = (role) => {
  switch (role) {
    case 'admin':
      return '/admin/dashboard';
    case 'venue_owner':
      return '/owner/dashboard';
    case 'customer':
      return '/dashboard';
    default:
      return '/';
  }
};

/**
 * Human readable label for a role.
 * @param {string} role
 * @returns {string}
 */
export const getRoleLabel = (role) => {
  switch (role) {
    case 'admin':
      return 'Administrator';
    case 'venue_owner':
      return 'Venue Owner';
    case 'customer':
      return 'Customer';
    default:
      return 'Guest';
  }
};

/**
 * Returns up to two uppercase initials for a display name.
 * @param {string} name
 * @returns {string}
 */
export const getInitials = (name) => {
  if (!name || typeof name !== 'string') return 'U';
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'U';
  if (parts.length === 1) return parts[0].charAt(0).toUpperCase();
  return `${parts[0].charAt(0)}${parts[parts.length - 1].charAt(0)}`.toUpperCase();
};
