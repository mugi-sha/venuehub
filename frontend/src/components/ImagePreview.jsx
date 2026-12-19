import { useCallback, useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { XIcon } from './Icons';
import ImageFallback from './ImageFallback';
import { useOfflineImage } from '../hooks/useOfflineImage';
import { FALLBACK_IMAGE } from '../utils/media';

const normalizeImage = (image) => {
  if (!image) return null;
  if (typeof image === 'string') return { src: image, caption: '' };
  return {
    src: image.src || image.image_url || image.url || '',
    caption: image.caption || '',
  };
};

const PreviewThumbnail = ({ item, active, index, onSelect }) => {
  const { showFallback, imgProps } = useOfflineImage(item.src, 'thumb');

  return (
    <button
      type="button"
      role="tab"
      aria-selected={active}
      aria-label={`View photo ${index + 1}`}
      className={`image-preview-thumb ${active ? 'is-active' : ''}`}
      onClick={onSelect}
    >
      <img
        {...imgProps}
        src={showFallback ? FALLBACK_IMAGE : imgProps.src}
        alt=""
        loading="lazy"
      />
    </button>
  );
};

const ImagePreview = ({ images = [], index = 0, name = 'Venue', onClose }) => {
  const items = useMemo(() => images.map(normalizeImage).filter((item) => item?.src), [images]);
  const [activeIndex, setActiveIndex] = useState(index);
  const safeIndex = items.length
    ? Math.min(Math.max(activeIndex, 0), items.length - 1)
    : 0;
  const active = items[safeIndex] || items[0] || null;
  const { showFallback, imgProps } = useOfflineImage(active?.src, 'detail');

  const goTo = useCallback(
    (nextIndex) => {
      if (!items.length) return;
      setActiveIndex((nextIndex + items.length) % items.length);
    },
    [items.length],
  );

  useEffect(() => {
    const handleKeyDown = (event) => {
      if (event.key === 'Escape') onClose?.();
      if (event.key === 'ArrowLeft') goTo(safeIndex - 1);
      if (event.key === 'ArrowRight') goTo(safeIndex + 1);
    };

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    window.addEventListener('keydown', handleKeyDown);

    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [goTo, onClose, safeIndex]);

  if (!items.length) return null;

  return createPortal(
    <div
      className="image-preview-overlay"
      role="dialog"
      aria-modal="true"
      aria-label={`${name} photo preview`}
      onClick={onClose}
    >
      <div className="image-preview-panel" onClick={(event) => event.stopPropagation()}>
        <div className="image-preview-head">
          <span className="image-preview-title">
            {name}
            <span className="image-preview-counter">
              {safeIndex + 1} / {items.length}
            </span>
          </span>
          <button type="button" className="image-preview-close" onClick={onClose} aria-label="Close photo preview">
            <XIcon size={20} />
          </button>
        </div>

        <div className="image-preview-stage">
          {items.length > 1 && (
            <button
              type="button"
              className="image-preview-nav is-prev"
              onClick={() => goTo(safeIndex - 1)}
              aria-label="Previous photo"
            >
              ‹
            </button>
          )}

          {showFallback ? (
            <ImageFallback label="This photo could not be loaded" />
          ) : (
            <img
              key={active.src}
              className="image-preview-image"
              {...imgProps}
              sizes="100vw"
              alt={active.caption || `${name} photo ${safeIndex + 1}`}
            />
          )}

          {items.length > 1 && (
            <button
              type="button"
              className="image-preview-nav is-next"
              onClick={() => goTo(safeIndex + 1)}
              aria-label="Next photo"
            >
              ›
            </button>
          )}
        </div>

        {active.caption && <p className="image-preview-caption">{active.caption}</p>}

        {items.length > 1 && (
          <div className="image-preview-thumbs" role="tablist" aria-label="Photo thumbnails">
            {items.map((item, thumbIndex) => (
              <PreviewThumbnail
                key={`${item.src}-${thumbIndex}`}
                item={item}
                index={thumbIndex}
                active={thumbIndex === safeIndex}
                onSelect={() => goTo(thumbIndex)}
              />
            ))}
          </div>
        )}
      </div>
    </div>,
    document.body,
  );
};

export default ImagePreview;
