import { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowLeftIcon,
  ArrowRightIcon,
  MailIcon,
} from '../components/Icons';
import './Login.css';

const SUPPORT_EMAIL = import.meta.env.VITE_SUPPORT_EMAIL || 'admin@venuehub.rw';

const ForgotPassword = () => {
  const [email, setEmail] = useState('');
  const [error, setError] = useState('');

  const submit = (event) => {
    event.preventDefault();
    const value = email.trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) {
      setError('Enter the email address linked to your WeBook account.');
      return;
    }
    setError('');
  };

  const subject = encodeURIComponent('WeBook password reset request');
  const body = encodeURIComponent(
    `Hello WeBook team,\n\nPlease help me reset the password for: ${email.trim()}\n\nThank you.`
  );

  return (
    <div className="login-page">
      <div className="login-photo" style={{ backgroundImage: 'url("/offline/grand-ballroom.jpg")' }} aria-hidden="true" />

      <header className="auth-nav">
        <div className="auth-nav-inner">
          <Link to="/" className="auth-brand">
            <span className="auth-brand-mark brand-w" aria-hidden="true">W</span>
            <span className="auth-brand-copy">
              <strong>WeBook</strong>
              <small>Book • Plan • Celebrate</small>
            </span>
          </Link>

          <nav className="auth-nav-links" aria-label="Account navigation">
            <Link to="/" className="auth-nav-home">
              Home
            </Link>
            <Link to="/register" className="auth-nav-create">
              Create Account
              <ArrowRightIcon size={16} />
            </Link>
          </nav>
        </div>
      </header>

      <div className="login-main">
        <div className="login-stage">
          <section className="login-card" aria-labelledby="forgot-heading">
            <div className="login-card-header">
              <span className="login-card-mark brand-w" aria-hidden="true">W</span>
              <div>
                <span className="login-card-brand">WeBook</span>
                <span className="login-card-kicker">Account recovery</span>
              </div>
            </div>

            <h1 id="forgot-heading" className="login-heading">
              Reset Password
            </h1>
            <p className="login-subtitle">
              Enter the email on your account, then contact the WeBook team using the secure email link below.
            </p>

            {error && (
              <div className="auth-alert" role="alert">
                <span>{error}</span>
              </div>
            )}

            <form onSubmit={submit} noValidate>
              <div className={`auth-field ${error ? 'has-error' : ''}`}>
                <label htmlFor="recovery-email">Email Address</label>
                <div className="auth-input-wrap">
                  <MailIcon size={18} />
                  <input
                    id="recovery-email"
                    name="email"
                    type="email"
                    className="auth-input"
                    placeholder="Enter your email address."
                    value={email}
                    onChange={(event) => {
                      setEmail(event.target.value);
                      if (error) setError('');
                    }}
                    autoComplete="email"
                    aria-invalid={Boolean(error)}
                  />
                </div>
              </div>

              <a
                className="auth-mail-link"
                href={`mailto:${SUPPORT_EMAIL}?subject=${subject}&body=${body}`}
              >
                <MailIcon size={18} />
                Email support
              </a>
            </form>

            <p className="auth-help-text auth-help-compact">
              Automated password resets are not configured in this deployment. No password is stored or sent by this page.
            </p>

            <Link to="/login" className="auth-secondary-link">
              <ArrowLeftIcon size={16} />
              Back to sign in
            </Link>
          </section>
        </div>
      </div>
    </div>
  );
};

export default ForgotPassword;
