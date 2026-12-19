import { IMAGE_SIZES } from '../utils/media';
import { useOfflineImage } from '../hooks/useOfflineImage';
import ImageFallback from './ImageFallback';

/**
 * Venue image with responsive cloud sources and a bundled local photo used
 * whenever the remote asset cannot be loaded (for example when offline).
 */
const VenuePrimaryImage = ({
  src,
  alt,
  preset = 'card',
  sizes,
  className = '',
  fallbackLabel = 'Photo coming soon',
  fallbackCompact = false,
  loading = 'lazy',
  fetchPriority,
}) => {
  const { showFallback, imgProps } = useOfflineImage(src, preset);

  if (!src || showFallback) {
    return (
      <ImageFallback
        label={fallbackLabel}
        compact={fallbackCompact}
        className={className}
      />
    );
  }

  return (
    <img
      className={className}
      {...imgProps}
      sizes={sizes || IMAGE_SIZES[preset]}
      alt={alt}
      loading={loading}
      decoding="async"
      fetchPriority={fetchPriority}
    />
  );
};

export default VenuePrimaryImage;
