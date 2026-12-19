import { createContext, useEffect, useMemo } from 'react';

const ThemeContext = createContext(null);

/**
 * WeBook now ships with a single, permanent dark theme.
 * The context is kept for backwards compatibility, but theme switching
 * is intentionally disabled so the interface can never fall back to light.
 */
export const ThemeProvider = ({ children }) => {
  useEffect(() => {
    const root = document.documentElement;
    root.setAttribute('data-theme', 'dark');
    root.style.colorScheme = 'dark';
    try {
      localStorage.removeItem('venuehub_theme');
    } catch {
      /* storage unavailable */
    }
  }, []);

  const value = useMemo(
    () => ({
      theme: 'dark',
      isDark: true,
      setTheme: () => {},
      toggleTheme: () => {},
    }),
    []
  );

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
};

export default ThemeContext;
