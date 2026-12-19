import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useToast } from '../context/ToastContext';
import './Footer.css';

const Footer = () => {
  const toast = useToast();
  const [email, setEmail] = useState('');
  const [subscribed, setSubscribed] = useState(false);

  const handleSubscribe = (event) => {
    event.preventDefault();
    const value = email.trim().toLowerCase();

    if (!value || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) {
      toast.warning('Please enter a valid email address.');
      return;
    }

    try {
      localStorage.setItem('venuehub_newsletter', value);
    } catch {
      /* storage unavailable */
    }

    setSubscribed(true);
    setEmail('');
    toast.success('You are subscribed to WeBook updates.');
  };

  return (
    <footer className="footer">
      <div className="container">
        <div className="footer-grid">
          <div className="footer-brand">
            <Link to="/" className="footer-logo">
              <div className="logo-badge brand-w" aria-hidden="true">W</div>
              <span>
                We<span className="gradient-text">Book</span>
              </span>
            </Link>
            <div className="footer-tagline">Book • Plan • Celebrate</div>
            <p className="footer-desc">
              WeBook helps customers discover venues, compare options, request quotations, and
              manage bookings with confidence.
            </p>
            <div className="footer-badges">
              <span className="footer-badge">Real venue listings</span>
              <span className="footer-badge">Transparent pricing</span>
            </div>
          </div>

          <div>
            <h4 className="footer-heading">Explore</h4>
            <ul className="footer-links">
              <li><Link to="/">Home</Link></li>
              <li><Link to="/venues">Browse Venues</Link></li>
              <li><Link to="/venues?sort=popular">Featured Venues</Link></li>
              <li><Link to="/compare">Compare Venues</Link></li>
            </ul>
          </div>

          <div>
            <h4 className="footer-heading">For Customers</h4>
            <ul className="footer-links">
              <li><Link to="/dashboard/bookings">My Bookings</Link></li>
              <li><Link to="/dashboard/wishlist">Favorites</Link></li>
              <li><Link to="/dashboard/quotations">My Quotations</Link></li>
              <li><Link to="/login">Login</Link></li>
            </ul>
          </div>

          <div>
            <h4 className="footer-heading">For Venue Owners</h4>
            <ul className="footer-links">
              <li><Link to="/register?role=venue_owner">Join WeBook</Link></li>
              <li><Link to="/owner/venues">Manage Venues</Link></li>
              <li><Link to="/owner/dashboard">Owner Dashboard</Link></li>
            </ul>
          </div>

          <div>
            <h4 className="footer-heading">Contact</h4>
            <ul className="footer-links">
              <li><a href="mailto:admin@venuehub.rw">admin@venuehub.rw</a></li>
              <li><span className="footer-text">Kigali, Rwanda</span></li>
            </ul>
            <p className="footer-newsletter-desc footer-newsletter-desc-compact">
              Get venue updates and planning tips.
            </p>
            <form className="footer-newsletter" onSubmit={handleSubscribe}>
              <label className="sr-only" htmlFor="footer-newsletter-email">
                Email address
              </label>
              <input
                id="footer-newsletter-email"
                type="email"
                className="form-control footer-newsletter-input"
                placeholder="you@example.com"
                value={email}
                onChange={(event) => {
                  setEmail(event.target.value);
                  if (subscribed) setSubscribed(false);
                }}
                disabled={subscribed}
                autoComplete="email"
              />
              <button type="submit" className="btn btn-primary footer-newsletter-btn" disabled={subscribed}>
                {subscribed ? 'Subscribed' : 'Subscribe'}
              </button>
            </form>
            <div className="footer-status">
              <span className="footer-status-dot" aria-hidden="true" />
              {subscribed ? 'You are on the list.' : 'Occasional updates only'}
            </div>
          </div>
        </div>

        <div className="footer-bottom">
          <p>© {new Date().getFullYear()} WeBook. All rights reserved.</p>
          <div className="footer-bottom-actions">
            <a href="#main-content" className="footer-top-link">Back to top ↑</a>
            <span className="footer-muted">Built for VenueHub / WeBook project demonstration</span>
          </div>
        </div>
      </div>
    </footer>
  );
};

export default Footer;
