import axios from 'axios';
import { getToken, logout } from '../utils/auth';

// Base API configuration for Flask backend.
// Default to a same-origin /api path so Vite's dev proxy can reach Flask
// without hardcoded host/port mismatches during local/offline development.
// All Flask blueprints are mounted under /api, so an absolute VITE_API_URL
// such as https://venuehub-api.onrender.com is normalized to .../api. This
// keeps existing deployments working whether or not /api was included.
export const resolveApiBaseUrl = (rawValue) => {
  const trimmed = String(rawValue || '').trim().replace(/\/+$/, '');
  if (!trimmed) return '/api';
  if (/^https?:\/\//i.test(trimmed) && !/\/api$/i.test(trimmed)) {
    return `${trimmed}/api`;
  }
  return trimmed;
};

export const API_BASE_URL = resolveApiBaseUrl(import.meta.env.VITE_API_URL);

const api = axios.create({
  baseURL: API_BASE_URL,
  headers: {
    'Content-Type': 'application/json',
  },
  // Free-tier hosts can take longer than 10s to wake from sleep.
  timeout: 30000,
});

// Request interceptor to attach Authorization JWT token if logged in
api.interceptors.request.use((config) => {
  const token = getToken();
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

// Response interceptor: gracefully sign out when the JWT expires or is invalid.
api.interceptors.response.use(
  (response) => response,
  (error) => {
    const status = error.response?.status;
    const url = error.config?.url || '';
    const isAuthRequest = url.includes('/auth/login') || url.includes('/auth/register');

    if (status === 401 && !isAuthRequest && getToken()) {
      logout();
      window.dispatchEvent(new Event('authChanged'));

      if (!window.location.pathname.startsWith('/login')) {
        window.location.href = '/login?expired=1';
      }
    }

    return Promise.reject(error);
  }
);

export default api;

