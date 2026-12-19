import './VenueCardSkeleton.css';

const VenueCardSkeleton = () => {
  return (
    <div className="venue-card venue-card-skeleton" aria-hidden="true">
      <div className="venue-card-skeleton-media skeleton" />
      <div className="venue-card-skeleton-body">
        <div className="skeleton venue-card-skeleton-line venue-card-skeleton-title" />
        <div className="skeleton venue-card-skeleton-line venue-card-skeleton-meta" />
        <div className="venue-card-skeleton-chips">
          <span className="skeleton venue-card-skeleton-chip" />
          <span className="skeleton venue-card-skeleton-chip" />
          <span className="skeleton venue-card-skeleton-chip" />
        </div>
        <div className="venue-card-skeleton-footer">
          <span className="skeleton venue-card-skeleton-price" />
          <span className="skeleton venue-card-skeleton-button" />
        </div>
      </div>
    </div>
  );
};

export default VenueCardSkeleton;
