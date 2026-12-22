import { describe, expect, it } from 'vitest';
import { resolveApiBaseUrl } from './api';

describe('resolveApiBaseUrl', () => {
  it('defaults to the same-origin /api proxy path', () => {
    expect(resolveApiBaseUrl('')).toBe('/api');
    expect(resolveApiBaseUrl(undefined)).toBe('/api');
  });

  it('keeps relative /api bases unchanged', () => {
    expect(resolveApiBaseUrl('/api')).toBe('/api');
    expect(resolveApiBaseUrl('/api/')).toBe('/api');
  });

  it('appends /api to absolute backend origins missing it', () => {
    expect(resolveApiBaseUrl('https://venuehub-api.onrender.com')).toBe(
      'https://venuehub-api.onrender.com/api'
    );
    expect(resolveApiBaseUrl('https://venuehub-api.onrender.com/')).toBe(
      'https://venuehub-api.onrender.com/api'
    );
  });

  it('does not duplicate /api when already configured', () => {
    expect(resolveApiBaseUrl('https://venuehub-api.onrender.com/api')).toBe(
      'https://venuehub-api.onrender.com/api'
    );
    expect(resolveApiBaseUrl('https://venuehub-api.onrender.com/api/')).toBe(
      'https://venuehub-api.onrender.com/api'
    );
  });
});
