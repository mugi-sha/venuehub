import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import './Toast.css';

const ToastContext = createContext(null);

const DEFAULT_DURATION = 4200;

const ICONS = {
  success: '✓',
  error: '×',
  warning: '!',
  info: 'i',
};

export const ToastProvider = ({ children }) => {
  const [toasts, setToasts] = useState([]);
  const timersRef = useRef(new Map());
  const counterRef = useRef(0);

  const dismiss = useCallback((id) => {
    const timer = timersRef.current.get(id);
    if (timer) {
      clearTimeout(timer);
      timersRef.current.delete(id);
    }
    setToasts((prev) => prev.filter((toast) => toast.id !== id));
  }, []);

  const push = useCallback(
    (message, type = 'info', options = {}) => {
      if (!message) return null;
      const id = ++counterRef.current;
      const duration = options.duration ?? DEFAULT_DURATION;
      const toast = {
        id,
        message,
        type: ICONS[type] ? type : 'info',
        title: options.title || '',
      };

      setToasts((prev) => [...prev.slice(-4), toast]);

      if (duration > 0) {
        const timer = setTimeout(() => dismiss(id), duration);
        timersRef.current.set(id, timer);
      }

      return id;
    },
    [dismiss]
  );

  const toast = useMemo(
    () => ({
      success: (message, options) => push(message, 'success', options),
      error: (message, options) => push(message, 'error', options),
      warning: (message, options) => push(message, 'warning', options),
      info: (message, options) => push(message, 'info', options),
      dismiss,
    }),
    [push, dismiss]
  );

  useEffect(() => {
    const timers = timersRef.current;
    return () => {
      timers.forEach((timer) => clearTimeout(timer));
      timers.clear();
    };
  }, []);

  return (
    <ToastContext.Provider value={toast}>
      {children}
      {typeof document !== 'undefined' &&
        createPortal(
          <div className="toast-viewport" role="region" aria-label="Notifications">
            <div className="toast-stack" aria-live="polite" aria-atomic="false">
              {toasts.map((item) => (
                <div
                  key={item.id}
                  className={`app-toast app-toast-${item.type}`}
                  role={item.type === 'error' ? 'alert' : 'status'}
                >
                  <span className="app-toast-icon" aria-hidden="true">
                    {ICONS[item.type]}
                  </span>
                  <div className="app-toast-content">
                    {item.title && <strong className="app-toast-title">{item.title}</strong>}
                    <span className="app-toast-message">{item.message}</span>
                  </div>
                  <button
                    type="button"
                    className="app-toast-close"
                    onClick={() => dismiss(item.id)}
                    aria-label="Dismiss notification"
                  >
                    ×
                  </button>
                  <span className="app-toast-progress" aria-hidden="true" />
                </div>
              ))}
            </div>
          </div>,
          document.body
        )}
    </ToastContext.Provider>
  );
};

export const useToast = () => {
  const context = useContext(ToastContext);
  if (!context) {
    throw new Error('useToast must be used within a ToastProvider');
  }
  return context;
};

export default ToastContext;
