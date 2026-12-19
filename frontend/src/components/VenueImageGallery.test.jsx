import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import VenueImageGallery from './VenueImageGallery';

const images = [
  { id: 1, image_url: 'https://ik.imagekit.io/venuehub/a.jpg', caption: 'Front lawn' },
  { id: 2, image_url: 'https://ik.imagekit.io/venuehub/b.jpg', caption: 'Garden' },
  { id: 3, image_url: 'https://ik.imagekit.io/venuehub/c.jpg', caption: 'Hall' },
];

describe('VenueImageGallery', () => {
  it('shows the placeholder when the venue has no photos', () => {
    render(<VenueImageGallery images={[]} name="Test venue" />);
    const image = screen.getByRole('img', { name: 'Test venue gallery view' });
    expect(image.getAttribute('src')).toBe('/venue-placeholder.svg');
    expect(screen.queryByText(/photos$/)).not.toBeInTheDocument();
  });

  it('renders the primary photo, side thumbnails, and photo count', () => {
    render(<VenueImageGallery images={images} name="Test venue" />);

    expect(screen.getByRole('img', { name: 'Front lawn' })).toBeInTheDocument();
    expect(screen.getByText('3 photos')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'View photo 2 of 3' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'View photo 3 of 3' })).toBeInTheDocument();
  });

  it('switches the main photo when a thumbnail is chosen', () => {
    render(<VenueImageGallery images={images} name="Test venue" />);

    fireEvent.click(screen.getByRole('button', { name: 'View photo 2 of 3' }));
    expect(screen.getByRole('img', { name: 'Garden' })).toBeInTheDocument();
  });

  it('opens the full-screen preview from the main photo', () => {
    render(<VenueImageGallery images={images} name="Test venue" />);

    fireEvent.click(screen.getByRole('button', { name: 'Open photo 1 of 3' }));
    const dialog = screen.getByRole('dialog', { name: 'Test venue photo preview' });
    expect(dialog).toBeInTheDocument();
    expect(dialog).toHaveTextContent('1 / 3');

    fireEvent.keyDown(window, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('navigates the preview with arrow keys', () => {
    render(<VenueImageGallery images={images} name="Test venue" />);
    fireEvent.click(screen.getByRole('button', { name: 'Open photo 1 of 3' }));

    fireEvent.keyDown(window, { key: 'ArrowRight' });
    expect(screen.getByRole('dialog')).toHaveTextContent('2 / 3');
  });
});
