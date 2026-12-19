import { useMemo, useState } from 'react';
import { CameraIcon } from './Icons';
import ImagePreview from './ImagePreview';
import VenuePrimaryImage from './VenuePrimaryImage';
import { FALLBACK_IMAGE, resolveImageUrl } from '../utils/media';
import './VenueImages.css';
import './VenueImageGallery.css';

const VenueImageGallery = ({ images = [], name = 'Venue' }) => {
  const gallery = useMemo(() => {
    const list = images
      .map((image, index) => {
        const rawUrl = typeof image === 'string' ? image : image.image_url || image.url;
        if (!rawUrl) return null;
        return {
          key: `${typeof image === 'object' && image.id ? image.id : rawUrl}-${index}`,
          src: resolveImageUrl(rawUrl),
          caption: typeof image === 'object' ? image.caption || '' : '',
        };
      })
      .filter(Boolean);

    return list.length
      ? list
      : [{ key: 'fallback', src: FALLBACK_IMAGE, caption: '' }];
  }, [images]);

  const [activeIndex, setActiveIndex] = useState(0);
  const [previewOpen, setPreviewOpen] = useState(false);

  const safeIndex = Math.min(activeIndex, gallery.length - 1);
  const activeImage = gallery[safeIndex];
  const sideImages = gallery
    .map((image, index) => ({ ...image, index }))
    .filter((image) => image.index !== safeIndex)
    .slice(0, 2);

  return (
    <>
      <div className="venue-gallery">
        <div className="venue-gallery-main">
          <button
            type="button"
            className="venue-gallery-main-trigger"
            onClick={() => setPreviewOpen(true)}
            aria-label={`Open photo ${safeIndex + 1} of ${gallery.length}`}
          >
            <VenuePrimaryImage
              src={activeImage.src}
              alt={activeImage.caption || `${name} gallery view`}
              preset="detail"
              sizes="(max-width: 760px) 100vw, 66vw"
              className="venue-gallery-image"
              fallbackLabel="Venue photo coming soon"
            />
          </button>

          {gallery.length > 1 && (
            <span className="venue-gallery-count">
              <CameraIcon size={15} />
              {gallery.length} photos
            </span>
          )}
        </div>

        {sideImages.length > 0 && (
          <div
            className="venue-gallery-side"
            style={{ gridTemplateRows: `repeat(${sideImages.length}, 1fr)` }}
          >
            {sideImages.map((image) => (
              <button
                key={image.key}
                type="button"
                className="venue-gallery-thumb"
                onClick={() => setActiveIndex(image.index)}
                aria-label={`View photo ${image.index + 1} of ${gallery.length}`}
              >
                <VenuePrimaryImage
                  src={image.src}
                  alt={image.caption || ''}
                  preset="thumb"
                  sizes="(max-width: 760px) 0px, 33vw"
                  fallbackCompact
                />
              </button>
            ))}
          </div>
        )}
      </div>

      {previewOpen && (
        <ImagePreview
          images={gallery.map((image) => ({ src: image.src, caption: image.caption }))}
          index={safeIndex}
          name={name}
          onClose={() => setPreviewOpen(false)}
        />
      )}
    </>
  );
};

export default VenueImageGallery;
