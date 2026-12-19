import { HeartIcon } from './Icons';
import './FavoriteButton.css';

const FavoriteButton = ({ active = false, onClick, loading = false, label = 'Save venue' }) => {
  return (
    <button
      type="button"
      className={`favorite-button ${active ? 'is-active' : ''}`}
      onClick={(event) => {
        event.preventDefault();
        event.stopPropagation();
        if (!loading && onClick) onClick();
      }}
      disabled={loading}
      aria-label={active ? 'Remove from favorites' : label}
      aria-pressed={active}
      title={active ? 'Remove from favorites' : label}
    >
      <HeartIcon size={18} filled={active} />
    </button>
  );
};

export default FavoriteButton;
