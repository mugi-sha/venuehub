import '@testing-library/jest-dom/vitest';
import { cleanup } from '@testing-library/react';
import { afterEach, vi } from 'vitest';

afterEach(() => {
  cleanup();
});

// jsdom does not implement object URLs; upload previews rely on them.
if (!URL.createObjectURL) {
  URL.createObjectURL = vi.fn(() => 'blob:venuehub-test-preview');
}

if (!URL.revokeObjectURL) {
  URL.revokeObjectURL = vi.fn();
}

// This jsdom/Vitest combination can expose localStorage as a plain object.
// The auth flow needs the standard Storage methods, so provide a memory shim.
if (!localStorage || typeof localStorage.setItem !== 'function') {
  const values = new Map();
  const storage = {
    getItem: (key) => (values.has(String(key)) ? values.get(String(key)) : null),
    setItem: (key, value) => values.set(String(key), String(value)),
    removeItem: (key) => values.delete(String(key)),
    clear: () => values.clear(),
    key: (index) => Array.from(values.keys())[index] ?? null,
    get length() {
      return values.size;
    },
  };

  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    writable: true,
    value: storage,
  });
}
