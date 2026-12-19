import { useEffect, useMemo, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import api from '../services/api';
import { useToast } from '../context/ToastContext';
import './Register.css';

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
  const normalized = password.length < 8 ? 0 : Math.min(4, Math.max(1, score - 1));
  const labels = ['Too weak', 'Weak', 'Fair', 'Good', 'Strong'];
  return { score: normalized, label: labels[normalized] };
};

const normalizePhone = (value) => value.replace(/[\s\-()]/g, '').trim();
const isValidPhone = (phone) => /^(\+?[1-9]\d{7,14}|0\d{9})$/.test(phone);

const AdminInviteAccept = () => {
  const location = useLocation();
  const navigate = useNavigate();
  const toast = useToast();
  const token = useMemo(() => new URLSearchParams(location.search).get('token') || '', [location.search]);

  const [loading, setLoading] = useState(true);
  const [invite, setInvite] = useState(null);
  const [pageError, setPageError] = useState('');
  const [form, setForm] = useState({ fullName: '', phone: '', password: '', confirmPassword: '' });
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [fieldErrors, setFieldErrors] = useState({});
  const [success, setSuccess] = useState('');

  const strength = useMemo(() => getPasswordStrength(form.password), [form.password]);

  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      if (!token) {
        setPageError('This invitation link is missing a token.');
        setLoading(false);
        return;
      }
      try {
        const res = await api.get('/admin/invitations/validate', { params: { token } });
        if (cancelled) return;
        if (res.data?.status === 'success') {
          setInvite(res.data.data);
          setForm((p) => ({ ...p, fullName: res.data.data?.full_name || '' }));
        } else {
          setPageError(res.data?.message || 'This invitation link is invalid.');
        }
      } catch (err) {
        if (!cancelled) setPageError(err.response?.data?.message || 'This invitation link is invalid or has expired.');
      } finally {
        if (!cancelled) setLoading(false);
      }
    };
    load();
    return () => { cancelled = true; };
  }, [token]);

  const setField = (name, value) => {
    setForm((p) => ({ ...p, [name]: value }));
    setError('');
    setFieldErrors((p) => { if (!p[name]) return p; const n = { ...p }; delete n[name]; return n; });
  };

  const submit = async (e) => {
    e.preventDefault();
    setError('');
    const errors = {};
    const fullName = form.fullName.trim();
    const phone = normalizePhone(form.phone);
    if (!fullName) errors.fullName = 'Please enter your full name.';
    if (!form.phone.trim()) errors.phone = 'Please enter your phone number.';
    else if (!isValidPhone(phone)) errors.phone = 'Enter a valid phone number (e.g. 0788123456 or +250788123456).';
    if (!form.password) errors.password = 'Please create a password.';
    else if (form.password.length < 8) errors.password = 'Password must be at least 8 characters long.';
    if (!form.confirmPassword) errors.confirmPassword = 'Please confirm your password.';
    else if (form.password !== form.confirmPassword) errors.confirmPassword = 'Passwords do not match.';
    if (Object.keys(errors).length) { setFieldErrors(errors); setError('Please fix the highlighted fields.'); return; }

    setSubmitting(true);
    try {
      const res = await api.post('/admin/invitations/accept', { token, full_name: fullName, phone, password: form.password });
      if (res.data?.status === 'success') {
        setSuccess('Administrator account created. You can now sign in.');
        toast.success('Administrator account created. Please sign in.');
        setTimeout(() => navigate('/login', { replace: true }), 1400);
      } else {
        setError(res.data?.message || 'Could not complete registration.');
      }
    } catch (err) {
      setError(err.response?.data?.message || 'Could not complete registration.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="register-page">
      <div className="container register-shell">
        <div className="register-card">
          <div className="register-header">
            <p className="register-kicker">WeBook administration</p>
            <h1 className="register-title">Accept <span className="register-title-accent">Invitation</span></h1>
            <p className="register-subtitle">Create your administrator account using your secure invitation.</p>
          </div>

          {loading && <div className="register-alert" role="status"><span>Validating invitation...</span></div>}

          {!loading && pageError && (
            <div className="register-alert register-alert-error" role="alert">
              <span className="register-alert-icon" aria-hidden="true">!</span>
              <div>
                <p className="register-alert-title" style={{ color: '#fca5a5' }}>{pageError}</p>
                <p style={{ margin: '0.35rem 0 0', color: '#a1a9ba' }}>Ask an existing administrator to send a new invitation.</p>
              </div>
            </div>
          )}

          {!loading && !pageError && invite && (
            <>
              {error && (
                <div className="register-alert register-alert-error" role="alert" aria-live="polite">
                  <span className="register-alert-icon" aria-hidden="true">!</span>
                  <span>{error}</span>
                </div>
              )}
              {success && (
                <div className="register-alert register-alert-success" role="status" aria-live="polite">
                  <span className="register-alert-icon" aria-hidden="true">✓</span>
                  <div>
                    <p className="register-alert-title">{success}</p>
                    <Link to="/login" className="register-inline-link">Go to login</Link>
                  </div>
                </div>
              )}

              <form onSubmit={submit} noValidate className="register-form">
                <div className="register-field">
                  <label className="register-label">Invited Email</label>
                  <input className="register-input" value={invite.invited_email || ''} disabled readOnly />
                  <p className="register-field-hint">This email is fixed by the administrator invitation.</p>
                </div>

                <div className="register-field">
                  <label htmlFor="fullName" className="register-label">Full Name</label>
                  <input id="fullName" className={`register-input ${fieldErrors.fullName ? 'has-error' : ''}`} value={form.fullName} onChange={(e) => setField('fullName', e.target.value)} placeholder="Enter your full name" disabled={submitting || !!success} maxLength={100} autoComplete="name" />
                  {fieldErrors.fullName && <p className="register-field-error">{fieldErrors.fullName}</p>}
                </div>

                <div className="register-field">
                  <label htmlFor="phone" className="register-label">Phone Number</label>
                  <input id="phone" type="tel" className={`register-input ${fieldErrors.phone ? 'has-error' : ''}`} value={form.phone} onChange={(e) => setField('phone', e.target.value)} placeholder="e.g. 0788123456 or +250788123456" disabled={submitting || !!success} autoComplete="tel" />
                  {fieldErrors.phone && <p className="register-field-error">{fieldErrors.phone}</p>}
                </div>

                <div className="register-field">
                  <label htmlFor="password" className="register-label">Password</label>
                  <div className="register-input-wrap">
                    <input id="password" type={showPassword ? 'text' : 'password'} className={`register-input ${fieldErrors.password ? 'has-error' : ''}`} value={form.password} onChange={(e) => setField('password', e.target.value)} placeholder="Create a secure password" disabled={submitting || !!success} autoComplete="new-password" />
                    <button type="button" className="register-toggle" onClick={() => setShowPassword((v) => !v)} disabled={submitting || !!success} aria-label={showPassword ? 'Hide password' : 'Show password'} aria-pressed={showPassword}><EyeIcon off={showPassword} /></button>
                  </div>
                  {form.password && !success && (
                    <div className="register-strength" aria-live="polite">
                      <div className="register-strength-bars" aria-hidden="true">
                        {[0, 1, 2, 3].map((index) => (<span key={index} className={`register-strength-bar ${index < strength.score ? `is-${strength.score}` : ''}`} />))}
                      </div>
                      <span className={`register-strength-label is-${strength.score}`}>{strength.label}</span>
                    </div>
                  )}
                  {fieldErrors.password && <p className="register-field-error">{fieldErrors.password}</p>}
                </div>

                <div className="register-field">
                  <label htmlFor="confirmPassword" className="register-label">Confirm Password</label>
                  <div className="register-input-wrap">
                    <input id="confirmPassword" type={showConfirmPassword ? 'text' : 'password'} className={`register-input ${fieldErrors.confirmPassword ? 'has-error' : ''}`} value={form.confirmPassword} onChange={(e) => setField('confirmPassword', e.target.value)} placeholder="Re-enter your password" disabled={submitting || !!success} autoComplete="new-password" />
                    <button type="button" className="register-toggle" onClick={() => setShowConfirmPassword((v) => !v)} disabled={submitting || !!success} aria-label={showConfirmPassword ? 'Hide confirm password' : 'Show confirm password'} aria-pressed={showConfirmPassword}><EyeIcon off={showConfirmPassword} /></button>
                  </div>
                  {fieldErrors.confirmPassword && <p className="register-field-error">{fieldErrors.confirmPassword}</p>}
                </div>

                <button type="submit" className="register-submit" disabled={submitting || !!success}>
                  {submitting ? (<><span className="register-spinner" aria-hidden="true" />Creating account...</>) : success ? 'Account created' : 'Create Administrator Account'}
                </button>
              </form>
            </>
          )}

          <p className="register-footer">Already have an account? <Link to="/login" className="register-footer-link">Log in here</Link></p>
        </div>
      </div>
    </div>
  );
};

export default AdminInviteAccept;
