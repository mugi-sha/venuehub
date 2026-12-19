import { Link } from 'react-router-dom';
import { isLoggedIn, getUser, getDashboardPath } from '../utils/auth';
import './NotFound.css';

const NotFound = () => {
  const user = getUser();
  const dashboardPath = isLoggedIn() ? getDashboardPath(user?.role) : '/';

  return (
    <div className="not-found-page">
      <div className="not-found-card glass-card">
        <div className="not-found-code" aria-hidden="true">
          4<span>0</span>4
        </div>
        <h1>This venue does not exist</h1>
        <p>
          The page you are looking for may have moved, been removed, or the link may be
          incorrect. Let’s get you back to exploring venues.
        </p>
        <div className="not-found-actions">
          <Link to="/venues" className="btn btn-primary">
            Explore Venues
          </Link>
          <Link to={dashboardPath} className="btn btn-secondary">
            {isLoggedIn() ? 'Go to Dashboard' : 'Back to Home'}
          </Link>
        </div>
        <div className="not-found-links">
          <Link to="/">Home</Link>
          <Link to="/venues">Venues</Link>
          <Link to="/compare">Compare</Link>
          {!isLoggedIn() && <Link to="/login">Login</Link>}
        </div>
      </div>
    </div>
  );
};

export default NotFound;
