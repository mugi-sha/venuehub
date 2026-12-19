import { describe, expect, it } from 'vitest';
import {
  API_ORIGIN,
  FALLBACK_IMAGE,
  IMAGE_PRESETS,
  OFFLINE_IMAGES,
  getImageSrcSet,
  getOfflineImageUrl,
  getOptimizedImageUrl,
  isCloudImageUrl,
  isImageKitUrl,
  resolveImageUrl,
} from './media';

const IMAGEKIT_URL = 'https://ik.imagekit.io/venuehub/venues/101/photo.jpg';

describe('resolveImageUrl', () => {
  it('returns the local fallback for missing values', () => {
    expect(resolveImageUrl('')).toBe(FALLBACK_IMAGE);
    expect(resolveImageUrl(null)).toBe(FALLBACK_IMAGE);
    expect(resolveImageUrl(undefined)).toBe(FALLBACK_IMAGE);
  });

  it('resolves legacy upload paths against the API origin', () => {
    expect(resolveImageUrl('/uploads/venues/a.jpg')).toBe(`${API_ORIGIN}/uploads/venues/a.jpg`);
    expect(resolveImageUrl('uploads/venues/a.jpg')).toBe(`${API_ORIGIN}/uploads/venues/a.jpg`);
  });

  it('leaves absolute and already-relative URLs untouched', () => {
    expect(resolveImageUrl(IMAGEKIT_URL)).toBe(IMAGEKIT_URL);
    expect(resolveImageUrl('/venue-placeholder.svg')).toBe('/venue-placeholder.svg');
  });
});

describe('isImageKitUrl', () => {
  it('accepts only ImageKit delivery hosts', () => {
    expect(isImageKitUrl(IMAGEKIT_URL)).toBe(true);
    expect(isImageKitUrl('https://ik.imagekit.io/demo/photo.png?updatedAt=1')).toBe(true);
    expect(isImageKitUrl('https://ik.imagekit.io.evil.example/photo.jpg')).toBe(false);
    expect(isImageKitUrl('https://notimagekit.io/photo.jpg')).toBe(false);
    expect(isImageKitUrl('/uploads/photo.jpg')).toBe(false);
    expect(isImageKitUrl(null)).toBe(false);
  });
});

describe('isCloudImageUrl', () => {
  it('recognises ImageKit and Cloudinary delivery URLs', () => {
    expect(isCloudImageUrl(IMAGEKIT_URL)).toBe(true);
    expect(isCloudImageUrl('https://res.cloudinary.com/demo/image/upload/v1/hall.jpg')).toBe(true);
  });

  it('rejects local and unrelated URLs', () => {
    expect(isCloudImageUrl('/uploads/photo.jpg')).toBe(false);
    expect(isCloudImageUrl('https://example.com/photo.jpg')).toBe(false);
    expect(isCloudImageUrl(null)).toBe(false);
  });
});

describe('getOfflineImageUrl', () => {
  it('maps a cloud URL deterministically to a bundled local photo', () => {
    const offline = getOfflineImageUrl(IMAGEKIT_URL);
    expect(offline).toBe(getOfflineImageUrl(IMAGEKIT_URL));
    expect(offline).toMatch(/^\/offline\//);
    expect(OFFLINE_IMAGES).toContain(offline);
  });

  it('uses the placeholder when no source is provided', () => {
    expect(getOfflineImageUrl('')).toBe(FALLBACK_IMAGE);
  });
});

describe('getOptimizedImageUrl', () => {
  it('applies the card delivery preset to ImageKit assets', () => {
    const url = getOptimizedImageUrl(IMAGEKIT_URL, 'card');
    expect(url).toContain(IMAGEKIT_URL);
    expect(url).toContain('tr=w-450,h-300,fo-auto,q-80');
  });

  it('uses the detail and thumb presets', () => {
    expect(getOptimizedImageUrl(IMAGEKIT_URL, 'detail')).toContain('w-1200,h-800');
    expect(getOptimizedImageUrl(IMAGEKIT_URL, 'thumb')).toContain('w-250,h-180');
  });

  it('keeps existing query parameters intact', () => {
    const url = getOptimizedImageUrl(`${IMAGEKIT_URL}?updatedAt=123`, 'card');
    expect(url).toContain('?updatedAt=123&tr=');
  });

  it('returns local/legacy images unchanged after origin resolution', () => {
    expect(getOptimizedImageUrl('/uploads/venues/a.jpg', 'card')).toBe(
      `${API_ORIGIN}/uploads/venues/a.jpg`,
    );
    expect(getOptimizedImageUrl('', 'card')).toBe(FALLBACK_IMAGE);
  });
});

describe('getImageSrcSet', () => {
  it('returns no srcset for local images', () => {
    expect(getImageSrcSet('/uploads/venues/a.jpg', 'card')).toBeUndefined();
  });

  it('builds 1x/1.5x/2x candidates for ImageKit assets', () => {
    const srcSet = getImageSrcSet(IMAGEKIT_URL, 'card');
    expect(srcSet).toBeTruthy();
    expect(srcSet).toContain('w-450,h-300');
    expect(srcSet).toContain('w-675,h-450');
    expect(srcSet).toContain('w-900,h-600');
    expect(srcSet.split(', ')).toHaveLength(3);
    expect(srcSet).toContain('450w');
    expect(srcSet).toContain('675w');
    expect(srcSet).toContain('900w');
  });

  it('preserves the detail aspect ratio when scaling candidates', () => {
    const srcSet = getImageSrcSet(IMAGEKIT_URL, 'detail');
    const { width, height } = IMAGE_PRESETS.detail;
    const expectedHeight = Math.round(width * 2 * (height / width));
    expect(srcSet).toContain(`h-${expectedHeight}`);
  });
});
