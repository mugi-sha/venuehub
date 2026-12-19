import { useNavigate } from 'react-router-dom';
import {
  formatRating,
  formatRwf,
  getPricingMeta,
  getVenueTypeLabel,
} from '../utils/format';
import VenuePrimaryImage from './VenuePrimaryImage';
import { BuildingIcon, CameraIcon, CompareIcon, MapPinIcon, StarIcon, UsersIcon } from './Icons';
import FavoriteButton from './FavoriteButton';
import PricingBadge from './PricingBadge';
import './VenueImages.css';
import './VenueCard.css';

const VenueCard = ({
  venue,
  onViewDetails,
  isWishlisted = false,
  onToggleWishlist,
  wishlistLoading = false,
  isCompared = false,
  onToggleCompare,
}) => {
  const navigate = useNavigate();

  const rating = Number(venue.average_rating || 0);
  const reviewCount = Number(venue.review_count || 0);
  const pricing = getPricingMeta(venue.pricing_type);
  const isNegotiable = venue.pricing_type === 'negotiable';
  const imageUrl = venue.primary_image_url || venue.image_url;
  const photoCount = Number(venue.image_count || 0);

  const area = (venue.address || '')
    .split(',')
    .map((part) => part.trim())
    .filter(Boolean)
    .pop();
  const locationText = [venue.city, area].filter(Boolean).join(', ');

  const priceText = isNegotiable
    ? 'Price on request'
    : `${formatRwf(venue.base_price)}${venue.pricing_type === 'semi_fixed' ? '+' : ''}`;

  const openDetails = () => {
    if (onViewDetails) {
      onViewDetails(venue.id);
      return;
    }
    navigate(`/venues/${venue.id}`);
  };

  const handleKeyDown = (event) => {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      openDetails();
    }
  };

  return (
    <article
      className="venue-card"
      onClick={openDetails}
      onKeyDown={handleKeyDown}
      role="button"
      tabIndex={0}
      aria-label={`View details for ${venue.name}`}
    >
      <div className="venue-card-media">
        <VenuePrimaryImage
          className="venue-card-image"
          src={imageUrl}
          alt={`${venue.name} in ${venue.city}`}
          preset="card"
          sizes="(max-width: 640px) 100vw, (max-width: 1100px) 45vw, 360px"
          fallbackLabel="Venue photo coming soon"
        />
        <div className="venue-card-media-shade" />

        {photoCount > 1 && (
          <span className="venue-card-photo-count" aria-label={`${photoCount} photos`}>
            <CameraIcon size={13} />
            {photoCount}
          </span>
        )}

        <div className="venue-card-top-row">
          <PricingBadge pricingType={venue.pricing_type} />
          <div className="venue-card-actions">
            {onToggleCompare && (
              <button
                type="button"
                className={`venue-card-icon-btn venue-card-compare-btn ${isCompared ? 'is-active' : ''}`}
                onClick={(event) => {
                  event.preventDefault();
                  event.stopPropagation();
                  onToggleCompare(venue);
                }}
                aria-label={isCompared ? 'Remove from comparison' : 'Add to comparison'}
                aria-pressed={isCompared}
                title={isCompared ? 'Remove from comparison' : 'Add to comparison'}
              >
                <CompareIcon size={16} />
              </button>
            )}
            <FavoriteButton
              active={isWishlisted}
              loading={wishlistLoading}
              onClick={() => onToggleWishlist && onToggleWishlist(venue)}
            />
          </div>
        </div>
      </div>

      <div className="venue-card-body">
        <h3 className="venue-card-title">{venue.name}</h3>

        <p className="venue-card-location">
          <MapPinIcon size={14} />
          <span>{locationText || 'Rwanda'}</span>
        </p>

        <div className="venue-card-meta">
          <span>
            <UsersIcon size={15} />
            {Number(venue.capacity_min || 0).toLocaleString()}–{Number(venue.capacity_max || 0).toLocaleString()} guests
          </span>
          <span>
            <BuildingIcon size={15} />
            {getVenueTypeLabel(venue.venue_type)}
          </span>
        </div>

        <div className="venue-card-price-row">
          <div className="venue-card-price">
            <strong>{priceText}</strong>
            <span>{pricing.note}</span>
          </div>
          <button
            type="button"
            className="venue-card-view-btn"
            onClick={(event) => {
              event.preventDefault();
              event.stopPropagation();
              openDetails();
            }}
          >
            View Details
          </button>
        </div>

        <div className="venue-card-rating">
          {rating > 0 ? (
            <>
              <StarIcon size={15} filled />
              <strong>{formatRating(rating)}</strong>
              <span>({reviewCount} {reviewCount === 1 ? 'review' : 'reviews'})</span>
            </>
          ) : (
            <span className="venue-card-new">Newly listed venue</span>
          )}
        </div>
      </div>
    </article>
  );
};

export default VenueCard;
