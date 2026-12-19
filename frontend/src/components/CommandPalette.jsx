import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate } from 'react-router-dom';
import { getDashboardPath, getUser, isLoggedIn, logout } from '../utils/auth';
import { useToast } from '../context/ToastContext';
import './CommandPalette.css';

const CommandPalette = () => {
  const navigate = useNavigate();
  const toast = useToast();

  const [isOpen, setIsOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef(null);

  const authed = isLoggedIn();
  const user = getUser();
  const role = user?.role;

  const close = useCallback(() => {
    setIsOpen(false);
    setQuery('');
    setActiveIndex(0);
  }, []);

  const commands = useMemo(() => {
    const list = [
      { id: 'home', label: 'Go to Home', group: 'Navigate', hint: 'Home', keywords: 'landing start', run: () => navigate('/') },
      { id: 'venues', label: 'Explore all venues', group: 'Navigate', hint: 'Catalog', keywords: 'search discover catalog', run: () => navigate('/venues') },
      { id: 'compare', label: 'Compare selected venues', group: 'Navigate', hint: 'Compare', keywords: 'side by side', run: () => navigate('/compare') },
    ];

    if (authed) {
      list.push({
        id: 'dashboard',
        label: 'Open my dashboard',
        group: 'Navigate',
        hint: 'Dashboard',
        keywords: 'overview home panel',
        run: () => navigate(getDashboardPath(role)),
      });

      if (role === 'customer') {
        list.push(
          { id: 'quotations', label: 'My quotation requests', group: 'Navigate', hint: 'Quotations', keywords: 'quotes requests', run: () => navigate('/dashboard/quotations') },
          { id: 'bookings', label: 'My bookings', group: 'Navigate', hint: 'Bookings', keywords: 'events reservations', run: () => navigate('/dashboard/bookings') },
          { id: 'wishlist', label: 'Open my wishlist', group: 'Navigate', hint: 'Wishlist', keywords: 'saved favourites favorites', run: () => navigate('/dashboard/wishlist') }
        );
      }

      if (role === 'venue_owner') {
        list.push(
          { id: 'owner-venues', label: 'Manage my venues', group: 'Navigate', hint: 'Venues', keywords: 'owner listings', run: () => navigate('/owner/venues') },
          { id: 'owner-quotations', label: 'Incoming quotations', group: 'Navigate', hint: 'Quotations', keywords: 'owner quotes responses', run: () => navigate('/owner/quotations') },
          { id: 'owner-bookings', label: 'Venue bookings', group: 'Navigate', hint: 'Bookings', keywords: 'owner reservations', run: () => navigate('/owner/bookings') }
        );
      }

      if (role === 'admin') {
        list.push(
          { id: 'admin-users', label: 'Manage users', group: 'Admin', hint: 'Users', keywords: 'accounts people', run: () => navigate('/admin/users') },
          { id: 'admin-venues', label: 'Approve venues', group: 'Admin', hint: 'Venues', keywords: 'listings approvals', run: () => navigate('/admin/venues') },
          { id: 'admin-bookings', label: 'All bookings', group: 'Admin', hint: 'Bookings', keywords: 'reservations', run: () => navigate('/admin/bookings') },
          { id: 'admin-quotations', label: 'All quotations', group: 'Admin', hint: 'Quotations', keywords: 'quotes', run: () => navigate('/admin/quotations') },
          { id: 'admin-reviews', label: 'Moderate reviews', group: 'Admin', hint: 'Reviews', keywords: 'ratings feedback', run: () => navigate('/admin/reviews') }
        );
      }

      list.push({
        id: 'notifications',
        label: 'View notifications',
        group: 'Navigate',
        hint: 'Inbox',
        keywords: 'alerts updates messages',
        run: () => navigate('/dashboard/notifications'),
      });

      list.push({
        id: 'logout',
        label: 'Sign out of WeBook',
        group: 'Actions',
        hint: 'Logout',
        keywords: 'logout exit leave',
        run: () => {
          logout();
          toast.success('You have been signed out.');
          navigate('/');
        },
      });
    } else {
      list.push(
        { id: 'login', label: 'Sign in to your account', group: 'Account', hint: 'Login', keywords: 'login signin', run: () => navigate('/login') },
        { id: 'register', label: 'Create a new account', group: 'Account', hint: 'Register', keywords: 'signup join owner', run: () => navigate('/register') }
      );
    }

    return list;
  }, [authed, role, navigate, toast]);

  const filteredCommands = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return commands;
    return commands.filter((command) =>
      `${command.label} ${command.group} ${command.keywords || ''}`.toLowerCase().includes(q)
    );
  }, [commands, query]);

  const runCommand = useCallback(
    (command) => {
      if (!command) return;
      close();
      command.run();
    },
    [close]
  );

  useEffect(() => {
    const handleKeyDown = (event) => {
      const isShortcut = (event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k';
      if (isShortcut) {
        event.preventDefault();
        if (isOpen) {
          close();
        } else {
          setQuery('');
          setActiveIndex(0);
          setIsOpen(true);
        }
        return;
      }

      if (!isOpen) return;

      if (event.key === 'Escape') {
        event.preventDefault();
        close();
      } else if (event.key === 'ArrowDown') {
        event.preventDefault();
        setActiveIndex((index) =>
          filteredCommands.length ? (index + 1) % filteredCommands.length : 0
        );
      } else if (event.key === 'ArrowUp') {
        event.preventDefault();
        setActiveIndex((index) =>
          filteredCommands.length
            ? (index - 1 + filteredCommands.length) % filteredCommands.length
            : 0
        );
      } else if (event.key === 'Enter') {
        event.preventDefault();
        runCommand(filteredCommands[activeIndex]);
      }
    };

    const handleOpenEvent = () => {
      setQuery('');
      setActiveIndex(0);
      setIsOpen(true);
    };

    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('open-command-palette', handleOpenEvent);

    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('open-command-palette', handleOpenEvent);
    };
  }, [isOpen, close, filteredCommands, activeIndex, runCommand]);

  useEffect(() => {
    if (!isOpen) return undefined;

    const focusTimer = setTimeout(() => inputRef.current?.focus(), 30);
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    return () => {
      clearTimeout(focusTimer);
      document.body.style.overflow = previousOverflow;
    };
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const activeItem = document.querySelector('.command-item.is-active');
    if (activeItem) {
      activeItem.scrollIntoView({ block: 'nearest' });
    }
  }, [isOpen, activeIndex]);

  if (!isOpen || typeof document === 'undefined') return null;

  const handleQueryChange = (event) => {
    setQuery(event.target.value);
    setActiveIndex(0);
  };

  return createPortal(
    <div
      className="command-overlay"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) close();
      }}
    >
      <div className="command-dialog" role="dialog" aria-modal="true" aria-label="Command palette">
        <div className="command-search">
          <span className="command-search-mark" aria-hidden="true">
            /
          </span>
          <input
            ref={inputRef}
            type="text"
            className="command-input"
            value={query}
            onChange={handleQueryChange}
            placeholder="Search pages and actions…"
            aria-label="Search commands"
            autoComplete="off"
            spellCheck="false"
          />
          <kbd className="command-kbd">ESC</kbd>
        </div>

        <div className="command-results" role="listbox" aria-label="Available commands">
          {filteredCommands.length === 0 ? (
            <div className="command-empty">
              <strong>No results</strong>
              <span>Try “venues”, “bookings”, “quotes” or “admin”.</span>
            </div>
          ) : (
            filteredCommands.map((command, index) => {
              const showGroup = index === 0 || filteredCommands[index - 1].group !== command.group;
              return (
                <Fragment key={command.id}>
                  {showGroup && <div className="command-group-label">{command.group}</div>}
                  <button
                    type="button"
                    role="option"
                    aria-selected={index === activeIndex}
                    className={`command-item ${index === activeIndex ? 'is-active' : ''}`}
                    onMouseEnter={() => setActiveIndex(index)}
                    onClick={() => runCommand(command)}
                  >
                    <span className="command-item-label">{command.label}</span>
                    {command.hint && <span className="command-item-hint">{command.hint}</span>}
                  </button>
                </Fragment>
              );
            })
          )}
        </div>

        <div className="command-footer">
          <span>
            <kbd className="command-kbd">↑</kbd>
            <kbd className="command-kbd">↓</kbd> navigate
          </span>
          <span>
            <kbd className="command-kbd">↵</kbd> select
          </span>
          <span>
            <kbd className="command-kbd">ESC</kbd> close
          </span>
        </div>
      </div>
    </div>,
    document.body
  );
};

export default CommandPalette;
