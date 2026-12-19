import { useState } from 'react';
import { Link } from 'react-router-dom';
import api from '../services/api';
import './Register.css';

const EMPTY_FORM = {
  full_name: '',
  email: '',
  phone: '',
  password: '',
  business_name: '',
  business_address: '',
  city: '',
  state: '',
  business_registration_number: '',
  message: '',
};

const OwnerApply = () => {
  const [form, setForm] = useState(EMPTY_FORM);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [submitted, setSubmitted] = useState(false);

  const field = (name, label, props = {}) => (
    <label className="register-field" key={name}>
      <span className="register-label">{label}</span>
      <input
        className="register-input"
        value={form[name]}
        onChange={(event) => {
          setForm((previous) => ({ ...previous, [name]: event.target.value }));
          setError('');
        }}
        {...props}
      />
    </label>
  );

  const handleSubmit = async (event) => {
    event.preventDefault();
    setSubmitting(true);
    setError('');
    try {
      const response = await api.post('/owner-applications', form);
      if (response.data?.status !== 'success') {
        setError(response.data?.message || 'Unable to submit application.');
        return;
      }
      setSubmitted(true);
    } catch (err) {
      setError(err.response?.data?.message || 'Unable to reach the server. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  if (submitted) {
    return (
      <div className="register-page">
        <div className="container register-shell">
          <div className="register-card">
            <div className="register-header">
              <p className="register-kicker">Application received</p>
              <h1 className="register-title">Awaiting <span className="register-title-accent">Review</span></h1>
              <p className="register-subtitle">
                Your venue-owner application is pending. An administrator will review your business
                information before any management access is granted.
              </p>
            </div>
            <Link to="/login" className="btn btn-primary">Back to sign in</Link>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="register-page">
      <div className="container register-shell">
        <div className="register-card">
          <div className="register-header">
            <p className="register-kicker">Venue owner onboarding</p>
            <h1 className="register-title">Apply to <span className="register-title-accent">List Venues</span></h1>
            <p className="register-subtitle">
              Venue-owner access is administrator-controlled. Submit your details for review;
              you cannot manage venues until an administrator approves and activates your account.
            </p>
          </div>

          {error && <div className="register-alert register-alert-error" role="alert">{error}</div>}

          <form onSubmit={handleSubmit} className="register-form">
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '12px' }}>
              {field('full_name', 'Full name', { required: true, maxLength: 100 })}
              {field('email', 'Email address', { required: true, type: 'email', maxLength: 100 })}
              {field('phone', 'Phone number', { required: true, placeholder: '0788123456' })}
              {field('password', 'Create password', { required: true, type: 'password', minLength: 8 })}
              {field('business_name', 'Business name', { required: true, maxLength: 150 })}
              {field('business_registration_number', 'Business registration number', { maxLength: 100 })}
              {field('business_address', 'Business address', { required: true, maxLength: 255 })}
              {field('city', 'City', { required: true, maxLength: 100 })}
              {field('state', 'State / region', { maxLength: 100 })}
            </div>
            <label className="register-field">
              <span className="register-label">Message for the reviewer</span>
              <textarea
                className="register-input"
                rows={4}
                maxLength={2000}
                value={form.message}
                onChange={(event) => setForm((previous) => ({ ...previous, message: event.target.value }))}
              />
            </label>

            <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
              <button type="submit" className="btn btn-primary" disabled={submitting}>
                {submitting ? 'Submitting...' : 'Submit application'}
              </button>
              <Link to="/login" className="btn btn-secondary">Cancel</Link>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
};

export default OwnerApply;
