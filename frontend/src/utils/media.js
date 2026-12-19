const configuredApiBase = (import.meta.env.VITE_API_URL || '/api').trim();

export const API_ORIGIN = (() => {
  // Relative API base (default in dev): uploads are served from the same origin
  // and Vite proxies /uploads to Flask.
  if (!/^https?:\/\//i.test(configuredApiBase)) {
    if (typeof window !== 'undefined' && window.location?.origin) {
      return window.location.origin;
    }
    return 'http://127.0.0.1:5000';
  }

  try {
    return new URL(configuredApiBase).origin;
  } catch {
    return 'http://127.0.0.1:5000';
  }
})();

export const FALLBACK_IMAGE = '/venue-placeholder.svg';

/**
 * Photos bundled with the frontend for offline testing. They are served from
 * /offline/ by Vite (and copied into dist/ on build), so they work even when
 * the browser has no internet and the image CDN is unreachable.
 */
export const OFFLINE_IMAGES = [
  '/offline/grand-ballroom.jpg',
  '/offline/ballroom-detail.jpg',
  '/offline/reception-detail.jpg',
  '/offline/garden-lawn.jpg',
  '/offline/outdoor-ceremony.jpg',
  '/offline/garden-tent.jpg',
  '/offline/royal-courtyard.jpg',
  '/offline/heritage-hall.jpg',
  '/offline/rooftop-terrace.jpg',
  '/offline/poolside-reception.jpg',
  '/offline/modern-conference.jpg',
  '/offline/lakeside-pavilion.jpg',
  '/offline/hero.jpg',
];

const SEEDED_UPLOAD_RE = /^\/?uploads\/seed\/([^/?#]+)$/i;

export const resolveImageUrl = (url) => {
  if (!url) return FALLBACK_IMAGE;
  if (/^https?:\/\//i.test(url)) return url;
  // Seeded demo photos have bundled /offline copies so they work without the
  // backend/uploads server during offline testing.
  const seedMatch = url.match(SEEDED_UPLOAD_RE);
  if (seedMatch) return `/offline/${seedMatch[1]}`;
  if (url.startsWith('/uploads/')) return `${API_ORIGIN}${url}`;
  if (url.startsWith('uploads/')) return `${API_ORIGIN}/${url}`;
  return url;
};

/**
 * Delivery presets required by the venue experience.
 * ImageKit applies the transform at the edge; local files are served as-is.
 */
export const IMAGE_PRESETS = {
  card: { width: 450, height: 300, quality: 80 },
  detail: { width: 1200, height: 800, quality: 82 },
  thumb: { width: 250, height: 180, quality: 75 },
};

export const IMAGE_SIZES = {
  card: '(max-width: 640px) 100vw, (max-width: 1100px) 45vw, 360px',
  detail: '(max-width: 760px) 100vw, 66vw',
  thumb: '125px',
};

const IMAGEKIT_HOST_PATTERN = /(^|\.)ik\.imagekit\.io$/i;

export const isImageKitUrl = (url) => {
  if (!url || typeof url !== 'string') return false;
  try {
    return IMAGEKIT_HOST_PATTERN.test(new URL(url).hostname);
  } catch {
    return false;
  }
};

const CLOUDINARY_HOST_PATTERN = /(^|\.)res\.cloudinary\.com$|^cloudinary\.com$/i;

/** Detect any supported cloud-delivered image (ImageKit or Cloudinary). */
export const isCloudImageUrl = (url) => {
  if (isImageKitUrl(url)) return true;
  if (!url || typeof url !== 'string') return false;
  try {
    return CLOUDINARY_HOST_PATTERN.test(new URL(url).hostname);
  } catch {
    return false;
  }
};

/**
 * Deterministic local stand-in for a remote image. The same URL always maps to
 * the same bundled photo, so galleries look stable between reloads/offline.
 */
export const getOfflineImageUrl = (url) => {
  if (!url || typeof url !== 'string') return FALLBACK_IMAGE;
  let hash = 2166136261; // FNV-1a
  for (let index = 0; index < url.length; index += 1) {
    hash ^= url.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return OFFLINE_IMAGES[Math.abs(hash) % OFFLINE_IMAGES.length];
};

const withTransformation = (url, transformation) => {
  const separator = url.includes('?') ? '&' : '?';
  return `${url}${separator}tr=${transformation}`;
};

const buildTransformation = (preset, width, height) =>
  `w-${Math.round(width)},h-${Math.round(height)},fo-auto,q-${preset.quality}`;

/**
 * Return a transformed delivery URL for ImageKit assets. Local/legacy images
 * and other providers are returned unchanged after resolving their origin.
 */
export const getOptimizedImageUrl = (url, presetName = 'card') => {
  const resolved = resolveImageUrl(url);
  if (!isImageKitUrl(resolved)) return resolved;

  const preset = IMAGE_PRESETS[presetName] || IMAGE_PRESETS.card;
  return withTransformation(
    resolved,
    buildTransformation(preset, preset.width, preset.height),
  );
};

/**
 * Responsive 1x/1.5x/2x candidates for ImageKit assets. Returns undefined for
 * local images so the browser receives a plain, cacheable src.
 */
export const getImageSrcSet = (url, presetName = 'card') => {
  const resolved = resolveImageUrl(url);
  if (!isImageKitUrl(resolved)) return undefined;

  const preset = IMAGE_PRESETS[presetName] || IMAGE_PRESETS.card;
  const aspectRatio = preset.height / preset.width;
  const multipliers = [1, 1.5, 2];

  return multipliers
    .map((multiplier) => {
      const width = Math.round(preset.width * multiplier);
      const height = Math.round(width * aspectRatio);
      return `${withTransformation(resolved, buildTransformation(preset, width, height))} ${width}w`;
    })
    .join(', ');
};
