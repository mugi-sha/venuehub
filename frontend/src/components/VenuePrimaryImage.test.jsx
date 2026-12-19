import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import VenuePrimaryImage from './VenuePrimaryImage';

const IMAGEKIT_URL = 'https://ik.imagekit.io/venuehub/venues/101/photo.jpg';

describe('VenuePrimaryImage', () => {
  it('renders the fallback when no source is available', () => {
    render(<VenuePrimaryImage src="" alt="Venue" fallbackLabel="No photo yet" />);
    expect(screen.getByRole('img', { name: 'No photo yet' })).toBeInTheDocument();
  });

  it('renders optimized responsive ImageKit sources with lazy loading', () => {
    render(<VenuePrimaryImage src={IMAGEKIT_URL} alt="Garden venue" preset="card" />);

    const image = screen.getByRole('img', { name: 'Garden venue' });
    expect(image.tagName).toBe('IMG');
    expect(image.getAttribute('src')).toContain('tr=w-450,h-300');
    expect(image.getAttribute('srcset')).toContain('900w');
    expect(image.getAttribute('sizes')).toContain('360px');
    expect(image).toHaveAttribute('loading', 'lazy');
    expect(image).toHaveAttribute('decoding', 'async');
  });

  it('does not invent a srcset for local images', () => {
    render(<VenuePrimaryImage src="/uploads/venues/a.jpg" alt="Local venue" />);
    const image = screen.getByRole('img', { name: 'Local venue' });
    expect(image).not.toHaveAttribute('srcset');
    expect(image.getAttribute('src')).toMatch(/\/uploads\/venues\/a\.jpg$/);
  });

  it('uses a bundled local photo offline, then a placeholder if that also fails', () => {
    render(<VenuePrimaryImage src={IMAGEKIT_URL} alt="Broken venue" fallbackLabel="Unavailable" />);

    fireEvent.error(screen.getByRole('img', { name: 'Broken venue' }));
    const offlineImage = screen.getByRole('img', { name: 'Broken venue' });
    expect(offlineImage.getAttribute('src')).toMatch(/^\/offline\//);

    fireEvent.error(offlineImage);
    expect(screen.getByRole('img', { name: 'Unavailable' })).toBeInTheDocument();
  });

  it('supports eager loading and high fetch priority for hero images', () => {
    render(
      <VenuePrimaryImage
        src={IMAGEKIT_URL}
        alt="Hero venue"
        loading="eager"
        fetchPriority="high"
      />,
    );
    const image = screen.getByRole('img', { name: 'Hero venue' });
    expect(image).toHaveAttribute('loading', 'eager');
    expect(image).toHaveAttribute('fetchpriority', 'high');
  });
});
