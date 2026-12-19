import axios from 'axios';
import { getToken, logout } from '../utils/auth';

// Base API configuration for Flask backend.
// Default to a same-origin /api path so Vite's dev proxy can reach Flask
// without hardcoded host/port mismatches during local/offline development.
const rawApiBase = (import.meta.env.VITE_API_URL || '/api').trim();
const API_BASE_URL = rawApiBase.replace(/\/+$/, '') || '/api';

const api = axios.create({
  baseURL: API_BASE_URL,
  headers: {
    'Content-Type': 'application/json',
  },
  timeout: 10000,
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

