import { Link } from 'react-router-dom';
import { CompareIcon, XIcon } from './Icons';
import './ComparisonBar.css';

const ComparisonBar = ({ count = 0, onClear }) => {
  if (count === 0) return null;

  return (
    <div className="comparison-bar" role="region" aria-label="Venue comparison">
      <div className="comparison-bar-inner">
        <span className="comparison-bar-icon"><CompareIcon size={19} /></span>
        <span className="comparison-bar-text">
          <strong>{count}</strong> venue{count === 1 ? '' : 's'} selected for comparison
          <small>Add up to 3 venues</small>
        </span>
        <div className="comparison-bar-actions">
          <Link to="/compare" className="comparison-bar-view">View Comparison</Link>
          <button
            type="button"
            className="comparison-bar-clear"
            onClick={onClear}
            aria-label="Clear comparison"
          >
            <XIcon size={16} />
          </button>
        </div>
      </div>
    </div>
  );
};

export default ComparisonBar;
