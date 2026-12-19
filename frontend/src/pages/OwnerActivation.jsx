import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import api from '../services/api';
import './Register.css';

const OwnerActivation = () => {
  const [searchParams] = useSearchParams();
  const token = searchParams.get('token') || '';
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [complete, setComplete] = useState(false);

  const handleSubmit = async (event) => {
    event.preventDefault();
    setError('');
    if (password.length < 8) {
      setError('Password must be at least 8 characters long.');
      return;
    }
    if (password !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }
    setSubmitting(true);
    try {
      const response = await api.post('/owner-applications/activate', { token, password });
      if (response.data?.status !== 'success') {
        setError(response.data?.message || 'Unable to activate account.');
        return;
      }
      setComplete(true);
    } catch (err) {
      setError(err.response?.data?.message || 'Unable to reach the server. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="register-page">
      <div className="container register-shell">
        <div className="register-card">
          <div className="register-header">
            <p className="register-kicker">Venue owner activation</p>
            <h1 className="register-title">Secure <span className="register-title-accent">Setup</span></h1>
            <p className="register-subtitle">
              Create the password for your administrator-approved venue-owner account.
            </p>
          </div>

          {error && <div className="register-alert register-alert-error" role="alert">{error}</div>}
          {complete && (
            <div className="register-alert register-alert-success" role="status">
              Account activated. You can now sign in as a venue owner.
            </div>
          )}

          {!complete && (
            <form onSubmit={handleSubmit} className="register-form">
              {!token && (
                <div className="register-alert register-alert-error" role="alert">
                  No activation token was supplied. Use the link provided by the administrator.
                </div>
              )}
              <label className="register-field">
                <span className="register-label">New password</span>
                <input
                  className="register-input"
                  type="password"
                  minLength={8}
                  required
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                />
              </label>
              <label className="register-field">
                <span className="register-label">Confirm password</span>
                <input
                  className="register-input"
                  type="password"
                  minLength={8}
                  required
                  value={confirmPassword}
                  onChange={(event) => setConfirmPassword(event.target.value)}
                />
              </label>
              <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
                <button type="submit" className="btn btn-primary" disabled={submitting || !token}>
                  {submitting ? 'Activating...' : 'Activate account'}
                </button>
                <Link to="/login" className="btn btn-secondary">Back to sign in</Link>
              </div>
            </form>
          )}

          {complete && <Link to="/login" className="btn btn-primary">Continue to sign in</Link>}
        </div>
      </div>
    </div>
  );
};

export default OwnerActivation;
