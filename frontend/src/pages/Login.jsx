import { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import api from '../services/api';
import { getDashboardPath, saveAuthData } from '../utils/auth';
import { FALLBACK_IMAGE, resolveImageUrl } from '../utils/media';
import { useToast } from '../context/ToastContext';
import {
  AlertTriangleIcon,
  ArrowRightIcon,
  BuildingIcon,
  EyeIcon,
  EyeOffIcon,
  LockIcon,
  LogInIcon,
  MailIcon,
  ShieldIcon,
  UserIcon,
} from '../components/Icons';
import './Login.css';

// Already bundled for offline testing; used if the API has no photo or it
// cannot be reached. The normal source comes from /api/venues/login-background.
const OFFLINE_BACKGROUND = '/offline/grand-ballroom.jpg';

const ROLE_OPTIONS = [
  { value: 'customer', label: 'Customer', Icon: UserIcon },
  { value: 'venue_owner', label: 'Venue Owner', Icon: BuildingIcon },
  { value: 'admin', label: 'Administrator', Icon: ShieldIcon },
];

const roleLabel = (value) =>
  ROLE_OPTIONS.find((option) => option.value === value)?.label || value;

const Login = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const toast = useToast();

  const [selectedRole, setSelectedRole] = useState('customer');
  const [formData, setFormData] = useState({ email: '', password: '' });
  const [fieldErrors, setFieldErrors] = useState({});
  const [showPassword, setShowPassword] = useState(false);
  const [rememberMe, setRememberMe] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [backgroundImage, setBackgroundImage] = useState(OFFLINE_BACKGROUND);
  const [errorMessage, setErrorMessage] = useState(() =>
    new URLSearchParams(location.search).get('expired')
      ? 'Your session has expired. Please sign in again to continue.'
      : ''
  );

  // The photo URL is produced by Flask from approved venue_images rows.
  useEffect(() => {
    let active = true;

    api
      .get('/venues/login-background')
      .then(({ data }) => {
        const imageUrl = data?.status === 'success' ? data.data?.image_url : null;
        if (active && imageUrl) setBackgroundImage(resolveImageUrl(imageUrl));
      })
      .catch(() => {
        // Keep the bundled venue photograph; login must still work offline.
      });

    return () => {
      active = false;
    };
  }, []);

  const handleBackgroundError = () => {
    setBackgroundImage((current) => {
      if (current === OFFLINE_BACKGROUND) return FALLBACK_IMAGE;
      return OFFLINE_BACKGROUND;
    });
  };

  const handleChange = (event) => {
    const { name, value } = event.target;
    setFormData((previous) => ({ ...previous, [name]: value }));
    setFieldErrors((previous) => ({ ...previous, [name]: '' }));
    if (errorMessage) setErrorMessage('');
  };

  const validateForm = (email, password) => {
    const errors = {};

    if (!email) errors.email = 'Enter your email address.';
    else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      errors.email = 'Enter a valid email address.';
    }

    if (!password) errors.password = 'Enter your password.';

    setFieldErrors(errors);
    return Object.keys(errors).length === 0;
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    setErrorMessage('');

    const email = formData.email.trim();
    // Never trim passwords – spaces can be intentional characters.
    const password = formData.password;

    if (!validateForm(email, password)) return;

    setIsSubmitting(true);

    try {
      // The selected role is only a UI expectation. It is never sent as an
      // authorization claim; Flask verifies the password and the stored role.
      const response = await api.post('/auth/login', { email, password });

      if (response.data?.status !== 'success') {
        setErrorMessage(response.data?.message || 'Login failed. Please try again.');
        return;
      }

      const { token, user } = response.data;

      if (user?.role && user.role !== selectedRole) {
        // Do not persist a session when the account does not match the chosen
        // account type. ProtectedRoute and the API still enforce the real role.
        setErrorMessage(
          `This account is a ${roleLabel(user.role)} account. Select the correct account type and try again.`
        );
        return;
      }

      saveAuthData(token, user, { remember: rememberMe });
      window.dispatchEvent(new Event('authChanged'));

      const redirectTo = location.state?.from || getDashboardPath(user?.role);
      toast.success(`Welcome back${user?.full_name ? `, ${user.full_name}` : ''}.`);
      navigate(redirectTo, { replace: true });
    } catch (error) {
      if (error.response) {
        const status = error.response.status;
        const apiMessage = error.response.data?.message;

        if (apiMessage) {
          setErrorMessage(apiMessage);
        } else if (status === 401 || status === 403 || status === 400) {
          setErrorMessage('Invalid email or password. Please check your credentials.');
        } else {
          setErrorMessage(
            `Login service is unavailable (server error ${status}). Make sure MySQL and the Flask backend are running, then try again.`
          );
        }
      } else if (error.request) {
        setErrorMessage(
          'Cannot reach the WeBook server. For offline login, start MySQL and run start-webook-offline.bat (or start the backend and frontend), then retry.'
        );
      } else {
        setErrorMessage('An unexpected error occurred. Please try again.');
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  const registerLink = selectedRole === 'venue_owner' ? '/owner/apply' : '/register';
  const backgroundStyle = {
    backgroundImage: `url("${String(backgroundImage).replace(/"/g, '%22')}")`,
  };

  return (
    <div className="login-page">
      <div className="login-photo" style={backgroundStyle} aria-hidden="true">
        {/* Preloader gives us an onError hook; the CSS background paints the photo. */}
        <img src={backgroundImage} alt="" onError={handleBackgroundError} />
      </div>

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
            <Link to={registerLink} className="auth-nav-create">
              Create Account
              <ArrowRightIcon size={16} />
            </Link>
          </nav>
        </div>
      </header>

      <div className="login-main">
        <div className="login-stage">
          <section className="login-card" aria-labelledby="login-heading">
            <div className="login-card-header">
              <span className="login-card-mark brand-w" aria-hidden="true">W</span>
              <div>
                <span className="login-card-brand">WeBook</span>
                <span className="login-card-kicker">Secure account access</span>
              </div>
            </div>

            <h1 id="login-heading" className="login-heading">
              Welcome Back
            </h1>
            <p className="login-subtitle">Sign in to your WeBook account to continue.</p>

            {errorMessage && (
              <div className="auth-alert" role="alert">
                <AlertTriangleIcon size={17} />
                <span>{errorMessage}</span>
              </div>
            )}

            <fieldset className="role-selector" disabled={isSubmitting}>
              <legend>Account type</legend>
              <div className="role-options">
                {ROLE_OPTIONS.map(({ value, label, Icon }) => (
                  <button
                    key={value}
                    type="button"
                    className={`role-option ${selectedRole === value ? 'is-active' : ''}`}
                    aria-pressed={selectedRole === value}
                    onClick={() => {
                      setSelectedRole(value);
                      setErrorMessage('');
                    }}
                  >
                    <Icon size={19} />
                    <span>{label}</span>
                  </button>
                ))}
              </div>
            </fieldset>

            <form onSubmit={handleSubmit} noValidate>
              <div className={`auth-field ${fieldErrors.email ? 'has-error' : ''}`}>
                <label htmlFor="email">Email Address</label>
                <div className="auth-input-wrap">
                  <MailIcon size={18} />
                  <input
                    type="email"
                    id="email"
                    name="email"
                    className="auth-input"
                    placeholder="Enter your email address."
                    value={formData.email}
                    onChange={handleChange}
                    disabled={isSubmitting}
                    autoComplete="email"
                    aria-invalid={Boolean(fieldErrors.email)}
                    aria-describedby={fieldErrors.email ? 'email-error' : undefined}
                    autoFocus
                  />
                </div>
                {fieldErrors.email && (
                  <span className="auth-field-error" id="email-error">
                    {fieldErrors.email}
                  </span>
                )}
              </div>

              <div className={`auth-field ${fieldErrors.password ? 'has-error' : ''}`}>
                <label htmlFor="password">Password</label>
                <div className="auth-input-wrap has-toggle">
                  <LockIcon size={18} />
                  <input
                    type={showPassword ? 'text' : 'password'}
                    id="password"
                    name="password"
                    className="auth-input"
                    placeholder="Enter your password."
                    value={formData.password}
                    onChange={handleChange}
                    disabled={isSubmitting}
                    autoComplete="current-password"
                    aria-invalid={Boolean(fieldErrors.password)}
                    aria-describedby={fieldErrors.password ? 'password-error' : undefined}
                  />
                  <button
                    type="button"
                    className="auth-password-toggle"
                    onClick={() => setShowPassword((current) => !current)}
                    disabled={isSubmitting}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                  >
                    {showPassword ? <EyeOffIcon size={18} /> : <EyeIcon size={18} />}
                  </button>
                </div>
                {fieldErrors.password && (
                  <span className="auth-field-error" id="password-error">
                    {fieldErrors.password}
                  </span>
                )}
              </div>

              <div className="auth-form-tools">
                <label className="auth-remember">
                  <input
                    type="checkbox"
                    checked={rememberMe}
                    onChange={(event) => setRememberMe(event.target.checked)}
                    disabled={isSubmitting}
                  />
                  <span>Remember Me</span>
                </label>
                <Link to="/forgot-password" className="auth-forgot">
                  Forgot Password?
                </Link>
              </div>

              <button type="submit" className="auth-submit" disabled={isSubmitting}>
                {isSubmitting ? (
                  <>
                    <span className="auth-spinner" aria-hidden="true" />
                    Signing In...
                  </>
                ) : (
                  <>
                    <LogInIcon size={18} />
                    Sign In
                  </>
                )}
              </button>
            </form>

            <p className="auth-register-line">
              Don&apos;t have an account?{' '}
              <Link to={registerLink}>Create Account</Link>
            </p>
          </section>
        </div>
      </div>
    </div>
  );
};

export default Login;
