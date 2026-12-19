import VenuePrimaryImage from './VenuePrimaryImage';

const STATUS_LABELS = {
  approved: 'Approved',
  pending: 'Pending review',
  rejected: 'Rejected',
};

const formatBytes = (bytes) => {
  const value = Number(bytes);
  if (!value || value <= 0) return '';
  if (value < 1024 * 1024) return `${Math.max(1, Math.round(value / 1024))} KB`;
  return `${(value / (1024 * 1024)).toFixed(1)} MB`;
};

const VenueImageCard = ({
  image,
  index = 0,
  total = 1,
  isAdmin = false,
  busy = false,
  onPreview,
  onSetPrimary,
  onMoveUp,
  onMoveDown,
  onDelete,
  onReplace,
  onModerate,
}) => {
  const status = image.moderation_status || 'approved';
  const isPrimary = Boolean(image.is_primary);
  const dimensions = image.width && image.height ? `${image.width} × ${image.height}` : '';
  const size = formatBytes(image.size_bytes);
  const metaLine = [dimensions, size, image.provider === 'imagekit' ? 'ImageKit' : 'Local storage']
    .filter(Boolean)
    .join(' · ');
  const displayName = image.caption || image.original_filename || `Photo ${index + 1}`;

  return (
    <article className={`venue-image-card status-${status} ${isPrimary ? 'is-primary' : ''} ${busy ? 'is-busy' : ''}`}>
      <button
        type="button"
        className="venue-image-card-media"
        onClick={() => onPreview?.(index)}
        aria-label={`Preview ${displayName}`}
      >
        <VenuePrimaryImage
          src={image.image_url}
          alt={image.caption || `Venue photo ${index + 1}`}
          preset="thumb"
          sizes="(max-width: 640px) 100vw, 250px"
          fallbackCompact
          fallbackLabel="Photo unavailable"
        />
        <span className={`venue-image-status is-${status}`}>{STATUS_LABELS[status] || status}</span>
        {isPrimary && <span className="venue-image-cover-badge">★ Cover</span>}
        <span className="venue-image-zoom">Preview</span>
      </button>

      <div className="venue-image-card-body">
        <div className="venue-image-card-meta">
          <strong title={displayName}>{displayName}</strong>
          <span>{metaLine || 'Image details unavailable'}</span>
        </div>

        {status === 'rejected' && image.moderation_note && (
          <p className="venue-image-rejection-note">Reason: {image.moderation_note}</p>
        )}

        {isAdmin && image.uploaded_by_name && (
          <p className="venue-image-uploader">Uploaded by {image.uploaded_by_name}</p>
        )}

        <div className="venue-image-card-actions">
          {isAdmin ? (
            <>
              <button
                type="button"
                className="vic-btn is-approve"
                onClick={() => onModerate?.(image, 'approved')}
                disabled={busy || status === 'approved'}
              >
                ✓ Approve
              </button>
              <button
                type="button"
                className="vic-btn is-reject"
                onClick={() => onModerate?.(image, 'rejected')}
                disabled={busy || status === 'rejected'}
              >
                ✕ Reject
              </button>
              <button
                type="button"
                className="vic-btn is-danger"
                onClick={() => onDelete?.(image)}
                disabled={busy}
              >
                Delete
              </button>
            </>
          ) : (
            <>
              {!isPrimary && (
                <button
                  type="button"
                  className="vic-btn is-cover"
                  onClick={() => onSetPrimary?.(image)}
                  disabled={busy || status === 'rejected'}
                  title={status === 'rejected' ? 'Rejected photos cannot be the cover' : 'Use as venue cover'}
                >
                  Set cover
                </button>
              )}
              <button
                type="button"
                className="vic-btn is-icon"
                onClick={() => onMoveUp?.(image)}
                disabled={busy || isPrimary || index <= 1}
                aria-label={`Move ${displayName} up`}
                title="Move up"
              >
                ↑
              </button>
              <button
                type="button"
                className="vic-btn is-icon"
                onClick={() => onMoveDown?.(image)}
                disabled={busy || isPrimary || index >= total - 1}
                aria-label={`Move ${displayName} down`}
                title="Move down"
              >
                ↓
              </button>
              <button
                type="button"
                className="vic-btn"
                onClick={() => onReplace?.(image)}
                disabled={busy}
                title="Replace this photo with a new upload"
              >
                Replace
              </button>
              <button
                type="button"
                className="vic-btn is-danger"
                onClick={() => onDelete?.(image)}
                disabled={busy}
              >
                Delete
              </button>
            </>
          )}
        </div>
      </div>
    </article>
  );
};

export default VenueImageCard;
