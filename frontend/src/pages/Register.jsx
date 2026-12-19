import { useMemo, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import api from '../services/api';
import { useToast } from '../context/ToastContext';
import './Register.css';

const ROLE_OPTIONS = [
  {
    value: 'customer',
    label: 'Customer',
    description: 'Book venues and request quotes',
  },
];

const EyeIcon = ({ off = false }) => (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    {off ? (
      <>
        <path d="M3 3l18 18" />
        <path d="M10.58 10.58a2 2 0 1 0 2.83 2.83" />
        <path d="M9.36 5.37A9.77 9.77 0 0 1 12 5c7 0 10 7 10 7a15.66 15.66 0 0 1-3.42 4.43M6.61 6.61A15.42 15.42 0 0 0 2 12s3 7 10 7a9.74 9.74 0 0 0 5.39-1.61" />
      </>
    ) : (
      <>
        <path d="M2 12s3-7 10-7 10 7 10 7-3 7-10 7-10-7-10-7Z" />
        <circle cx="12" cy="12" r="3" />
      </>
    )}
  </svg>
);

const getPasswordStrength = (password) => {
  if (!password) return { score: 0, label: 'Too weak' };
  let score = 0;
  if (password.length >= 8) score += 1;
  if (password.length >= 12) score += 1;
  if (/[a-z]/.test(password) && /[A-Z]/.test(password)) score += 1;
  if (/\d/.test(password)) score += 1;
  if (/[^A-Za-z0-9]/.test(password)) score += 1;
  // normalize to 0-4
  const normalized = password.length < 8 ? 0 : Math.min(4, Math.max(1, score - 1));
  const labels = ['Too weak', 'Weak', 'Fair', 'Good', 'Strong'];
  return { score: normalized, label: labels[normalized] };
};

const normalizePhone = (value) => value.replace(/[\s\-()]/g, '').trim();

const isValidEmail = (email) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
const isValidPhone = (phone) => /^(\+?[1-9]\d{7,14}|0\d{9})$/.test(phone);

const Register = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const toast = useToast();

  const requestedRole = new URLSearchParams(location.search).get('role');
  const initialRole = ROLE_OPTIONS.some((r) => r.value === requestedRole) ? requestedRole : 'customer';

  const [formData, setFormData] = useState({
    fullName: '',
    email: '',
    phone: '',
    role: initialRole,
    password: '',
    confirmPassword: '',
  });
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  const [fieldErrors, setFieldErrors] = useState({});
  const [successMessage, setSuccessMessage] = useState('');

  const strength = useMemo(() => getPasswordStrength(formData.password), [formData.password]);

  const setField = (name, value) => {
    setFormData((prev) => ({ ...prev, [name]: value }));
    setErrorMessage('');
    setFieldErrors((prev) => {
      if (!prev[name]) return prev;
      const next = { ...prev };
      delete next[name];
      return next;
    });
  };

  const validate = () => {
    const errors = {};
    const fullName = formData.fullName.trim();
    const email = formData.email.trim().toLowerCase();
    const phone = normalizePhone(formData.phone);
    const { password, confirmPassword, role } = formData;

    if (!fullName) errors.fullName = 'Please enter your full name.';
    else if (fullName.length < 2) errors.fullName = 'Name is too short.';
    else if (fullName.length > 100) errors.fullName = 'Name must be 100 characters or fewer.';

    if (!email) errors.email = 'Please enter your email address.';
    else if (!isValidEmail(email)) errors.email = 'Please enter a valid email address.';

    if (!formData.phone.trim()) errors.phone = 'Please enter your phone number.';
    else if (!isValidPhone(phone)) errors.phone = 'Enter a valid phone number (e.g. 0788123456 or +250788123456).';

    if (!ROLE_OPTIONS.some((r) => r.value === role)) errors.role = 'Please select a valid account type.';

    if (!password) errors.password = 'Please create a password.';
    else if (password.length < 8) errors.password = 'Password must be at least 8 characters long.';

    if (!confirmPassword) errors.confirmPassword = 'Please confirm your password.';
    else if (password !== confirmPassword) errors.confirmPassword = 'Passwords do not match.';

    return { errors, fullName, email, phone };
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setErrorMessage('');
    setSuccessMessage('');

    const { errors, fullName, email, phone } = validate();
    if (Object.keys(errors).length > 0) {
      setFieldErrors(errors);
      setErrorMessage('Please fix the highlighted fields and try again.');
      return;
    }

    setIsSubmitting(true);
    try {
      const payload = {
        full_name: fullName,
        email,
        phone,
        password: formData.password,
        role: formData.role,
      };
      const response = await api.post('/auth/register', payload);

      if (response.data?.status === 'success') {
        setSuccessMessage('Account created successfully. You can now sign in.');
        toast.success('Account created successfully. You can now sign in.');
        setTimeout(() => navigate('/login', { replace: true }), 1400);
      } else {
        setErrorMessage(response.data?.message || 'Registration failed. Please try again.');
      }
    } catch (err) {
      if (err.response) {
        const msg = err.response.data?.message;
        if (err.response.status === 409) {
          setFieldErrors((prev) => ({ ...prev, email: 'This email is already registered.' }));
        }
        setErrorMessage(msg || 'Registration failed. Please check your details and try again.');
      } else if (err.request) {
        setErrorMessage('Cannot reach the WeBook server. Make sure the backend and MySQL are running, then try again.');
      } else {
        setErrorMessage('An unexpected error occurred. Please try again.');
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="register-page">
      <div className="container register-shell">
        <div className="register-card">
          <div className="register-header">
            <p className="register-kicker">Get started with WeBook</p>
            <h1 className="register-title">
              Create <span className="register-title-accent">Account</span>
            </h1>
            <p className="register-subtitle">Create a customer account to book venues and request quotes.</p>
            <p className="register-subtitle" style={{ marginTop: 8 }}>
              Venue owners are onboarded by administrators. <Link to="/owner/apply" className="register-inline-link">Apply to list a venue</Link>.
            </p>
          </div>

          {errorMessage && (
            <div className="register-alert register-alert-error" role="alert" aria-live="polite">
              <span className="register-alert-icon" aria-hidden="true">!</span>
              <span>{errorMessage}</span>
            </div>
          )}

          {successMessage && (
            <div className="register-alert register-alert-success" role="status" aria-live="polite">
              <span className="register-alert-icon" aria-hidden="true">✓</span>
              <div>
                <p className="register-alert-title">{successMessage}</p>
                <Link to="/login" className="register-inline-link">Go to login</Link>
              </div>
            </div>
          )}

          <form onSubmit={handleSubmit} noValidate className="register-form">
            <div className="register-field">
              <label htmlFor="fullName" className="register-label">Full Name</label>
              <input
                id="fullName"
                name="fullName"
                type="text"
                className={`register-input ${fieldErrors.fullName ? 'has-error' : ''}`}
                placeholder="Enter your full name"
                value={formData.fullName}
                onChange={(e) => setField('fullName', e.target.value)}
                disabled={isSubmitting || !!successMessage}
                autoComplete="name"
                maxLength={100}
                required
              />
              {fieldErrors.fullName && <p className="register-field-error">{fieldErrors.fullName}</p>}
            </div>

            <div className="register-field">
              <label htmlFor="email" className="register-label">Email Address</label>
              <input
                id="email"
                name="email"
                type="email"
                className={`register-input ${fieldErrors.email ? 'has-error' : ''}`}
                placeholder="Enter your email address"
                value={formData.email}
                onChange={(e) => setField('email', e.target.value)}
                disabled={isSubmitting || !!successMessage}
                autoComplete="email"
                maxLength={100}
                required
              />
              {fieldErrors.email && <p className="register-field-error">{fieldErrors.email}</p>}
            </div>

            <div className="register-field">
              <label htmlFor="phone" className="register-label">Phone Number</label>
              <input
                id="phone"
                name="phone"
                type="tel"
                className={`register-input ${fieldErrors.phone ? 'has-error' : ''}`}
                placeholder="e.g. 0788123456 or +250788123456"
                value={formData.phone}
                onChange={(e) => setField('phone', e.target.value)}
                disabled={isSubmitting || !!successMessage}
                autoComplete="tel"
                required
              />
              {fieldErrors.phone && <p className="register-field-error">{fieldErrors.phone}</p>}
            </div>

            <div className="register-field">
              <label htmlFor="role" className="register-label">Account Type</label>
              <div className="register-select-wrap">
                <select
                  id="role"
                  name="role"
                  className={`register-input register-select ${fieldErrors.role ? 'has-error' : ''}`}
                  value={formData.role}
                  onChange={(e) => setField('role', e.target.value)}
                  disabled={isSubmitting || !!successMessage}
                >
                  {ROLE_OPTIONS.map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label} — {option.description}
                    </option>
                  ))}
                </select>
                <span className="register-select-caret" aria-hidden="true">
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"><path d="m6 9 6 6 6-6"/></svg>
                </span>
              </div>
              <p className="register-field-hint">Administrator accounts are created through a secure invitation process.</p>
              {fieldErrors.role && <p className="register-field-error">{fieldErrors.role}</p>}
            </div>

            <div className="register-field">
              <label htmlFor="password" className="register-label">Password</label>
              <div className="register-input-wrap">
                <input
                  id="password"
                  name="password"
                  type={showPassword ? 'text' : 'password'}
                  className={`register-input ${fieldErrors.password ? 'has-error' : ''}`}
                  placeholder="Create a secure password"
                  value={formData.password}
                  onChange={(e) => setField('password', e.target.value)}
                  disabled={isSubmitting || !!successMessage}
                  autoComplete="new-password"
                  required
                />
                <button
                  type="button"
                  className="register-toggle"
                  onClick={() => setShowPassword((v) => !v)}
                  disabled={isSubmitting || !!successMessage}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  aria-pressed={showPassword}
                >
                  <EyeIcon off={showPassword} />
                </button>
              </div>
              {formData.password && !successMessage && (
                <div className="register-strength" aria-live="polite">
                  <div className="register-strength-bars" aria-hidden="true">
                    {[0, 1, 2, 3].map((index) => (
                      <span key={index} className={`register-strength-bar ${index < strength.score ? `is-${strength.score}` : ''}`} />
                    ))}
                  </div>
                  <span className={`register-strength-label is-${strength.score}`}>{strength.label}</span>
                </div>
              )}
              {fieldErrors.password && <p className="register-field-error">{fieldErrors.password}</p>}
            </div>

            <div className="register-field">
              <label htmlFor="confirmPassword" className="register-label">Confirm Password</label>
              <div className="register-input-wrap">
                <input
                  id="confirmPassword"
                  name="confirmPassword"
                  type={showConfirmPassword ? 'text' : 'password'}
                  className={`register-input ${fieldErrors.confirmPassword ? 'has-error' : ''}`}
                  placeholder="Re-enter your password"
                  value={formData.confirmPassword}
                  onChange={(e) => setField('confirmPassword', e.target.value)}
                  disabled={isSubmitting || !!successMessage}
                  autoComplete="new-password"
                  required
                />
                <button
                  type="button"
                  className="register-toggle"
                  onClick={() => setShowConfirmPassword((v) => !v)}
                  disabled={isSubmitting || !!successMessage}
                  aria-label={showConfirmPassword ? 'Hide confirm password' : 'Show confirm password'}
                  aria-pressed={showConfirmPassword}
                >
                  <EyeIcon off={showConfirmPassword} />
                </button>
              </div>
              {fieldErrors.confirmPassword && <p className="register-field-error">{fieldErrors.confirmPassword}</p>}
            </div>

            <button type="submit" className="register-submit" disabled={isSubmitting || !!successMessage}>
              {isSubmitting ? (
                <>
                  <span className="register-spinner" aria-hidden="true" />
                  Creating account...
                </>
              ) : successMessage ? 'Account created' : 'Create Account'}
            </button>
          </form>

          <p className="register-footer">
            Already have an account? <Link to="/login" className="register-footer-link">Log in here</Link>
          </p>
        </div>
      </div>
    </div>
  );
};

export default Register;
